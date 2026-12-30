import Vec3 from "../../../shared/math/types/vec3";
import NumUtil from "../../../shared/math/util/numUtil";
import Vector3DUtil from "../../../shared/math/util/vector3DUtil";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../shared/object/types/objectTransform";
import DoorObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/doorObjectTypeConfig";
import { PLAYER_HEIGHT } from "../../../shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import SetObjectMetadataSignal from "../../../shared/object/types/setObjectMetadataSignal";
import { SpeakerActivity, SpeakerActivityEnumMap } from "../../../shared/object/types/speakerActivity";
import AdminPrefsUtil from "../../../shared/object/util/adminPrefsUtil";
import DoorEntranceUtil from "../../../shared/object/util/doorEntranceUtil";
import { HEARING_DISTANCE } from "../../../shared/object/util/helperBehaviorUtil";
import ObjectObstacleUtil from "../../../shared/object/util/objectObstacleUtil";
import { COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, UNIT_VEC3 } from "../../../shared/system/sharedConstants";
import ErrorUtil from "../../../shared/system/util/errorUtil";
import { UserTypeEnumMap } from "../../../shared/user/types/userType";
import VoxelReach from "../../../shared/voxel/types/voxelReach";
import VoxelPathUtil from "../../../shared/voxel/util/voxelPathUtil";
import VoxelQueryUtil from "../../../shared/voxel/util/voxelQueryUtil";
import DBUser from "../../db/types/row/dbUser";
import DBSearchUtil from "../../db/util/dbSearchUtil";
import DBUserUtil from "../../db/util/dbUserUtil";
import PetCheatUtil from "../../object/util/petCheatUtil";
import ServerRoomManager from "../../room/serverRoomManager";
import SpawnHotspotUtil from "../../room/util/spawnHotspotUtil";
import { IS_DEV_SERVER } from "../../system/serverConstants";
import IdleDepartureUtil from "../../user/util/idleDepartureUtil";
import UserSessionUtil from "../../user/util/userSessionUtil";
import FakePlayerLines from "../data/fakePlayerLines";
import AgentAppearance from "../types/agentAppearance";
import AgentBox from "../types/agentBox";
import AgentFace from "../types/agentFace";
import AgentObjectRequest from "../types/agentObjectRequest";
import AgentUserContext from "../types/agentUserContext";
import FakePlayer from "../types/fakePlayer";
import AgentAppearanceUtil from "./agentAppearanceUtil";
import AgentBlockUtil from "./agentBlockUtil";
import AgentBodyUtil from "./agentBodyUtil";
import AgentGridUtil from "./agentGridUtil";
import AgentInventoryUtil from "./agentInventoryUtil";
import AgentObjectUtil from "./agentObjectUtil";
import AgentPresenceUtil from "./agentPresenceUtil";
import AgentRoomUtil from "./agentRoomUtil";
import AgentSignalUtil from "./agentSignalUtil";
import AgentToolUtil from "./agentToolUtil";
import PlayerLookUtil from "./playerLookUtil";

// Who they are: members, each with an account of its own, found again by its email.
export const FAKE_PLAYER_NAMES = ["FakePlayer1", "FakePlayer2", "FakePlayer3", "FakePlayer4", "FakePlayer5",
    "FakePlayer6"];
