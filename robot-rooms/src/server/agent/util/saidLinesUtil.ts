import StringUtil from "../../../shared/math/util/stringUtil";
import MessageLinkUtil from "../../../shared/object/util/messageLinkUtil";
import { MINUTE_IN_MS, NPC_MESSAGE_MAX_LENGTH, OBJECT_MESSAGE_MAX_LENGTH } from "../../../shared/system/sharedConstants";
import UserContext from "../../sockets/types/userContext";
import SaidLine from "../types/saidLine";

// How long a line is told of, and the most lines told of, the newest: more than a talk runs to in that time.
export const SAID_LINES_TOLD_MS = 5 * MINUTE_IN_MS;
const MAX_SAID_LINES = 60;
const MAX_LINE_LENGTH = MessageLinkUtil.getMaxLength(OBJECT_MESSAGE_MAX_LENGTH);
// The longest a line shows, whoever says it.
const MAX_SHOWN_LENGTH = Math.max(OBJECT_MESSAGE_MAX_LENGTH, NPC_MESSAGE_MAX_LENGTH);
const JUST_NOW_MS = 0.5 * MINUTE_IN_MS;
const SPEAKER_KINDS = {guide: "a guide", pet: "a pet", player: "another player"};

// Each user's talk of late, for whoever answers them next to know what they have been talking about: what they said, to
// whichever helper or pet, to another player or to nobody; what a helper or a pet answered them; and what a player they
// were talking with said. Kept with their connection, and by their browser for the one after it (see
// SaidLinesCookieUtil).
const SaidLinesUtil =
{
    note: (ctx: UserContext, text: string, roomID: string, facedPlayerName: string, now: number): SaidLine =>
    {
        const line: SaidLine = {text: StringUtil.truncateByCodePoints(text, MAX_LINE_LENGTH), at: now, roomID, heardBy: [],
            facedPlayerName};
        keep(ctx, line);
        return line;
    },
    // What a helper or a pet answered a user, as it showed.
    noteAnswer: (ctx: UserContext, speaker: {key: string, name: string, isPet: boolean}, text: string, roomID: string,
        now: number): void =>
    {
        keep(ctx, {text: toShown(text), at: now, roomID, heardBy: [], facedPlayerName: "",
            speaker: {key: speaker.key, name: speaker.name, kind: speaker.isPet ? "pet" : "guide"}, toUser: true});
    },
    // A line another player said, as that player's own talk keeps it, in the talk of a user they said it in front of:
    // to that user, if they faced them, or faced nobody and no helper or pet heard it.
    noteHeard: (ctx: UserContext, playerName: string, line: SaidLine, facedUser: boolean): void =>
    {
        const toUser = facedUser || (line.facedPlayerName.length == 0 && line.heardBy.length == 0);
        keep(ctx, {...line, heardBy: [...line.heardBy], facedPlayerName: facedUser ? "" : line.facedPlayerName,
            speaker: {key: "", name: playerName, kind: "player"}, toUser});
    },
    // Those of a user's lines that a browser asks an answer to, which come all in one (see HelperAgentUtil.answerAlone).
    findAsked: (ctx: UserContext, text: string): SaidLine[] =>
    {
        const asked: SaidLine[] = [];
        let rest = text.trim();
        for (const line of [...ctx.saidLines].reverse())
        {
            if (line.speaker != undefined || rest.length == 0 || !rest.endsWith(line.text))
                continue;
            asked.push(line);
            rest = rest.slice(0, rest.length - line.text.length).trimEnd();
        }
        return asked;
    },
    // What whoever answers a user is told of their talk, line by line, but for the lines it now answers: "" for nothing.
    // listenerKey: the key of its memory. roomID: where it is.
    describe: (ctx: UserContext | undefined, listenerKey: string, roomID: string, answered: SaidLine[], now: number): string =>
    {
        const lines = (ctx == undefined) ? [] : getRecent(ctx, now).filter(line => !answered.includes(line));
        return (lines.length == 0) ? "" : ["Their talk of the last few minutes, line by line, the latest last:",
            ...lines.map(line => `- ${describeTime(now - line.at)}${(line.roomID == roomID) ? "" : ", before they came here"}, `
                + `${describeSpeaker(line, listenerKey)} said to ${describeListeners(line, listenerKey)}: `
                + `"${toShown(line.text).replace(/["“”]/g, "'")}"`)].join("\n");
    },
    // What the mark on the lines now answered ends in, where they were said facing another player (see CHAT_PROTOCOL): ""
    // for nobody.
    describeFaced: (answered: SaidLine[]): string =>
    {
        const names = new Set(answered.map(line => line.facedPlayerName).filter(name => name.length > 0));
        return (names.size > 0) ? `, facing ${[...names].join(" and ")}` : "";
    },
}

function keep(ctx: UserContext, line: SaidLine): void
{
    ctx.saidLines = [...getRecent(ctx, line.at), line].slice(-MAX_SAID_LINES);
}

function getRecent(ctx: UserContext, now: number): SaidLine[]
{
    return ctx.saidLines.filter(line => now - line.at <= SAID_LINES_TOLD_MS);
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
    return (speaker.kind != "player" && speaker.key == listenerKey) ? "you" : nameWith(speaker.name, SPEAKER_KINDS[speaker.kind]);
}

function describeListeners({heardBy, facedPlayerName, toUser}: SaidLine, listenerKey: string): string
{
    const others = heardBy.filter(({key}) => key != listenerKey).map(({name, isPet}) =>
        nameWith(name, isPet ? SPEAKER_KINDS.pet : SPEAKER_KINDS.guide));
    const listeners = [...toUser ? ["them"] : [], ...(others.length < heardBy.length) ? ["you"] : [],
        ...(facedPlayerName.length > 0) ? [nameWith(facedPlayerName, SPEAKER_KINDS.player)] : [], ...others];
    return (listeners.length > 0) ? listeners.join(" and ") : "nobody in particular";
}

function nameWith(name: string, kind: string): string
{
    return (name.length > 0) ? `${name} (${kind})` : kind;
}

// As it showed, on one line.
function toShown(text: string): string
{
    return StringUtil.toOneLine(MessageLinkUtil.getVisibleText(MessageLinkUtil.parse(text)), MAX_SHOWN_LENGTH);
}

export default SaidLinesUtil;
