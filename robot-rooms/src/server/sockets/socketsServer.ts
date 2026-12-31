import http from "http";
import socketIO from "socket.io";
import { SocketMiddleware } from "./types/socketMiddleware";
import User from "../../shared/user/types/user";
import AddressUtil from "../networking/util/addressUtil";
import * as cookie from "cookie";
import UserTokenUtil from "../user/util/userTokenUtil";
import CookieUtil from "../networking/util/cookieUtil";
import DBUserUtil from "../db/util/dbUserUtil";
import ServerRoomManager from "../room/serverRoomManager";
import ServerUserManager from "../user/serverUserManager";
import SocketUserContext from "./types/socketUserContext";
import { SIGNAL_BATCH_SEND_INTERVAL } from "../../shared/system/sharedConstants";
import LatencySimUtil from "../system/util/latencySimUtil";
import MaintenanceUtil from "../system/util/maintenanceUtil";
import ErrorUtil from "../../shared/system/util/errorUtil";
import BotDetectionUtil from "../networking/util/botDetectionUtil";
import UserSessionUtil from "../user/util/userSessionUtil";
import UserSignalDispatchUtil from "../user/util/userSignalDispatchUtil";
import ArrivalLogUtil from "../user/util/arrivalLogUtil";
import DropLogUtil from "../user/util/dropLogUtil";
import NewcomerLogUtil from "../user/util/newcomerLogUtil";
import SeatHoldUtil from "../user/util/seatHoldUtil";
import EditRateLogUtil from "../user/util/editRateLogUtil";
import PlayerMessageExpiryUtil from "../user/util/playerMessageExpiryUtil";
import AgentBodyUtil from "../agent/util/agentBodyUtil";
import FakePlayerUtil from "../agent/util/fakePlayerUtil";
import AgentPresenceUtil from "../agent/util/agentPresenceUtil";
import HelperAgentUtil from "../agent/util/helperAgentUtil";
import PetChatUtil from "../agent/util/petChatUtil";
import AgentTypingUtil from "../agent/util/agentTypingUtil";
import AgentCameraUtil from "../agent/util/agentCameraUtil";
import OwnHistoryUtil from "../agent/util/ownHistoryUtil";
import RecentHistoryCookieUtil from "../agent/util/recentHistoryCookieUtil";
import AgentUserContext from "../agent/types/agentUserContext";
import DollarBillUtil from "../inventory/util/dollarBillUtil";
import CannonUtil from "../object/util/cannonUtil";
import CannonBallUtil from "../object/util/cannonBallUtil";
import HomeRentServerUtil from "../object/util/homeRentServerUtil";
import PetPathServerUtil from "../object/util/petPathServerUtil";
import PetPlayUtil from "../object/util/petPlayUtil";
import PetRevivalServerUtil from "../object/util/petRevivalServerUtil";
import PetShareServerUtil from "../object/util/petShareServerUtil";
import IdleDepartureUtil from "../user/util/idleDepartureUtil";
import KickOutUtil from "../user/util/kickOutUtil";
import UserMonitorServerUtil from "../user/util/userMonitorServerUtil";
import VisitorLogUtil from "../user/util/visitorLogUtil";
import UserContext from "./types/userContext";

let io: socketIO.Server;
const staleSocketFirstDetectedAt: {[userID: string]: number} = {};
const RECENT_DISCONNECT_METADATA_TTL_MS = 30000;