// How far from everyone in the room one is put down at the least as it comes in, in world units.
export const FAKE_PLAYER_ARRIVAL_GAP = 4;
// The nearest one walks to anyone real of its own accord, in world units.
export const FAKE_PLAYER_PERSON_GAP = 5;
// Seconds one rests between two things it does, and types before it says a line.
export const FAKE_PLAYER_REST_SECONDS_MIN = 10;
export const FAKE_PLAYER_REST_SECONDS_MAX = 45;
// Seconds from its setting off for one of its rooms to its setting off for another.
export const FAKE_PLAYER_STAY_SECONDS_MIN = 60;
export const FAKE_PLAYER_STAY_SECONDS_MAX = 180;
export const FAKE_PLAYER_TYPING_SECONDS_MIN = 1.5;
export const FAKE_PLAYER_TYPING_SECONDS_MAX = 4;
// Seconds it shows itself editing before what it builds appears, and again after.
export const FAKE_PLAYER_EDIT_SECONDS_MIN = 1;
export const FAKE_PLAYER_EDIT_SECONDS_MAX = 3;
// How long a walk it sets off on at most, and how far from itself it builds, in world units.
const WANDER_DISTANCE = 16;
const BUILD_DISTANCE = 3;
// How many layers above its feet it hangs things, and how many cells off it looks for a wall to hang them on.
const EYE_LAYERS = 3;
const WALL_SEARCH_CELLS = 12;
// How many things of its own it leaves in a room: at that many, it takes the oldest away instead of adding one.
export const FAKE_PLAYER_MAX_PIECES = 4;
// How often it answers someone who has just said something within earshot.
export const FAKE_PLAYER_REPLY_CHANCE = 0.6;
// Seconds they stay in the game once nobody real is in any room (a page reloading is back well within it).
export const FAKE_PLAYER_LINGER_SECONDS = 60;
// How many pets they own among them at least: each as many as sharing those out evenly gives it.
export const FAKE_PLAYER_PETS = 2;

// What one builds, each as often as it is listed, by the name an agent gives its type (see AgentObjectUtil).
export const FAKE_PLAYER_PIECE_KINDS = ["block", "block", "block", "canvas", "canvas", "prop", "prop", "lamp", "fan"];
// The kind of picture each of those shows (see AgentObjectUtil.findPictures).
const PICTURE_KINDS: {[pieceKind: string]: string} = {canvas: "painting", prop: "object"};

// Thrown through whatever a fake player was doing when it left, so that none of it goes on.
const GONE = new Error("The fake player has left.");

const playerTypeIndex = ObjectTypeConfigMap.getIndexByType("Player");
const doorTypeIndex = ObjectTypeConfigMap.getIndexByType("Door");

const fakePlayers = new Map<string, FakePlayer>();
// Those on their way into a room, by user ID; all of them coming in, while they are; and those still on their way out.
const arriving = new Set<string>();
let entering: Promise<number> | undefined = undefined;
let leaving: Promise<unknown> = Promise.resolve();
// The pictures of each kind, by their ids, once asked for.
const pictureIdsByKind: {[kind: string]: string[]} = {};

// What one does next, each as often as its weight among them all.
export const FAKE_PLAYER_ACTIONS: {name: string, weight: number, act: (fake: FakePlayer) => Promise<unknown>}[] = [
    {name: "wander", weight: 6, act: wander},
    {name: "visit", weight: 2, act: visit},
    {name: "chat", weight: 3, act: chat},
    {name: "build", weight: 4, act: build},
    {name: "collectBill", weight: 1, act: collectBill},
    {name: "changeLook", weight: 1, act: changeLook},
];

// A dev server's fake players, for trying what several people at once bring about (see TestEnvUtil): users with no
// one behind them, present as agents are (see AgentUserContext), who now and then walk about, talk, build or change how
// they look, at random, through the tools an agent plays by, each with pets of its own, which the server plays. Shared
// out evenly among their rooms at first, each keeps moving from one to another. None walks up to anyone real. They are
// told apart from people by their names alone, and no helper or pet answers them (see HelperAgentUtil.hear).
const FakePlayerUtil =
{
    isFakePlayer: (userID: string): boolean =>
    {
        return fakePlayers.has(userID) || arriving.has(userID);
    },
    getFakePlayers: (): FakePlayer[] =>
    {
        return [...fakePlayers.values()];
    },
    // Brings into the rooms, by turns, those of them not in the game, each as a person arriving, but put down somewhere
    // about its room (see pickArrival). Asked again meanwhile, it is the same coming in. How many came in.
    enter: (roomIDs: string[]): Promise<number> =>
    {
        if (!IS_DEV_SERVER || roomIDs.length == 0)
            return Promise.resolve(0);
        entering ??= enterAll(roomIDs).finally(() => {
            entering = undefined;
        });
        return entering;
    },
    // Sends them all out of the game. What they built stays.
    dismissAll: async (): Promise<void> =>
    {
        // Those on their way in are in first, and go with the rest.
        await entering?.catch(() => {});
        await Promise.all([...fakePlayers.values()].map(dismiss));
    },
    // Has each go on with what it is doing, or start on the next thing, by the time since the last flush (see
    // SocketsServer).
    stepAll: (elapsedSeconds: number): void =>
    {
        for (const fake of [...fakePlayers.values()])
        {
            try
            {
                step(fake, elapsedSeconds);
            }
            catch (err)
            {
                console.error(`FakePlayerUtil.stepAll :: (userID = ${fake.ctx.user.id}) Error: ${ErrorUtil.getErrorMessage(err)}`);
            }
        }
    },
}

