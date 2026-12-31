import StringUtil from "../../../shared/math/util/stringUtil";
import MessageLinkUtil from "../../../shared/object/util/messageLinkUtil";
import RoomValidationUtil from "../../../shared/room/util/roomValidationUtil";
import { HOUR_IN_MS } from "../../../shared/system/sharedConstants";
import User from "../../../shared/user/types/user";
import UserMonitorEntry from "../../../shared/user/types/userMonitorEntry";
import VisitedRoom from "../../../shared/user/types/visitedRoom";
import VisitorLogEntry from "../../../shared/user/types/visitorLogEntry";
import SaidLine from "../../agent/types/saidLine";
import VisitorRecord from "../types/visitorRecord";

// How long what someone did is kept, and they themselves after they have left the game.
export const VISITOR_KEPT_MS = HOUR_IN_MS;
// The most kept of one user, the newest: more than anyone does by hand in that time.
const MAX_ENTRIES = 1000;

const recordByUserID = new Map<string, VisitorRecord>();

// Everyone who is in the game or was of late, and what each did there: came and went, changed rooms and said what to
// whom. For admins alone (see UserMonitorServerUtil and UserDetailsForm), and only in memory, so a restart forgets it.
const VisitorLogUtil =
{
    noteJoined: (user: User): void =>
    {
        const at = Date.now();
        const record: VisitorRecord = {user, room: null, enteredAt: at, exitedAt: undefined,
            log: recordByUserID.get(user.id)?.log ?? []};
        recordByUserID.set(user.id, record);
        add(record, {at, kind: "joined"});
    },
    // Out of their room first, if they are still in one.
    noteExited: (userID: string): void =>
    {
        VisitorLogUtil.noteRoom(userID, null);
        const record = recordByUserID.get(userID);
        if (record == undefined)
            return;
        record.exitedAt = Date.now();
        add(record, {at: record.exitedAt, kind: "exited"});
    },
    // The room they are in from now on, null for none.
    noteRoom: (userID: string, to: VisitedRoom | null): void =>
    {
        const record = recordByUserID.get(userID);
        if (record == undefined || (record.room == null && to == null))
            return;
        const at = Date.now();
        add(record, {at, kind: "roomChange", from: record.room, to});
        record.room = to;
        if (to != null)
            record.enteredAt = at;
    },
    noteLine: (userID: string, line: SaidLine): void =>
    {
        const record = recordByUserID.get(userID);
        if (record != undefined)
            add(record, line);
    },
    // Those who have left the game of late, as the user monitor lists them.
    getAbsent: (now: number): UserMonitorEntry[] =>
    {
        return [...recordByUserID].filter(([, {exitedAt}]) => exitedAt != undefined && isKept(exitedAt, now))
            .map(([userID, {user, enteredAt}]) => ({userID, userName: user.userName,
                isAdmin: RoomValidationUtil.userIsAdmin(user), present: false, roomID: "", roomDesc: "", enteredAt}));
    },
    // What someone did of late, the latest first.
    getLog: (userID: string, now: number): VisitorLogEntry[] =>
    {
        return (recordByUserID.get(userID)?.log ?? []).filter(({at}) => isKept(at, now))
            .map(entry => ("kind" in entry) ? entry : describeLine(entry)).reverse();
    },
    forgetOld: (now: number): void =>
    {
        for (const [userID, record] of recordByUserID)
        {
            if (record.exitedAt != undefined && !isKept(record.exitedAt, now))
                recordByUserID.delete(userID);
            else
                record.log = record.log.filter(({at}) => isKept(at, now));
        }
    },
    clear: (): void =>
    {
        recordByUserID.clear();
    },
}

function add(record: VisitorRecord, entry: VisitorLogEntry | SaidLine): void
{
    record.log.push(entry);
    if (record.log.length > MAX_ENTRIES)
        record.log.shift();
}

function isKept(at: number, now: number): boolean
{
    return now - at < VISITOR_KEPT_MS;
}

// Said to whoever heard it, and to the player its speaker had in front of them.
function describeLine({at, text, heardBy, facedPlayerName}: SaidLine): VisitorLogEntry
{
    const words = MessageLinkUtil.withControlsInWords(text);
    return {at, kind: "chat", text: StringUtil.toOneLine(words, words.length), recipients: [
        ...heardBy.map(({name, isPet}) => ({name, kind: isPet ? "pet" as const : "NPC" as const})),
        ...(facedPlayerName.length == 0) ? [] : [{name: facedPlayerName, kind: "player" as const}]]};
}

export default VisitorLogUtil;
