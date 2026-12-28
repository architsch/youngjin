import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import ChatSceneEntry from "../../../shared/object/types/chatSceneEntry";
import ChatTask from "../../../shared/object/types/chatTask";
import { ChatTaskKind, ChatTaskKindEnumMap } from "../../../shared/object/types/chatTaskKind";
import { SpeakerActivityEnumMap } from "../../../shared/object/types/speakerActivity";
import PetIdentityUtil from "../../../shared/object/util/petIdentityUtil";
import PetOwnerUtil from "../../../shared/object/util/petOwnerUtil";
import SpeakerActivityUtil from "../../../shared/object/util/speakerActivityUtil";
import ServerRoomManager from "../../room/serverRoomManager";
import UserContext from "../../sockets/types/userContext";
import ServerUserManager from "../../user/serverUserManager";
import ActivityLog from "../types/activityLog";
import TaskLog from "../types/taskLog";
import ActivityLogWordsUtil from "./activityLogWordsUtil";
import ChatMemoryUtil from "./chatMemoryUtil";
import OwnHistoryUtil from "./ownHistoryUtil";
import RecentHistoryCookieUtil from "./recentHistoryCookieUtil";
import RecentHistoryUtil from "./recentHistoryUtil";

type EditLog = Extract<ActivityLog, {kind: "edit"}>;
type PetLog = Extract<ActivityLog, {kind: "pet"}>;
type HomeLog = Extract<ActivityLog, {kind: "home"}>;

// How often at most a user's page is told to keep a sum that an edit or a hit only added to (see keepInTime).
const COOKIE_INTERVAL_MS = 5000;

// Since when the time a user's page has been in edit mode is counted into no run of edits yet (see openEdit,
// endEditMode). None while it is in play mode, or away from the game.
const editingSince = new WeakMap<UserContext, number>();
// What a run of edits has counted already and counts no more: a side repainted (by its quad), and a thing it added,
// moved or changed (by what it did and the thing's id).
const countedOnce = new WeakMap<EditLog, Set<number | string>>();
const cookieKeptAt = new WeakMap<UserContext, number>();

