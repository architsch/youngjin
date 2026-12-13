/**
 * Scenario tests: cannon balls as a browser shows them (see CannonBallGameObject), flown through a real room's physics
 * with what draws them stood in for — flying by the clock between the server's words, as the server flies them; passing
 * through other balls; bouncing at once off a mirror, an NPC, a cannon or a block (the room's own floor as one), as the
 * server's does, the faster for it, with the server's word of it moving it by nothing, a bounce the server never tells
 * of taken back (off a block, with whatever else it meets from then on passed), and no burst shown meanwhile on what it
 * leads to; each bounce shown once, where the ball then is, as it is made here or as the server's word tells of one
 * made by its ball alone; shown bursting at once on the next block after as many in a row as it may bounce off, once,
 * with the server's word of it bringing only what the blast did; waiting at a body for that word, and no longer than a
 * moment; taken up again where the server has one that a burst was shown of too soon; and a word that turns one drawn
 * without a jump. And what a blast does to the bodies this browser moves (see CannonBlastThrowUtil), the user's own
 * player among them: thrown as the server throws an agent's, the way the server tells if the ball itself struck them
 * and away from the burst if not, with a shake of the view in play mode alone. And the user's own pets, which this
 * browser plays (see PetDriverUtil), frightened at each bounce it shows and each burst. And a cannon's counters (see
 * CannonGameObject), whose digits dim as the camera goes farther from it, and turn red and blink when few balls are
 * left, and are gone once it is told it is scrap: its parts lie wrecked from then on, on whichever face it is moved to,
 * which is told once. And a cannon's switch: thrown by anyone's click on it in play mode, where it is never selected,
 * scrap or not, as in edit mode it is; told of as someone throws it, and not as it switches itself off; with its sleep
 * gone out of the air as it wakes.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as THREE from "three";

// The game objects this browser has, by object id: one it moves itself has a Rigidbody.
const me = vi.hoisted(() => ({userID: "me", userType: 0, playerObjectId: "my-player", position: {x: 0, y: 0, z: 0}, roomID: "cannon-room",
    room: undefined as unknown,
    gameObjects: {} as {[objectId: string]: {params: {objectId: string}, position: {x: number, y: number, z: number},
        components: {rigidbody?: object}, isSpawned?: () => boolean}}}));
vi.mock("../../../src/client/app", () => ({default: {getUser: () => ({id: me.userID, userType: me.userType}),
    getCurrentRoom: () => me.room, getWatchedUserID: () => ""}}));
vi.mock("../../../src/client/object/clientObjectManager", () => ({default: {
    getMyPlayer: () => me.gameObjects[me.playerObjectId], getObjectById: (objectId: string) => me.gameObjects[objectId],
    setObjectTransform() {}, setObjectMetadata: () => false}}));
vi.mock("../../../src/client/graphics/graphicsManager", async () => {
    const THREE = await import("three");
    const camera = new THREE.PerspectiveCamera();
    return {default: {getCamera: () => camera, addObjectToScene() {}}};
});
// What draws an object and collides as it.
vi.mock("../../../src/client/object/factories/objectComponentFactory", () => ({default: {
    createComponent: () => ({hidden: false, setHidden(hidden: boolean) { this.hidden = hidden; }})}}));
vi.mock("../../../src/client/networking/client/socketsClient", () => ({default: {emitSetObjectPathSignal() {},
    emitSetObjectMetadataSignal() {}}}));
// A cannon's gears, which sound nothing here.
vi.mock("../../../src/client/audio/audioManager", () => ({default: {}}));
vi.mock("../../../src/client/graphics/types/gizmo/voxelQuadSelection", () => ({default: class {}}));
vi.mock("../../../src/client/graphics/types/gizmo/objectSelection", () => ({default: class { static trySelect() { return true; } }}));

import { createTestRoom } from "../helpers/roomContent";
import App from "../../../src/client/app";
import SocketsClient from "../../../src/client/networking/client/socketsClient";
import ClientObjectManager from "../../../src/client/object/clientObjectManager";
import ClientEventHistoryUtil from "../../../src/client/system/util/clientEventHistoryUtil";
import ObjectSelection from "../../../src/client/graphics/types/gizmo/objectSelection";
import "../../../src/client/object/types/objectTypeClientConfig/cannonObjectTypeClientConfig";
import CannonBallGameObject, { MAX_BOUNCES_PER_STEP, MAX_HELD_SECONDS, MAX_UNCONFIRMED_SECONDS,
    MAX_UNTOLD_BOUNCE_SECONDS, SETTLE_RATE } from "../../../src/client/object/types/gameObject/cannonBallGameObject";
import CannonGameObject, { COUNTER_BLINK_SECONDS, COUNTER_DIM_END_DISTANCE, COUNTER_DIM_START_DISTANCE,
    COUNTER_WARNING_BALLS } from "../../../src/client/object/types/gameObject/cannonGameObject";
import GraphicsManager from "../../../src/client/graphics/graphicsManager";
import CannonCompositionConstants from "../../../src/shared/graphics/mesh/composition/types/compositionConstants/cannonCompositionConstants";
import CannonCompositionUtil from "../../../src/shared/graphics/mesh/composition/util/cannonCompositionUtil";
import CannonAimUtil from "../../../src/shared/object/util/cannonAimUtil";
import CannonStateUtil from "../../../src/shared/object/util/cannonStateUtil";
import QuarterTurnsUtil from "../../../src/shared/object/util/quarterTurnsUtil";
import "../../../src/client/object/util/cannonBlastThrowUtil";
import PetDriverUtil from "../../../src/client/object/util/petDriverUtil";
import { cameraShakeObservable, cannonBallBounceObservable, cannonBallBurstObservable, cannonBlastObservable,
    cannonScrappedObservable, cannonSwitchedObservable, gameModeObservable, playModeSelectionObservable, roomChangedObservable,
    updateObservable } from "../../../src/client/system/clientObservables";
import { CannonPhaseEnumMap } from "../../../src/shared/object/types/cannonPhase";
import CannonState from "../../../src/shared/object/types/cannonState";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectGroup from "../../../src/shared/object/types/objectGroup";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import { CANNON_BALL_BOUNCE_BOOST, CANNON_BALL_MAX_SPEED, CANNON_BALL_RADIUS, CANNON_BALL_SPEED,
    CANNON_BALL_VOXEL_BOUNCES_IN_A_ROW } from "../../../src/shared/object/types/objectTypeConfig/cannonBallObjectTypeConfig";
import { PLAYER_HEIGHT, PLAYER_RADIUS_XZ } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import CannonBallStateUtil from "../../../src/shared/object/util/cannonBallStateUtil";
import CannonBlastUtil from "../../../src/shared/object/util/cannonBlastUtil";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import PetBehaviorUtil, { PET_BLAST_FRIGHT, PET_BOUNCE_FRIGHT } from "../../../src/shared/object/util/petBehaviorUtil";
import PetBodyUtil from "../../../src/shared/object/util/petBodyUtil";
import PetIdentityUtil from "../../../src/shared/object/util/petIdentityUtil";
import PhysicsManager from "../../../src/shared/physics/physicsManager";
import PhysicsColliderStateUtil from "../../../src/shared/physics/util/physicsColliderStateUtil";
import AABB3 from "../../../src/shared/math/types/aabb3";
import Vec3 from "../../../src/shared/math/types/vec3";
import Vector3DUtil from "../../../src/shared/math/util/vector3DUtil";
import Room from "../../../src/shared/room/types/room";
import RoomRuntimeMemory from "../../../src/shared/room/types/roomRuntimeMemory";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import { COLLISION_LAYER_HEIGHT, MAX_ROOM_X, MAX_ROOM_Z, STOREY_FLOOR_COLLISION_LAYER, UNIT_VEC3, VOXEL_CELL_SIZE }
    from "../../../src/shared/system/sharedConstants";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";

const ROOM_ID = me.roomID;
const BALL_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("CannonBall");
const PLAYER_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Player");
const MIRROR_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Mirror");
const NPC_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Npc");
const CANNON_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Cannon");
const PET_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Pet");
const STATE_KEY = ObjectMetadataKeyEnumMap.CannonState;
const FRAME_MS = 1000 / 60;
const STANDING_Y = 0.5 * PLAYER_HEIGHT;
// The height balls fly at across the lower storey, and where what they meet there stands, facing west.
const FLIGHT_Y = 2;
const BLOCK_X = 16;
const FACING_WEST: Vec3 = {x: -1, y: 0, z: 0};
const FACING_UP: Vec3 = {x: 0, y: 1, z: 0};
const EAST: Vec3 = {x: CANNON_BALL_SPEED, y: 0, z: 0};
// A ball that has bounced off this many blocks in a row bursts on the next.
const MOST_IN_A_ROW = CANNON_BALL_VOXEL_BOUNCES_IN_A_ROW;
const BOUNCES_OFF_BLOCKS = MOST_IN_A_ROW > 0;
// How finely a ball's place is kept in what the server tells of it.
const PLACE_STEP = 0.02;
// How long what is drawn takes to close all but a trace of however far it is from where the ball is.
const SETTLED_SECONDS = 10 / SETTLE_RATE;

let room: Room;
let bursts: Vec3[];
let bounced: {position: Vec3, normal: Vec3}[];
let blasts: {position: Vec3, hitObjectIds: string[], struck?: {objectId: string, heading: number}}[];
let shakes: number[];
let numBalls = 0;

// What the server tells of a ball: flying, having bounced so many times, the last so many of them off blocks; or burst.
function stateOf(pos: Vec3, vel: Vec3, burst?: {hitObjectIds: string[], struck?: {objectId: string, heading: number}},
    bounces: number = 0, voxelBouncesInARow: number = 0): string
{
    return CannonBallStateUtil.encode({pos, vel, exploded: burst != undefined, hitObjectIds: burst?.hitObjectIds ?? [],
        struck: burst?.struck, bounces, voxelBouncesInARow});
}

// A ball as the room sends one, with what draws it stood in for: as it was fired, or having bounced off so many blocks
// in a row.
async function makeBall(pos: Vec3, vel: Vec3 = EAST, voxelBouncesInARow: number = 0)
{
    const params = new AddObjectSignal(ROOM_ID, "", "", BALL_TYPE_INDEX, `ball-${++numBalls}`,
        new ObjectTransform({...pos}, {x: 1, y: 0, z: 0}, {...UNIT_VEC3}),
        {[STATE_KEY]: new EncodableByteString(stateOf(pos, vel, undefined, 0, voxelBouncesInARow))});
    room.objectGroup.addObject(params);
    const ball = new CannonBallGameObject(params);
    const shown = ball.components.instancedMeshComposer as unknown as {hidden: boolean};
    await ball.onSpawn();
    // What the server tells of it, under its one key.
    const tell = (value: string) => {
        params.metadata[STATE_KEY] = new EncodableByteString(value);
        ball.onSetMetadata(STATE_KEY, value);
    };
    const drawnAt = (): Vec3 => ({x: ball.obj.position.x, y: ball.obj.position.y, z: ball.obj.position.z});
    return {ball, tell, shown, drawnAt};
}

// Frames drawn over a while, each a sixtieth of a second after the last.
function fly(balls: CannonBallGameObject | CannonBallGameObject[], seconds: number): void
{
    for (let elapsed = 0; elapsed < 1000 * seconds - 0.001; elapsed += FRAME_MS)
    {
        vi.advanceTimersByTime(FRAME_MS);
        for (const ball of [balls].flat())
            ball.update(FRAME_MS / 1000);
    }
}

// Frames drawn until something has come about.
function flyUntil(ball: CannonBallGameObject, done: () => boolean, withinSeconds: number): void
{
    for (let elapsed = 0; !done(); elapsed += FRAME_MS / 1000)
    {
        if (elapsed > withinSeconds)
            throw new Error(`Still waiting after ${withinSeconds} seconds`);
        fly(ball, FRAME_MS / 1000);
    }
}

// Long enough for a ball to fly a way, which it never does slower than it was fired, with a few frames to spare.
function flightTime(distance: number): number
{
    return distance / CANNON_BALL_SPEED + 0.1;
}

// Blocks across the lower storey, from its floor to the slab over it, between two places along x and along z.
function placeBlocks(fromX: number, toX: number, fromZ: number = 0, toZ: number = MAX_ROOM_Z): void
{
    for (let x = fromX + 0.5 * VOXEL_CELL_SIZE; x < toX; x += VOXEL_CELL_SIZE)
    {
        for (let z = fromZ + 0.5 * VOXEL_CELL_SIZE; z < toZ; z += VOXEL_CELL_SIZE)
        {
            const voxel = VoxelQueryUtil.getVoxel(room.voxelGrid.voxels, VoxelQueryUtil.getVoxelRowFromWorldZ(z),
                VoxelQueryUtil.getVoxelColFromWorldX(x))!;
            voxel.blockLayerMask |= (1 << STOREY_FLOOR_COLLISION_LAYER) - 1;
        }
    }
}

// A wall of them a block thick, facing west across the balls' way, and where a ball's middle is as it touches it.
function placeWall(x: number = BLOCK_X, z: number = 12.5): Vec3
{
    placeBlocks(x, x + VOXEL_CELL_SIZE);
    return {x: x - CANNON_BALL_RADIUS, y: FLIGHT_Y, z};
}

function standPlayer(objectId: string, pos: Vec3): void
{
    const player = new AddObjectSignal(ROOM_ID, objectId, objectId, PLAYER_TYPE_INDEX, objectId,
        new ObjectTransform({...pos}, {x: 0, y: 0, z: 1}, {...UNIT_VEC3}));
    room.objectGroup.addObject(player);
    PhysicsManager.addObject(ROOM_ID, objectId, PLAYER_TYPE_INDEX,
        PhysicsColliderStateUtil.getObjectColliderState(PLAYER_TYPE_INDEX, player.transform)!);
}

// Something a ball bounces off, as the room sends it and physics has it: its box.
function stand(objectTypeIndex: number, objectId: string, pos: Vec3, facing: Vec3): AABB3
{
    const params = new AddObjectSignal(ROOM_ID, "", "", objectTypeIndex, objectId,
        new ObjectTransform({...pos}, {...facing}, {...UNIT_VEC3}));
    room.objectGroup.addObject(params);
    const colliderState = PhysicsColliderStateUtil.getObjectColliderState(objectTypeIndex, params.transform)!;
    PhysicsManager.addObject(ROOM_ID, objectId, objectTypeIndex, colliderState);
    return colliderState.hitbox;
}

// A mirror a unit square hanging across the balls' way, facing west, and where a ball's middle is as it touches the
// mirror's own.
function hangMirror(pos: Vec3 = {x: BLOCK_X, y: FLIGHT_Y, z: 12.5}): Vec3
{
    const box = stand(MIRROR_TYPE_INDEX, "a-mirror", pos, FACING_WEST);
    return {...pos, x: box.center.x - box.halfSize.x - CANNON_BALL_RADIUS};
}

// An NPC on the floor in the balls' way, at a place along x, with where a ball's middle is as it touches it head on,
// coming from the west, and from the east.
function standNpc(x: number, objectId: string = "an-npc"): {box: AABB3, west: Vec3, east: Vec3}
{
    const box = stand(NPC_TYPE_INDEX, objectId, {x, y: 0, z: 12}, FACING_UP);
    const reach = box.halfSize.x + CANNON_BALL_RADIUS;
    return {box, west: {x: box.center.x - reach, y: STANDING_Y, z: 12}, east: {x: box.center.x + reach, y: STANDING_Y, z: 12}};
}

// How a ball goes on from a bounce off something that stands still, which turns it some way: that way, faster by
// what a bounce adds, never past the most a ball goes, nor slower than it came.
function boosted(turned: Vec3): Vec3
{
    const speed = Vector3DUtil.length(turned);
    return Vector3DUtil.scale(turned,
        Math.max(speed, Math.min(speed + CANNON_BALL_BOUNCE_BOOST, CANNON_BALL_MAX_SPEED)) / speed);
}

// What stands in a ball's way: how it is put there, with where a ball's middle touches it, coming some way; and, of a
// ball wherever it is and however it goes, how soon it touches it, with the way out of it there.
interface Obstacle
{
    what: string;
    isBlock: boolean;
    way: Vec3;
    place: () => {touching: Vec3, strike: (pos: Vec3, vel: Vec3) => {seconds: number, out: Vec3}};
}

function flat(touching: Vec3, out: Vec3): ReturnType<Obstacle["place"]>
{
    return {touching, strike: (pos, vel) =>
        ({seconds: Vector3DUtil.dot(Vector3DUtil.subtract(touching, pos), out) / Vector3DUtil.dot(vel, out), out})};
}

const A_WALL: Obstacle = {what: "a block", isBlock: true, way: {x: 2, y: 0.1, z: -0.8},
    place: () => flat(placeWall(), FACING_WEST)};
const A_MIRROR: Obstacle = {what: "a mirror", isBlock: false, way: {x: 2, y: 0.1, z: -0.8},
    place: () => flat(hangMirror(), FACING_WEST)};
const OBSTACLES: Obstacle[] = [A_WALL, A_MIRROR,
    {what: "the room's own floor", isBlock: true, way: {x: 2, y: -0.3, z: -0.8},
        place: () => flat({x: 12, y: CANNON_BALL_RADIUS, z: 16}, FACING_UP)},
    // Low on its side, as the box it is.
    {what: "a cannon", isBlock: false, way: {x: 2, y: 0.1, z: -0.8}, place: () => {
        const box = stand(CANNON_TYPE_INDEX, "a-cannon", {x: BLOCK_X, y: 0, z: 12}, FACING_UP);
        return flat({x: box.center.x - box.halfSize.x - CANNON_BALL_RADIUS, y: box.center.y + 0.3, z: box.center.z}, FACING_WEST);
    }},
    // Off its side, well past its middle line, as a round body.
    {what: "an NPC", isBlock: false, way: {x: 1, y: 0, z: 0}, place: () => {
        const {box} = standNpc(BLOCK_X);
        const reach = box.halfSize.x + CANNON_BALL_RADIUS;
        const aside = 0.5 * reach;
        return {
            touching: {x: box.center.x - Math.sqrt(reach * reach - aside * aside), y: STANDING_Y, z: box.center.z + aside},
            strike: (pos, vel) => {
                const from = {x: pos.x - box.center.x, z: pos.z - box.center.z};
                const a = vel.x * vel.x + vel.z * vel.z, b = from.x * vel.x + from.z * vel.z;
                const seconds = (-b - Math.sqrt(b * b - a * (from.x * from.x + from.z * from.z - reach * reach))) / a;
                return {seconds, out: {x: (from.x + vel.x * seconds) / reach, y: 0, z: (from.z + vel.z * seconds) / reach}};
            },
        };
    }},
];
// What one bounces off as it was fired: not a block, where it may bounce off none.
const turnsFired = ({isBlock}: Obstacle) => !isBlock || BOUNCES_OFF_BLOCKS;
const asCases = (obstacles: Obstacle[]) => obstacles.map(obstacle => [obstacle.what, obstacle] as const);

// A ball let go a second's flight from an obstacle just put in its way: where it strikes that, the way out of it there,
// how it goes before and after a bounce off it, and where it then is at any moment since it was let go. (All worked out
// from what is told of it, its place and its speed being kept in steps.)
async function letGoAt({way, place}: Obstacle, voxelBouncesInARow: number = 0)
{
    const {touching, strike} = place();
    const speed = Vector3DUtil.scale(Vector3DUtil.normalize(way), CANNON_BALL_SPEED);
    const {pos, vel} = CannonBallStateUtil.decode(stateOf(Vector3DUtil.subtract(touching, speed), speed));
    const {seconds: untilStruck, out} = strike(pos, vel);
    const struckAt = Vector3DUtil.add(pos, Vector3DUtil.scale(vel, untilStruck));
    const after = boosted(Vector3DUtil.subtract(vel, Vector3DUtil.scale(out, 2 * Vector3DUtil.dot(vel, out))));
    const whereStraightOn = (seconds: number): Vec3 => Vector3DUtil.add(pos, Vector3DUtil.scale(vel, seconds));
    const whereAfter = (seconds: number): Vec3 => (seconds < untilStruck) ? whereStraightOn(seconds)
        : Vector3DUtil.add(struckAt, Vector3DUtil.scale(after, seconds - untilStruck));
    return {...await makeBall(pos, vel, voxelBouncesInARow), vel, after, out, struckAt, whereStraightOn, whereAfter};
}

// How long the clock has run since a moment, in seconds: how long a ball drawn at every frame since has flown.
function secondsSince(start: number): number
{
    return 0.001 * (performance.now() - start);
}

function dist(a: Vec3, b: Vec3): number
{
    return Math.sqrt(Vector3DUtil.distSqr(a, b));
}

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.useFakeTimers({toFake: ["performance"]});
    room = createTestRoom(ROOM_ID, "", RoomTypeEnumMap.Hub);
    room.objectGroup = new ObjectGroup([]);
    me.room = room;
    me.userType = UserTypeEnumMap.Guest;
    PhysicsManager.load(new RoomRuntimeMemory(room, {}));
    bursts = [];
    bounced = [];
    blasts = [];
    shakes = [];
    for (const objectId of Object.keys(me.gameObjects))
        delete me.gameObjects[objectId];
    cannonBallBounceObservable.addListener("test", ({position, normal}) => {
        bounced.push({position: {...position}, normal: {...normal}}); });
    cannonBallBurstObservable.addListener("test", ({position}) => { bursts.push({...position}); });
    cannonBlastObservable.addListener("test", blast => { blasts.push({position: {...blast.position},
        hitObjectIds: [...blast.hitObjectIds], struck: blast.struck}); });
    cameraShakeObservable.addListener("test", strength => { shakes.push(strength); });
    gameModeObservable.set("play");
});

afterEach(() => {
    cannonBallBounceObservable.removeListener("test");
    cannonBallBurstObservable.removeListener("test");
    cannonBlastObservable.removeListener("test");
    cameraShakeObservable.removeListener("test");
    PhysicsManager.unload(ROOM_ID);
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe("a cannon ball in a browser", () => {
    it("flies on by itself between the server's words, straight, as fast as it was told it goes", async () => {
        const from = {x: 8, y: FLIGHT_Y, z: 12};
        const vel = Vector3DUtil.scale(Vector3DUtil.normalize({x: 2, y: 0.2, z: 1}), CANNON_BALL_SPEED);
        const {ball, shown, drawnAt} = await makeBall(from, vel);
        const start = performance.now();
        fly(ball, 6 / CANNON_BALL_SPEED);
        expect(dist(drawnAt(), Vector3DUtil.add(from, Vector3DUtil.scale(vel, secondsSince(start))))).toBeLessThan(0.05);
        expect(shown.hidden).toBe(false);
        expect(bursts).toEqual([]);
    });

    it("flies by the clock, however few frames are drawn, though never more than a moment's way in one", async () => {
        const from = {x: 8, y: FLIGHT_Y, z: 12};
        const {ball, drawnAt} = await makeBall(from);
        vi.advanceTimersByTime(100);
        ball.update(1 / 20);
        expect(drawnAt().x - from.x).toBeCloseTo(0.1 * CANNON_BALL_SPEED, 1);

        // A page long out of sight flies none of what it missed.
        const before = drawnAt().x;
        vi.advanceTimersByTime(60_000);
        ball.update(1 / 20);
        expect(drawnAt().x - before).toBeLessThan(CANNON_BALL_SPEED);
        expect(drawnAt().x - before).toBeGreaterThan(0);
    });

    it.each(asCases(OBSTACLES.filter(({isBlock}) => isBlock)))("is shown bursting the moment it strikes %s, if it has " +
        "bounced off as many blocks in a row as it may, once, and hidden; the server's word then brings only the blast",
        async (_what, obstacle) => {
        const {ball, tell, shown, vel, struckAt} = await letGoAt(obstacle, MOST_IN_A_ROW);
        fly(ball, 0.9);
        expect(bursts).toEqual([]);
        fly(ball, 0.2);
        expect(bursts).toHaveLength(1);
        expect(dist(bursts[0], struckAt)).toBeLessThan(0.001);
        expect(shown.hidden).toBe(true);
        expect(bounced).toEqual([]);
        expect(blasts).toEqual([]);

        // The server's word a moment later, of the same burst.
        fly(ball, 0.15);
        tell(stateOf(struckAt, vel, {hitObjectIds: ["someone"]}));
        expect(bursts).toHaveLength(1);
        expect(blasts).toHaveLength(1);
        expect(blasts[0].hitObjectIds).toEqual(["someone"]);
        expect(dist(blasts[0].position, struckAt)).toBeLessThan(PLACE_STEP);
        // And nothing more of it, however long it is until it is taken away.
        fly(ball, 2 * MAX_UNCONFIRMED_SECONDS);
        expect(bursts).toHaveLength(1);
        expect(shown.hidden).toBe(true);
    });

    it("is shown bursting where the server says it did, if it had struck nothing here", async () => {
        const {ball, tell, shown} = await makeBall({x: 8, y: FLIGHT_Y, z: 12});
        fly(ball, 0.5);
        const told = {x: 9.4, y: FLIGHT_Y, z: 12};
        tell(stateOf(told, EAST, {hitObjectIds: []}));
        expect(bursts).toHaveLength(1);
        expect(dist(bursts[0], told)).toBeLessThan(PLACE_STEP);
        expect(blasts).toHaveLength(1);
        expect(shown.hidden).toBe(true);
    });

    it("waits at a body it strikes for the server to say what came of it, and bursts there on its word", async () => {
        standPlayer("someone", {x: BLOCK_X, y: STANDING_Y, z: 12});
        const {ball, tell, shown, drawnAt} = await makeBall({x: BLOCK_X - 3, y: STANDING_Y, z: 12});
        const touchingX = BLOCK_X - PLAYER_RADIUS_XZ - CANNON_BALL_RADIUS;
        fly(ball, (3 - PLAYER_RADIUS_XZ - CANNON_BALL_RADIUS) / CANNON_BALL_SPEED + 0.3 * MAX_HELD_SECONDS);
        expect(drawnAt().x).toBeCloseTo(touchingX, 2);
        expect(bursts).toEqual([]);
        expect(shown.hidden).toBe(false);

        // With whom it threw, and the way it threw the one it struck.
        tell(stateOf({x: touchingX, y: STANDING_Y, z: 12}, EAST, {hitObjectIds: ["another", "someone"],
            struck: {objectId: "someone", heading: 0.75}}));
        expect(bursts).toHaveLength(1);
        expect(blasts.map(blast => blast.hitObjectIds)).toEqual([["another", "someone"]]);
        expect(blasts[0].struck?.objectId).toBe("someone");
        expect(blasts[0].struck?.heading).toBeCloseTo(0.75, 2);
        expect(shown.hidden).toBe(true);
    });

    it(`flies on through a body the server has said nothing of for ${MAX_HELD_SECONDS} seconds, making up the time`, async () => {
        standPlayer("someone", {x: BLOCK_X, y: STANDING_Y, z: 12});
        const from = {x: BLOCK_X - 2, y: STANDING_Y, z: 12};
        const {ball, shown, drawnAt} = await makeBall(from);
        const untilTouching = (2 - PLAYER_RADIUS_XZ - CANNON_BALL_RADIUS) / CANNON_BALL_SPEED;
        fly(ball, untilTouching + MAX_HELD_SECONDS + 0.2);
        expect(drawnAt().x).toBeGreaterThan(BLOCK_X - PLAYER_RADIUS_XZ - CANNON_BALL_RADIUS + 0.1);
        expect(bursts).toEqual([]);
        expect(shown.hidden).toBe(false);
        // Before long it is where the server's ball is, which never stopped.
        fly(ball, 1.3);
        const elapsed = untilTouching + MAX_HELD_SECONDS + 1.5;
        expect(drawnAt().x).toBeCloseTo(from.x + CANNON_BALL_SPEED * elapsed, 1);
    });

    it("passes through other balls, whose bounces the server tells of", async () => {
        // Each a second's flight from where the other sets off.
        const fromX = 0.5 * MAX_ROOM_X;
        const a = await makeBall({x: fromX, y: FLIGHT_Y, z: 12}, EAST);
        const b = await makeBall({x: fromX + CANNON_BALL_SPEED, y: FLIGHT_Y, z: 12}, {x: -CANNON_BALL_SPEED, y: 0, z: 0});
        fly([a.ball, b.ball], 1);
        expect(a.drawnAt().x).toBeCloseTo(fromX + CANNON_BALL_SPEED, 1);
        expect(b.drawnAt().x).toBeCloseTo(fromX, 1);
        expect(bursts).toEqual([]);
        expect(bounced).toEqual([]);

        // Told how it goes after their bounce, one follows.
        const west = boosted({x: -CANNON_BALL_SPEED, y: 0, z: 0});
        const meeting = fromX + 0.5 * CANNON_BALL_SPEED - CANNON_BALL_RADIUS;
        a.tell(stateOf({x: meeting, y: FLIGHT_Y, z: 12}, west, undefined, 1));
        const start = performance.now();
        fly([a.ball, b.ball], SETTLED_SECONDS);
        expect(a.drawnAt().x).toBeCloseTo(meeting + west.x * secondsSince(start), 1);
    });

    it("shows a bounce that only the server's ball made as its word of it comes, once: where this one is drawn, out " +
        "the way the word turns it", async () => {
        const {ball, tell, drawnAt} = await makeBall({x: 10, y: FLIGHT_Y, z: 12}, EAST);
        fly(ball, 1);
        const drawn = drawnAt();
        // Off something to its south-east, which sends it north, faster.
        const north = boosted({x: 0, y: 0, z: -CANNON_BALL_SPEED});
        const wayOff = Vector3DUtil.normalize(Vector3DUtil.subtract(north, EAST));
        tell(stateOf({x: 13.1, y: FLIGHT_Y, z: 11.9}, north, undefined, 1));
        expect(bounced).toHaveLength(1);
        expect(dist(bounced[0].normal, wayOff)).toBeLessThan(0.001);
        expect(dist(bounced[0].position, drawn)).toBeLessThan(0.000001);

        // Told again of how it goes, having bounced no more, it shows nothing; another bounce, another.
        fly(ball, 0.25);
        tell(stateOf({x: 13.1, y: FLIGHT_Y, z: 10.4}, {...north, x: 0.5}, undefined, 1));
        expect(bounced).toHaveLength(1);
        tell(stateOf({x: 13.1, y: FLIGHT_Y, z: 10.3}, boosted({x: Vector3DUtil.length(north), y: 0, z: 0}), undefined, 2));
        expect(bounced).toHaveLength(2);
        expect(bursts).toEqual([]);
    });

    it.skipIf(MAX_BOUNCES_PER_STEP < 2).each(asCases(OBSTACLES.filter(turnsFired)))("bounces off %s the moment it strikes " +
        "it, as the server's ball does, the faster for it, showing the bounce where it then is, and is moved by nothing, " +
        "and shows none again, when the server's word of that comes", async (_what, obstacle) => {
        const {ball, tell, shown, drawnAt, after, out, struckAt, whereAfter} = await letGoAt(obstacle);
        const start = performance.now();
        fly(ball, 0.9);
        expect(bounced).toEqual([]);
        fly(ball, 0.1 + 0.2 * MAX_UNTOLD_BOUNCE_SECONDS);
        expect(dist(drawnAt(), whereAfter(secondsSince(start)))).toBeLessThan(0.001);
        expect(bursts).toEqual([]);
        expect(shown.hidden).toBe(false);
        // Where its middle was as the two touched, with the way out of that there.
        expect(bounced).toHaveLength(1);
        expect(dist(bounced[0].position, struckAt)).toBeLessThan(0.001);
        expect(dist(bounced[0].normal, out)).toBeLessThan(0.001);

        // The server's word of how its ball goes since, having bounced once.
        tell(stateOf(whereAfter(secondsSince(start)), after, undefined, 1, obstacle.isBlock ? 1 : 0));
        fly(ball, 1 / 60);
        expect(dist(drawnAt(), whereAfter(secondsSince(start)))).toBeLessThan(2 * PLACE_STEP);
        // Long past when a bounce the server never told of would have been taken back, it flies the same way.
        fly(ball, 1.2 * MAX_UNTOLD_BOUNCE_SECONDS);
        expect(dist(drawnAt(), whereAfter(secondsSince(start)))).toBeLessThan(2 * PLACE_STEP);
        expect(bursts).toEqual([]);
        expect(bounced).toHaveLength(1);
    });

    it.each(asCases([A_MIRROR, A_WALL].filter(turnsFired)))("shows a bounce off %s once, though the server's word takes it " +
        "back to before it and it makes it again", async (_what, {isBlock, place}) => {
        const {touching} = place();
        const {ball, tell} = await makeBall(Vector3DUtil.subtract(touching, EAST));
        fly(ball, 1.1);
        expect(bounced).toHaveLength(1);

        // A word of its ball a little short of it still, turned a little by the air, which is no bounce.
        const turned = {x: CANNON_BALL_SPEED, y: 0.1, z: 0};
        tell(stateOf(Vector3DUtil.subtract(touching, Vector3DUtil.scale(turned, 0.1)), turned));
        const back = boosted({x: -turned.x, y: turned.y, z: turned.z});
        fly(ball, 0.1 + 0.5 * MAX_UNTOLD_BOUNCE_SECONDS);
        expect(ball.obj.position.x).toBeLessThan(touching.x + 0.25 * MAX_UNTOLD_BOUNCE_SECONDS * back.x);
        expect(bursts).toEqual([]);
        expect(bounced).toHaveLength(1);
        tell(stateOf(Vector3DUtil.add(touching, Vector3DUtil.scale(back, 0.2)), back, undefined, 1, isBlock ? 1 : 0));
        fly(ball, 0.5);
        expect(bounced).toHaveLength(1);
    });

    // How many blocks in a row it had bounced off itself, and how many the server says it has.
    it.skipIf(!BOUNCES_OFF_BLOCKS).each([["bursts on", "the last block in a row it may", MOST_IN_A_ROW - 1, MOST_IN_A_ROW],
        ["bounces off", "another ball", MOST_IN_A_ROW, 0]] as const)("%s the next block it strikes, whatever it bounced off " +
        "itself, once the server's word is of a bounce off %s since", async (_what, _off, had, told) => {
        const isEnded = told == MOST_IN_A_ROW;
        const touching = placeWall();
        const {ball, tell, shown, drawnAt} = await makeBall({...touching, x: touching.x - 3}, EAST, had);
        fly(ball, 1.5 / CANNON_BALL_SPEED);
        tell(stateOf(drawnAt(), EAST, undefined, 1, told));
        expect(bounced).toHaveLength(1);
        fly(ball, flightTime(1.5));
        expect(bursts).toHaveLength(isEnded ? 1 : 0);
        expect(bounced).toHaveLength(isEnded ? 1 : 2);
        expect(shown.hidden).toBe(isEnded);
    });

    it(`is shown bouncing off ${MOST_IN_A_ROW} blocks in a row, each once, and bursting on the next, told of each bounce ` +
        "by the server as it is", async () => {
        // To and fro between two walls facing each other.
        const westWallX = 4;
        const east = placeWall();
        const west = {...placeWall(westWallX), x: westWallX + VOXEL_CELL_SIZE + CANNON_BALL_RADIUS};
        const {ball, tell, shown, drawnAt} = await makeBall({...east, x: east.x - 1});
        let vel = EAST;
        for (let bounces = 1; bounces <= MOST_IN_A_ROW; ++bounces)
        {
            flyUntil(ball, () => bounced.length == bounces, flightTime(east.x - west.x));
            vel = boosted({x: -vel.x, y: 0, z: 0});
            expect(bounced[bounces - 1].position.x).toBeCloseTo((bounces % 2 == 1) ? east.x : west.x, 3);
            // The word comes while it waits for one still, and well before it is at the other wall.
            fly(ball, Math.min(0.5 * MAX_UNTOLD_BOUNCE_SECONDS, 0.25 * (east.x - west.x) / Vector3DUtil.length(vel)));
            tell(stateOf(drawnAt(), vel, undefined, bounces, bounces));
            expect(bounced).toHaveLength(bounces);
            expect(bursts).toEqual([]);
        }
        flyUntil(ball, () => bursts.length > 0, flightTime(east.x - west.x));
        expect(bursts[0].x).toBeCloseTo((MOST_IN_A_ROW % 2 == 0) ? east.x : west.x, 3);
        expect(shown.hidden).toBe(true);
        expect(bounced).toHaveLength(MOST_IN_A_ROW);
    });

    it("shows the next bounce it makes after one it took back, which counts for nothing, and the one after that", async () => {
        const first = standNpc(14);
        const west = boosted({x: -CANNON_BALL_SPEED, y: 0, z: 0});
        // A mirror past it, farther than it flies in the while it takes a bounce for one; and another NPC behind where
        // it sets off, farther than it gets back off the first in that while.
        const untilMirror = (first.east.x - first.west.x) / CANNON_BALL_SPEED + 2 * MAX_UNTOLD_BOUNCE_SECONDS;
        const mirrorTouchedAt = hangMirror({x: first.west.x + untilMirror * CANNON_BALL_SPEED + CANNON_BALL_RADIUS,
            y: STANDING_Y, z: 12});
        const from = {...first.west, x: first.west.x - 2};
        const far = standNpc(Math.min(from.x, first.west.x + west.x * MAX_UNTOLD_BOUNCE_SECONDS) - 1.5, "a-far-npc");
        const {ball, tell, drawnAt} = await makeBall(from);
        flyUntil(ball, () => bounced.length > 0, flightTime(2));
        expect(dist(bounced[0].position, first.west)).toBeLessThan(2 * PLACE_STEP);

        // Through the NPC after all, as if it had never turned, and off the mirror past it.
        flyUntil(ball, () => bounced.length > 1, untilMirror + 0.1);
        expect(dist(bounced[1].position, mirrorTouchedAt)).toBeLessThan(2 * PLACE_STEP);
        fly(ball, 0.1);
        expect(drawnAt().x).toBeLessThan(mirrorTouchedAt.x);
        expect(drawnAt().x).toBeGreaterThan(first.east.x);

        // The server's word of that one, its ball's first: and off the far NPC, its second, shown as well.
        tell(stateOf(Vector3DUtil.add(mirrorTouchedAt, Vector3DUtil.scale(west, 0.1)), west, undefined, 1));
        expect(bounced).toHaveLength(2);
        fly(ball, (mirrorTouchedAt.x - far.east.x) / -west.x);
        expect(bounced).toHaveLength(3);
        expect(dist(bounced[2].position, far.east)).toBeLessThan(2 * PLACE_STEP);
    });

    it("shows a bounce the server's word tells of after one it took back, which counts for nothing", async () => {
        const {east, west} = standNpc(BLOCK_X);
        const {ball, tell} = await makeBall(Vector3DUtil.subtract(west, EAST));
        fly(ball, 1 + MAX_UNTOLD_BOUNCE_SECONDS + 0.2);
        expect(bounced).toHaveLength(1);

        // Its ball's first bounce, off something this one never met.
        tell(stateOf({...east, x: east.x + 0.5}, boosted({x: 0, y: 0, z: CANNON_BALL_SPEED}), undefined, 1));
        expect(bounced).toHaveLength(2);
    });

    it(`takes back a bounce the server hasn't told of in ${MAX_UNTOLD_BOUNCE_SECONDS} seconds, and is soon where the ` +
        "server's ball is, which flew straight on past what this one bounced off", async () => {
        const {east, west} = standNpc(BLOCK_X);
        const from = Vector3DUtil.subtract(west, EAST);
        const {ball, shown, drawnAt} = await makeBall(from);
        const start = performance.now();
        // Back off it the way it came, faster, for nearly as long as the server's word may take.
        fly(ball, 1 + 0.8 * MAX_UNTOLD_BOUNCE_SECONDS);
        const back = boosted({x: -CANNON_BALL_SPEED, y: 0, z: 0});
        expect(Math.abs(drawnAt().x - (west.x + back.x * (secondsSince(start) - 1)))).toBeLessThan(2 * PLACE_STEP);

        // No word of it: it never bounced.
        fly(ball, 0.3 * MAX_UNTOLD_BOUNCE_SECONDS + SETTLED_SECONDS + flightTime(east.x - west.x));
        expect(dist(drawnAt(), Vector3DUtil.add(from, Vector3DUtil.scale(EAST, secondsSince(start))))).toBeLessThan(PLACE_STEP);
        expect(drawnAt().x).toBeGreaterThan(east.x);
        expect(bursts).toEqual([]);
        expect(shown.hidden).toBe(false);
    });

    it.skipIf(!BOUNCES_OFF_BLOCKS)("takes back a bounce off a block too, and, with no telling that block from any other, " +
        "flies on through all it then meets with nothing shown, until the server tells of it", async () => {
        const {ball, tell, shown, vel, struckAt, drawnAt, whereStraightOn} = await letGoAt(A_WALL);
        const start = performance.now();
        // Past the wall, a mirror right in its way, and another wall.
        hangMirror(Vector3DUtil.add(struckAt, Vector3DUtil.scale(vel, 5 / vel.x)));
        placeWall(BLOCK_X + 6);
        fly(ball, 1 + 0.8 * MAX_UNTOLD_BOUNCE_SECONDS);
        expect(bounced).toHaveLength(1);

        flyUntil(ball, () => drawnAt().x > BLOCK_X + 8, flightTime(10) + MAX_UNTOLD_BOUNCE_SECONDS);
        fly(ball, SETTLED_SECONDS);
        expect(dist(drawnAt(), whereStraightOn(secondsSince(start)))).toBeLessThan(0.001);
        expect(bounced).toHaveLength(1);
        expect(bursts).toEqual([]);
        expect(shown.hidden).toBe(false);

        // The first bounce its ball makes.
        tell(stateOf({x: BLOCK_X + 6, y: FLIGHT_Y, z: 12}, boosted({x: -CANNON_BALL_SPEED, y: 0, z: 0}), undefined, 1, 1));
        expect(bounced).toHaveLength(2);
    });

    it("bursts on the next block it strikes after a bounce it took back, if it would have without that", async () => {
        const {west} = standNpc(12);
        // A wall past the NPC, farther on than where taking the bounce back leaves the ball.
        const wallX = VOXEL_CELL_SIZE * Math.ceil((west.x + CANNON_BALL_SPEED * MAX_UNTOLD_BOUNCE_SECONDS + 1) / VOXEL_CELL_SIZE);
        const touching = {...placeWall(wallX, west.z), y: west.y};
        const {ball, shown} = await makeBall({...west, x: west.x - 2}, EAST, MOST_IN_A_ROW);
        fly(ball, flightTime(2) + 0.5 * MAX_UNTOLD_BOUNCE_SECONDS);
        expect(bounced).toHaveLength(1);
        flyUntil(ball, () => bursts.length > 0, flightTime(touching.x - west.x));
        expect(dist(bursts[0], touching)).toBeLessThan(PLACE_STEP);
        expect(bounced).toHaveLength(1);
        expect(shown.hidden).toBe(true);
    });

    it("passes what it bounced off for nothing, even where taking the bounce back leaves it short of that", async () => {
        const {box, east, west} = standNpc(BLOCK_X);
        // Slowed by some wind to where it gets no farther in that while than into the NPC, short of its middle line.
        const slow = {x: 0.5 * (box.center.x - west.x) / MAX_UNTOLD_BOUNCE_SECONDS, y: 0, z: 0};
        const from = {...west, x: west.x - 1};
        const {ball, drawnAt} = await makeBall(from, slow);
        const start = performance.now();
        flyUntil(ball, () => bounced.length > 0, 1 / slow.x + 0.1);
        // It flies on through, never off it again.
        fly(ball, MAX_UNTOLD_BOUNCE_SECONDS + SETTLED_SECONDS + (east.x - west.x) / slow.x);
        expect(dist(drawnAt(), Vector3DUtil.add(from, Vector3DUtil.scale(slow, secondsSince(start))))).toBeLessThan(2 * PLACE_STEP);
        expect(drawnAt().x).toBeGreaterThan(east.x);
        expect(bounced).toHaveLength(1);
    });

    it("takes back the first of several bounces the server told of none of, and all that followed from it", async () => {
        const struckAt = hangMirror();
        const vel = Vector3DUtil.scale(Vector3DUtil.normalize({x: 1, y: 0, z: 1}), CANNON_BALL_SPEED);
        const after = boosted({x: -vel.x, y: 0, z: vel.z});
        // An NPC right in the way the mirror sends it, a moment's flight on, which sends it straight back.
        const flightBetween = 0.3 * MAX_UNTOLD_BOUNCE_SECONDS;
        const npcRadius = PhysicsColliderStateUtil.getObjectColliderState(NPC_TYPE_INDEX, new ObjectTransform(
            {x: 0, y: 0, z: 0}, {x: 0, y: 1, z: 0}, {...UNIT_VEC3}))!.hitbox.halfSize.x;
        const npcAt = Vector3DUtil.add(struckAt, Vector3DUtil.scale(Vector3DUtil.normalize(after),
            Vector3DUtil.length(after) * flightBetween + npcRadius + CANNON_BALL_RADIUS));
        stand(NPC_TYPE_INDEX, "an-npc", {x: npcAt.x, y: 0, z: npcAt.z}, FACING_UP);
        const from = Vector3DUtil.subtract(struckAt, vel);
        const {ball, shown, drawnAt} = await makeBall(from, vel);
        const start = performance.now();
        fly(ball, 1 + 1.25 * flightBetween);
        // Off the mirror, off the NPC, and on its way back to the mirror.
        expect(bounced).toHaveLength(2);
        expect(drawnAt().x).toBeGreaterThan(struckAt.x + after.x * flightBetween);
        expect(drawnAt().x).toBeLessThan(struckAt.x - 0.05);
        expect(drawnAt().z).toBeGreaterThan(struckAt.z + 0.05);

        fly(ball, MAX_UNTOLD_BOUNCE_SECONDS + SETTLED_SECONDS);
        expect(dist(drawnAt(), Vector3DUtil.add(from, Vector3DUtil.scale(vel, secondsSince(start))))).toBeLessThan(PLACE_STEP);
        expect(bursts).toEqual([]);
        expect(shown.hidden).toBe(false);
    });

    // A corner, with a wall or a mirror on its east side, and a ball on its way to that side, off which it goes on to
    // the south one within the while it waits for the server's word: where it touches each, and how it goes in between.
    async function letGoIntoCorner(east: Obstacle, voxelBouncesInARow: number)
    {
        const southWallZ = 18;
        placeBlocks(0, BLOCK_X, southWallZ, southWallZ + VOXEL_CELL_SIZE);
        const vel = Vector3DUtil.scale(Vector3DUtil.normalize({x: 1, y: 0, z: 1}), CANNON_BALL_SPEED);
        const after = boosted({x: -vel.x, y: 0, z: vel.z});
        const secondsBetween = 0.4 * MAX_UNTOLD_BOUNCE_SECONDS;
        const z = southWallZ - CANNON_BALL_RADIUS - after.z * secondsBetween;
        const eastTouchedAt = east.isBlock ? placeWall(BLOCK_X, z) : hangMirror({x: BLOCK_X, y: FLIGHT_Y, z});
        const southTouchedAt = Vector3DUtil.add(eastTouchedAt, Vector3DUtil.scale(after, secondsBetween));
        const made = await makeBall(Vector3DUtil.subtract(eastTouchedAt, vel), vel, voxelBouncesInARow);
        return {...made, after, eastTouchedAt, southTouchedAt};
    }

    it.skipIf(!BOUNCES_OFF_BLOCKS)("shows no burst on what a bounce the server has yet to tell of leads it to: it waits " +
        "there, and bursts once the server's word of the bounce has come", async () => {
        // The first wall is the last in a row it may bounce off.
        const {ball, tell, shown, drawnAt, after, eastTouchedAt, southTouchedAt} =
            await letGoIntoCorner(A_WALL, MOST_IN_A_ROW - 1);
        fly(ball, 1 + 0.7 * MAX_UNTOLD_BOUNCE_SECONDS);
        expect(dist(drawnAt(), southTouchedAt)).toBeLessThan(2 * PLACE_STEP);
        expect(bursts).toEqual([]);
        expect(shown.hidden).toBe(false);

        // The server's word of the bounce, as its ball was a moment after it, short of the second wall still.
        tell(stateOf(Vector3DUtil.add(eastTouchedAt, Vector3DUtil.scale(after, 0.1 * MAX_UNTOLD_BOUNCE_SECONDS)), after,
            undefined, 1, MOST_IN_A_ROW));
        fly(ball, 0.3 * MAX_UNTOLD_BOUNCE_SECONDS + 0.1);
        expect(bursts).toHaveLength(1);
        expect(dist(bursts[0], southTouchedAt)).toBeLessThan(2 * PLACE_STEP);
        expect(shown.hidden).toBe(true);
        expect(bounced).toHaveLength(1);
    });

    it.skipIf(MOST_IN_A_ROW < 2)("bounces off a block another sends it to, while it may, though the server has yet to tell " +
        "of either, and shows neither again as its words come", async () => {
        const {ball, tell, shown, after, eastTouchedAt, southTouchedAt} = await letGoIntoCorner(A_WALL, 0);
        fly(ball, 1 + 0.7 * MAX_UNTOLD_BOUNCE_SECONDS);
        expect(bounced).toHaveLength(2);
        expect(dist(bounced[0].position, eastTouchedAt)).toBeLessThan(2 * PLACE_STEP);
        expect(dist(bounced[1].position, southTouchedAt)).toBeLessThan(2 * PLACE_STEP);

        // The word of the first, as its ball was short of the second wall still, which it then bounces off once more.
        tell(stateOf(Vector3DUtil.add(eastTouchedAt, Vector3DUtil.scale(after, 0.1 * MAX_UNTOLD_BOUNCE_SECONDS)), after,
            undefined, 1, 1));
        fly(ball, 0.5 * MAX_UNTOLD_BOUNCE_SECONDS);
        // And the word of the second.
        const back = boosted({...after, z: -after.z});
        tell(stateOf(Vector3DUtil.add(southTouchedAt, Vector3DUtil.scale(back, 0.2 * MAX_UNTOLD_BOUNCE_SECONDS)), back,
            undefined, 2, 2));
        fly(ball, 0.2 * MAX_UNTOLD_BOUNCE_SECONDS);
        expect(bounced).toHaveLength(2);
        expect(bursts).toEqual([]);
        expect(shown.hidden).toBe(false);
    });

    it.skipIf(!BOUNCES_OFF_BLOCKS)("bounces off a block a mirror sends it to, though it had bounced off as many in a row as " +
        "it may before the mirror, and the server has yet to tell of either", async () => {
        const {ball, shown, drawnAt, eastTouchedAt, southTouchedAt} = await letGoIntoCorner(A_MIRROR, MOST_IN_A_ROW);
        fly(ball, 1 + 0.7 * MAX_UNTOLD_BOUNCE_SECONDS);
        expect(bounced).toHaveLength(2);
        expect(dist(bounced[0].position, eastTouchedAt)).toBeLessThan(2 * PLACE_STEP);
        expect(dist(bounced[1].position, southTouchedAt)).toBeLessThan(2 * PLACE_STEP);
        expect(dist(bounced[1].normal, {x: 0, y: 0, z: -1})).toBeLessThan(0.000001);
        expect(drawnAt().z).toBeLessThan(southTouchedAt.z);
        expect(bursts).toEqual([]);
        expect(shown.hidden).toBe(false);
    });

    it("is drawn without a jump when the server's word moves it, closing on where that has it by a share a second", async () => {
        const {ball, tell, drawnAt} = await makeBall({x: 8, y: FLIGHT_Y, z: 12});
        fly(ball, 1);
        const before = drawnAt();
        const told = {x: before.x + 0.4, y: FLIGHT_Y + 0.3, z: 12.2};
        const turned = {x: 0, y: 0, z: CANNON_BALL_SPEED};
        tell(stateOf(told, turned));
        const start = performance.now();
        const jump = dist(before, told);
        const off = () => dist(drawnAt(), Vector3DUtil.add(told, Vector3DUtil.scale(turned, secondsSince(start))));
        expect(drawnAt()).toEqual(before);
        fly(ball, 1 / 60);
        expect(off()).toBeCloseTo(jump * Math.exp(-SETTLE_RATE / 60), 1);
        fly(ball, 1 / SETTLE_RATE);
        expect(off()).toBeCloseTo(jump * Math.exp(-SETTLE_RATE * secondsSince(start)), 1);
        fly(ball, SETTLED_SECONDS);
        expect(off()).toBeLessThan(PLACE_STEP);
        // A turn that came of no bounce shows none.
        expect(bounced).toEqual([]);
    });

    it("is drawn again, and flies where the server has it, if the server tells of it flying after a burst was shown", async () => {
        const touching = placeWall();
        const from = {...touching, x: touching.x - 1};
        const {ball, tell, shown, drawnAt} = await makeBall(from, EAST, MOST_IN_A_ROW);
        flyUntil(ball, () => bursts.length > 0, flightTime(1));
        expect(shown.hidden).toBe(true);

        // The server's ball was turned aside just short of the wall.
        const told = {...touching, x: touching.x - 0.15};
        const turned = {x: 0, y: 0, z: -CANNON_BALL_SPEED};
        tell(stateOf(told, turned, undefined, 0, MOST_IN_A_ROW));
        const start = performance.now();
        expect(shown.hidden).toBe(false);
        fly(ball, 1);
        expect(dist(drawnAt(), Vector3DUtil.add(told, Vector3DUtil.scale(turned, secondsSince(start))))).toBeLessThan(0.06);
        // From then on it bursts on the server's word alone, whatever it meets here.
        tell(stateOf(from, EAST, undefined, 0, MOST_IN_A_ROW));
        fly(ball, flightTime(2));
        expect(bursts).toHaveLength(1);
        expect(drawnAt().x).toBeGreaterThan(BLOCK_X);
    });

    it(`takes a burst the server hasn't told of in ${MAX_UNCONFIRMED_SECONDS} seconds for none, and flies on`, async () => {
        const touching = placeWall();
        const {ball, shown, drawnAt} = await makeBall({...touching, x: touching.x - 1}, EAST, MOST_IN_A_ROW);
        flyUntil(ball, () => bursts.length > 0, flightTime(1));
        fly(ball, 0.8 * MAX_UNCONFIRMED_SECONDS);
        expect(shown.hidden).toBe(true);
        fly(ball, 0.4 * MAX_UNCONFIRMED_SECONDS);
        expect(shown.hidden).toBe(false);
        expect(drawnAt().x).toBeGreaterThan(touching.x);
        expect(bursts).toHaveLength(1);
    });

    it("shows the server's burst as well as its own, where the two are far apart", async () => {
        const touching = placeWall();
        const {ball, tell} = await makeBall({...touching, x: touching.x - 1}, EAST, MOST_IN_A_ROW);
        flyUntil(ball, () => bursts.length > 0, flightTime(1));
        const elsewhere = {x: BLOCK_X + 6, y: FLIGHT_Y, z: 14};
        tell(stateOf(elsewhere, EAST, {hitObjectIds: []}));
        expect(bursts).toHaveLength(2);
        expect(dist(bursts[1], elsewhere)).toBeLessThan(PLACE_STEP);
    });
});

describe("a blast that reaches the user's own player", () => {
    const BURST_AT = {x: 10, y: STANDING_Y, z: 10};
    const ELSEWHERE = {x: 9, y: STANDING_Y, z: 10};

    // The user's own player is this browser's to move; someone else's is only drawn here.
    beforeEach(() => {
        Object.assign(me.position, {x: 10.6, y: STANDING_Y, z: 10.3});
        standPlayer(me.playerObjectId, me.position);
        standPlayer("someone-else", ELSEWHERE);
        me.gameObjects[me.playerObjectId] = {params: {objectId: me.playerObjectId}, position: me.position,
            components: {rigidbody: {}}};
        me.gameObjects["someone-else"] = {params: {objectId: "someone-else"}, position: ELSEWHERE, components: {}};
    });

    const carried = (objectId: string) => PhysicsManager.physicsRooms[ROOM_ID].objectById[objectId].carriedVelocity;
    // The throw of someone the blast reached without the ball striking them: away from the burst, from where they are.
    const throwFrom = (burstAt: Vec3) => CannonBlastUtil.getThrow(CannonBlastUtil.getHeading(burstAt, me.position));

    it("throws them as the server throws an agent's: away from the burst and up, and shakes their view in play mode", () => {
        cannonBlastObservable.set({position: BURST_AT, hitObjectIds: ["someone-else", me.playerObjectId]});
        expect(carried(me.playerObjectId)).toEqual(throwFrom(BURST_AT));
        expect(carried(me.playerObjectId).y).toBeGreaterThan(0);
        expect(carried(me.playerObjectId).x).toBeGreaterThan(0);
        expect(carried(me.playerObjectId).z).toBeGreaterThan(0);
        // Nobody else's player is this browser's to move.
        expect(carried("someone-else")).toEqual({x: 0, y: 0, z: 0});
        expect(shakes).toEqual([1]);
    });

    it("throws them the way the server says the ball met them, if it was them it struck, wherever they have got to " +
        "since", () => {
        // Struck from the east, as the server had them: thrown west, though by now they are east of where it burst.
        const heading = Math.PI - 0.2;
        cannonBlastObservable.set({position: BURST_AT, hitObjectIds: [me.playerObjectId],
            struck: {objectId: me.playerObjectId, heading}});
        expect(carried(me.playerObjectId)).toEqual(CannonBlastUtil.getThrow(heading));
        expect(carried(me.playerObjectId).x).toBeLessThan(0);
        expect(throwFrom(BURST_AT).x).toBeGreaterThan(0);
        expect(shakes).toEqual([1]);
    });

    it("throws them away from the burst, from where they are, if it was someone else the ball struck", () => {
        cannonBlastObservable.set({position: BURST_AT, hitObjectIds: ["someone-else", me.playerObjectId],
            struck: {objectId: "someone-else", heading: Math.PI - 0.2}});
        expect(carried(me.playerObjectId)).toEqual(throwFrom(BURST_AT));
        expect(carried("someone-else")).toEqual({x: 0, y: 0, z: 0});
    });

    it("throws them in edit mode too, where no view is shaken", () => {
        gameModeObservable.set("edit");
        cannonBlastObservable.set({position: BURST_AT, hitObjectIds: [me.playerObjectId]});
        expect(carried(me.playerObjectId)).toEqual(throwFrom(BURST_AT));
        expect(shakes).toEqual([]);
    });

    it("leaves them be where the blast reached only others, or nobody", () => {
        cannonBlastObservable.set({position: BURST_AT, hitObjectIds: ["someone-else"]});
        cannonBlastObservable.set({position: BURST_AT, hitObjectIds: []});
        expect(carried(me.playerObjectId)).toEqual({x: 0, y: 0, z: 0});
        expect(shakes).toEqual([]);
    });

    it("adds a second blast's throw to what the first still carries them by", () => {
        cannonBlastObservable.set({position: BURST_AT, hitObjectIds: [me.playerObjectId]});
        cannonBlastObservable.set({position: {x: 10.6, y: STANDING_Y, z: 9.5}, hitObjectIds: [me.playerObjectId]});
        const both = Vector3DUtil.add(throwFrom(BURST_AT), throwFrom({x: 10.6, y: STANDING_Y, z: 9.5}));
        expect(dist(carried(me.playerObjectId), both)).toBeLessThan(0.000001);
    });

    it("throws any other body this browser moves the same way, each from where it is, and shakes the view for the " +
        "user's own player alone", () => {
        // (With a player's collider, the one type there is with a Rigidbody.)
        const bodyAt = {x: 9.5, y: STANDING_Y, z: 9.2};
        standPlayer("another-body", bodyAt);
        me.gameObjects["another-body"] = {params: {objectId: "another-body"}, position: bodyAt, components: {rigidbody: {}}};
        cannonBlastObservable.set({position: BURST_AT, hitObjectIds: ["another-body"]});
        const thrown = CannonBlastUtil.getThrow(CannonBlastUtil.getHeading(BURST_AT, bodyAt));
        expect(carried("another-body")).toEqual(thrown);
        expect(thrown.y).toBe(throwFrom(BURST_AT).y);
        expect(Math.hypot(thrown.x, thrown.z)).toBeCloseTo(Math.hypot(throwFrom(BURST_AT).x, throwFrom(BURST_AT).z), 9);
        expect(carried(me.playerObjectId)).toEqual({x: 0, y: 0, z: 0});
        expect(shakes).toEqual([]);

        // Struck by the ball itself, it goes the way the server says, beside the user's player, which goes its own.
        const heading = -0.4;
        cannonBlastObservable.set({position: BURST_AT, hitObjectIds: [me.playerObjectId, "another-body", "someone-else"],
            struck: {objectId: "another-body", heading}});
        expect(dist(carried("another-body"), Vector3DUtil.add(thrown, CannonBlastUtil.getThrow(heading)))).toBeLessThan(0.000001);
        expect(carried(me.playerObjectId)).toEqual(throwFrom(BURST_AT));
        expect(carried("someone-else")).toEqual({x: 0, y: 0, z: 0});
        expect(shakes).toEqual([1]);
    });
});

describe("the user's pets near a cannon ball", () => {
    const PET_ID = "petAAAA1";
    let frights: {petId: string, fright: object, at: Vec3}[];

    function standPet(objectId: string, ownerUserID: string, floor: Vec3): void
    {
        const identity = PetIdentityUtil.encode({name: "Rex", fixedHealthLevel: 0, fixedEnergyLevel: 0, colorIndex: 0,
            traits: {dependence: 1, sociability: 1, aggressiveness: 1, bravery: 1, curiosity: 1, zodiac: 0}});
        const params = new AddObjectSignal(ROOM_ID, ownerUserID, ownerUserID, PET_TYPE_INDEX, objectId,
            new ObjectTransform(PetBodyUtil.getStandingPos(floor), PetBodyUtil.getDir(0), {...UNIT_VEC3}),
            {[ObjectMetadataKeyEnumMap.PetIdentity]: new EncodableByteString(identity)});
        room.objectGroup.addObject(params);
        me.gameObjects[objectId] = {params, position: params.transform.pos, components: {}, isSpawned: () => true};
    }

    // This browser plays the user's pet from its next beat on.
    beforeEach(() => {
        standPlayer(me.playerObjectId, {x: 6, y: STANDING_Y, z: 26});
        me.gameObjects[me.playerObjectId] = {params: room.objectById[me.playerObjectId], position: me.position, components: {}};
        standPet(PET_ID, me.userID, {x: 8, y: 0, z: 26});
        standPet("petAAAA2", "someone-else", {x: 10, y: 0, z: 26});
        roomChangedObservable.set(new RoomRuntimeMemory(room, {}));
        for (let frame = 0; frame < 600 && !PetDriverUtil.plays(PET_ID); ++frame)
        {
            vi.advanceTimersByTime(FRAME_MS);
            updateObservable.set(FRAME_MS / 1000);
        }
        expect(PetDriverUtil.plays(PET_ID)).toBe(true);

        frights = [];
        const expose = PetBehaviorUtil.expose;
        vi.spyOn(PetBehaviorUtil, "expose").mockImplementation((b, s, at, fright, fighterIds) => {
            frights.push({petId: b.objectId, fright, at: {...at}});
            expose(b, s, at, fright, fighterIds);
        });
    });

    // None is played once its room is gone.
    afterEach(() => { roomChangedObservable.set(new RoomRuntimeMemory(room, {})); });

    it.skipIf(!BOUNCES_OFF_BLOCKS)("take fright as it is shown to bounce, and again as the server says it burst, each time " +
        "from where it is; someone else's, which their browser plays, are told nothing here", async () => {
        const {ball, tell} = await letGoAt(A_WALL);
        fly(ball, 1.1);
        expect(bounced).toHaveLength(1);
        expect(frights).toEqual([{petId: PET_ID, fright: PET_BOUNCE_FRIGHT, at: bounced[0].position}]);

        tell(stateOf({x: 12, y: FLIGHT_Y, z: 12}, EAST, {hitObjectIds: []}));
        expect(blasts).toHaveLength(1);
        expect(frights.slice(1)).toEqual([{petId: PET_ID, fright: PET_BLAST_FRIGHT, at: blasts[0].position}]);
    });
});

describe("a cannon's counters in a browser", () => {
    const C = CannonCompositionConstants;
    const AT: Vec3 = {x: 16.5, y: 0, z: 16.5};
    const FACING: Vec3 = {x: 0, y: 1, z: 0};
    const pivot = CannonAimUtil.getPivot(AT, FACING);

    // A cannon as the room sends one, with its real parts and what draws them stood in for.
    function makeCannon()
    {
        const params = new AddObjectSignal(ROOM_ID, "", "", ObjectTypeConfigMap.getIndexByType("Cannon"), "a-cannon",
            new ObjectTransform({...AT}, {...FACING}, {...UNIT_VEC3}));
        const state = CannonStateUtil.getObjectState(params);
        const drawn = {parts: CannonCompositionUtil.buildParts(), redraws: 0};
        const cannon = Object.assign(Object.create(CannonGameObject.prototype), {params, components: {},
            obj: new THREE.Object3D(), instancedMeshComposer: {getParts: () => drawn.parts, redrawParts() { ++drawn.redraws; }},
            state, shownAim: CannonStateUtil.getShownAim(state, FACING, 0), turnSoundSecondsLeft: 0,
            warningSeconds: 0}) as CannonGameObject;
        const digits = () => drawn.parts.slice(C.firstSegmentIndex).map(part => part.color as Vec3);
        const panels = () => drawn.parts.slice(C.firstCounterIndex, C.firstSegmentIndex).map(part => part.color as Vec3);
        // As the server tells of it: what it now is, under its one key.
        const tell = (change: Partial<CannonState>) => {
            const value = CannonStateUtil.encode({...CannonStateUtil.getObjectState(params), ...change});
            params.metadata[ObjectMetadataKeyEnumMap.CannonState] = new EncodableByteString(value);
            cannon.onSetMetadata(ObjectMetadataKeyEnumMap.CannonState, value);
        };
        const tellBallsLeft = (ballsLeft: number) => tell({ballsLeft});
        return {cannon, drawn, digits, panels, tell, tellBallsLeft};
    }

    // A cannon's parts as anything composes them once it is scrap, on the face it stands on, turned as it is.
    function scrapParts(cannon: CannonGameObject)
    {
        const parts = CannonCompositionUtil.buildParts();
        const {dir} = cannon.params.transform;
        CannonCompositionUtil.poseScrap(parts, CannonAimUtil.getLocalDirection(CannonStateUtil.getShownAim(
            CannonStateUtil.getObjectState(cannon.params), dir, QuarterTurnsUtil.getQuarterTurns(cannon.params))));
        return parts;
    }

    // As a turn of it is told, by the user's own tool or anybody else's.
    function turn(cannon: CannonGameObject, quarterTurns: number): void
    {
        const value = QuarterTurnsUtil.encode(quarterTurns);
        cannon.params.metadata[ObjectMetadataKeyEnumMap.QuarterTurns] = new EncodableByteString(value);
        cannon.onSetMetadata(ObjectMetadataKeyEnumMap.QuarterTurns, value);
    }

    // Which segments the counters light, and how, for a number of balls, as any cannon composes them.
    function segmentsShowing(ballsLeft: number): Vec3[]
    {
        const parts = CannonCompositionUtil.buildParts();
        CannonCompositionUtil.pose(parts, FACING, {x: 0, y: 0, z: 1}, ballsLeft);
        return parts.slice(C.firstSegmentIndex).map(part => part.scale);
    }

    // The camera a distance from the cannon's pivot, off to one side of it and above.
    function placeCamera(distance: number): void
    {
        const away = Vector3DUtil.normalize({x: 2, y: 1, z: -1});
        GraphicsManager.getCamera().position.set(pivot.x + away.x * distance, pivot.y + away.y * distance, pivot.z + away.z * distance);
        GraphicsManager.getCamera().updateMatrixWorld(true);
    }

    function watchFrom(cannon: CannonGameObject, distance: number): void
    {
        placeCamera(distance);
        cannon.update(FRAME_MS / 1000);
    }

    // How much of its own color a digit shows, from none (the black behind it) to all of it.
    function glowOf(color: Vec3): number
    {
        return (color.y - C.counterColor.y) / (C.digitColor.y - C.counterColor.y);
    }

    it(`glow in full from within ${COUNTER_DIM_START_DISTANCE} units, dim evenly from there on, and are dimmed out, no ` +
        `more to be told from the black behind them, from ${COUNTER_DIM_END_DISTANCE}`, () => {
        const {cannon, digits, panels} = makeCannon();
        for (const distance of [0.5, 0.5 * COUNTER_DIM_START_DISTANCE, COUNTER_DIM_START_DISTANCE])
        {
            watchFrom(cannon, distance);
            for (const color of digits())
                expect(color).toEqual(C.digitColor);
        }
        const span = COUNTER_DIM_END_DISTANCE - COUNTER_DIM_START_DISTANCE;
        let last = 1;
        for (const share of [0.1, 0.25, 0.5, 0.75, 0.9])
        {
            watchFrom(cannon, COUNTER_DIM_START_DISTANCE + share * span);
            for (const color of digits())
            {
                // In steps too fine to see, each color between the two in the same measure.
                expect(glowOf(color)).toBeCloseTo(1 - share, 1);
                expect((color.x - C.counterColor.x) / (C.digitColor.x - C.counterColor.x)).toBeCloseTo(glowOf(color), 9);
                expect((color.z - C.counterColor.z) / (C.digitColor.z - C.counterColor.z)).toBeCloseTo(glowOf(color), 9);
                expect(glowOf(color)).toBeLessThan(last);
            }
            last = glowOf(digits()[0]);
        }
        for (const distance of [COUNTER_DIM_END_DISTANCE, 1.5 * COUNTER_DIM_END_DISTANCE, 100])
        {
            watchFrom(cannon, distance);
            for (const color of digits())
                expect(color).toEqual(C.counterColor);
        }
        // The panels are as black as they were, and it all comes back as the camera does.
        for (const color of panels())
            expect(color).toEqual(C.counterColor);
        watchFrom(cannon, 1);
        for (const color of digits())
            expect(color).toEqual(C.digitColor);
    });

    it("are drawn again only as their glow changes, and dimmed again after its parts are made anew", () => {
        const {cannon, drawn, digits} = makeCannon();
        watchFrom(cannon, 1);
        expect(drawn.redraws).toBe(0);
        const far = 0.5 * (COUNTER_DIM_START_DISTANCE + COUNTER_DIM_END_DISTANCE);
        watchFrom(cannon, far);
        expect(drawn.redraws).toBe(1);
        // The camera still, or moved less than shows.
        watchFrom(cannon, far);
        watchFrom(cannon, far + 0.001);
        expect(drawn.redraws).toBe(1);

        // Its parts made anew, as a recomposing leaves them: in full glow, until its next frame.
        const dimmed = digits()[0];
        drawn.parts = CannonCompositionUtil.buildParts();
        expect(digits()[0]).toEqual(C.digitColor);
        watchFrom(cannon, far);
        expect(digits()[0]).toEqual(dimmed);
        expect(drawn.redraws).toBe(2);
    });

    it(`show each ball fired, steady green above ${COUNTER_WARNING_BALLS} left, and red from then on, blinking from ` +
        `the shot that left so few, lit for the first half of every ${COUNTER_BLINK_SECONDS} seconds, and dimmed with ` +
        "distance as the green is", () => {
        const {cannon, drawn, digits, tellBallsLeft} = makeCannon();
        const blink = COUNTER_BLINK_SECONDS;
        const look = () => digits().every(color => Vector3DUtil.equal(color, C.digitWarningColor)) ? "red"
            : digits().every(color => Vector3DUtil.equal(color, C.digitColor)) ? "green"
            : digits().every(color => Vector3DUtil.equal(color, C.counterColor)) ? "dark" : "mixed";
        // To 0.1, 0.4, 0.6, 0.9, 1.1, 1.4 and 1.6 blinks.
        const steps = [0.1, 0.3, 0.2, 0.3, 0.2, 0.3, 0.2];
        const watch = () => steps.map(share => { cannon.update(share * blink); return look(); });
        watchFrom(cannon, 1);

        tellBallsLeft(COUNTER_WARNING_BALLS + 1);
        expect(drawn.parts.slice(C.firstSegmentIndex).map(part => part.scale))
            .toEqual(segmentsShowing(COUNTER_WARNING_BALLS + 1));
        expect(watch()).toEqual(Array(steps.length).fill("green"));

        tellBallsLeft(COUNTER_WARNING_BALLS);
        expect(drawn.parts.slice(C.firstSegmentIndex).map(part => part.scale))
            .toEqual(segmentsShowing(COUNTER_WARNING_BALLS));
        expect(watch()).toEqual(["red", "red", "dark", "dark", "red", "red", "dark"]);

        // Drawn again only as it blinks: four times in two blinks.
        const redraws = drawn.redraws;
        for (let frame = 0; frame < Math.round(2 * blink * 1000 / FRAME_MS); ++frame)
            cannon.update(FRAME_MS / 1000);
        expect(drawn.redraws - redraws).toBe(4);

        // Lit (at 4.2 blinks) halfway through the dimming, and dimmed out past it.
        const span = COUNTER_DIM_END_DISTANCE - COUNTER_DIM_START_DISTANCE;
        placeCamera(COUNTER_DIM_START_DISTANCE + 0.5 * span);
        cannon.update(0.6 * blink);
        for (const color of digits())
        {
            expect(color).toEqual({x: (C.counterColor.x + C.digitWarningColor.x) / 2,
                y: (C.counterColor.y + C.digitWarningColor.y) / 2, z: (C.counterColor.z + C.digitWarningColor.z) / 2});
        }
        watchFrom(cannon, COUNTER_DIM_END_DISTANCE);
        expect(look()).toBe("dark");

        // Its last ball, and none: the blink goes on as it was, with no break.
        watchFrom(cannon, 1);
        tellBallsLeft(1);
        tellBallsLeft(0);
        expect(drawn.parts.slice(C.firstSegmentIndex).map(part => part.scale)).toEqual(segmentsShowing(0));
        cannon.update(FRAME_MS / 1000);
        expect(look()).toBe("red");
    });

    it("are gone as it is told it is scrap: its parts lie wrecked at once, the way it would hang asleep, which is " +
        "told once, from its middle, and no frame lights, blinks or turns anything from then on", () => {
        const {cannon, drawn, tell, tellBallsLeft} = makeCannon();
        const solid = (parts: {scale: Vec3}[]) => parts.slice(0, C.firstCounterIndex);
        const scrapped: Vec3[] = [];
        cannonScrappedObservable.addListener("test", ({position}) => { scrapped.push({...position}); });
        watchFrom(cannon, 1);
        tell({aim: {yaw: 2.5, pitch: 0.4}, phase: CannonPhaseEnumMap.Ready});
        tellBallsLeft(0);
        expect(scrapped).toEqual([]);

        const redraws = drawn.redraws;
        tell({phase: CannonPhaseEnumMap.Scrap});
        expect(solid(drawn.parts)).toEqual(solid(scrapParts(cannon)));
        for (const part of drawn.parts.slice(C.firstCounterIndex))
            expect(part.scale).toEqual({x: 0, y: 0, z: 1});
        expect(drawn.redraws).toBe(redraws + 1);
        expect(scrapped).toEqual([PhysicsColliderStateUtil.getObjectColliderState(CANNON_TYPE_INDEX,
            cannon.params.transform)!.hitbox.center]);

        // Wherever the camera goes, whatever is told of it, and however long it lies.
        const lying = JSON.stringify(drawn.parts);
        for (const distance of [1, 0.5 * (COUNTER_DIM_START_DISTANCE + COUNTER_DIM_END_DISTANCE), 100])
            watchFrom(cannon, distance);
        tell({on: false});
        tell({on: true});
        for (let frame = 0; frame < Math.round(2 * COUNTER_BLINK_SECONDS * 1000 / FRAME_MS); ++frame)
            cannon.update(FRAME_MS / 1000);
        expect(JSON.stringify(drawn.parts)).toBe(lying);
        expect(drawn.redraws).toBe(redraws + 1);
        expect(scrapped).toHaveLength(1);
        cannonScrappedObservable.removeListener("test");
    });

    it("lie as scrap on whichever face it is moved to, with nothing told again", () => {
        const {cannon, drawn, tell} = makeCannon();
        const scrapped: Vec3[] = [];
        cannonScrappedObservable.addListener("test", ({position}) => { scrapped.push({...position}); });
        tell({aim: {yaw: 1.2, pitch: 0.2}, phase: CannonPhaseEnumMap.Scrap, ballsLeft: 0});
        const onFloor = JSON.stringify(drawn.parts.slice(0, C.firstCounterIndex));

        cannon.params.transform.dir = {x: 1, y: 0, z: 0};
        cannon.onTransformChanged(false);
        expect(drawn.parts.slice(0, C.firstCounterIndex)).toEqual(scrapParts(cannon).slice(0, C.firstCounterIndex));
        // Down the wall there, not the way it lay on the floor.
        expect(JSON.stringify(drawn.parts.slice(0, C.firstCounterIndex))).not.toBe(onFloor);
        expect(scrapped).toHaveLength(1);
        cannonScrappedObservable.removeListener("test");
    });

    it("lie as scrap turned at once, each turn a quarter further round, back as they were after four", () => {
        for (const dir of [FACING, {x: 1, y: 0, z: 0}])
        {
            const {cannon, drawn, tell} = makeCannon();
            cannon.params.transform.dir = {...dir};
            const scrapped: Vec3[] = [];
            cannonScrappedObservable.addListener("test", ({position}) => { scrapped.push({...position}); });
            tell({aim: {yaw: 1.2, pitch: 0.2}, phase: CannonPhaseEnumMap.Scrap, ballsLeft: 0});
            const lying = [JSON.stringify(drawn.parts)];
            for (let quarterTurns = 1; quarterTurns <= 4; ++quarterTurns)
            {
                const redraws = drawn.redraws;
                turn(cannon, quarterTurns);
                expect(drawn.parts).toEqual(scrapParts(cannon));
                expect(drawn.redraws).toBe(redraws + 1);
                lying.push(JSON.stringify(drawn.parts));
            }
            expect(new Set(lying.slice(0, 4)).size).toBe(4);
            expect(lying[4]).toBe(lying[0]);
            expect(scrapped).toHaveLength(1);
            cannonScrappedObservable.removeListener("test");
        }
    });

    it("are left as they are by a turn while it works", () => {
        const {cannon, drawn, tell} = makeCannon();
        tell({aim: {yaw: 1.2, pitch: 0.2}, phase: CannonPhaseEnumMap.Ready});
        const shown = JSON.stringify(drawn.parts);
        const redraws = drawn.redraws;
        turn(cannon, 1);
        expect(JSON.stringify(drawn.parts)).toBe(shown);
        expect(drawn.redraws).toBe(redraws);
    });
});

describe("a cannon's switch in a browser", () => {
    const CANNON_ID = "a-cannon";
    let thrown: {position: Vec3, on: boolean}[];

    beforeEach(() => {
        thrown = [];
        cannonSwitchedObservable.addListener("test", ({position, on}) => { thrown.push({position: {...position}, on}); });
        return () => cannonSwitchedObservable.removeListener("test");
    });

    // A cannon in the room and in this browser, with what draws it and its sleep stood in for: a click on it, a word of it
    // as this browser takes one in, and what of either goes to the server.
    function standCannon()
    {
        const params = new AddObjectSignal(ROOM_ID, "", "", CANNON_TYPE_INDEX, CANNON_ID,
            new ObjectTransform({x: 16.5, y: 0, z: 16.5}, {...FACING_UP}, {...UNIT_VEC3}));
        room.objectGroup.addObject(params);
        const cannon = new CannonGameObject(params);
        const parts = CannonCompositionUtil.buildParts();
        Object.assign(cannon.components.instancedMeshComposer, {getParts: () => parts, redrawParts() {}});
        const clearSleep = vi.fn();
        Object.assign(cannon.components.particleEmitter, {clear: clearSleep});

        const tell = (value: string, validate: boolean = false): boolean => {
            const signal = new SetObjectMetadataSignal(ROOM_ID, CANNON_ID, STATE_KEY, value);
            if (!ObjectUpdateUtil.setObjectMetadata(App.getUser(), room, signal, validate))
                return false;
            cannon.onSetMetadata(STATE_KEY, value);
            return true;
        };
        vi.spyOn(ClientObjectManager, "setObjectMetadata").mockImplementation((_objectId, _key, value, validate) =>
            tell(value, validate));
        const sent: string[] = [];
        vi.spyOn(SocketsClient, "emitSetObjectMetadataSignal").mockImplementation(signal => { sent.push(signal.metadataValue); });

        const getState = () => CannonStateUtil.getObjectState(params);
        return {cannon, tell, sent, clearSleep, getState, click: () => cannon.onClick(-1, new THREE.Vector3()),
            middle: PhysicsColliderStateUtil.getObjectColliderState(CANNON_TYPE_INDEX, params.transform)!.hitbox.center};
    }

    const scrap = () => CannonStateUtil.encode({...CannonStateUtil.decode(""), phase: CannonPhaseEnumMap.Scrap, ballsLeft: 0});

    it("is thrown by anyone's click on it in play mode, off if it is on and on if it is off, which selects nothing and " +
        "goes to the server as the switch alone", () => {
        const {click, sent, getState, middle} = standCannon();
        for (const userType of Object.values(UserTypeEnumMap))
        {
            me.userType = userType;
            for (const on of [false, true])
            {
                expect(click()).toBe(true);
                expect(getState().on, `user type ${userType}`).toBe(on);
                expect(sent.splice(0)).toEqual([CannonStateUtil.encodeSwitch(on)]);
                expect(thrown.splice(0)).toEqual([{position: middle, on}]);
            }
        }
        expect(playModeSelectionObservable.peek()).toBeNull();
    });

    it("is thrown for good, with nothing of it left for an undo in edit mode to take back", async () => {
        const {click, getState} = standCannon();
        click();
        gameModeObservable.set("edit");
        expect(await ClientEventHistoryUtil.undo()).toBe("none");
        expect(getState().on).toBe(false);
    });

    it("is thrown by no click in edit mode, which selects it instead, nor by any once it is scrap, which play mode does " +
        "nothing with", () => {
        const select = vi.spyOn(ObjectSelection, "trySelect");
        const {cannon, click, tell, sent, getState} = standCannon();
        gameModeObservable.set("edit");
        expect(click()).toBe(true);
        expect(select.mock.calls).toEqual([[cannon]]);
        expect(getState().on).toBe(true);

        tell(scrap());
        expect(click()).toBe(true);
        expect(select).toHaveBeenCalledTimes(2);
        gameModeObservable.set("play");
        click();
        expect(select).toHaveBeenCalledTimes(2);
        expect(playModeSelectionObservable.peek()).toBeNull();
        expect(getState()).toMatchObject({on: true, phase: CannonPhaseEnumMap.Scrap});
        expect(sent).toEqual([]);
        expect(thrown).toEqual([]);
    });

    it("is told of as anyone else throws it too, but neither as it switches itself off, nor with any other word of it", () => {
        const {tell, getState, middle} = standCannon();
        tell(CannonStateUtil.encodeSwitch(false));
        tell(CannonStateUtil.encodeSwitch(true));
        expect(thrown.splice(0)).toEqual([{position: middle, on: false}, {position: middle, on: true}]);

        tell(CannonStateUtil.encodeSwitch(true));
        tell(CannonStateUtil.encode({...getState(), phase: CannonPhaseEnumMap.Aiming, ballsLeft: getState().ballsLeft - 1}));
        tell(CannonStateUtil.encodeSwitchedItselfOff());
        expect(getState().on).toBe(false);
        expect(thrown).toEqual([]);

        // Whoever switches it on again is told of, as ever.
        tell(CannonStateUtil.encodeSwitch(true));
        expect(thrown).toEqual([{position: middle, on: true}]);
    });

    it("has its sleep gone out of the air as it is switched on, and at no other time", () => {
        const {tell, getState, clearSleep} = standCannon();
        tell(CannonStateUtil.encodeSwitchedItselfOff());
        tell(CannonStateUtil.encode({...getState(), aim: {yaw: 1, pitch: 0}}));
        tell(CannonStateUtil.encodeSwitch(false));
        expect(clearSleep).not.toHaveBeenCalled();
        tell(CannonStateUtil.encodeSwitch(true));
        expect(clearSleep).toHaveBeenCalledOnce();
        tell(CannonStateUtil.encodeSwitch(true));
        tell(CannonStateUtil.encodeSwitch(false));
        expect(clearSleep).toHaveBeenCalledOnce();
    });
});