async function enterAll(roomIDs: string[]): Promise<number>
{
    // One only just sent out is out before it comes in again.
    await leaving;
    let entered = 0;
    for (const [i, userName] of FAKE_PLAYER_NAMES.entries())
    {
        const roomID = roomIDs[i % roomIDs.length];
        if ([...fakePlayers.values()].some(fake => fake.ctx.user.userName == userName))
            continue;
        const dbUser = await findOrCreateAccount(userName);
        if (dbUser == undefined)
            continue;
        const ctx = new AgentUserContext(DBUserUtil.fromDBType(dbUser), dbUser.funnel ?? "",
            DBUserUtil.getLoginCount(dbUser), dbUser.inventory ?? {}, dbUser.homeRents ?? [], "");
        arriving.add(ctx.user.id);
        try
        {
            if (!await UserSessionUtil.admit(ctx))
                continue;
            const result = await ServerRoomManager.changeUserRoom(ctx, roomID, false, false, false, "", "",
                pickArrival(roomID));
            if (result.type != "success")
            {
                await AgentPresenceUtil.leave(ctx);
                continue;
            }
            fakePlayers.set(ctx.user.id, {ctx, roomIDs, stay: drawStay(), busy: false, rest: drawBetween(
                FAKE_PLAYER_REST_SECONDS_MIN, FAKE_PLAYER_REST_SECONDS_MAX), alone: 0, dressed: false, pieces: []});
            PetCheatUtil.giveOwn(ctx, Math.ceil(FAKE_PLAYER_PETS / FAKE_PLAYER_NAMES.length));
            ++entered;
        }
        finally
        {
            arriving.delete(ctx.user.id);
        }
    }
    return entered;
}

// Where one is put down as it comes in, facing any way: somewhere on the floor that whoever comes in by the door can
// walk to, out of every doorway and a gap from everyone. Undefined where there is no such place: it comes in by the door.
function pickArrival(roomID: string): ObjectTransform | undefined
{
    const room = ServerRoomManager.roomRuntimeMemories[roomID]?.room;
    if (room == undefined)
        return undefined;
    const voxels = room.voxelGrid.voxels;
    const isOpen = ObjectObstacleUtil.getClearance(room.objectById);
    const start = VoxelPathUtil.findStandingVertexNear(voxels,
        VoxelPathUtil.feetOf(SpawnHotspotUtil.pickSpawnTransform(room, "").pos), undefined, isOpen);
    if (start == undefined)
        return undefined;
    const others = Object.values(room.objectById).filter(obj => obj.objectTypeIndex == playerTypeIndex)
        .map(obj => obj.transform.pos);
    const pos = pick(VoxelPathUtil.findReach(voxels, start, Infinity, undefined, isOpen).vertices
        .map(vertex => Vector3DUtil.add(VoxelPathUtil.toWorld(vertex), {x: 0, y: 0.5 * PLAYER_HEIGHT, z: 0}))
        .filter(spot => others.every(other => Math.hypot(other.x - spot.x, other.z - spot.z) >= FAKE_PLAYER_ARRIVAL_GAP)
            && DoorEntranceUtil.getWalk(room, spot) == undefined));
    if (pos == undefined)
        return undefined;
    const yaw = 2 * Math.PI * Math.random();
    return new ObjectTransform(pos, {x: Math.sin(yaw), y: 0, z: Math.cos(yaw)}, {...UNIT_VEC3});
}

