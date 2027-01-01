import StringUtil from "../../../shared/math/util/stringUtil";
import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import PetBehaviorUtil from "../../../shared/object/util/petBehaviorUtil";
import PetOwnerUtil from "../../../shared/object/util/petOwnerUtil";
import { DAY_IN_MS, MINUTE_IN_MS } from "../../../shared/system/sharedConstants";
import DBChatMemoryUtil from "../../db/util/dbChatMemoryUtil";
import DBUserWriteQueueUtil from "../../db/util/dbUserWriteQueueUtil";
import ChatMemory from "../types/chatMemory";
import ChatMemoryEdit from "../types/chatMemoryEdit";
import ChatMemoryView from "../types/chatMemoryView";
import ChatTargetMemory from "../types/chatTargetMemory";
import ChatPrivacyUtil from "./chatPrivacyUtil";
import ChatVisitorUtil from "./chatVisitorUtil";

// The most lines kept of a user for every helper and pet, and by one helper or pet of its own; the most characters in a
// line; and how many helpers and pets keep lines of one user (see forgetExcess for which gives way to a new one).
export const CHAT_MEMORY_MAX_GENERAL_LINES = 20;
export const CHAT_MEMORY_MAX_TARGET_LINES = 10;
export const CHAT_MEMORY_MAX_LINE_LENGTH = 100;
export const CHAT_MEMORY_MAX_TARGETS = 16;
// The key of the lines every helper and pet shares, in a user's row; any other is a helper's or a pet's.
export const CHAT_MEMORY_GENERAL_KEY = "general";
// What a helper's or a pet's own text begins with: on how many days they have talked, the first and the last.
const RECORD = /^#(\d+) (\d+) (\d+)$/;
// Held in memory this long after it was last asked for.
const HELD_MS = 30 * MINUTE_IN_MS;
const NO_LINES = "(nothing yet)";

// By user id: what is remembered of each, and each one's row as it is being read.
const held = new Map<string, ChatMemory>();
const reading = new Map<string, Promise<ChatMemory | undefined>>();

