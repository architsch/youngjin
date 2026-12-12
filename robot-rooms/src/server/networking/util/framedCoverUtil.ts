import { Request, Response } from "express";
import EJSUtil from "../../ssg/util/ejsUtil";
import BotDetectionUtil from "./botDetectionUtil";
import CookieUtil from "./cookieUtil";

// The Sec-Fetch-Dest of a page loaded into another page.
const FRAME_DESTINATIONS = ["iframe", "frame", "embed", "object"];

// In another site's frame a browser neither sends the session's cookie nor keeps a new one (SameSite=Lax), so the game
// can't connect there. Such a frame gets a cover instead, whose button opens the game in a tab of its own.
const FramedCoverUtil =
{
    serveIfFramedElsewhere: (req: Request, res: Response, next: () => void): void =>
    {
        // A crawler would take the cover, which isn't to be indexed, for the page at this address.
        if (!isFramedWithoutSession(req) || BotDetectionUtil.isBot(req.headers["user-agent"]))
        {
            next();
            return;
        }
        res.set("Cache-Control", "no-store");
        EJSUtil.render(req, res, "page/dynamic/framedCover", {gamePath: req.originalUrl});
    },
}

// The site's own pages, shown over the game, do carry the session (see WebPageForm).
function isFramedWithoutSession(req: Request): boolean
{
    return FRAME_DESTINATIONS.includes(req.get("Sec-Fetch-Dest") ?? "") &&
        req.cookies[CookieUtil.getAuthTokenName()] == undefined;
}

export default FramedCoverUtil;
