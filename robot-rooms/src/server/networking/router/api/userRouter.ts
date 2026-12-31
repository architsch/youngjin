import express from "express";
import { Request, Response } from "express";
import UserSignInUtil from "../../../user/util/userSignInUtil";
import SignInProviderMap from "../../../user/maps/signInProviderMap";
import UserTokenUtil from "../../../user/util/userTokenUtil";
import UserIdentificationUtil from "../../../user/util/userIdentificationUtil";
import BlacklistUtil from "../../../user/util/blacklistUtil";
import KickOutUtil from "../../../user/util/kickOutUtil";
import VisitorLogUtil from "../../../user/util/visitorLogUtil";
import DBQueryResponse from "../../../db/types/dbQueryResponse";
import DBUser from "../../../db/types/row/dbUser";
import DBSearchUtil from "../../../db/util/dbSearchUtil";
import DBUserUtil from "../../../db/util/dbUserUtil";
import CookieUtil from "../../util/cookieUtil";
import MaintenanceUtil from "../../../system/util/maintenanceUtil";
import SocketsServer from "../../../sockets/socketsServer";
import User from "../../../../shared/user/types/user";
import { UserTypeEnumMap } from "../../../../shared/user/types/userType";
import LogUtil from "../../../../shared/system/util/logUtil";
import { TUTORIAL_SINGLE_PLAYER_MODE } from "../../../../shared/system/sharedConstants";

const UserRouter = express.Router();

// A Firestore document id, as every user's is.
const USER_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

// A sign-in through each provider, at the paths its OAuth client is registered with (login_google_callback, say).
for (const provider of SignInProviderMap.getAll())
{
    UserRouter.get(`/login_${provider.id}`, async (req: Request, res: Response): Promise<void> => {
        await UserSignInUtil.login(provider, req, res);
        if (res.statusCode >= 200 && res.statusCode <= 299)
            res.end();
    });

    UserRouter.get(`/login_${provider.id}_callback`, async (req: Request, res: Response): Promise<void> => {
        await UserSignInUtil.loginCallback(provider, req, res);
        if (res.statusCode >= 200 && res.statusCode <= 299)
            res.redirect("/");
    });
}

UserRouter.post("/logout", (req: Request, res: Response): void => {
    UserTokenUtil.clearToken(req, res);
    if (res.statusCode >= 200 && res.statusCode <= 299)
        res.end();
});

// Debug: send a user who finished the tutorial back through it. Rejected while in a single-player mode.
UserRouter.post("/restart_tutorial", UserIdentificationUtil.identifyAnyUser, async (req: Request, res: Response): Promise<void> => {
    const user = User.fromString((req as any).userString);

    // Guard mirrored on the client: restarting only makes sense for a finished single-player user.
    if (user.singlePlayerMode != "")
    {
        res.status(409).send("Cannot restart the tutorial while a single-player mode is in progress.");
        return;
    }

    // identifyAnyUser just set the "tutorial finished" cookie; clear it (queued after) so a future
    // guest on this browser isn't skipped past the tutorial.
    res.clearCookie(CookieUtil.getTutorialFinishedCookieName(), CookieUtil.toClearOptions(CookieUtil.getTutorialFinishedCookieOptions()));

    // Persist the mode flip so the next page load / socket connect routes the user into the tutorial.
    await DBUserUtil.setSinglePlayerMode(user.id, TUTORIAL_SINGLE_PLAYER_MODE);

    // Reset the user's FTUE, so that post-tutorial guidance UI will show up again.
    await DBUserUtil.setFTUE(user.id, "");

    res.status(200).send("Tutorial restarted.");
});

// Debug ("shutdown on", "shutdown off"): an admin closes the game to everyone but admins, or opens it again (see
// MaintenanceUtil).
UserRouter.post("/shutdown", UserIdentificationUtil.identifyAdmin, async (req: Request, res: Response): Promise<void> => {
    const on: unknown = req.body?.on;
    if (typeof on != "boolean")
    {
        res.status(400).send("The shutdown is turned either on or off.");
        return;
    }

    const user = User.fromString((req as any).userString);
    LogUtil.logRaw(`Shutdown turned ${on ? "on" : "off"} by ${user.userName} (userID = ${user.id})`, "high", "warn");

    const stored = MaintenanceUtil.set(on);
    SocketsServer.applyMaintenance();
    res.status(200).json({ stored: await stored });
});

// What an admin does about another user (see UserModerationUtil on the client). A 409 says why it can't be done, in words
// for them to read.

