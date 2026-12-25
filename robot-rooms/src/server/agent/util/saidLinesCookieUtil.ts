import * as cookie from "cookie";
import jwt from "jsonwebtoken";
import zlib from "zlib";
import SetCookieSignal from "../../../shared/user/types/setCookieSignal";
import CookieUtil from "../../networking/util/cookieUtil";
import UserContext from "../../sockets/types/userContext";
import AgentUserContext from "../types/agentUserContext";
import SaidLine from "../types/saidLine";

// Of the cookie's value: a browser drops a cookie of more than about 4 KB, its name and attributes included.
const MAX_COOKIE_LENGTH = 3800;
// Raised with every change to what a SaidLine is, so that a cookie an older server wrote is let go.
const FORMAT = 1;

// What a user has said lately (see SaidLinesUtil), kept in a cookie of their browser as well, so that it is still known
// once their page is loaded again or the server has started again. Signed, since helpers and pets are told what it holds,
// and good for that user alone.
const SaidLinesCookieUtil =
{
    // Has the user's page keep what they have said lately, as it stands. An agent has no browser.
    keep: (ctx: UserContext): void =>
    {
        if (ctx instanceof AgentUserContext)
            return;
        const {maxAge = 0, ...options} = CookieUtil.getSaidLinesCookieOptions();
        ctx.addPendingSignalToUser("setCookieSignal", new SetCookieSignal(cookie.serialize(
            CookieUtil.getSaidLinesCookieName(), encode(ctx.user.id, ctx.saidLines),
            {...options, maxAge: Math.ceil(maxAge / 1000)})));
    },
    // The lines the cookie of a page that connects holds: none but what the server wrote for this very user.
    read: (value: string | undefined, userID: string): SaidLine[] =>
    {
        if (value == undefined)
            return [];
        try
        {
            const kept = jwt.verify(value, process.env.JWT_SECRET_KEY as string) as
                {format: number, userID: string, lines: string};
            return (kept.format != FORMAT || kept.userID != userID) ? []
                : JSON.parse(zlib.inflateRawSync(Buffer.from(kept.lines, "base64url")).toString());
        }
        catch
        {
            return [];
        }
    },
}

// As many of the newest lines as fit.
function encode(userID: string, lines: SaidLine[]): string
{
    const packed = zlib.deflateRawSync(JSON.stringify(lines)).toString("base64url");
    const value = jwt.sign({format: FORMAT, userID, lines: packed}, process.env.JWT_SECRET_KEY as string,
        {noTimestamp: true});
    return (value.length <= MAX_COOKIE_LENGTH) ? value
        : encode(userID, lines.slice(Math.ceil(lines.length * (1 - MAX_COOKIE_LENGTH / value.length))));
}

export default SaidLinesCookieUtil;