async function findOrCreateAccount(userName: string): Promise<DBUser | undefined>
{
    const email = `${userName.toLowerCase()}@test.com`;
    const found = await DBSearchUtil.users.withEmail(email);
    if (!found.success)
        return undefined;
    if (found.data.length > 0)
        return found.data[0];
    // In no single-player mode: it comes straight into a room, with no tutorial to play first.
    const created = await DBUserUtil.createUser(userName, UserTypeEnumMap.Member, email, "");
    const userID = created.success ? created.data[0]?.id : undefined;
    return (userID == undefined) ? undefined : await DBUserUtil.findUserById(userID) ?? undefined;
}

async function dismiss(fake: FakePlayer): Promise<void>
{
    fakePlayers.delete(fake.ctx.user.id);
    const left = AgentPresenceUtil.leave(fake.ctx);
    leaving = Promise.allSettled([leaving, left]);
    await left;
}

function step(fake: FakePlayer, elapsedSeconds: number): void
{
    fake.alone = isAnyoneRealAround() ? 0 : fake.alone + elapsedSeconds;
    // Sent out of the game, or left with nobody to play for. (On its way from one room to another, it is in none.)
    const isOutOfRooms = !fake.busy && ServerRoomManager.currentRoomIDByUserID[fake.ctx.user.id] == undefined;
    if (fake.ctx.isClosed() || isOutOfRooms || fake.alone > FAKE_PLAYER_LINGER_SECONDS)
    {
        void dismiss(fake);
        return;
    }
    // An agent is kept present by its requests, and it makes none (see AgentUserContext.isConnected).
    fake.ctx.noteRequest();
    fake.stay -= elapsedSeconds;
    if (fake.pause != undefined)
    {
        fake.pause.left -= elapsedSeconds;
        if (fake.pause.left <= 0)
        {
            const {resume} = fake.pause;
            fake.pause = undefined;
            resume();
        }
        return;
    }
    if (!fake.busy)
    {
        fake.rest -= elapsedSeconds;
        if (fake.stay <= 0)
            void act(fake, changeRoom);
        else if (fake.rest <= 0)
            void act(fake, pickAction(fake));
    }
    // A walk only just begun too: its body takes no step before this (see SocketsServer).
    if (isWalkingUpToSomeone(fake))
        AgentBodyUtil.stop(fake.ctx);
}

// In whichever room: whoever is in another one finds the game going on in this one too.
function isAnyoneRealAround(): boolean
{
    return Object.keys(ServerRoomManager.currentRoomIDByUserID).some(userID => !FakePlayerUtil.isFakePlayer(userID));
}

// A look of its own first, since each arrives looking as every new player does. After that, an answer to a person who
// has just spoken near it, as often as not, or else one of its actions.
function pickAction(fake: FakePlayer): (fake: FakePlayer) => Promise<unknown>
{
    const speaker = takeSpeakerNearby(fake);
    if (!fake.dressed)
        return changeLook;
    if (speaker != undefined && Math.random() < FAKE_PLAYER_REPLY_CHANCE)
        return () => reply(fake, speaker);
    let left = Math.random() * FAKE_PLAYER_ACTIONS.reduce((sum, action) => sum + action.weight, 0);
    return (FAKE_PLAYER_ACTIONS.find(action => (left -= action.weight) < 0) ?? FAKE_PLAYER_ACTIONS[0]).act;
}

// Everything an action draws at random it draws before it first waits, so that a test holding the draw holds them all;
// but for where changeRoom comes in, which goes by who is there by then.
async function act(fake: FakePlayer, action: (fake: FakePlayer) => Promise<unknown>): Promise<void>
{
    fake.busy = true;
    // Its doing, as an agent's calls are an agent's (see IdleDepartureUtil).
    IdleDepartureUtil.noteAgentCall(fake.ctx);
    try
    {
        await action(fake);
    }
    catch (err)
    {
        if (err != GONE)
            console.error(`FakePlayerUtil.act :: (userID = ${fake.ctx.user.id}) Error: ${ErrorUtil.getErrorMessage(err)}`);
    }
    finally
    {
        fake.busy = false;
        fake.rest = drawBetween(FAKE_PLAYER_REST_SECONDS_MIN, FAKE_PLAYER_REST_SECONDS_MAX);
    }
}