const SocketsServer =
{
    init: (server: http.Server): void =>
    {
        io = new socketIO.Server(server, {
            // Socket.IO's defaults. Shorter ones cut off a phone that freezes the page for a moment in the background.
            pingTimeout: 20000,
            pingInterval: 25000,
            cors: {
                // Same-origin setup: page at app.thingspool.net → socket at app.thingspool.net
                origin: AddressUtil.getEnvDynamicURL(),
                methods: ["GET", "POST"],
            },
            allowEIO3: true,
            transports: ["websocket", "polling"],
            allowRequest: (req, callback) => {
                const userAgent = req.headers["user-agent"] || "";
                console.log(`[allowRequest] User-Agent: ${userAgent}, URL: ${req.url}`);

                // Block known bot/crawler user-agents from establishing socket connections.
                if (BotDetectionUtil.isBot(userAgent)) {
                    console.log(`[allowRequest] Blocking bot: ${userAgent}`);
                    return callback(null, false); // Reject the connection with 403 (forbidden)
                }

                console.log(`[allowRequest] Allowing connection from: ${userAgent}`);
                callback(null, true);
            },
        });

        io.engine.on("connection_error", (err) => {
            // Never the whole request: it refers back to itself, so JSON.stringify throws, which ends the process.
            console.error(`Socket connection error :: (code = ${err.code}, message = ${err.message}, req = ${err.req?.method} ${err.req?.url}, context = ${JSON.stringify(err.context)})`);
        });

        io.use(makeAuthMiddleware((user: User) => true));

        // Simulated network latency for Socket.IO (dev only — controlled by SIMULATED_LATENCY_MS env var)
        if (LatencySimUtil.networkLatencyEnabled)
        {
            io.use(async (_socket, next) => {
                await LatencySimUtil.simulateNetworkLatency();
                next();
            });
        }

        io.on("connection", async (socket: socketIO.Socket) => {
            // A camera page is nobody: it watches an agent, and has no player or session of its own. (Set only by the
            // middleware: whatever else a handshake says is never an agent.)
            const watched = socket.handshake.auth.cameraOf;
            if (watched instanceof AgentUserContext)
            {
                AgentCameraUtil.admit(socket, watched);
                return;
            }

            try {
                const connection = new SocketUserContext(socket);
                const user = connection.user;
                console.log(`(SocketsServer) Client connected :: ${JSON.stringify(user)}`);

                // A page whose dropped connection left its player in the room takes it up again on this one.
                const resumed = UserSessionUtil.tryResume(connection);
                const socketUserContext = resumed ?? connection;
                if (resumed == undefined)
                {
                    if (!await UserSessionUtil.admit(socketUserContext))
                        return;
                    ArrivalLogUtil.noteConnection(socketUserContext);
                    DropLogUtil.noteReconnection(socketUserContext, undefined, false);
                }
                delete staleSocketFirstDetectedAt[user.id];

                for (const signalType of UserSignalDispatchUtil.signalTypes)
                {
                    socket.on(signalType, (buffer: ArrayBuffer) => {
                        void UserSignalDispatchUtil.dispatch(socketUserContext, signalType, buffer);
                    });
                }

                socket.on("disconnect", async (reason) => {
                    console.log(`(SocketsServer) Client disconnected (${reason}) :: ${JSON.stringify(user)}`);
                    await UserSessionUtil.end(socketUserContext, socket, reason);
                });

                socket.emit("maintenance", MaintenanceUtil.isOn());
                if (resumed == undefined)
                    await UserSessionUtil.joinFirstRoom(socketUserContext);
            } catch (err) {
                console.error(`Exception while establishing a socket connection with a client :: Error: ${ErrorUtil.getErrorMessage(err)}`);
                socket.disconnect(true);
            }
        });

        // Signals are batched and flushed on an interval. Agents' bodies, pets (once those back to life are in, and those
        // over their owners' share of a room are sent out), dollar bills, cannon balls, cannons and walking helpers move
        // first (pets ahead of the balls that throw them; balls ahead of the cannons that fire them, so that a new one
        // flies from the next flush, and ahead of the helpers they bounce off, which browsers fly them past where each was
        // last shown), and homes' rents, messages and agents' typing whose time is up are ended, so that their moves and
        // ends go out with it. Last, admins are told who is in the game now.
        let lastFlushAt = Date.now();
        setInterval(() => {
            const now = Date.now();
            FakePlayerUtil.stepAll((now - lastFlushAt) / 1000);
            AgentBodyUtil.stepAll((now - lastFlushAt) / 1000);
            PetRevivalServerUtil.stepAll();
            PetShareServerUtil.stepAll();
            PetPathServerUtil.stepAll((now - lastFlushAt) / 1000);
            PetPlayUtil.stepAll((now - lastFlushAt) / 1000);
            PetChatUtil.stepAll();
            DollarBillUtil.stepAll((now - lastFlushAt) / 1000);
            CannonBallUtil.stepAll((now - lastFlushAt) / 1000);
            CannonUtil.stepAll((now - lastFlushAt) / 1000);
            HelperAgentUtil.stepAll((now - lastFlushAt) / 1000);
            HomeRentServerUtil.endAllExpiredRents();
            PlayerMessageExpiryUtil.expireAll();
            AgentTypingUtil.expireAll();
            UserSessionUtil.releaseExpiredHolds(now);
            UserMonitorServerUtil.stepAll();
            lastFlushAt = now;

            for (const userID in ServerUserManager.socketUserContexts)
            {
                ServerUserManager.socketUserContexts[userID].processAllPendingSignalsToUser();
            }
        }, SIGNAL_BATCH_SEND_INTERVAL);

        setInterval(async () => {
            // Clean up connections that ended without saying so (e.g. a browser crash, or an agent gone quiet). A held
            // place has a time of its own (see SeatHoldUtil).
            const currTime = Date.now();
            for (const [userID, ctx] of Object.entries(ServerUserManager.socketUserContexts))
            {
                if (!ctx.isConnected() && !SeatHoldUtil.isHeld(userID))
                {
                    if (staleSocketFirstDetectedAt[userID] == undefined)
                    {
                        staleSocketFirstDetectedAt[userID] = currTime;
                    }
                    else if (currTime - staleSocketFirstDetectedAt[userID] > 5000)
                    {
                        console.warn(`(SocketsServer) Stale connection detected, cleaning up :: userID = ${userID}`);
                        delete staleSocketFirstDetectedAt[userID];
                        // Ended for good first, which closes whatever else hangs on it (an agent's cameras).
                        ctx.disconnect();
                        await UserSessionUtil.release(ctx);
                    }
                }
                else
                {
                    delete staleSocketFirstDetectedAt[userID];
                }
            }

            SocketsServer.sendOutIdle(currTime);

            // Evict expired entries from the disconnect-metadata buffer.
            ServerUserManager.evictExpiredDisconnectMetadata(RECENT_DISCONNECT_METADATA_TTL_MS);
            VisitorLogUtil.forgetOld(currTime);
        }, 5000);
    },
    saveAndDisconnectAllUsers: async (): Promise<void> =>
    {
        await ServerRoomManager.saveAllUsersPlayerMetadata(ServerUserManager.socketUserContexts);

        for (const socketUserContext of Object.values(ServerUserManager.socketUserContexts))
        {
            await ServerRoomManager.changeUserRoom(socketUserContext, undefined, false, false, false);
            EditRateLogUtil.flush(socketUserContext.user);
            NewcomerLogUtil.noteLeaving(socketUserContext.user);
            socketUserContext.disconnect();
        }
    },
    // As a shutdown begins or ends (see MaintenanceUtil): sends out everyone it admits no longer, each saved as on any
    // departure, a browser to the page that waits it out, and then tells the pages left (see MaintenanceReminder).
    applyMaintenance: (): void =>
    {
        for (const ctx of Object.values(ServerUserManager.socketUserContexts))
        {
            if (!MaintenanceUtil.admits(ctx.user))
                sendOut(ctx, MaintenanceUtil.getPageURL());
        }
        io.emit("maintenance", MaintenanceUtil.isOn());
    },
    // Sends out everyone who has done nothing for too long (see IdleDepartureUtil), a browser to the page that says why.
    sendOutIdle: (now: number = Date.now()): void =>
    {
        for (const ctx of IdleDepartureUtil.findIdle(now))
        {
            const roomID = ServerRoomManager.currentRoomIDByUserID[ctx.user.id];
            console.log(`(SocketsServer) Sending out an idle player :: userID = ${ctx.user.id}, `
                + `userName = ${ctx.user.userName}, roomID = ${roomID}`);
            if (ctx instanceof AgentUserContext)
                IdleDepartureUtil.noteAgentSentOut(ctx.user.id);
            sendOut(ctx, IdleDepartureUtil.getPageURL(roomID));
        }
    },
    // Sends out one user, at an admin's word (see KickOutUtil). Whether they were in the game.
    kickOut: (userID: string): boolean =>
    {
        const ctx = ServerUserManager.getSocketUserContext(userID);
        if (ctx == undefined)
            return false;
        KickOutUtil.note(ctx);
        sendOut(ctx, KickOutUtil.getPageURL(), true);
        return true;
    },
}

