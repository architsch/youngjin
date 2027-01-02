import StringUtil from "../../../shared/math/util/stringUtil";
import MessageLinkUtil from "../../../shared/object/util/messageLinkUtil";
import RoomValidationUtil from "../../../shared/room/util/roomValidationUtil";
import { MAX_VISITORS_KEPT, VISITOR_KEPT_MS } from "../../../shared/system/sharedConstants";
import User from "../../../shared/user/types/user";
import UserMonitorEntry from "../../../shared/user/types/userMonitorEntry";
import VisitedRoom from "../../../shared/user/types/visitedRoom";
import VisitorLogEntry from "../../../shared/user/types/visitorLogEntry";
import SaidLine from "../../agent/types/saidLine";
import VisitorRecord from "../types/visitorRecord";

// The most kept of one user, the newest: hardly anyone does more by hand in that time.
const MAX_ENTRIES = 1000;

const recordByUserID = new Map<string, VisitorRecord>();

// Everyone who is in the game or was of late, and what each did there: came and went, changed rooms, said what to whom
// and was answered what by a helper or a pet. For admins alone (see UserMonitorServerUtil and UserDetailsForm), and only
// in memory, so a restart forgets it.
const VisitorLogUtil =
{
    noteJoined: (user: User): void =>
    {
        const at = Date.now();
        const before = recordByUserID.get(user.id);
        const record: VisitorRecord = {user, present: true, room: null, lastActivityAt: at, spentMs: before?.spentMs,
            log: before?.log ?? []};
        recordByUserID.set(user.id, record);
        add(record, {at, kind: "joined", room: null});
    },
    noteExited: (userID: string): void =>
    {
        const record = recordByUserID.get(userID);
        if (record == undefined)
            return;
        record.present = false;
        add(record, {at: Date.now(), kind: "exited"});
    },
    // The room they are in from now on. The first since they joined is told as part of that.
    noteRoom: (userID: string, room: VisitedRoom): void =>
    {
        const record = recordByUserID.get(userID);
        if (record == undefined)
            return;
        const latest: VisitorLogEntry | SaidLine | undefined = record.log[record.log.length - 1];
        if (record.room != null)
            add(record, {at: Date.now(), kind: "roomChange", from: record.room, to: room});
        else if (latest != undefined && "kind" in latest && latest.kind == "joined")
            latest.room = room;
        record.room = room;
    },
    noteLine: (userID: string, line: SaidLine): void =>
    {
        const record = recordByUserID.get(userID);
        if (record != undefined)
            add(record, line);
    },
    // Fixed words a helper or a pet answered someone with, for want of the model's. Noted here alone: whoever answers them
    // next is told only what the model said (see RecentHistoryUtil).
    noteStandIn: (userID: string, speaker: {name: string, isPet: boolean}, text: string): void =>
    {
        const record = recordByUserID.get(userID);
        // They may have left while the model was asked.
        if (record?.present)
            add(record, {at: Date.now(), kind: "standIn", text, speaker: {name: speaker.name, kind: speaker.isPet ? "pet" : "NPC"}});
    },
    // When someone last did something, and how long they had been in the game by then (see UserMonitorEntry).
    getTimes: (userID: string): {lastActivityAt: number, spentMs: number} =>
    {
        const record = recordByUserID.get(userID);
        return {lastActivityAt: record?.lastActivityAt ?? 0, spentMs: record?.spentMs ?? 0};
    },
    // Those who have left the game of late, as the user monitor lists them.
    getAbsent: (now: number): UserMonitorEntry[] =>
    {
        return [...recordByUserID].filter(([, {present, lastActivityAt}]) => !present && isKept(lastActivityAt, now))
            .map(([userID, {user}]) => ({userID, userName: user.userName, isAdmin: RoomValidationUtil.userIsAdmin(user),
                present: false, roomID: "", roomDesc: "", enteredAt: 0, ...VisitorLogUtil.getTimes(userID)}));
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
            if (!record.present && !isKept(record.lastActivityAt, now))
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
    // They have been in the game since lastActivityAt, which is now for someone joining it (see noteJoined).
    record.spentMs = (record.spentMs == undefined) ? 0 : record.spentMs + entry.at - record.lastActivityAt;
    record.lastActivityAt = entry.at;
    forgetExcess();
}

// Of more users than are kept, whoever did something the longest ago goes, and their log with them. Of someone still in
// the game, the log and the time spent there begin anew with their next doing.
function forgetExcess(): void
{
    const longestAgoFirst = [...recordByUserID].sort(([, a], [, b]) => a.lastActivityAt - b.lastActivityAt);
    for (const [userID, record] of longestAgoFirst.slice(0, -MAX_VISITORS_KEPT))
    {
        if (record.present)
        {
            record.log = [];
            record.spentMs = undefined;
        }
        else
            recordByUserID.delete(userID);
    }
}

function isKept(at: number, now: number): boolean
{
    return now - at < VISITOR_KEPT_MS;
}

// The user's own was said to whoever heard it, and to the player they had in front of them. Any other is an answer.
function describeLine({at, text: written, heardBy, facedPlayerName, speaker}: SaidLine): VisitorLogEntry
{
    const words = MessageLinkUtil.withControlsInWords(written);
    const text = StringUtil.toOneLine(words, words.length);
    if (speaker != undefined)
        return {at, kind: "reply", text, speaker: {name: speaker.name, kind: (speaker.kind == "pet") ? "pet" : "NPC"}};
    return {at, kind: "chat", text, recipients: [
        ...heardBy.map(({name, isPet}) => ({name, kind: isPet ? "pet" as const : "NPC" as const})),
        ...(facedPlayerName.length == 0) ? [] : [{name: facedPlayerName, kind: "player" as const}]]};
}

export default VisitorLogUtil;
