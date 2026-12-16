import LogUtil from "../../../shared/system/util/logUtil";
import SocketUserContext from "../../sockets/types/socketUserContext";
import SeatHold from "../types/seatHold";
import { GIT_COMMIT } from "../../system/serverConstants";

export const MAX_DROP_WORD_LENGTH = 64;

// What a page tells of its last dropped connection as it connects again (see SocketsClient), logged with its device
// and what came of it (see serverMonitor.js):
// - reason, detail, closeCode: Socket.IO's word for the drop as the page saw it, and the WebSocket's close code.
// - hidden, hiddenMs: whether the page was hidden as it dropped, and for how long it had been.
// - offline: whether the browser had just said it lost the network.
// - downMs: from the drop to this connection.
// - serverReason, heldMs: the server's word for the drop, and how long it held the player, for a page that resumed.
// - resumed: whether the page took up its player where it was (see UserSessionUtil.tryResume).
// - mode: the single-player mode the page is in, which it goes on with by itself, the server holding nothing of it.
const DropLogUtil =
{
    noteReconnection: (ctx: SocketUserContext, hold: SeatHold | undefined, resumed: boolean,
        now: number = Date.now()): void =>
    {
        const {auth, headers} = ctx.socket.handshake;
        const drop = auth.drop;
        if (drop == null || typeof drop != "object")
            return;
        LogUtil.log("Drop", {build: GIT_COMMIT, userType: ctx.user.userType,
            device: getDevice(headers["user-agent"] ?? ""), reason: toWord(drop.reason), detail: toWord(drop.detail),
            closeCode: toCount(drop.closeCode), hidden: drop.hidden === true, hiddenMs: toCount(drop.hiddenMs),
            offline: drop.offline === true, downMs: toCount(drop.downMs), serverReason: hold?.reason,
            heldMs: (hold != undefined) ? now - hold.since : undefined, resumed,
            mode: ctx.user.singlePlayerMode || undefined}, "medium", "info");
    },
}

function getDevice(userAgent: string): string
{
    if (/Android/i.test(userAgent))
        return "android";
    if (/iPhone|iPad|iPod/i.test(userAgent))
        return "ios";
    return /Mobi/i.test(userAgent) ? "mobile" : "desktop";
}

// What the page says is never trusted to be what it should be.
function toWord(value: unknown): string | undefined
{
    return (typeof value == "string") ? value.slice(0, MAX_DROP_WORD_LENGTH) : undefined;
}

function toCount(value: unknown): number | undefined
{
    return (typeof value == "number" && Number.isFinite(value)) ? Math.round(value) : undefined;
}

export default DropLogUtil;
