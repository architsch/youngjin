import StringUtil from "../../../shared/math/util/stringUtil";
import MessageLinkUtil from "../../../shared/object/util/messageLinkUtil";
import { MINUTE_IN_MS, OBJECT_MESSAGE_MAX_LENGTH } from "../../../shared/system/sharedConstants";
import UserContext from "../../sockets/types/userContext";
import SaidLine from "../types/saidLine";

// How long a line is told of, and the most lines told of, the newest: more than anyone types by hand in that time.
export const SAID_LINES_TOLD_MS = 5 * MINUTE_IN_MS;
const MAX_SAID_LINES = 60;
const MAX_LINE_LENGTH = MessageLinkUtil.getMaxLength(OBJECT_MESSAGE_MAX_LENGTH);
const JUST_NOW_MS = 0.5 * MINUTE_IN_MS;

// What each user has said lately, to whichever helper or pet, to another player or to nobody, for whoever answers them
// next to know what they have been talking about. Kept with their connection, and by their browser for the one after it
// (see SaidLinesCookieUtil).
const SaidLinesUtil =
{
    note: (ctx: UserContext, text: string, roomID: string, facedPlayerName: string, now: number): SaidLine =>
    {
        const line: SaidLine = {text: StringUtil.truncateByCodePoints(text, MAX_LINE_LENGTH), at: now, roomID, heardBy: [],
            facedPlayerName};
        ctx.saidLines = [...getRecent(ctx, now), line].slice(-MAX_SAID_LINES);
        return line;
    },
    // Those of a user's lines that a browser asks an answer to, which come all in one (see HelperAgentUtil.answerAlone).
    findAsked: (ctx: UserContext, text: string): SaidLine[] =>
    {
        const asked: SaidLine[] = [];
        let rest = text.trim();
        for (const line of [...ctx.saidLines].reverse())
        {
            if (rest.length == 0 || !rest.endsWith(line.text))
                continue;
            asked.push(line);
            rest = rest.slice(0, rest.length - line.text.length).trimEnd();
        }
        return asked;
    },
    // What whoever answers a user is told that they have said, but for the lines it now answers: "" for nothing.
    // listenerKey: the key of its memory. roomID: where it is.
    describe: (ctx: UserContext | undefined, listenerKey: string, roomID: string, answered: SaidLine[], now: number): string =>
    {
        const lines = (ctx == undefined) ? [] : getRecent(ctx, now).filter(line => !answered.includes(line));
        return (lines.length == 0) ? "" : ["What they have said in the last few minutes, the latest last:",
            ...lines.map(line => `- ${describeTime(now - line.at)}${(line.roomID == roomID) ? "" : ", before they came here"}, `
                + `they said to ${describeListeners(line, listenerKey)}: "${toQuote(line.text)}"`)].join("\n");
    },
    // What the mark on the lines now answered ends in, where they were said facing another player (see CHAT_PROTOCOL): ""
    // for nobody.
    describeFaced: (answered: SaidLine[]): string =>
    {
        const names = new Set(answered.map(line => line.facedPlayerName).filter(name => name.length > 0));
        return (names.size > 0) ? `, facing ${[...names].join(" and ")}` : "";
    },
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

function describeListeners({heardBy, facedPlayerName}: SaidLine, listenerKey: string): string
{
    const others = heardBy.filter(({key}) => key != listenerKey).map(({name, isPet}) =>
        (name.length > 0) ? `${name} (${isPet ? "a pet" : "a guide"})` : isPet ? "a pet" : "a guide");
    const listeners = [...(others.length < heardBy.length) ? ["you"] : [],
        ...(facedPlayerName.length > 0) ? [`${facedPlayerName} (another player)`] : [], ...others];
    return (listeners.length > 0) ? listeners.join(" and ") : "nobody in particular";
}

// As it showed, on one line, with nothing in it that would end the quotes around it.
function toQuote(text: string): string
{
    return StringUtil.toOneLine(MessageLinkUtil.getVisibleText(MessageLinkUtil.parse(text)), OBJECT_MESSAGE_MAX_LENGTH)
        .replace(/["“”]/g, "'");
}

export default SaidLinesUtil;