function wander(fake: FakePlayer): Promise<unknown>
{
    // (The first is where it stands.)
    const goal = pick(getReach(fake, WANDER_DISTANCE)?.vertices.slice(1) ?? []);
    return (goal == undefined) ? Promise.resolve() : during(fake, AgentBodyUtil.walk(fake.ctx, goal));
}

// Walks up to another of its own kind and greets it, or wanders where it is the only one.
async function visit(fake: FakePlayer): Promise<void>
{
    const who = pick(getOtherPlayers(fake).filter(player => fakePlayers.has(player.sourceUserID)))?.sourceUserName;
    const greeting = pick(FakePlayerLines.greetings);
    const typingSeconds = drawBetween(FAKE_PLAYER_TYPING_SECONDS_MIN, FAKE_PLAYER_TYPING_SECONDS_MAX);
    if (who == undefined || greeting == undefined)
    {
        await wander(fake);
        return;
    }
    const walked = await during(fake, AgentToolUtil.walkTo(fake.ctx, {person: who})) as {outcome?: string};
    if (walked.outcome == "arrived")
        await speak(fake, greeting, typingSeconds);
}

// Moves on to another of its rooms: out by a door that leads there, or from as near one as it gets (someone real may
// stand by it), and in as at first, never by the door, where it would step out right in front of whoever is there. How
// long it stays is counted from its setting off.
async function changeRoom(fake: FakePlayer): Promise<void>
{
    const room = AgentRoomUtil.getCurrentRoom(fake.ctx);
    const me = AgentRoomUtil.getMyPlayer(fake.ctx);
    const roomID = pick(fake.roomIDs.filter(id => id != room?.id));
    const door = pick(Object.values(room?.objectById ?? {}).filter(obj => obj.objectTypeIndex == doorTypeIndex
        && DoorObjectTypeConfig.util.getDestinationRoomId(obj) == roomID));
    fake.stay = drawStay();
    if (roomID == undefined)
        return;
    if (door != undefined && me != undefined)
    {
        const [front] = DoorEntranceUtil.getWalkIn(door, me.transform.pos);
        await during(fake, AgentToolUtil.walkTo(fake.ctx, AgentGridUtil.toGridPosition(VoxelPathUtil.feetOf(front.pos))));
    }
    await during(fake, ServerRoomManager.changeUserRoom(fake.ctx, roomID, true, true, false, "", door?.objectId,
        pickArrival(roomID)));
}

function drawStay(): number
{
    return drawBetween(FAKE_PLAYER_STAY_SECONDS_MIN, FAKE_PLAYER_STAY_SECONDS_MAX);
}

async function chat(fake: FakePlayer): Promise<void>
{
    const line = pick(FakePlayerLines.chatter);
    const typingSeconds = drawBetween(FAKE_PLAYER_TYPING_SECONDS_MIN, FAKE_PLAYER_TYPING_SECONDS_MAX);
    if (line != undefined)
        await speak(fake, line, typingSeconds);
}

async function reply(fake: FakePlayer, who: string): Promise<void>
{
    const line = pick(FakePlayerLines.replies);
    const typingSeconds = drawBetween(FAKE_PLAYER_TYPING_SECONDS_MIN, FAKE_PLAYER_TYPING_SECONDS_MAX);
    if (line == undefined)
        return;
    await during(fake, AgentToolUtil.face(fake.ctx, {person: who}));
    await speak(fake, line, typingSeconds);
}

// Types for a while, as a person does, then says the line.
async function speak(fake: FakePlayer, line: string, typingSeconds: number): Promise<void>
{
    await during(fake, AgentToolUtil.typing(fake.ctx, true));
    await during(fake, pause(fake, typingSeconds));
    await during(fake, AgentToolUtil.say(fake.ctx, line));
}

