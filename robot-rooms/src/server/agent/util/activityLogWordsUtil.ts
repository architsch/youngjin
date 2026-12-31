import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import { ChatTaskKind, ChatTaskKindEnumMap } from "../../../shared/object/types/chatTaskKind";
import { HOUR_IN_MS, MINUTE_IN_MS } from "../../../shared/system/sharedConstants";
import ActivityLog from "../types/activityLog";
import TaskLog from "../types/taskLog";
import ChatPrivacyUtil from "./chatPrivacyUtil";

type EditLog = Extract<ActivityLog, {kind: "edit"}>;
type PetLog = Extract<ActivityLog, {kind: "pet"}>;
type CountWords = [one: string, several: string];
// Who answers, by the key of its memory, where, and whom, by their user's id ("" for someone no longer connected).
type Told = {listenerKey: string, roomID: string, userID: string};

// What things of each type are called in a count of what someone added to a room, removed, moved or changed: one of
// them, and several. null for a type that isn't counted: what the server makes or people bring along, and the zones
// helpers and pets are never told of. Every type has its entry (a test checks).
export const ACTIVITY_THING_WORDS: {[objectType: string]: CountWords | null} = {
    Voxel: null,
    Player: null,
    Canvas: ["a painting", "paintings"],
    Door: ["a door", "doors"],
    Lamp: ["a lamp", "lamps"],
    Label: ["a sign", "signs"],
    Prop: ["an object", "objects"],
    Npc: ["a guide", "guides"],
    Volume: null,
    Fan: ["a fan", "fans"],
    Mirror: ["a mirror", "mirrors"],
    DollarBill: null,
    Cannon: ["a cannon", "cannons"],
    CannonBall: null,
    Pet: null,
    ServerPet: null,
    PetScrap: null,
    ZoneRent: ["a home sign", "home signs"],
};
const BLOCK_WORDS: CountWords = ["a block", "blocks"];
const SIDE_WORDS: CountWords = ["a side of a block", "sides of blocks"];
const SHAPE_WORDS: CountWords = ["a new shape for their character", "new shapes for their character"];
const HOME_WORDS = {rented: "rented a home", extended: "extended the rent of their home",
    ended: "ended the rent of their home"};
const K = ChatTaskKindEnumMap;
// What a helper or a pet did at someone's asking, by the kind of task: {whom} is whoever asked, and {to} whom it went
// to. A kind without words is not noted: what is over in a moment, and giving something up.
const TASK_WORDS: {[kind: ChatTaskKind]: string} = {
    [K.Go]: "went off somewhere in the room",
    [K.Lead]: "set off to show {whom} the way somewhere",
    [K.Join]: "went to keep {to} company",
    [K.Tell]: "set off to tell {to} something",
    [K.Follow]: "began to go along with {whom}",
    [K.Avoid]: "began to keep away from {whom}",
    [K.Hug]: "went to hug {to}",
    [K.Attack]: "went to attack {to}",
};
const SOMEONE_KINDS = {guide: "a guide", pet: "a pet", player: "another player"};
// As the room around it tells a person apart from whoever it answers (see ChatSceneWordsUtil).
const NOT_THE_SPEAKER = "not the one speaking to you";