// What each user did in the game of late besides talking, noted where it happens into the one list their talk is kept in
// (see RecentHistoryUtil), so that whoever answers them next is told it among their lines. One log a doing, but for
// edits and cannon balls' hits, which come many at a time: those that follow one another with nothing else of the
// user's noted between are one log, a sum. What a helper or a pet does at their asking is one log too, which says what
// came of it once that is known, and which the helper or the pet has among its own doings besides (see noteTask). Which
// doings are noted is the maker's to say (see .claude/rules/activity-logs.md).
const ActivityLogUtil =
{
    // What a user's page says they are busy with (see PlayerActivityUtil). Going into edit mode is nothing noted by
    // itself: the time spent there is counted into what is edited meanwhile, but for the time the page is turned away
    // from, or has another page open over the game.
    noteActivity: (ctx: UserContext, told: string, now: number = Date.now()): void =>
    {
        if (SpeakerActivityUtil.canonicalize(told) != SpeakerActivityEnumMap.Editing)
        {
            if (endEditMode(ctx, now))
                RecentHistoryCookieUtil.keep(ctx);
        }
        else if (!editingSince.has(ctx))
            editingSince.set(ctx, now);
    },
    // An edit of blocks that the room took: a block added or removed, or a side of one (its quad) repainted.
    noteBlockEdit: (ctx: UserContext, roomID: string, did: keyof EditLog["blocks"], quadIndex: number,
        now: number = Date.now()): void =>
    {
        const log = openEdit(ctx, roomID, now);
        if (did != "repainted" || countOnce(log, quadIndex))
            ++log.blocks[did];
        keepInTime(ctx, now);
    },
    // An edit of a thing put in the room that the room took, if its type is counted (see ACTIVITY_THING_WORDS). A thing
    // the same run of edits added is not also counted as moved or changed.
    noteObjectEdit: (ctx: UserContext, roomID: string, did: keyof EditLog["objects"][number],
        thing: {objectTypeIndex: number, objectId: string}, now: number = Date.now()): void =>
    {
        if (!ActivityLogWordsUtil.isCounted(thing.objectTypeIndex))
            return;
        const log = openEdit(ctx, roomID, now);
        const counts = log.objects[thing.objectTypeIndex] ??= {added: 0, removed: 0, moved: 0, changed: 0};
        const addedHere = countedOnce.get(log)?.has(`added ${thing.objectId}`) ?? false;
        if (did == "removed" || (!addedHere && countOnce(log, `${did} ${thing.objectId}`)))
            ++counts[did];
        keepInTime(ctx, now);
    },
    // Their own character given another look, and a shape unlocked for it: part of what they edited where they were.
    noteLookChange: (ctx: UserContext, roomID: string, now: number = Date.now()): void =>
    {
        openEdit(ctx, roomID, now).lookChanged = true;
        keepInTime(ctx, now);
    },
    noteShapeUnlock: (ctx: UserContext, roomID: string, now: number = Date.now()): void =>
    {
        ++openEdit(ctx, roomID, now).shapesUnlocked;
        keepInTime(ctx, now);
    },
    // The pet has it among what was done for it, too (see OwnHistoryUtil).
    notePet: (ctx: UserContext, did: PetLog["did"], pet: PetLog["pet"], now: number = Date.now()): void =>
    {
        const log: PetLog = {at: now, kind: "pet", did, pet};
        add(ctx, log);
        OwnHistoryUtil.file(log, {userID: ctx.user.id, name: ctx.user.userName});
    },
    // Whom a task has a helper or a pet of a room go to, as noted with it: a pet or a helper by the key of its memory,
    // a player by their user's id, or someone it is to tell something whom it knows by name alone. None for a thing or
    // a place. scene: what it was told is around it, where a helper has its name.
    getTaskTarget: (roomID: string, task: ChatTask, scene: ChatSceneEntry[]): TaskLog["to"] =>
    {
        const obj = ServerRoomManager.roomRuntimeMemories[roomID]?.room.objectById[task.targetId];
        if (obj == undefined)
            return (task.told == undefined) ? undefined : {key: "", name: task.told.name, kind: ""};
        if (PetOwnerUtil.isPet(obj))
        {
            return {key: ChatMemoryUtil.getKeyOfPet(roomID, obj), name: PetIdentityUtil.getObjectIdentity(obj).name,
                kind: "pet"};
        }
        const objectType = ObjectTypeConfigMap.getConfigByIndex(obj.objectTypeIndex).objectType;
        if (objectType == "Player")
            return {key: obj.sourceUserID, name: obj.sourceUserName, kind: "player"};
        const name = scene.find(entry => entry.objectId == obj.objectId)?.subject.name ?? task.told?.name ?? "";
        return (objectType == "Npc") ? {key: `${roomID}/${obj.objectId}`, name, kind: "guide"} : undefined;
    },
    // What an answer of its own has set a helper or a pet about at a user's asking (see ChatTask), once it is at it: part
    // of what the asker did, and of what the helper or the pet did itself (see OwnHistoryUtil). None for a kind that is
    // not noted (see ActivityLogWordsUtil.isTaskNoted). by: whoever does it, by the key of its memory.
    noteTask: (asker: TaskLog["asker"], by: TaskLog["by"], task: ChatTaskKind, to: TaskLog["to"],
        now: number = Date.now()): TaskLog | undefined =>
    {
        if (!ActivityLogWordsUtil.isTaskNoted(task))
            return undefined;
        const log: TaskLog = {at: now, kind: "task", task, asker, by, ...(to == undefined) ? {} : {to}};
        const ctx = ServerUserManager.getSocketUserContext(asker.userID);
        if (ctx != undefined)
            add(ctx, log);
        OwnHistoryUtil.file(log, asker);
        return log;
    },
    // Whether a task is one noted already, set anew: at the same user's asking, to tell the same one, whom it has not
    // told yet. It is one errand still, with one log.
    isSameErrand: (log: TaskLog | undefined, askerUserID: string, task: ChatTaskKind, to: TaskLog["to"]): log is TaskLog =>
    {
        return log != undefined && log.task == ChatTaskKindEnumMap.Tell && task == log.task
            && log.asker.userID == askerUserID && log.said == undefined && !log.failed
            && log.to?.key == to?.key && log.to?.name == to?.name;
    },
    // What came of something a helper or a pet was sent to tell someone (see ChatTaskKind), each noted once. It has
    // said its word to them, as it showed: whoever it told has that among what they did or heard from then on, too.
    noteTold: (log: TaskLog, said: string): void =>
    {
        if (log.task != ChatTaskKindEnumMap.Tell || log.said != undefined || log.failed)
            return;
        log.said = RecentHistoryUtil.toShown(said);
        const told = (log.to?.kind == "player") ? ServerUserManager.getSocketUserContext(log.to.key) : undefined;
        if (told != undefined && !told.recentHistory.includes(log))
            RecentHistoryUtil.keep(told, log);
        OwnHistoryUtil.file(log, log.asker);
        keepChanged(log);
    },
    // A helper or a pet it told has said its word back, as it showed.
    noteAnswer: (log: TaskLog, answer: string): void =>
    {
        if (log.said == undefined || log.answer != undefined)
            return;
        log.answer = RecentHistoryUtil.toShown(answer);
        keepChanged(log);
    },
    // It gave up, or was kept from it, before it had told them.
    noteNeverTold: (log: TaskLog): void =>
    {
        if (log.task != ChatTaskKindEnumMap.Tell || log.said != undefined || log.failed)
            return;
        log.failed = true;
        keepChanged(log);
    },
    noteHome: (ctx: UserContext, did: HomeLog["did"], now: number = Date.now()): void =>
    {
        add(ctx, {at: now, kind: "home", did});
    },
    noteHit: (ctx: UserContext, now: number = Date.now()): void =>
    {
        const latest = RecentHistoryUtil.getLatest(ctx, now);
        if (latest == undefined || RecentHistoryUtil.isLine(latest) || latest.kind != "hit")
        {
            add(ctx, {at: now, kind: "hit", count: 1});
            return;
        }
        ++latest.count;
        latest.at = now;
        keepInTime(ctx, now);
    },
    noteEntered: (ctx: UserContext, roomID: string, now: number = Date.now()): void =>
    {
        add(ctx, {at: now, kind: "enter", roomID});
    },
    // Their page is not told to keep it: one that goes on to another room is told as they come into that, and one that
    // goes nowhere is no longer there. Wherever they go next, they arrive in play mode.
    noteLeft: (ctx: UserContext, roomID: string, now: number = Date.now()): void =>
    {
        endEditMode(ctx, now);
        RecentHistoryUtil.keep(ctx, {at: now, kind: "leave", roomID});
    },
}