// Shows itself editing, as a person in edit mode does, while it adds one thing near it; or, with as many things of its
// own in the room as it leaves there, or nowhere to add one, takes its oldest away.
async function build(fake: FakePlayer): Promise<void>
{
    const roomID = ServerRoomManager.currentRoomIDByUserID[fake.ctx.user.id];
    const numPiecesHere = fake.pieces.filter(piece => piece.roomID == roomID).length;
    const piece = (numPiecesHere < FAKE_PLAYER_MAX_PIECES) ? planPiece(fake) : undefined;
    const secondsBefore = drawBetween(FAKE_PLAYER_EDIT_SECONDS_MIN, FAKE_PLAYER_EDIT_SECONDS_MAX);
    const secondsAfter = drawBetween(FAKE_PLAYER_EDIT_SECONDS_MIN, FAKE_PLAYER_EDIT_SECONDS_MAX);
    await during(fake, showActivity(fake, SpeakerActivityEnumMap.Editing));
    try
    {
        await during(fake, pause(fake, secondsBefore));
        if (piece == undefined)
            await during(fake, removeOldestPiece(fake));
        else
            await during(fake, addPiece(fake, piece));
        await during(fake, pause(fake, secondsAfter));
    }
    finally
    {
        if (!fake.ctx.isClosed())
            await showActivity(fake, SpeakerActivityEnumMap.None);
    }
}

function collectBill(fake: FakePlayer): Promise<unknown>
{
    return during(fake, AgentInventoryUtil.collectBill(fake.ctx));
}

// Each part a shape it holds and a color, picked from what an agent is told its look can take.
async function changeLook(fake: FakePlayer): Promise<void>
{
    fake.dressed = true;
    const told = AgentAppearanceUtil.look(fake.ctx) as {shapes?: {[part: string]: string[]},
        locked_shapes?: {[part: string]: number[]}, part_colors?: string[], eye_colors?: string[]};
    const request: AgentAppearance = {};
    for (const [part, names] of Object.entries(told.shapes ?? {}))
    {
        const held = names.map((_, index) => index + 1).filter(shape => !told.locked_shapes?.[part]?.includes(shape));
        request[part] = {shape: pick(held), color: pick(told.part_colors ?? [])};
    }
    request[PlayerLookUtil.EYES] = {color: pick(told.eye_colors ?? [])};
    await during(fake, AgentAppearanceUtil.change(fake.ctx, request));
}

function showActivity(fake: FakePlayer, activity: SpeakerActivity): Promise<unknown>
{
    const me = AgentRoomUtil.getMyPlayer(fake.ctx);
    return (me == undefined) ? Promise.resolve() : AgentSignalUtil.send(fake.ctx, "setObjectMetadataSignal",
        new SetObjectMetadataSignal(me.roomID, me.objectId, ObjectMetadataKeyEnumMap.Activity, activity));
}

// What it would add, and where: a block on open floor near it, or something on the nearest wall. None where there is
// no place for it.
function planPiece(fake: FakePlayer): {box?: AgentBox, request?: AgentObjectRequest} | undefined
{
    const kind = pick(FAKE_PLAYER_PIECE_KINDS);
    if (kind == undefined || kind == "block")
    {
        const box = findOpenFloor(fake);
        return (box == undefined) ? undefined : {box};
    }
    const on = findWallNearby(fake);
    const pictureKind = PICTURE_KINDS[kind];
    const picture = (pictureKind == undefined) ? undefined : pick(getPictureIds(pictureKind));
    return (on == undefined || (pictureKind != undefined && picture == undefined)) ? undefined
        : {request: {type: kind, on, picture}};
}

async function addPiece(fake: FakePlayer, piece: {box?: AgentBox, request?: AgentObjectRequest}): Promise<void>
{
    const roomID = ServerRoomManager.currentRoomIDByUserID[fake.ctx.user.id];
    if (piece.box != undefined)
    {
        const result = await AgentBlockUtil.placeBlocks(fake.ctx, piece.box) as {placed?: number};
        if ((result.placed ?? 0) > 0)
            fake.pieces.push({roomID, box: piece.box});
    }
    else if (piece.request != undefined)
    {
        const result = await AgentObjectUtil.addObject(fake.ctx, piece.request) as {added?: {id?: string}};
        if (result.added?.id != undefined)
            fake.pieces.push({roomID, objectId: result.added.id});
    }
}

