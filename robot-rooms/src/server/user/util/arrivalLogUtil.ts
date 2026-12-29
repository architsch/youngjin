import { TUTORIAL_STEPS } from "../../../shared/singlePlayer/types/tutorialStep";
import { TUTORIAL_SINGLE_PLAYER_MODE } from "../../../shared/system/sharedConstants";
import LogUtil from "../../../shared/system/util/logUtil";
import SocketUserContext from "../../sockets/types/socketUserContext";
import { GIT_COMMIT } from "../../system/serverConstants";

// How long the user of a browser waits to get into a room, logged for every room they come to (see serverMonitor.js):
// - pageMs: from opening the page to its connection, by the browser's word.
// - joinMs: from there to their place in the room. These two are told with a connection's first room alone.
// - stepMs: from there to their player's first step, which the browser takes once it shows the room. leftMs instead, if
//   they left without one, and neither in a single-player room, whose steps never reach the server.
// And how far they got in the tutorial, logged as they leave it or their connection ends (a page that connects again
// goes on with it, which makes another line of the same user):
// - end: "finished" at its last step, "skipped" before that, or "left" the game.
// - step, stepNumber: the last step they came to, by its name and its place, or none and 0 while it was still loading.
// - stayedMs: how long they were at that.
// - acted: whether they gave the page any input, which neither a script that opens it nor someone who only looks does.
// Either says of the page whether a script seems to have opened it (automated), some of which give input too.
type Visit = {
    about: {build: string, userType: number, mobile: boolean, automated: boolean},
    acted: boolean,
    // Until the first room.
    connectedAt?: number,
    // Still to be told.
    waits: {pageMs?: number, joinMs?: number},
    // While the player has yet to take its first step.
    inRoomSince?: number,
    // While they are in the tutorial: how many of its steps they have come to, and when they came to the last.
    tutorial?: {stepNumber: number, since: number},
};

// None for an AI agent, whose player waits for no loading.
const visits: {[userID: string]: Visit} = {};

const ArrivalLogUtil =
{
    noteConnection: ({user, socket, isMobile, isAutomated}: SocketUserContext): void =>
    {
        // The page may have been refreshed by someone tired of waiting.
        ArrivalLogUtil.noteLeaving(user.id);

        const {issued, auth} = socket.handshake;
        visits[user.id] = {
            about: {build: GIT_COMMIT, userType: user.userType, mobile: isMobile, automated: isAutomated},
            acted: false,
            connectedAt: issued,
            waits: {pageMs: Number.isFinite(auth.pageMs) ? Math.round(auth.pageMs) : undefined},
        };
    },
    noteRoom: (userID: string, singlePlayerMode: string = ""): void =>
    {
        const visit = visits[userID];
        if (visit == undefined)
            return;
        endWait(visit, "leftMs");
        endTutorial(userID, visit, false);

        visit.inRoomSince = Date.now();
        if (visit.connectedAt != undefined)
            visit.waits.joinMs = visit.inRoomSince - visit.connectedAt;
        visit.connectedAt = undefined;
        if (singlePlayerMode != "")
            endWait(visit);
        if (singlePlayerMode == TUTORIAL_SINGLE_PLAYER_MODE)
            visit.tutorial = {stepNumber: 0, since: Date.now()};
    },
    noteStep: (userID: string): void =>
    {
        const visit = visits[userID];
        if (visit != undefined)
            endWait(visit, "stepMs");
    },
    // Their page's word that they gave it input, told at their first (see UserInputReportUtil).
    noteInput: (userID: string): void =>
    {
        const visit = visits[userID];
        if (visit != undefined)
            visit.acted = true;
    },
    // The step of the tutorial their page says they have come to, by its place in TUTORIAL_STEPS.
    noteTutorialStep: (userID: string, step: number): void =>
    {
        const visit = visits[userID];
        if (visit?.tutorial != undefined && step < TUTORIAL_STEPS.length)
            visit.tutorial = {stepNumber: step + 1, since: Date.now()};
    },
    noteLeaving: (userID: string): void =>
    {
        const visit = visits[userID];
        if (visit != undefined)
        {
            endWait(visit, "leftMs");
            endTutorial(userID, visit, true);
        }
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

function endTutorial(userID: string, visit: Visit, leavesGame: boolean): void
{
    if (visit.tutorial == undefined)
        return;
    const {stepNumber, since} = visit.tutorial;
    const now = Date.now();
    LogUtil.log("Tutorial", {at: new Date(now).toISOString(), ...visit.about, userID,
        end: leavesGame ? "left" : (stepNumber == TUTORIAL_STEPS.length) ? "finished" : "skipped",
        step: TUTORIAL_STEPS[stepNumber - 1], stepNumber, stayedMs: now - since, acted: visit.acted}, "medium", "info");
    visit.tutorial = undefined;
}

export default ArrivalLogUtil;
