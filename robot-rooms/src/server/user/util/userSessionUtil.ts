import socketIO from "socket.io";
import { TUTORIAL_SINGLE_PLAYER_MODE } from "../../../shared/system/sharedConstants";
import UserContext from "../../sockets/types/userContext";
import SocketUserContext from "../../sockets/types/socketUserContext";
import DBUserUtil from "../../db/util/dbUserUtil";
import ServerUserManager from "../serverUserManager";
import ServerRoomManager from "../../room/serverRoomManager";
import UserRoomChangeResult from "../../room/types/userRoomChangeResult";
import RoomPickerUtil from "../../room/util/roomPickerUtil";
import AddressUtil from "../../networking/util/addressUtil";
import ServerInventoryManager from "../../inventory/serverInventoryManager";
import MaintenanceUtil from "../../system/util/maintenanceUtil";
import ArrivalLogUtil from "./arrivalLogUtil";
import EditRateLogUtil from "./editRateLogUtil";
import KickOutUtil from "./kickOutUtil";
import NewcomerLogUtil from "./newcomerLogUtil";
import NewcomerSplitUtil from "./newcomerSplitUtil";
import SeatHoldUtil from "./seatHoldUtil";
import DropLogUtil from "./dropLogUtil";
import VisitorLogUtil from "./visitorLogUtil";

