import SinglePlayerModeConfigMap from "../../../shared/singlePlayer/maps/singlePlayerModeConfigMap";
import { MINUTE_IN_MS } from "../../../shared/system/sharedConstants";
import OwnHistoryEntry from "../types/ownHistoryEntry";
import RecentHistoryEntry from "../types/recentHistoryEntry";
import RecentHistoryUtil, { RECENT_HISTORY_TOLD_MS } from "./recentHistoryUtil";

// The most kept of one helper or pet, the newest, and how often what is no longer told is let go of, whoever's it is.
const MAX_ENTRIES = 40;
const SWEEP_INTERVAL_MS = MINUTE_IN_MS;

// By the key of a helper's or a pet's memory (see ChatMemoryUtil).
const entriesByKey = new Map<string, OwnHistoryEntry[]>();
let sweptAt = 0;

// What each helper and each pet said and did of late, and what was done for it or brought to it, for it to know when
// anyone speaks to it next (see RecentHistoryUtil.describe): what it answered someone, what it did at someone's asking,
// what another helper or pet was sent to tell it, and what someone did for a pet. Each is the very entry that a user has
// among what they said and did, filed for whoever it is of besides (see getKeys), with who that user is. What people
// said to it is theirs alone, and never here. Kept in memory by its key, wherever a pet goes and whoever connects or
// leaves; what a user's page has kept of theirs is filed again as they connect (see adopt).
const OwnHistoryUtil =
{
    // Files an entry of what a user said and did for every helper and pet it is of, where it is not filed yet.
    file: (entry: RecentHistoryEntry, of: {userID: string, name: string}): void =>
    {
        for (const key of getKeys(entry))
        {
            const kept = OwnHistoryUtil.getRecent(key, entry.at);
            if (!kept.some(held => held.entry === entry))
                entriesByKey.set(key, [...kept, {entry, of}].slice(-MAX_ENTRIES));
        }
        sweep(entry.at);
    },
    // What is still told of a helper or a pet, in the order it was filed.
    getRecent: (key: string, now: number): OwnHistoryEntry[] =>
    {
        return (entriesByKey.get(key) ?? []).filter(({entry}) => now - entry.at <= RECENT_HISTORY_TOLD_MS);
    },
    // What a user's page has kept of what they said and did (see RecentHistoryCookieUtil), as they connect: an entry
    // that a helper or a pet holds too is that very one again, so that what comes of it is known to both and neither is
    // told it twice; one that none holds any more, as after the server has started again, is filed for them again.
    adopt: (entries: RecentHistoryEntry[], user: {userID: string, name: string}): RecentHistoryEntry[] =>
    {
        return entries.map(entry => {
            const held = getKeys(entry).map(key => entriesByKey.get(key)?.find(other => isSame(other.entry, entry))?.entry)
                .find(twin => twin != undefined) ?? entry;
            OwnHistoryUtil.file(held, (!RecentHistoryUtil.isLine(held) && held.kind == "task") ? held.asker : user);
            return held;
        });
    },
    // Forgets all of it (for tests).
    reset: (): void =>
    {
        entriesByKey.clear();
        sweptAt = 0;
    },
}

// The helpers and pets an entry is of, by their keys: whoever answered a user with a line, in a room the server plays (a
// single-player room's helpers go by one key in every user's own copy of it, so their talk stays with their user);
// whoever did something at a user's asking, and the helper or the pet it has told something; and the pet a user did
// something for, unless that was to sell it.
function getKeys(entry: RecentHistoryEntry): string[]
{
    if (RecentHistoryUtil.isLine(entry))
    {
        const {speaker} = entry;
        const answered = speaker != undefined && speaker.kind != "player" && entry.toUser === true
            && !(entry.roomID in SinglePlayerModeConfigMap);
        return answered ? [speaker.key] : [];
    }
    if (entry.kind == "task")
    {
        const {to} = entry;
        const told = entry.said != undefined && to != undefined && (to.kind == "guide" || to.kind == "pet");
        return [entry.by.key, ...told ? [to.key] : []];
    }
    return (entry.kind == "pet" && entry.did != "sold") ? [entry.pet.key] : [];
}

// Whether two entries are one thing said or done, as the server noted it and as a page kept it: none of what this goes
// by changes once it is noted.
function isSame(a: RecentHistoryEntry, b: RecentHistoryEntry): boolean
{
    if (a.at != b.at)
        return false;
    if (RecentHistoryUtil.isLine(a) || RecentHistoryUtil.isLine(b))
    {
        return RecentHistoryUtil.isLine(a) && RecentHistoryUtil.isLine(b) && a.text == b.text
            && a.speaker?.key == b.speaker?.key;
    }
    if (a.kind == "task" && b.kind == "task")
        return a.task == b.task && a.by.key == b.by.key && a.asker.userID == b.asker.userID;
    return a.kind == "pet" && b.kind == "pet" && a.did == b.did && a.pet.key == b.pet.key;
}

function sweep(now: number): void
{
    if (now - sweptAt < SWEEP_INTERVAL_MS)
        return;
    sweptAt = now;
    for (const [key, entries] of entriesByKey)
    {
        const recent = entries.filter(({entry}) => now - entry.at <= RECENT_HISTORY_TOLD_MS);
        if (recent.length == 0)
            entriesByKey.delete(key);
        else if (recent.length < entries.length)
            entriesByKey.set(key, recent);
    }
}

export default OwnHistoryUtil;
