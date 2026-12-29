import LogUtil from "../../../shared/system/util/logUtil";
import { FTUEElementCodeEnumMap } from "../../../shared/user/types/ftueElementCode";
import User from "../../../shared/user/types/user";
import FTUEElementUtil from "../../../shared/user/util/ftueElementUtil";
import SocketUserContext from "../../sockets/types/socketUserContext";
import { GIT_COMMIT, NEWCOMER_VISIT_GAP_MS } from "../../system/serverConstants";
import { NewcomerStart } from "../types/newcomerStart";

// What came of each newcomer in the A/B test (see NewcomerSplitUtil), logged whenever they leave: the whole visit so far,
// so of several lines with the same arrivedAt the last tells all (see serverMonitor.js):
// - start: where they were started.
// - automated: whether a script seems to have opened the page.
// - inputMs: from their arrival to the last input their page told of, which it tells of at most now and then (see
//   UserInputReportUtil); none if they never gave any. How long they stayed is not told: a dropped connection keeps its
//   place in a hub for a while and in the tutorial not at all, so that would not be the same thing for both.
// - roomMs: from their arrival to their first multiplayer room, if they got to one.
// - did: what they have done of what the game teaches (see FTUEElementCodeEnumMap).
type NewcomerVisit = {
    about: {build: string, mobile: boolean, automated: boolean, start: NewcomerStart},
    arrivedAt: number,
    inputAt?: number,
    roomAt?: number,
    // Unless they are in the game.
    leftAt?: number,
};

const visits: {[userID: string]: NewcomerVisit} = {};

const NewcomerLogUtil =
{
    // A connection about to be taken to its first room. start: undefined for whoever is no newcomer, or no longer one, as
    // someone who started in a hub and connects again, whose visit goes on all the same.
    noteConnection: (ctx: SocketUserContext, start: NewcomerStart | undefined): void =>
    {
        const now = Date.now();
        for (const [userID, {leftAt}] of Object.entries(visits))
        {
            if (leftAt != undefined && now - leftAt > NEWCOMER_VISIT_GAP_MS)
                delete visits[userID];
        }
        const visit = visits[ctx.user.id];
        if (visit != undefined)
            visit.leftAt = undefined;
        else if (start != undefined)
        {
            visits[ctx.user.id] = {arrivedAt: now,
                about: {build: GIT_COMMIT, mobile: ctx.isMobile, automated: ctx.isAutomated, start}};
        }
    },
    noteInput: (userID: string): void =>
    {
        const visit = visits[userID];
        if (visit != undefined)
            visit.inputAt = Date.now();
    },
    // They have come to a multiplayer room.
    noteRoom: (userID: string): void =>
    {
        const visit = visits[userID];
        if (visit != undefined)
            visit.roomAt ??= Date.now();
    },
    noteLeaving: (user: User): void =>
    {
        const visit = visits[user.id];
        if (visit == undefined)
            return;
        const {about, arrivedAt, inputAt, roomAt} = visit;
        visit.leftAt = Date.now();
        LogUtil.log("Newcomer", {at: new Date(visit.leftAt).toISOString(), arrivedAt: new Date(arrivedAt).toISOString(),
            ...about, userID: user.id, inputMs: (inputAt != undefined) ? inputAt - arrivedAt : undefined,
            roomMs: (roomAt != undefined) ? roomAt - arrivedAt : undefined,
            did: Object.keys(FTUEElementCodeEnumMap).filter(name =>
                FTUEElementUtil.has(user.ftue, FTUEElementCodeEnumMap[name]))}, "medium", "info");
    },
}

export default NewcomerLogUtil;