// The words whoever answers a user is told what they did in (see RecentHistoryUtil.describe): "they", as their talk is
// told, a sum and never a list, and nothing of where but this room or another.
const ActivityLogWordsUtil =
{
    // Whether things of a type are counted among someone's edits.
    isCounted: (objectTypeIndex: number): boolean =>
    {
        return getThingWords(objectTypeIndex) != undefined;
    },
    // Whether what a helper or a pet does at someone's asking is noted, by the kind of task.
    isTaskNoted: (task: ChatTaskKind): boolean =>
    {
        return TASK_WORDS[task] != undefined;
    },
    // Someone besides whoever answers and whoever is answered, as told to the first: by name, where they have one, and
    // by what they are.
    nameSomeone: (name: string, kind: keyof typeof SOMEONE_KINDS): string =>
    {
        return (name.length > 0) ? `${name} (${SOMEONE_KINDS[kind]})` : SOMEONE_KINDS[kind];
    },
    // The player whom something in a helper's or a pet's own list was with (see OwnHistoryUtil), told apart from
    // whoever it now answers on every line: told by name alone, it took that player's asking for theirs.
    nameOtherPlayer: (name: string): string =>
    {
        return (name.length > 0) ? `${name} (${SOMEONE_KINDS.player}, ${NOT_THE_SPEAKER})`
            : `${SOMEONE_KINDS.player} (${NOT_THE_SPEAKER})`;
    },
    quote: (text: string): string =>
    {
        return `"${text.replace(/["“”]/g, "'")}"`;
    },
    // What they did: "" for what whoever answers is not told, the rooms they came into and left but for its own.
    // other: by name, the user whose doing it is, where it is told to whoever answers someone else (see OwnHistoryUtil).
    describe: (log: ActivityLog, told: Told, other?: string): string =>
    {
        switch (log.kind)
        {
            case "edit": return describeEdit(log, log.roomID == told.roomID);
            case "pet": return describePetLog(log, told.listenerKey, other);
            case "home": return `they ${HOME_WORDS[log.did]}`;
            case "hit": return (log.count > 1) ? `${log.count} cannon balls hit them` : "a cannon ball hit them";
            case "enter": return (log.roomID == told.roomID) ? "they came into this room" : "";
            case "leave": return (log.roomID == told.roomID) ? "they left this room" : "";
            case "task": return describeTask(log, told, other != undefined);
        }
    },
}

// "" for a run that took nothing.
function describeEdit(log: EditLog, here: boolean): string
{
    const things = (did: "added" | "removed" | "moved" | "changed"): string[] =>
        Object.entries(log.objects).map(([objectTypeIndex, counts]) => count(counts[did], getThingWords(Number(objectTypeIndex))));
    const done = [
        describeDone("added", [count(log.blocks.added, BLOCK_WORDS), ...things("added")]),
        describeDone("removed", [count(log.blocks.removed, BLOCK_WORDS), ...things("removed")]),
        describeDone("repainted", [count(log.blocks.repainted, SIDE_WORDS)]),
        describeDone("moved", things("moved")),
        describeDone("changed", [...things("changed"), log.lookChanged ? "their own look" : ""]),
        describeDone("unlocked", [count(log.shapesUnlocked, SHAPE_WORDS)]),
    ].filter(words => words.length > 0);
    if (done.length == 0)
        return "";
    return `they edited in ${here ? "this room" : "another room"} for ${describeSpent(log.spentMs)}: ${done.join("; ")}`;
}

function describeDone(did: string, counted: string[]): string
{
    const told = counted.filter(words => words.length > 0);
    const last = told.pop();
    if (last == undefined)
        return "";
    return `${did} ${(told.length > 0) ? `${told.join(", ")} and ${last}` : last}`;
}

// How long a run of edits took, to the minute.
function describeSpent(spentMs: number): string
{
    const minutes = Math.round(spentMs / MINUTE_IN_MS);
    const hours = Math.round(spentMs / HOUR_IN_MS);
    if (minutes * MINUTE_IN_MS < HOUR_IN_MS)
        return (minutes < 1) ? "a moment" : (minutes == 1) ? "a minute" : `${minutes} minutes`;
    return (hours <= 1) ? "an hour" : `${hours} hours`;
}

// other: who did it, where that is not whoever is answered: told to the pet itself alone (see OwnHistoryUtil).
function describePetLog({did, pet}: PetLog, listenerKey: string, other?: string): string
{
    const isListener = pet.key == listenerKey;
    const isNamed = pet.name.length > 0;
    const who = (other == undefined) ? "they" : ActivityLogWordsUtil.nameOtherPlayer(other);
    switch (did)
    {
        case "got": return (other != undefined) ? `${who} became your owner`
            : isListener ? "they got you as their new pet" : `they got a new pet${isNamed ? `, ${pet.name}` : ""}`;
        case "died": return isListener ? "you died" : isNamed ? `their pet ${pet.name} died` : "a pet of theirs died";
        default: return `${who} ${did} ${describePet(pet, listenerKey)}`;
    }
}

