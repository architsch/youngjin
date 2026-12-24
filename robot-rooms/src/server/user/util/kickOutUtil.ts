import { Request, Response } from "express";
import { UserType } from "../../../shared/user/types/userType";
import SocketUserContext from "../../sockets/types/socketUserContext";
import UserContext from "../../sockets/types/userContext";
import AgentUserContext from "../../agent/types/agentUserContext";
import AddressUtil from "../../networking/util/addressUtil";
import { AGENT_KICKED_OUT_MS } from "../../system/serverConstants";
import BlacklistUtil from "./blacklistUtil";

// The pages people were kicked out of (see SocketUserContext.pageID). One whose connection is down just then doesn't hear
// that it is sent away, and would otherwise take the game up again by itself.
const pagesKickedOut = new Set<string>();

// When each agent kicked out may come back, as its very next call would otherwise do.
const agentsKeptOutUntil = new Map<string, number>();

// An admin kicking someone out of the game (see SocketsServer.kickOut). They are free to come back, a person by opening
// the game anew and an agent after a while, unless they are on the blacklist too. Agents have no tool for any of it, as
// none is an admin.
const KickOutUtil =
{
    // Whether the user may come in, which every way in asks, a browser's connection with the page it comes from.
    admits: (userID: string, userType: UserType | undefined, pageID: string = ""): boolean =>
    {
        return !pagesKickedOut.has(pageID) && KickOutUtil.getAgentWaitMs(userID) == 0
            && BlacklistUtil.admits(userID, userType);
    },
    note: (ctx: UserContext): void =>
    {
        if (ctx instanceof AgentUserContext)
            agentsKeptOutUntil.set(ctx.user.id, Date.now() + AGENT_KICKED_OUT_MS);
        else if (ctx instanceof SocketUserContext && ctx.pageID != "")
            pagesKickedOut.add(ctx.pageID);
    },
    // For one taken off the blacklist, who is to be let in from then on.
    forget: (userID: string): void =>
    {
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

    // The error page of any failed connection: a browser isn't told that an admin is behind it.
    getPageURL: (): string =>
    {
        return AddressUtil.getErrorPageURL("auth-failure");
    },
    // Answers a request from someone who isn't let in.
    turnAway: (req: Request, res: Response): void =>
    {
        res.set("Cache-Control", "no-store");
        // A call by the client would take the page it was redirected to for its answer.
        if (req.method == "POST")
            res.sendStatus(403);
        else
            res.redirect(KickOutUtil.getPageURL());
    },
    // For tests: nobody is kept out beyond the test that kicked them out.
    clear: (): void =>
    {
        pagesKickedOut.clear();
        agentsKeptOutUntil.clear();
    },
}

export default KickOutUtil;
