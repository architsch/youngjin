import { TUTORIAL_SINGLE_PLAYER_MODE } from "../../../shared/system/sharedConstants";
import UserContext from "../../sockets/types/userContext";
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

// How a connected user arrives and leaves, whatever carries them (see UserContext).
const UserSessionUtil =
{
    // Registers the user. Metadata is bridged by ServerUserManager.recentDisconnectMetadata whether an older
    // connection's end came before (Case B) or after (Case A) this one; Case A only needs the older evicted here.
    // False, the connection ended, if a shutdown began as they came in (see MaintenanceUtil).
    admit: async (ctx: UserContext): Promise<boolean> =>
    {
        const oldContext = ServerUserManager.getSocketUserContext(ctx.user.id);
        if (oldContext)
        {
            // Case A: a new connection before the old one ended (refresh, or another tab).
            console.warn(`(UserSessionUtil) Replacing existing connection for userID = ${ctx.user.id} (likely page refresh)`);
            ServerUserManager.removeUser(ctx.user.id);
            await ServerRoomManager.changeUserRoom(oldContext, undefined, false, true, false);
            oldContext.disconnect(AddressUtil.getErrorPageURL("auth-duplication"));
        }
        if (!MaintenanceUtil.admits(ctx.user))
        {
            ctx.disconnect(MaintenanceUtil.getPageURL());
            return false;
        }
        ServerUserManager.addUser(ctx);
        return true;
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

        // A room named in the URL skips a pending tutorial altogether, for good.
        const skipsTutorial = user.singlePlayerMode == TUTORIAL_SINGLE_PLAYER_MODE
            && typeof targetRoomID == "string" && targetRoomID.length > 0;
        if (skipsTutorial)
            user.singlePlayerMode = "";

        const roomID = await RoomPickerUtil.pickBestRoomID(ctx, "appStart");
        const roomChangeResult = await ServerRoomManager.changeUserRoom(ctx, roomID, false, false, true);
        ServerRoomManager.notifyRoomChangeRejection(ctx, roomChangeResult);

        // Only now: the join reads the user's row, which is no longer in the cache once it is written to.
        if (skipsTutorial)
            void DBUserUtil.setSinglePlayerMode(user.id, "");
        return roomChangeResult;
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

        // removeUserFromRoom snapshots playerMetadata synchronously before the DB write, so a quick reconnect
        // still sees it.
        ServerUserManager.removeUser(ctx.user.id);
        EditRateLogUtil.flush(ctx.user);
        ArrivalLogUtil.noteLeaving(ctx.user.id);
        await ServerRoomManager.changeUserRoom(ctx, undefined, false, true, false);
    },
}

export default UserSessionUtil;
