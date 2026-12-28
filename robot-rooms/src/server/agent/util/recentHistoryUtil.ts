import StringUtil from "../../../shared/math/util/stringUtil";
import MessageLinkUtil from "../../../shared/object/util/messageLinkUtil";
import { MINUTE_IN_MS, NPC_MESSAGE_MAX_LENGTH, OBJECT_MESSAGE_MAX_LENGTH } from "../../../shared/system/sharedConstants";
import UserContext from "../../sockets/types/userContext";
import OwnHistoryEntry from "../types/ownHistoryEntry";
import RecentHistoryEntry from "../types/recentHistoryEntry";
import SaidLine from "../types/saidLine";
import ActivityLogWordsUtil from "./activityLogWordsUtil";
import OwnHistoryUtil from "./ownHistoryUtil";

// How long a line or a doing is told of, and the most of them told of, the newest: more than a talk runs to in that time.
export const RECENT_HISTORY_TOLD_MS = 5 * MINUTE_IN_MS;
const MAX_ENTRIES = 60;
const MAX_LINE_LENGTH = MessageLinkUtil.getMaxLength(OBJECT_MESSAGE_MAX_LENGTH);
// The longest a line shows, whoever says it.
const MAX_SHOWN_LENGTH = Math.max(OBJECT_MESSAGE_MAX_LENGTH, NPC_MESSAGE_MAX_LENGTH);
const JUST_NOW_MS = 0.5 * MINUTE_IN_MS;
const HEADER = "Their last few minutes, line by line, the latest last: their talk, what they did in the game, and what "
    + "was done at their asking:";
export const RECENT_HISTORY_OWN_HEADER = "Your own last few minutes with others, line by line, the latest last:";
// Told as their list where it has nothing and its own list follows, and after its own list, nearest to what is asked: a
// helper asked "what did I ask you to do?" by someone who had asked nothing takes what another player asked of it for
// theirs.
const NOTHING_OF_THEIRS = "- (nothing before what they now say to you)";
const OWN_FOOTER = "(All of that was with others. The one speaking to you now took no part in it, and none of it was at "
    + "their asking.)";

// What each user said and did of late, in one list in the order it happened, for whoever answers them next to know what
// they have been up to. Their talk: what they said, to whichever helper or pet, to another player or to nobody; what a
// helper or a pet answered them; and what a player they were talking with said. And among it what they did in the game,
// and what a helper or a pet did at their asking (see ActivityLogUtil). Kept with their connection, and by their browser
// for the one after it (see RecentHistoryCookieUtil). Whoever answers them is told what it said and did itself in that
// time with others as well (see OwnHistoryUtil), in a list of its own after theirs: told in one list, it took what
// another had asked of it for theirs.
const RecentHistoryUtil =
{
    noteLine: (ctx: UserContext, text: string, roomID: string, facedPlayerName: string, now: number): SaidLine =>
    {
        const line: SaidLine = {text: StringUtil.truncateByCodePoints(text, MAX_LINE_LENGTH), at: now, roomID, heardBy: [],
            facedPlayerName};
        RecentHistoryUtil.keep(ctx, line);
        return line;
    },
    // What a helper or a pet answered a user, as it showed.
    noteAnswer: (ctx: UserContext, speaker: {key: string, name: string, isPet: boolean}, text: string, roomID: string,
        now: number): SaidLine =>
    {
        const line: SaidLine = {text: RecentHistoryUtil.toShown(text), at: now, roomID, heardBy: [], facedPlayerName: "",
            speaker: {key: speaker.key, name: speaker.name, kind: speaker.isPet ? "pet" : "guide"}, toUser: true};
        RecentHistoryUtil.keep(ctx, line);
        return line;
    },
    // A line another player said, as that player's own talk keeps it, in the talk of a user they said it in front of:
    // to that user, if they faced them, or faced nobody and no helper or pet heard it.
    noteHeard: (ctx: UserContext, playerName: string, line: SaidLine, facedUser: boolean): void =>
    {
        const toUser = facedUser || (line.facedPlayerName.length == 0 && line.heardBy.length == 0);
        RecentHistoryUtil.keep(ctx, {...line, heardBy: [...line.heardBy], facedPlayerName: facedUser ? "" : line.facedPlayerName,
            speaker: {key: "", name: playerName, kind: "player"}, toUser});
    },
    // Adds what is now the latest of it, and lets go of what is no longer told.
    keep: (ctx: UserContext, entry: RecentHistoryEntry): void =>
    {
        ctx.recentHistory = [...getRecent(ctx, entry.at), entry].slice(-MAX_ENTRIES);
    },
    // The latest of it that is still told, if any.
    getLatest: (ctx: UserContext, now: number): RecentHistoryEntry | undefined =>
    {
        const recent = getRecent(ctx, now);
        return recent[recent.length - 1];
    },
    isLine: (entry: RecentHistoryEntry): entry is SaidLine =>
    {
        return !("kind" in entry);
    },
    // Those of a user's lines that a browser asks an answer to, which come all in one (see HelperAgentUtil.answerAlone).
    findAsked: (ctx: UserContext, text: string): SaidLine[] =>
    {
        const asked: SaidLine[] = [];
        let rest = text.trim();
        for (const line of ctx.recentHistory.filter(RecentHistoryUtil.isLine).reverse())
        {
            if (line.speaker != undefined || rest.length == 0 || !rest.endsWith(line.text))
                continue;
            asked.push(line);
            rest = rest.slice(0, rest.length - line.text.length).trimEnd();
        }
        return asked;
    },
    // What whoever answers a user is told of their talk, line by line, with what they did meanwhile, but for the lines it
    // now answers; and after it, apart, what it said and did itself in that time with others (see OwnHistoryUtil). Each
    // thing once, each list in the order it happened: "" for nothing. listenerKey: the key of its memory. roomID: where
    // it is.
    describe: (ctx: UserContext | undefined, listenerKey: string, roomID: string, answered: SaidLine[], now: number): string =>
    {
        const user = {userID: ctx?.user.id ?? "", name: ctx?.user.userName ?? ""};
        const theirs = (ctx == undefined) ? [] : getRecent(ctx, now);
        const own = OwnHistoryUtil.getRecent(listenerKey, now).filter(({entry}) => !theirs.includes(entry));
        const list = (entries: OwnHistoryEntry[], header: string, footer: string[]): string[] =>
        {
            const told = entries.filter(({entry}) => !RecentHistoryUtil.isLine(entry) || !answered.includes(entry))
                .sort((a, b) => a.entry.at - b.entry.at)
                .map(({entry, of}) => describeEntry(entry, {listenerKey, roomID, userID: user.userID}, of, now))
                .filter(words => words.length > 0);
            return (told.length == 0) ? [] : [[header, ...told, ...footer].join("\n")];
        };
        const withThem = list([...theirs.map(entry => ({entry, of: user})), ...own.filter(held => isWith(held, user.userID))],
            HEADER, []);
        const withOthers = list(own.filter(held => !isWith(held, user.userID)), RECENT_HISTORY_OWN_HEADER, [OWN_FOOTER]);
        const nothing = (withThem.length == 0 && withOthers.length > 0) ? [`${HEADER}\n${NOTHING_OF_THEIRS}`] : [];
        return [...nothing, ...withThem, ...withOthers].join("\n\n");
    },
    // What the mark on the lines now answered ends in, where they were said facing another player (see CHAT_PROTOCOL): ""
    // for nobody.
    describeFaced: (answered: SaidLine[]): string =>
    {
        const names = new Set(answered.map(line => line.facedPlayerName).filter(name => name.length > 0));
        return (names.size > 0) ? `, facing ${[...names].join(" and ")}` : "";
    },
    // A line as it showed, on one line.
    toShown: (text: string): string =>
    {
        return StringUtil.toOneLine(MessageLinkUtil.getVisibleText(MessageLinkUtil.parse(text)), MAX_SHOWN_LENGTH);
    },
}