// Of those in the room it is in. Whatever hangs on a block of its own goes with it, where it may remove that.
async function removeOldestPiece(fake: FakePlayer): Promise<void>
{
    const roomID = ServerRoomManager.currentRoomIDByUserID[fake.ctx.user.id];
    const piece = fake.pieces.find(built => built.roomID == roomID);
    fake.pieces = fake.pieces.filter(built => built != piece);
    if (piece?.box != undefined)
        await AgentBlockUtil.removeBlocks(fake.ctx, piece.box, true);
    else if (piece?.objectId != undefined)
        await AgentObjectUtil.removeObject(fake.ctx, piece.objectId);
}

// A cell on the floor near it, though not under it, with nothing in the cells around: a block there is in nobody's way.
function findOpenFloor(fake: FakePlayer): AgentBox | undefined
{
    const room = AgentRoomUtil.getCurrentRoom(fake.ctx);
    const reach = getReach(fake, BUILD_DISTANCE);
    if (room == undefined || reach == undefined)
        return undefined;
    const voxels = room.voxelGrid.voxels;
    const isFilled = (row: number, column: number, layer: number) =>
        VoxelQueryUtil.isVoxelBlockPresentAt(voxels, row, column, layer);
    const spot = pick(reach.vertices.filter(({row, col, layer}) => {
        if (Math.abs(row - reach.start.row) <= 1 && Math.abs(col - reach.start.col) <= 1)
            return false;
        if (layer > COLLISION_LAYER_MIN && !isFilled(row, col, layer - 1))
            return false;
        return [-1, 0, 1].every(rowOffset => [-1, 0, 1].every(columnOffset =>
            !isFilled(row + rowOffset, col + columnOffset, layer)));
    }));
    return (spot == undefined) ? undefined : {rows: [spot.row], columns: [spot.col], layers: [spot.layer]};
}

// A side of the first block met level with its eyes, looking one of the four ways along the grid from where it stands.
function findWallNearby(fake: FakePlayer): AgentFace | undefined
{
    const room = AgentRoomUtil.getCurrentRoom(fake.ctx);
    const me = AgentRoomUtil.getMyPlayer(fake.ctx);
    if (room == undefined || me == undefined)
        return undefined;
    const at = AgentGridUtil.toGridPosition(VoxelPathUtil.feetOf(me.transform.pos));
    const layer = at.layer + EYE_LAYERS;
    if (layer > COLLISION_LAYER_MAX)
        return undefined;
    const faces: AgentFace[] = [];
    for (const side of AgentGridUtil.sides)
    {
        // A side shows to whoever looks the way opposite to the one it faces.
        const out = AgentGridUtil.getSideDir(side);
        if (out.y != 0)
            continue;
        for (let cells = 1; cells <= WALL_SEARCH_CELLS; ++cells)
        {
            const row = at.row - cells * out.z;
            const column = at.column - cells * out.x;
            if (VoxelQueryUtil.isVoxelBlockPresentAt(room.voxelGrid.voxels, row, column, layer))
            {
                faces.push({row, column, layer, side});
                break;
            }
        }
    }
    return pick(faces);
}

function getPictureIds(pictureKind: string): string[]
{
    pictureIdsByKind[pictureKind] ??= (AgentObjectUtil.findPictures("", pictureKind, Infinity) as
        {pictures: {id: string}[]}).pictures.map(picture => picture.id);
    return pictureIdsByKind[pictureKind];
}

// Where it can walk to from where it stands, by a walk no longer than that which keeps clear of anyone real: nowhere,
// beside one.
function getReach(fake: FakePlayer, maxDistance: number): VoxelReach | undefined
{
    const room = AgentRoomUtil.getCurrentRoom(fake.ctx);
    const me = AgentRoomUtil.getMyPlayer(fake.ctx);
    if (room == undefined || me == undefined)
        return undefined;
    const voxels = room.voxelGrid.voxels;
    const isOpen = ObjectObstacleUtil.getClearance(room.objectById);
    const start = VoxelPathUtil.findStandingVertexNear(voxels, VoxelPathUtil.feetOf(me.transform.pos), undefined, isOpen);
    const people = getPeopleFeet(fake);
    return (start == undefined) ? undefined : VoxelPathUtil.findReach(voxels, start, maxDistance, vertex =>
        people.every(feet => getDistance(feet, VoxelPathUtil.toWorld(vertex)) >= FAKE_PLAYER_PERSON_GAP), isOpen);
}