function add(ctx: UserContext, log: ActivityLog): void
{
    RecentHistoryUtil.keep(ctx, log);
    RecentHistoryCookieUtil.keep(ctx);
}

// The pages of the users who have a task among what they did or heard keep it as it now is: whoever asked, and a player
// it was told to.
function keepChanged(log: TaskLog): void
{
    for (const userID of new Set([log.asker.userID, ...(log.to?.kind == "player") ? [log.to.key] : []]))
    {
        const ctx = ServerUserManager.getSocketUserContext(userID);
        if (ctx != undefined && ctx.recentHistory.includes(log))
            RecentHistoryCookieUtil.keep(ctx);
    }
}

// The run of edits that an edit in a room adds to: the latest thing noted of the user, if that is one in this room, or a
// new one. With it goes the time they have spent editing since the edit before: in their page's edit mode, where it
// told of one, and since the run's last edit otherwise (an agent has no such mode). A new run takes none of the time
// before what it follows.
function openEdit(ctx: UserContext, roomID: string, now: number): EditLog
{
    const latest = RecentHistoryUtil.getLatest(ctx, now);
    const since = editingSince.get(ctx);
    if (since != undefined)
        editingSince.set(ctx, now);
    if (latest != undefined && !RecentHistoryUtil.isLine(latest) && latest.kind == "edit" && latest.roomID == roomID)
    {
        latest.spentMs += Math.max(0, now - (since ?? latest.at));
        latest.at = now;
        return latest;
    }
    const spentMs = Math.max(0, now - Math.max(since ?? now, latest?.at ?? 0));
    const log: EditLog = {at: now, kind: "edit", roomID, spentMs, blocks: {added: 0, removed: 0, repainted: 0},
        objects: {}, lookChanged: false, shapesUnlocked: 0};
    RecentHistoryUtil.keep(ctx, log);
    return log;
}

// The user's page is in edit mode no longer, if it was: the time it spent there since their last edit goes to the run
// of edits they were at, where nothing else of theirs was noted since. Whether a run took it.
function endEditMode(ctx: UserContext, now: number): boolean
{
    const since = editingSince.get(ctx);
    const latest = RecentHistoryUtil.getLatest(ctx, now);
    editingSince.delete(ctx);
    if (since == undefined || latest == undefined || RecentHistoryUtil.isLine(latest) || latest.kind != "edit")
        return false;
    latest.spentMs += Math.max(0, now - since);
    latest.at = now;
    return true;
}

// Whether a run of edits counts this for the first time.
function countOnce(log: EditLog, what: number | string): boolean
{
    const counted = countedOnce.get(log) ?? new Set();
    countedOnce.set(log, counted);
    if (counted.has(what))
        return false;
    counted.add(what);
    return true;
}

// Edits and hits come in bursts, and each only adds to a sum, so the user's page is told to keep that every few seconds
// at most (see RecentHistoryCookieUtil): its cookie is of use only to a page loaded anew.
function keepInTime(ctx: UserContext, now: number): void
{
    if (now - (cookieKeptAt.get(ctx) ?? 0) < COOKIE_INTERVAL_MS)
        return;
    cookieKeptAt.set(ctx, now);
    RecentHistoryCookieUtil.keep(ctx);
}

export default ActivityLogUtil;