// How a connected user arrives and leaves, whatever carries them (see UserContext).
const UserSessionUtil =
{
    // Registers the user. Metadata is bridged by ServerUserManager.recentDisconnectMetadata whether an older
    // connection's end came before (Case B) or after (Case A) this one; Case A only needs the older evicted here.
    // False, the connection ended, if a shutdown began as they came in (see MaintenanceUtil), or an admin kicked them out
    // or blacklisted them (see KickOutUtil).
    admit: async (ctx: UserContext): Promise<boolean> =>
    {
        const oldContext = ServerUserManager.getSocketUserContext(ctx.user.id);
        if (oldContext)
        {
            // Case A: a new connection before the old one ended (refresh, or another tab), or another page than the
            // one whose dropped connection held the user's place.
            const held = SeatHoldUtil.take(ctx.user.id) != undefined;
            console.warn(held ? `(UserSessionUtil) Releasing a held place for a new page (userID = ${ctx.user.id})`
                : `(UserSessionUtil) Replacing existing connection for userID = ${ctx.user.id} (likely page refresh)`);
            ServerUserManager.removeUser(ctx.user.id);
            VisitorLogUtil.noteExited(ctx.user.id);
            await ServerRoomManager.changeUserRoom(oldContext, undefined, false, true, false);
            if (!held)
                oldContext.disconnect(AddressUtil.getErrorPageURL("auth-duplication"));
        }
        if (!KickOutUtil.admits(ctx.user.id, ctx.user.userType))
        {
            ctx.disconnect(KickOutUtil.getPageURL(), true);
            return false;
        }
        if (!MaintenanceUtil.admits(ctx.user))
        {
            ctx.disconnect(MaintenanceUtil.getPageURL());
            return false;
        }
        ServerUserManager.addUser(ctx);
        VisitorLogUtil.noteJoined(ctx.user);
        return true;
    },
    // The same page connecting again while its player is still in a multiplayer room (see SeatHoldUtil): the context
    // that kept it, carrying the new connection from now on, its player back from being offline and its page sent the
    // room as it stands. Undefined for any other connection, which is admitted as a new one.
    tryResume: (ctx: SocketUserContext): SocketUserContext | undefined =>
    {
        const kept = ServerUserManager.getSocketUserContext(ctx.user.id);
        if (!(kept instanceof SocketUserContext) || kept.pageID.length == 0 || kept.pageID != ctx.pageID
            || ServerRoomManager.currentRoomIDByUserID[ctx.user.id] == undefined)
        {
            return undefined;
        }
        const hold = SeatHoldUtil.take(ctx.user.id);
        // A page that dropped a connection the server still has open, which learns of the drop from this one. One the
        // server has seen close but not yet held is on its way out.
        if (hold == undefined && !kept.isConnected())
            return undefined;
        const droppedSocket = kept.socket;
        kept.takeOver(ctx.socket);
        if (hold == undefined)
            droppedSocket.disconnect(true);
        else
            SeatHoldUtil.restore(hold);
        DropLogUtil.noteReconnection(kept, hold, true);
        ServerInventoryManager.tellUser(kept);
        ServerRoomManager.resendRoom(kept);
        return kept;
    },
    // Welcomes the user as they join their first room, neither waiting for the other.
    joinFirstRoom: async (ctx: UserContext): Promise<void> =>
    {
        await Promise.all([ServerInventoryManager.welcomeUser(ctx), UserSessionUtil.joinBestRoom(ctx)]);
    },
    // Falls back to a hub if the best room can't take them.
    joinBestRoom: async (ctx: UserContext): Promise<UserRoomChangeResult> =>
    {
        const {user} = ctx;
        const {targetRoomID} = ctx.getJoinHints();

        // A room named in the URL skips a pending tutorial altogether, for good, and so does a newcomer started in a hub.
        const namesRoom = typeof targetRoomID == "string" && targetRoomID.length > 0;
        const newcomerStart = namesRoom ? undefined : NewcomerSplitUtil.getStart(ctx);
        const skipsTutorial = user.singlePlayerMode == TUTORIAL_SINGLE_PLAYER_MODE
            && (namesRoom || newcomerStart == "hub");
        if (skipsTutorial)
            user.singlePlayerMode = "";
        if (ctx instanceof SocketUserContext)
            NewcomerLogUtil.noteConnection(ctx, newcomerStart);

        const roomID = await RoomPickerUtil.pickBestRoomID(ctx, "appStart");
        const roomChangeResult = await ServerRoomManager.changeUserRoom(ctx, roomID, false, false, true);
        ServerRoomManager.notifyRoomChangeRejection(ctx, roomChangeResult);

        // Only now: the join reads the user's row, which is no longer in the cache once it is written to.
        if (skipsTutorial)
            void DBUserUtil.setSinglePlayerMode(user.id, "");
        return roomChangeResult;
    },
    // A browser's connection has ended. One that ended unasked leaves the user's player where it was for a while (see
    // SeatHoldUtil); any other takes the user out at once. Nothing, once a later connection of the page carries them.
    end: async (ctx: SocketUserContext, socket: socketIO.Socket, reason: string): Promise<void> =>
    {
        if (ctx.socket !== socket)
            return;
        if (ServerUserManager.getSocketUserContext(ctx.user.id) == ctx && SeatHoldUtil.keepsPlace(ctx, reason))
            SeatHoldUtil.hold(ctx, reason);
        else
            await UserSessionUtil.release(ctx);
    },
    // Takes the user out of their room once their connection has ended. A context already replaced by a newer
    // connection, or cleaned up, is skipped: its metadata was captured then.
    release: async (ctx: UserContext): Promise<void> =>
    {
        if (ServerUserManager.getSocketUserContext(ctx.user.id) != ctx)
        {
            console.warn(`(UserSessionUtil) Skipping stale release (userID = ${ctx.user.id})`);
            return;
        }

        SeatHoldUtil.take(ctx.user.id);
        // removeUserFromRoom snapshots playerMetadata synchronously before the DB write, so a quick reconnect
        // still sees it.
        ServerUserManager.removeUser(ctx.user.id);
        EditRateLogUtil.flush(ctx.user);
        ArrivalLogUtil.noteLeaving(ctx.user.id);
        NewcomerLogUtil.noteLeaving(ctx.user);
        VisitorLogUtil.noteExited(ctx.user.id);
        await ServerRoomManager.changeUserRoom(ctx, undefined, false, true, false);
    },
    // Takes out each user whose place was held for longer than their page took to come back.
    releaseExpiredHolds: (now: number = Date.now()): void =>
    {
        for (const ctx of SeatHoldUtil.takeExpired(now))
            void UserSessionUtil.release(ctx);
    },
    // The user's page is leaving the game to sign in, and comes back as a new page: their player and pets go as soon
    // as its connection ends, or at once if it has, rather than wait for it to come back.
    noteSigningIn: async (userID: string): Promise<void> =>
    {
        const ctx = ServerUserManager.getSocketUserContext(userID);
        if (ctx != undefined && SeatHoldUtil.isHeld(userID))
            await UserSessionUtil.release(ctx);
        else
            SeatHoldUtil.noteSigningIn(userID);
    },
}

export default UserSessionUtil;