function getRecent(ctx: UserContext, now: number): RecentHistoryEntry[]
{
    return ctx.recentHistory.filter(entry => now - entry.at <= RECENT_HISTORY_TOLD_MS);
}

// Whether something a helper or a pet has among its own was with a user: theirs, or something it was sent to tell them.
function isWith({entry, of}: OwnHistoryEntry, userID: string): boolean
{
    return of.userID == userID
        || (!RecentHistoryUtil.isLine(entry) && entry.kind == "task" && entry.to?.kind == "player" && entry.to.key == userID);
}

// "" for a doing whoever answers is not told (see ActivityLogWordsUtil). A run of edits is told by how long it took,
// which its own words say, and by its place among the rest, not by when. told: who answers, by the key of its memory,
// where, and whom, by their user's id. of: the user whose talk or doing the entry is, who is "they" only if answered now.
function describeEntry(entry: RecentHistoryEntry, told: {listenerKey: string, roomID: string, userID: string},
    of: {userID: string, name: string}, now: number): string
{
    const time = describeTime(now - entry.at);
    const theirs = of.userID == told.userID;
    if (!RecentHistoryUtil.isLine(entry))
    {
        const did = ActivityLogWordsUtil.describe(entry, told, theirs ? undefined : of.name);
        return (did.length == 0) ? "" : (entry.kind == "edit") ? `- ${did}` : `- ${time}, ${did}`;
    }
    const elsewhere = (entry.roomID == told.roomID) ? "" : `, before ${theirs ? "they" : "you"} came here`;
    const user = theirs ? "them" : ActivityLogWordsUtil.nameOtherPlayer(of.name);
    return `- ${time}${elsewhere}, ${describeSpeaker(entry, told.listenerKey)} said to `
        + `${describeListeners(entry, told.listenerKey, user)}: "${RecentHistoryUtil.toShown(entry.text).replace(/["“”]/g, "'")}"`;
}

function describeTime(ago: number): string
{
    const minutes = Math.round(ago / MINUTE_IN_MS);
    return (ago < JUST_NOW_MS) ? "just now" : (minutes <= 1) ? "a minute ago" : `${minutes} minutes ago`;
}

function describeSpeaker({speaker}: SaidLine, listenerKey: string): string
{
    if (speaker == undefined)
        return "they";
    return (speaker.kind != "player" && speaker.key == listenerKey) ? "you"
        : ActivityLogWordsUtil.nameSomeone(speaker.name, speaker.kind);
}

// user: the user whose talk the line is part of, as whoever answers is told of them.
function describeListeners({heardBy, facedPlayerName, toUser}: SaidLine, listenerKey: string, user: string): string
{
    const others = heardBy.filter(({key}) => key != listenerKey).map(({name, isPet}) =>
        ActivityLogWordsUtil.nameSomeone(name, isPet ? "pet" : "guide"));
    const listeners = [...toUser ? [user] : [], ...(others.length < heardBy.length) ? ["you"] : [],
        ...(facedPlayerName.length > 0) ? [ActivityLogWordsUtil.nameSomeone(facedPlayerName, "player")] : [], ...others];
    return (listeners.length > 0) ? listeners.join(" and ") : "nobody in particular";
}

export default RecentHistoryUtil;
