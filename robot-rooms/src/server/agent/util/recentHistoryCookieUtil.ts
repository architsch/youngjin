import * as cookie from "cookie";
import jwt from "jsonwebtoken";
import zlib from "zlib";
import SetCookieSignal from "../../../shared/user/types/setCookieSignal";
import CookieUtil from "../../networking/util/cookieUtil";
import UserContext from "../../sockets/types/userContext";
import AgentUserContext from "../types/agentUserContext";
import RecentHistoryEntry from "../types/recentHistoryEntry";

// Of the cookie's value: a browser drops a cookie of more than about 4 KB, its name and attributes included.
const MAX_COOKIE_LENGTH = 3800;
// Raised with every change to what a SaidLine or an ActivityLog is, so that a cookie an older server wrote is let go.
const FORMAT = 5;

// What a user said and did of late (see RecentHistoryUtil), kept in a cookie of their browser as well, so that it is
// still known once their page is loaded again or the server has started again. Signed, since helpers and pets are told
// what it holds, and good for that user alone.
const RecentHistoryCookieUtil =
{
    // Has the user's page keep it, as it stands. An agent has no browser.
    keep: (ctx: UserContext): void =>
    {
        if (ctx instanceof AgentUserContext)
            return;
        const {maxAge = 0, ...options} = CookieUtil.getRecentHistoryCookieOptions();
        ctx.addPendingSignalToUser("setCookieSignal", new SetCookieSignal(cookie.serialize(
            CookieUtil.getRecentHistoryCookieName(), encode(ctx.user.id, ctx.recentHistory),
            {...options, maxAge: Math.ceil(maxAge / 1000)})));
    },
    // What the cookie of a page that connects holds: nothing but what the server wrote for this very user.
    read: (value: string | undefined, userID: string): RecentHistoryEntry[] =>
    {
        if (value == undefined)
            return [];
        try
        {
            const kept = jwt.verify(value, process.env.JWT_SECRET_KEY as string) as
                {format: number, userID: string, entries: string};
            return (kept.format != FORMAT || kept.userID != userID) ? []
                : JSON.parse(zlib.inflateRawSync(Buffer.from(kept.entries, "base64url")).toString());
        }
        catch
        {
            return [];
        }
    },
}

// As much of the newest of it as fits.
function encode(userID: string, entries: RecentHistoryEntry[]): string
{
    const packed = zlib.deflateRawSync(JSON.stringify(entries)).toString("base64url");
    const value = jwt.sign({format: FORMAT, userID, entries: packed}, process.env.JWT_SECRET_KEY as string,
        {noTimestamp: true});
    return (value.length <= MAX_COOKIE_LENGTH) ? value
        : encode(userID, entries.slice(Math.ceil(entries.length * (1 - MAX_COOKIE_LENGTH / value.length))));
}

export default RecentHistoryCookieUtil;