// What helpers and pets remember of each user from one talk to the next, kept in the user's row (see
// DBChatMemoryUtil): who they are (see ChatVisitorUtil, which reads it anew each time, so it is never out of date),
// the lines every helper and pet shares, and the lines of the one that answers, with the days they have talked. Each
// reply is told all three, its lines numbered, and may ask for changes to the lines by those numbers (see
// ChatReplyUtil), which are made here and saved. A row that couldn't be read is told nothing of, and never written.
const ChatMemoryUtil =
{
    // What a reply to a user by the helper or pet of this key is told of them. toHelper: whether it is a helper's (see
    // ChatVisitorUtil.describe).
    open: async (userID: string, targetKey: string, now: number, toHelper: boolean): Promise<ChatMemoryView> =>
    {
        const who = ChatVisitorUtil.describe(userID, toHelper);
        const memory = await hold(userID, now);
        if (memory == undefined)
            return {userID, targetKey, text: who, loaded: false, generalRevision: 0, targetRevision: 0};
        const target = memory.targets.get(targetKey);
        const text = [
            ...(who.length > 0 ? [who, ""] : []),
            "What everyone here remembers of them (marked G):",
            ...numbered("G", memory.general),
            "",
            "What you remember of them yourself (marked Y):",
            describeMeetings(target, toDay(now)) + getAcquaintanceNote(userID, targetKey, memory),
            ...numbered("Y", target?.lines ?? []),
        ].join("\n");
        return {userID, targetKey, text, loaded: true, generalRevision: memory.generalRevision,
            targetRevision: target?.revision ?? 0};
    },
    // The changes a reply asks for, made and saved, and the talk counted among the days the two have talked. A change to
    // a numbered line is made only where the lines are still those the reply was shown; a new line always, in place of
    // the oldest once they are full.
    apply: (view: ChatMemoryView, edits: ChatMemoryEdit[], now: number): void =>
    {
        const memory = view.loaded ? held.get(view.userID) : undefined;
        if (memory == undefined)
            return;
        const today = toDay(now);
        const saved: {[key: string]: string | undefined} = {};

        // No line that all share names the user: a pet, which shares them, is never told who it answers by name.
        const name = ChatVisitorUtil.getName(view.userID);
        const general = change(memory.general,
            edits.filter(edit => edit.scope == "general" && !PetBehaviorUtil.mentions(edit.text, name)),
            memory.generalRevision == view.generalRevision, CHAT_MEMORY_MAX_GENERAL_LINES);
        if (general != undefined)
        {
            memory.general = general;
            ++memory.generalRevision;
            saved[CHAT_MEMORY_GENERAL_KEY] = general.join("\n");
        }

        // Nothing of one forgotten for good while its reply was on its way.
        if (!memory.gone.has(view.targetKey))
        {
            let target = memory.targets.get(view.targetKey);
            const met = target == undefined || target.lastDay != today;
            if (target == undefined)
            {
                target = {firstDay: today, lastDay: today, days: 0, lines: [], revision: 0};
                memory.targets.set(view.targetKey, target);
            }
            if (met)
            {
                ++target.days;
                target.lastDay = today;
            }
            const lines = change(target.lines, edits.filter(edit => edit.scope == "target"),
                target.revision == view.targetRevision, CHAT_MEMORY_MAX_TARGET_LINES);
            if (lines != undefined)
            {
                target.lines = lines;
                ++target.revision;
            }
            if (met || lines != undefined)
                saved[view.targetKey] = encodeTarget(target);
            for (const key of forgetExcess(view.userID, memory, view.targetKey))
                saved[key] = undefined;
        }

        if (Object.keys(saved).length > 0)
            void DBUserWriteQueueUtil.run(view.userID, () => DBChatMemoryUtil.save(view.userID, saved));
    },
    // Forgets for good what one helper or pet kept of a user, with whatever a reply of its still on its way would add.
    forget: async (userID: string, targetKey: string, now: number): Promise<void> =>
    {
        const memory = await hold(userID, now);
        if (memory == undefined)
            return;
        memory.gone.add(targetKey);
        if (memory.targets.delete(targetKey))
            void DBUserWriteQueueUtil.run(userID, () => DBChatMemoryUtil.save(userID, {[targetKey]: undefined}));
    },
    // A line a pet keeps of a user for something between the two that was no talk. Nothing is forgotten for it: where all
    // that may be kept already is, it isn't.
    noteForPet: async (userID: string, petKey: string, text: string, now: number): Promise<void> =>
    {
        const view = await ChatMemoryUtil.open(userID, petKey, now, false);
        const targets = held.get(userID)?.targets;
        const lines = targets?.get(petKey)?.lines;
        const full = (lines == undefined) ? targets?.size == CHAT_MEMORY_MAX_TARGETS
            : lines.length == CHAT_MEMORY_MAX_TARGET_LINES;
        if (!full)
            ChatMemoryUtil.apply(view, [{scope: "target", line: undefined, text}], now);
    },
    // The key of a user's pet, its own wherever its human takes it.
    getPetKey: (ownerUserID: string, petObjectId: string): string =>
    {
        return `pet/${ownerUserID}/${petObjectId}`;
    },
    // The key of a pet as it is in a room: its owner's pet, or, one the room keeps, that room's.
    getKeyOfPet: (roomID: string, pet: AddObjectSignal): string =>
    {
        const ownerUserID = PetOwnerUtil.getOwnerUserID(pet);
        return (ownerUserID.length > 0) ? ChatMemoryUtil.getPetKey(ownerUserID, pet.objectId) : `${roomID}/${pet.objectId}`;
    },
    // Forgets what is held in memory, though not what users' rows keep (for tests).
    reset: (): void =>
    {
        held.clear();
        reading.clear();
    },
}

// What is remembered of a user, read from their row unless it is held already; undefined if it couldn't be read.
async function hold(userID: string, now: number): Promise<ChatMemory | undefined>
{
    for (const [heldUserID, memory] of held)
    {
        if (now - memory.usedAt > HELD_MS)
            held.delete(heldUserID);
    }
    const memory = held.get(userID);
    if (memory != undefined)
    {
        memory.usedAt = now;
        return memory;
    }
    let read = reading.get(userID);
    if (read == undefined)
    {
        // After what is still being written of it.
        read = DBUserWriteQueueUtil.settle(userID).then(() => DBChatMemoryUtil.load(userID)).then(texts => {
            if (texts == undefined)
                return undefined;
            const loaded = decode(texts, now);
            held.set(userID, loaded);
            return loaded;
        }, () => undefined).finally(() => { reading.delete(userID); });
        reading.set(userID, read);
    }
    return await read;
}

function decode(texts: {[key: string]: string}, now: number): ChatMemory
{
    const today = toDay(now);
    const targets = new Map<string, ChatTargetMemory>();
    for (const [key, text] of Object.entries(texts))
    {
        if (key == CHAT_MEMORY_GENERAL_KEY)
            continue;
        const [first, ...rest] = text.split("\n");
        const record = RECORD.exec(first);
        const lines = toLines((record == undefined) ? text : rest.join("\n"), CHAT_MEMORY_MAX_TARGET_LINES);
        targets.set(key, (record == undefined) ? {firstDay: today, lastDay: today, days: 1, lines, revision: 0}
            : {days: Number(record[1]), firstDay: Number(record[2]), lastDay: Number(record[3]), lines, revision: 0});
    }
    return {general: toLines(texts[CHAT_MEMORY_GENERAL_KEY] ?? "", CHAT_MEMORY_MAX_GENERAL_LINES), generalRevision: 0,
        targets, gone: new Set(), usedAt: now};
}

