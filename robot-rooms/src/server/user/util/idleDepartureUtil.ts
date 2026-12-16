import { Request, Response } from "express";
import UserContext from "../../sockets/types/userContext";
import AgentUserContext from "../../agent/types/agentUserContext";
import ServerUserManager from "../serverUserManager";
import ServerRoomManager from "../../room/serverRoomManager";
import AddressUtil from "../../networking/util/addressUtil";
import EJSUtil from "../../ssg/util/ejsUtil";
import RoomIdUtil from "../../../shared/room/util/roomIdUtil";
import { UserTypeEnumMap } from "../../../shared/user/types/userType";
import { SpeakerActivityEnumMap } from "../../../shared/object/types/speakerActivity";
import SpeakerActivityUtil from "../../../shared/object/util/speakerActivityUtil";
import { MINUTE_IN_MS } from "../../../shared/system/sharedConstants";
import Vec3 from "../../../shared/math/types/vec3";
import Vector3DUtil from "../../../shared/math/util/vector3DUtil";
import { IDLE_DEPARTURE_MS, IDLE_DEPARTURE_ROUTE_PATH } from "../../system/serverConstants";

// A move shorter than this is no doing: longer than the wire's rounding of a position (see ObjectTransform), shorter
// than any a browser sends (see PeriodicTransformEmitter).
export const IDLE_MIN_MOVE_DISTANCE = 0.01;

// Agents sent out for doing nothing, which a call that only looks doesn't bring back (see AgentMcpUtil).
const agentsSentOut = new Set<string>();

// A player who does nothing for IDLE_DEPARTURE_MS (no move, word, edit, purchase or trip) is sent out of the game (see
// SocketsServer.sendOutIdle), so that nobody stands in a room for days only watching it. Never an admin, who may keep
// the game open to watch over it, a person reading a page over the game, or anyone in a single-player room, whose
// moves the server never hears.
const IdleDepartureUtil =
{
    // What a browser's signals show its user doing (see UserSignalDispatchUtil). An agent's are the server's, sent for
    // it (its body's steps when something pushes it among them), so its doing is its calls instead (see noteAgentCall).
    noteAction: (ctx: UserContext): void =>
    {
        if (!(ctx instanceof AgentUserContext))
            ctx.lastActedAt = Date.now();
    },
    // A call an agent made to a tool that does more than look (see AgentMcpUtil).
    noteAgentCall: (agent: AgentUserContext): void =>
    {
        agent.lastActedAt = Date.now();
    },
    // A move of the user's player, which is a doing only if it went somewhere: a turn where one stands isn't.
    noteMove: (ctx: UserContext, from: Vec3, to: Vec3): void =>
    {
        if (Vector3DUtil.distSqr(from, to) >= IDLE_MIN_MOVE_DISTANCE * IDLE_MIN_MOVE_DISTANCE)
            IdleDepartureUtil.noteAction(ctx);
    },
    // Those present to be sent out now. One that has gone quiet is the stale-connection sweep's (see SocketsServer).
    findIdle: (now: number = Date.now()): UserContext[] =>
    {
        return Object.values(ServerUserManager.socketUserContexts).filter(ctx => isIdle(ctx, now));
    },
    noteAgentSentOut: (userID: string): void =>
    {
        agentsSentOut.add(userID);
    },
    // Whether the agent was sent out, and hasn't come back since.
    isAgentSentOut: (userID: string): boolean =>
    {
        return agentsSentOut.has(userID);
    },
    noteAgentBack: (userID: string): void =>
    {
        agentsSentOut.delete(userID);
    },
    // How long a player may do nothing, as the instructions and the page say it.
    describeDelay: (): string =>
    {
        return `${Math.round(IDLE_DEPARTURE_MS / MINUTE_IN_MS)} minutes`;
    },
    // The page a browser sent out is shown, which leads back to the room it was in.
    getPageURL: (roomID: string | undefined): string =>
    {
        return `${AddressUtil.getEnvDynamicURL()}/${IDLE_DEPARTURE_ROUTE_PATH}`
            + (RoomIdUtil.isRoomAddress(roomID) ? `/${roomID}` : "");
    },
    servePage: (req: Request, res: Response): void =>
    {
        res.set("Cache-Control", "no-store");
        EJSUtil.render(req, res, "page/dynamic/idle", {returnPath: `/${req.params.roomID ?? ""}`,
            delay: IdleDepartureUtil.describeDelay()});
    },
    // For tests: no departure outlives the test that made it.
    clear: (): void =>
    {
        agentsSentOut.clear();
    },
}

function isIdle(ctx: UserContext, now: number): boolean
{
    if (ctx.user.userType == UserTypeEnumMap.Admin || ctx.isInSinglePlayerRoom || !ctx.isConnected()
        || ServerRoomManager.currentRoomIDByUserID[ctx.user.id] == undefined
        || now - ctx.lastActedAt < IDLE_DEPARTURE_MS)
    {
        return false;
    }
    const player = ServerUserManager.getPlayerObject(ctx.user.id);
    return player == undefined || SpeakerActivityUtil.get(player) != SpeakerActivityEnumMap.Reading;
}

export default IdleDepartureUtil;