// Ends a visit as the server's own doing, saved as any departure is: an agent leaves (a later request brings it back), a
// held seat is let go, and a browser is sent to pageURL (see UserContext.disconnect).
function sendOut(ctx: UserContext, pageURL: string, noReturn: boolean = false): void
{
    if (ctx instanceof AgentUserContext)
        void AgentPresenceUtil.leave(ctx);
    else if (SeatHoldUtil.isHeld(ctx.user.id))
        void UserSessionUtil.release(ctx);
    else
        ctx.disconnect(pageURL, noReturn);
}

function makeAuthMiddleware(passCondition: (user: User) => Boolean): SocketMiddleware
{
    return async (socket: socketIO.Socket, next: (err?: socketIO.ExtendedError) => void) =>
    {
        try
        {
            // An agent's camera page carries its link's token instead of a session (see AgentCameraUtil).
            const cameraToken = socket.handshake.auth?.cameraToken;
            if (cameraToken != undefined)
            {
                const watched = AgentCameraUtil.findByToken(cameraToken);
                if (watched == undefined)
                {
                    // The page reloads into saying why.
                    next(new Error(AgentCameraUtil.getPageURL(encodeURIComponent(String(cameraToken).slice(0, 64)))));
                    return;
                }
                socket.handshake.auth = {cameraOf: watched};
                next();
                return;
            }

            const cookieStr = socket.request.headers.cookie;
            console.log(`Authenticating socket (ID: ${socket.id})`);
            if (!cookieStr)
            {
                next(new Error(AddressUtil.getErrorPageURL("auth-failure")));
                return;
            }
            const cookieMap = cookie.parse(cookieStr);
            const token = cookieMap[CookieUtil.getAuthTokenName()];
            if (!token)
            {
                next(new Error(AddressUtil.getErrorPageURL("auth-failure")));
                return;
            }
            const userId = UserTokenUtil.getUserIdFromToken(token);
            if (!userId)
            {
                next(new Error(AddressUtil.getErrorPageURL("auth-failure")));
                return;
            }

            const dbUser = await DBUserUtil.findUserById(userId);
            if (!KickOutUtil.admits(userId, dbUser?.userType, socket.handshake.auth?.page))
            {
                next(Object.assign(new Error(KickOutUtil.getPageURL()), {data: {noReturn: true}}));
                return;
            }
            if (!dbUser)
            {
                next(new Error(AddressUtil.getErrorPageURL("auth-failure")));
                return;
            }
            const user = DBUserUtil.fromDBType(dbUser);

            if (!passCondition(user))
            {
                next(new Error(AddressUtil.getErrorPageURL("auth-no-permission")));
                return;
            }
            if (!MaintenanceUtil.admits(user))
            {
                next(new Error(MaintenanceUtil.getPageURL(socket.handshake.auth?.targetRoomID)));
                return;
            }

            // Set after the spread so client handshake values are overwritten. funnel, loginCount, inventory,
            // welcomeRewardDue, homeRents and recentHistory are server-only state, deliberately not part of User.
            socket.handshake.auth = { ...socket.handshake.auth, user, funnel: dbUser.funnel ?? "",
                loginCount: DBUserUtil.getLoginCount(dbUser), inventory: dbUser.inventory ?? {},
                welcomeRewardDue: dbUser.welcomeRewardDue === true, homeRents: dbUser.homeRents ?? [],
                recentHistory: OwnHistoryUtil.adopt(RecentHistoryCookieUtil.read(
                    cookieMap[CookieUtil.getRecentHistoryCookieName()], userId), {userID: userId, name: user.userName}) };
            next();
        }
        catch (err)
        {
            console.error(`Socket auth error: ${err}`);
            next(new Error(AddressUtil.getErrorPageURL("auth-failure")));
        }
    }
}

export default SocketsServer;