// What a helper or a pet did at someone's asking, beginning with who asked, as the one whose doing it is: whoever is
// answered ("they"), or someone else, by name. Of something it was sent to tell someone: that it set off and is not
// there yet, until something has come of it, then the words it said and what was said back, or that it never got to.
// apart: whether it is told in the answerer's own list, which whoever it answers had no part in (see
// ActivityLogWordsUtil.nameOtherPlayer).
function describeTask(log: TaskLog, told: Told, apart: boolean): string
{
    const theirs = log.asker.userID == told.userID;
    const asker = theirs ? "they" : apart ? ActivityLogWordsUtil.nameOtherPlayer(log.asker.name)
        : ActivityLogWordsUtil.nameSomeone(log.asker.name, "player");
    const whom = theirs ? "them" : (log.asker.name.length > 0) ? log.asker.name : "that player";
    const doer = (log.by.key == told.listenerKey) ? "you"
        : ActivityLogWordsUtil.nameSomeone(log.by.name, log.by.isPet ? "pet" : "guide");
    const to = (log.to == undefined) ? whom : describeTaskTarget(log.to, told);
    const begun = `${asker} asked, and ${doer} ${(TASK_WORDS[log.task] ?? "").replace("{whom}", whom).replace("{to}", to)}`;
    if (log.said == undefined && log.task == ChatTaskKindEnumMap.Tell)
        return log.failed ? `${begun}, but never got to` : `${begun}, and ${(doer == "you") ? "are" : "is"} not there yet`;
    if (log.said == undefined)
        return begun;
    // (Whoever had no part in it is told nothing private of it.)
    const words = `${log.said} ${log.answer ?? ""}`;
    if (apart && (ChatPrivacyUtil.hasPrivateDetails(words) || ChatPrivacyUtil.asksToKeep(words)))
        return `${asker} asked, and ${doer} told ${to} something private`;
    const {quote} = ActivityLogWordsUtil;
    const answerer = (to == "you") ? "you" : (log.to != undefined && log.to.name.length > 0) ? log.to.name : "that one";
    return `${asker} asked, and ${doer} told ${to}: ${quote(log.said)}`
        + ((log.answer == undefined) ? "" : `; ${answerer} answered: ${quote(log.answer)}`);
}

function describeTaskTarget(to: NonNullable<TaskLog["to"]>, told: Told): string
{
    if (to.kind == "player")
        return (to.key == told.userID) ? "them" : ActivityLogWordsUtil.nameSomeone(to.name, "player");
    if (to.kind == "")
        return (to.name.length > 0) ? to.name : "someone";
    return (to.key == told.listenerKey) ? "you" : ActivityLogWordsUtil.nameSomeone(to.name, to.kind);
}

function describePet(pet: {key: string, name: string, own: boolean}, listenerKey: string): string
{
    if (pet.key == listenerKey)
        return "you";
    const kind = pet.own ? "their own pet" : "a pet";
    return (pet.name.length > 0) ? `${pet.name} (${kind})` : kind;
}

function count(howMany: number, words: CountWords | undefined): string
{
    return (words == undefined || howMany <= 0) ? "" : (howMany == 1) ? words[0] : `${howMany} ${words[1]}`;
}

// None for a type that isn't counted, or that this server doesn't know.
function getThingWords(objectTypeIndex: number): CountWords | undefined
{
    return Object.entries(ACTIVITY_THING_WORDS).find(([objectType, words]) => words != null
        && ObjectTypeConfigMap.hasType(objectType)
        && ObjectTypeConfigMap.getIndexByType(objectType) == objectTypeIndex)?.[1] ?? undefined;
}

export default ActivityLogWordsUtil;