// All the user's document holds, but an agent's key, which stays the server's even hashed.
UserRouter.post("/details", UserIdentificationUtil.identifyAdmin, async (req: Request, res: Response): Promise<void> => {
    const userID: unknown = req.body?.userID;
    if (!isUserID(userID))
    {
        res.status(400).send("Missing or invalid userID.");
        return;
    }
    const document = await DBUserUtil.readDocument(userID);
    if (document == undefined)
    {
        res.status(404).send("The user's document couldn't be read.");
        return;
    }
    res.status(200).json({ details: {...document, id: userID, agentKeyHash: document.agentKeyHash ? "(hidden)" : ""} });
});

// What they did in the game of late, the latest first (see VisitorLogUtil).
UserRouter.post("/log", UserIdentificationUtil.identifyAdmin, (req: Request, res: Response): void => {
    const userID: unknown = req.body?.userID;
    if (!isUserID(userID))
    {
        res.status(400).send("Missing or invalid userID.");
        return;
    }
    res.status(200).json({ log: VisitorLogUtil.getLog(userID, Date.now()) });
});

UserRouter.post("/kick_out", UserIdentificationUtil.identifyAdmin, async (req: Request, res: Response): Promise<void> => {
    const userID: unknown = req.body?.userID;
    const blacklisting: unknown = req.body?.blacklisting;
    if (!isUserID(userID) || typeof blacklisting != "boolean")
    {
        res.status(400).send("Missing or invalid userID or blacklisting.");
        return;
    }
    let stored = Promise.resolve(true);
    if (blacklisting)
    {
        const users = getUsersToBlacklist(await DBUserUtil.lookUpUserById(userID), res);
        if (users == undefined)
            return;
        stored = BlacklistUtil.add(users);
    }
    const wasPresent = SocketsServer.kickOut(userID);
    logAdminAction(req, `kicked out${blacklisting ? " and blacklisted" : ""} userID = ${userID}`);
    res.status(200).json({ wasPresent, stored: await stored });
});

UserRouter.post("/blacklist", UserIdentificationUtil.identifyAdmin, (_req: Request, res: Response): void => {
    res.status(200).json({ users: BlacklistUtil.getUsers() });
});

UserRouter.post("/blacklist_add", UserIdentificationUtil.identifyAdmin, async (req: Request, res: Response): Promise<void> => {
    const userName: unknown = req.body?.userName;
    if (typeof userName != "string" || userName.length == 0)
    {
        res.status(400).send("Missing or invalid userName.");
        return;
    }
    const users = getUsersToBlacklist(await DBSearchUtil.users.withUserName(userName), res);
    if (users == undefined)
        return;
    const stored = BlacklistUtil.add(users);
    for (const {id} of users)
    {
        SocketsServer.kickOut(id);
        logAdminAction(req, `blacklisted ${userName} (userID = ${id})`);
    }
    res.status(200).json({ users: BlacklistUtil.getUsers(), stored: await stored });
});

UserRouter.post("/blacklist_remove", UserIdentificationUtil.identifyAdmin, async (req: Request, res: Response): Promise<void> => {
    const userID: unknown = req.body?.userID;
    if (!isUserID(userID))
    {
        res.status(400).send("Missing or invalid userID.");
        return;
    }
    const stored = BlacklistUtil.remove(userID);
    KickOutUtil.forget(userID);
    logAdminAction(req, `took userID = ${userID} off the blacklist`);
    res.status(200).json({ users: BlacklistUtil.getUsers(), stored: await stored });
});

// Undefined once the admin has been answered why nobody found can be blacklisted.
function getUsersToBlacklist(found: DBQueryResponse<DBUser>, res: Response): User[] | undefined
{
    const users = found.data.map(DBUserUtil.fromDBType);
    if (!found.success)
        res.status(500).send("Failed to look the user up.");
    else if (users.length == 0)
        res.status(409).send("There is no such user.");
    else if (users.some(user => user.userType == UserTypeEnumMap.Admin))
        res.status(409).send(`${users[0].userName} is an admin, and admins can't be blacklisted.`);
    else
        return users;
    return undefined;
}

function isUserID(value: unknown): value is string
{
    return typeof value == "string" && USER_ID_PATTERN.test(value);
}

function logAdminAction(req: Request, action: string): void
{
    const admin = User.fromString((req as any).userString);
    LogUtil.logRaw(`${admin.userName} (userID = ${admin.id}) ${action}`, "high", "warn");
}

export default UserRouter;