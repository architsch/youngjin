import LogUtil from "../../../shared/system/util/logUtil";
import SocketUserContext from "../../sockets/types/socketUserContext";
import { GIT_COMMIT } from "../../system/serverConstants";

// How long the user of a browser waits to get into a room, logged for every room they come to (see serverMonitor.js):
// - pageMs: from opening the page to its connection, by the browser's word.
// - joinMs: from there to their place in the room. These two are told with a connection's first room alone.
// - stepMs: from there to their player's first step, which the browser takes once it shows the room. leftMs instead, if
//   they left without one, and neither in a single-player room, whose steps never reach the server.
type Visit = {
    about: {build: string, userType: number, mobile: boolean},
    // Until the first room.
    connectedAt?: number,
    // Still to be told.
    waits: {pageMs?: number, joinMs?: number},
    // While the player has yet to take its first step.
    inRoomSince?: number,
};

// None for an AI agent, whose player waits for no loading.
const visits: {[userID: string]: Visit} = {};

const ArrivalLogUtil =
{
    noteConnection: ({user, socket}: SocketUserContext): void =>
    {
        // The page may have been refreshed by someone tired of waiting.
        ArrivalLogUtil.noteLeaving(user.id);

        const {issued, headers, auth} = socket.handshake;
        visits[user.id] = {
            about: {build: GIT_COMMIT, userType: user.userType, mobile: /Mobi|Android/i.test(headers["user-agent"] ?? "")},
            connectedAt: issued,
            waits: {pageMs: Number.isFinite(auth.pageMs) ? Math.round(auth.pageMs) : undefined},
        };
    },
    noteRoom: (userID: string, isSinglePlayerRoom: boolean): void =>
    {
        const visit = visits[userID];
        if (visit == undefined)
            return;
        endWait(visit, "leftMs");

        visit.inRoomSince = Date.now();
        if (visit.connectedAt != undefined)
            visit.waits.joinMs = visit.inRoomSince - visit.connectedAt;
        visit.connectedAt = undefined;
        if (isSinglePlayerRoom)
            endWait(visit);
    },
    noteStep: (userID: string): void =>
    {
        const visit = visits[userID];
        if (visit != undefined)
            endWait(visit, "stepMs");
    },
    noteLeaving: (userID: string): void =>
    {
        const visit = visits[userID];
        if (visit != undefined)
            endWait(visit, "leftMs");
        delete visits[userID];
    },
}

function endWait(visit: Visit, wait?: "stepMs" | "leftMs"): void
{
    if (visit.inRoomSince == undefined)
        return;
    LogUtil.log("Arrival", {...visit.about, ...visit.waits,
        ...(wait != undefined ? {[wait]: Date.now() - visit.inRoomSince} : {})}, "medium", "info");
    visit.waits = {};
    visit.inRoomSince = undefined;
}

export default ArrivalLogUtil;