function encodeTarget(target: ChatTargetMemory): string
{
    return [`#${target.days} ${target.firstDay} ${target.lastDay}`, ...target.lines].join("\n");
}

function toLines(text: string, most: number): string[]
{
    return text.split("\n").map(line => line.trim()).filter(line => line.length > 0).slice(0, most);
}

function toDay(now: number): number
{
    return Math.floor(now / DAY_IN_MS);
}

function numbered(mark: string, lines: string[]): string[]
{
    return (lines.length == 0) ? [NO_LINES] : lines.map((line, index) => `${mark}${index + 1} ${line}`);
}

// The days a helper or a pet has talked with someone, as it is told.
function describeMeetings(target: ChatTargetMemory | undefined, today: number): string
{
    if (target == undefined)
        return "You have never talked with them before today.";
    const ago = today - target.lastDay;
    if (ago <= 0)
    {
        return (target.days <= 1) ? "You first talked with them earlier today."
            : `You have talked with them on ${target.days} days, today among them.`;
    }
    return `You have talked with them on ${target.days} ${target.days == 1 ? "day" : "days"} before today, last `
        + `${ago == 1 ? "yesterday" : `${ago} days ago`}.`;
}

// Told after those days: what to answer someone who asks whether they are remembered. Whoever it has answered before is,
// were it only a moment ago. A pet knows its own human by itself, and a guest of whom nobody here has noted anything may
// have an account that is known well.
function getAcquaintanceNote(userID: string, targetKey: string, memory: ChatMemory): string
{
    if (memory.targets.has(targetKey))
    {
        return " So you know them: asked whether you remember them, say yes, and what you remember of them, if only when "
            + "you talked; asked what they like or who they are, answer with that too.";
    }
    if (targetKey.startsWith(ChatMemoryUtil.getPetKey(userID, "")))
        return "";
    if (memory.general.length > 0)
    {
        return " Asked whether you remember them, say that you have heard of them, with what everyone here remembers of "
            + "them.";
    }
    return ChatVisitorUtil.mayHaveAccount(userID) ? " As a guest, that is: asked whether you know them, say that you can't "
        + "tell who they are until they sign in." : "";
}

// Lines as the changes asked for leave them, or undefined if they leave them as they are. sameLines: whether the
// lines are still those the changes number. A line written anew under a number past the last is a new line.
function change(lines: string[], edits: ChatMemoryEdit[], sameLines: boolean, most: number): string[] | undefined
{
    const next: (string | undefined)[] = [...lines];
    const added: string[] = [];
    for (const edit of edits)
    {
        const text = (edit.text.length == 0) ? "" : clean(edit.text);
        if (text == undefined)
            continue;
        if (edit.line == undefined || (sameLines && edit.line > lines.length))
            added.push(text);
        else if (sameLines && edit.line >= 1)
            next[edit.line - 1] = (text.length == 0) ? undefined : text;
    }
    let kept = next.filter((line): line is string => line != undefined);
    for (const line of added)
    {
        if (line.length > 0 && !kept.some(other => other.toLowerCase() == line.toLowerCase()))
            kept.push(line);
    }
    // Once full, the newest take the place of the oldest.
    kept = kept.slice(Math.max(0, kept.length - most));
    return (kept.length == lines.length && kept.every((line, index) => line == lines[index])) ? undefined : kept;
}

// A line as it is kept: plain words on one line, no longer than a line may be; undefined for one that isn't kept at all,
// empty or holding what no line holds (see ChatPrivacyUtil).
function clean(text: string): string | undefined
{
    const plain = text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").replace(/^["'“”\s]+|["'“”\s]+$/g, "");
    if (plain.length == 0 || ChatPrivacyUtil.hasPrivateDetails(plain))
        return undefined;
    return StringUtil.truncateByCodePoints(plain, CHAT_MEMORY_MAX_LINE_LENGTH).trim();
}

// Where more helpers and pets keep lines of a user than may, those that give way, by their keys, which are forgotten:
// first the ones that noted nothing, then those they talked with longest ago, and the user's own pets last; never the one
// given.
function forgetExcess(userID: string, memory: ChatMemory, keptKey: string): string[]
{
    const ownPets = ChatMemoryUtil.getPetKey(userID, "");
    const rank = (key: string, target: ChatTargetMemory): number =>
        key.startsWith(ownPets) ? 2 : (target.lines.length > 0) ? 1 : 0;
    const forgotten = [...memory.targets].filter(([key]) => key != keptKey)
        .sort(([keyA, a], [keyB, b]) => rank(keyA, a) - rank(keyB, b) || a.lastDay - b.lastDay)
        .slice(0, Math.max(0, memory.targets.size - CHAT_MEMORY_MAX_TARGETS)).map(([key]) => key);
    for (const key of forgotten)
        memory.targets.delete(key);
    return forgotten;
}

export default ChatMemoryUtil;
