import { Request, Response } from "express";
import { UserType } from "../../../shared/user/types/userType";
import UserContext from "../../sockets/types/userContext";
import AgentUserContext from "../../agent/types/agentUserContext";
import AddressUtil from "../../networking/util/addressUtil";
import EJSUtil from "../../ssg/util/ejsUtil";
import { AGENT_KICKED_OUT_MS, KICKED_OUT_ROUTE_PATH } from "../../system/serverConstants";
import BlacklistUtil from "./blacklistUtil";
import UserTokenUtil from "./userTokenUtil";

// People kicked out who have yet to be shown the page that says so. A page whose connection is down just then doesn't hear
// that it is to go there, and would otherwise take the game up again by itself.
const untold = new Set<string>();

// When each agent kicked out may come back, as its very next call would otherwise do.
const agentsKeptOutUntil = new Map<string, number>();

// An admin kicking someone out of the game (see SocketsServer.kickOut). They are free to come back, a person by opening
// the game anew and an agent after a while, unless they are on the blacklist too. Agents have no tool for any of it, as
// none is an admin.
const KickOutUtil =
{
    // Whether the user may come in, which every way in asks.
    admits: (userID: string, userType: UserType | undefined): boolean =>
    {
        return !untold.has(userID) && KickOutUtil.getAgentWaitMs(userID) == 0 && BlacklistUtil.admits(userID, userType);
    },
    note: (ctx: UserContext): void =>
    {
        if (ctx instanceof AgentUserContext)
            agentsKeptOutUntil.set(ctx.user.id, Date.now() + AGENT_KICKED_OUT_MS);
        else
            untold.add(ctx.user.id);
    },
    // For one taken off the blacklist, who is to be let in from then on.
    forget: (userID: string): void =>
    {
        untold.delete(userID);
        agentsKeptOutUntil.delete(userID);
    },
    // How much longer an agent kicked out is kept from coming back; 0 for any other.
    getAgentWaitMs: (userID: string): number =>
    {
        const waitMs = (agentsKeptOutUntil.get(userID) ?? 0) - Date.now();
        if (waitMs > 0)
            return waitMs;
        agentsKeptOutUntil.delete(userID);
        return 0;
    },

    getPageURL: (): string =>
    {
        return `${AddressUtil.getEnvDynamicURL()}/${KICKED_OUT_ROUTE_PATH}`;
    },
    // Answers a request from someone who isn't let in.
    turnAway: (req: Request, res: Response): void =>
    {
        res.set("Cache-Control", "no-store");
        // A call by the client would take the page it was redirected to for its answer.
        if (req.method == "POST")
            res.status(403).send("You've been kicked out of Robot Rooms.");
        else
            res.redirect(`/${KICKED_OUT_ROUTE_PATH}`);
    },
    servePage: (req: Request, res: Response): void =>
    {
        const userID = UserTokenUtil.getUserIdFromRequest(req);
        if (userID != undefined)
            untold.delete(userID);
        res.set("Cache-Control", "no-store");
        EJSUtil.render(req, res, "page/dynamic/kickedOut", {});
    },
    // For tests: nobody is kept out beyond the test that kicked them out.
    clear: (): void =>
    {
        untold.clear();
        agentsKeptOutUntil.clear();
    },
}

export default KickOutUtil;