// Whether what is left of its walk brings it nearer to someone real than it may walk, and than it already is: it goes on
// away from one who has come up to it.
function isWalkingUpToSomeone(fake: FakePlayer): boolean
{
    const me = AgentRoomUtil.getMyPlayer(fake.ctx);
    const walk = fake.ctx.motion?.walk;
    if (me == undefined || walk == undefined)
        return false;
    const at = VoxelPathUtil.feetOf(me.transform.pos);
    const way = [at, ...walk.waypoints.slice(walk.next)];
    return getPeopleFeet(fake).some(feet => {
        const nearest = Math.min(...way.slice(1).map((to, i) => getDistanceToLine(feet, way[i], to)));
        return nearest < FAKE_PLAYER_PERSON_GAP && nearest < getDistance(feet, at);
    });
}

// The players it sees in its room, as an agent does: every other but a ghost (see AdminPrefsUtil).
function getOtherPlayers(fake: FakePlayer): AddObjectSignal[]
{
    const room = AgentRoomUtil.getCurrentRoom(fake.ctx);
    return (room == undefined) ? [] : Object.values(room.objectById).filter(obj => obj.objectTypeIndex == playerTypeIndex
        && obj.sourceUserID != fake.ctx.user.id && !AdminPrefsUtil.isGhost(obj));
}

// Those of them who are real.
function getPeople(fake: FakePlayer): AddObjectSignal[]
{
    return getOtherPlayers(fake).filter(player => !FakePlayerUtil.isFakePlayer(player.sourceUserID));
}

function getPeopleFeet(fake: FakePlayer): Vec3[]
{
    return getPeople(fake).map(person => VoxelPathUtil.feetOf(person.transform.pos));
}

// The last person to have said something within earshot since it last did anything, by name: no pet, no helper, and
// none of its own kind, who would go on answering one another.
function takeSpeakerNearby(fake: FakePlayer): string | undefined
{
    const me = AgentRoomUtil.getMyPlayer(fake.ctx);
    const people = getPeople(fake);
    const spoken = fake.ctx.inbox.take().filter(event => event.kind == "speech" && !event.whoIsPet).reverse();
    if (me == undefined)
        return undefined;
    return spoken.find(event => people.some(player => player.sourceUserName == event.who
        && Vector3DUtil.distSqr(player.transform.pos, me.transform.pos) <= HEARING_DISTANCE * HEARING_DISTANCE))?.who;
}

// What a fake player waits for, which it goes on from only while it is still in the game.
async function during<T>(fake: FakePlayer, waitedFor: Promise<T>): Promise<T>
{
    const result = await waitedFor;
    if (fake.ctx.isClosed())
        throw GONE;
    return result;
}

// A wait of so many seconds of the stepped time (see step).
function pause(fake: FakePlayer, seconds: number): Promise<void>
{
    return new Promise(resume => {
        fake.pause = {left: seconds, resume};
    });
}

function getDistance(a: Vec3, b: Vec3): number
{
    return Math.sqrt(Vector3DUtil.distSqr(a, b));
}

// From a point to the nearest one of a straight line between two others.
function getDistanceToLine(point: Vec3, from: Vec3, to: Vec3): number
{
    const line = Vector3DUtil.subtract(to, from);
    const along = Vector3DUtil.dot(Vector3DUtil.subtract(point, from), line) / (Vector3DUtil.lengthSqr(line) || 1);
    return getDistance(point, Vector3DUtil.add(from, Vector3DUtil.scale(line, NumUtil.clampInRange(along, 0, 1))));
}

function drawBetween(min: number, max: number): number
{
    return min + Math.random() * (max - min);
}

function pick<T>(list: T[]): T | undefined
{
    return list[Math.floor(Math.random() * list.length)];
}

export default FakePlayerUtil;
