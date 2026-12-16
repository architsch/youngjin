import SocketUserContext from "../../sockets/types/socketUserContext";
import ServerUserManager from "../serverUserManager";
import ServerRoomManager from "../../room/serverRoomManager";
import ServerObjectManager from "../../object/serverObjectManager";
import HelperAgentUtil from "../../agent/util/helperAgentUtil";
import SetObjectMetadataSignal from "../../../shared/object/types/setObjectMetadataSignal";
import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import { SpeakerActivity, SpeakerActivityEnumMap } from "../../../shared/object/types/speakerActivity";
import SpeakerActivityUtil from "../../../shared/object/util/speakerActivityUtil";
import { DROPPED_CONNECTION_HOLD_MS } from "../../../shared/system/sharedConstants";
import SeatHold from "../types/seatHold";

// What Socket.IO calls a connection that neither the page nor the server ended: a network that went, or a page the
// phone froze in the background. Anything else is someone's choice, which is acted on at once.
const UNASKED_ENDINGS = ["transport close", "transport error", "ping timeout"];

const holds = new Map<string, SeatHold>();
// Users whose page has gone to sign in, and when (see UserSessionUtil.noteSigningIn).
const signingInSince = new Map<string, number>();

// A browser user whose connection drops unasked stays where they were for a while, shown offline, so that their page,
// connecting again, takes up the same player, pets and room rather than entering anew (see UserSessionUtil.tryResume).
// Only in a multiplayer room, and only for a page that names itself (see SocketUserContext.pageID), the one that can
// take the place up again.
const SeatHoldUtil =
{
    // Whether a connection that ended this way keeps its user's place. A user whose page has just gone to sign in
    // leaves at once, whatever the ending.
    keepsPlace: (ctx: SocketUserContext, reason: string, now: number = Date.now()): boolean =>
    {
        const signingIn = signingInSince.get(ctx.user.id);
        signingInSince.delete(ctx.user.id);
        if (signingIn != undefined && now - signingIn < DROPPED_CONNECTION_HOLD_MS)
            return false;
        return UNASKED_ENDINGS.includes(reason) && ctx.pageID.length > 0
            && ServerRoomManager.currentRoomIDByUserID[ctx.user.id] != undefined;
    },
    hold: (ctx: SocketUserContext, reason: string, now: number = Date.now()): void =>
    {
        const player = ServerUserManager.getPlayerObject(ctx.user.id);
        const activity = (player != undefined) ? SpeakerActivityUtil.get(player) : SpeakerActivityEnumMap.None;
        holds.set(ctx.user.id, {ctx, since: now, reason, activity});
        showActivity(ctx, SpeakerActivityEnumMap.Away);
    },
    isHeld: (userID: string): boolean =>
    {
        return holds.has(userID);
    },
    // Ends the user's hold, if there is one, and gives it.
    take: (userID: string): SeatHold | undefined =>
    {
        const hold = holds.get(userID);
        holds.delete(userID);
        return hold;
    },
    // Ends the holds whose time is up, and gives their users, to be taken out of their rooms.
    takeExpired: (now: number = Date.now()): SocketUserContext[] =>
    {
        const expired: SocketUserContext[] = [];
        for (const [userID, hold] of holds)
        {
            if (now - hold.since < DROPPED_CONNECTION_HOLD_MS)
                continue;
            holds.delete(userID);
            expired.push(hold.ctx);
        }
        return expired;
    },
    // The player is back from being offline: busy again with what it was busy with, unless that was being away, which
    // a page that connects is no longer. The page says what it is busy with now soon after (see PlayerActivityUtil).
    restore: (hold: SeatHold): void =>
    {
        const player = ServerUserManager.getPlayerObject(hold.ctx.user.id);
        if (player != undefined && SpeakerActivityUtil.get(player) == SpeakerActivityEnumMap.Away)
        {
            showActivity(hold.ctx, (hold.activity == SpeakerActivityEnumMap.Away)
                ? SpeakerActivityEnumMap.None : hold.activity);
        }
    },
    noteSigningIn: (userID: string, now: number = Date.now()): void =>
    {
        signingInSince.set(userID, now);
    },
    // For tests: no hold or sign-in outlives the one that made it.
    clear: (): void =>
    {
        holds.clear();
        signingInSince.clear();
    },
}

// As the user's page would show it (see PlayerActivityUtil), passed on to the room.
function showActivity(ctx: SocketUserContext, activity: SpeakerActivity): void
{
    const player = ServerUserManager.getPlayerObject(ctx.user.id);
    if (player == undefined || SpeakerActivityUtil.get(player) == activity)
        return;
    ServerObjectManager.onSetObjectMetadataSignalReceived(ctx, new SetObjectMetadataSignal(player.roomID,
        player.objectId, ObjectMetadataKeyEnumMap.Activity, activity));
    HelperAgentUtil.noteTyping(ctx);
}

export default SeatHoldUtil;
