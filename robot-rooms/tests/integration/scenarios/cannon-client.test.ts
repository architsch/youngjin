/**
 * Cannon balls as a browser shows them (see CannonBallGameObject), flown through a real room's physics with what draws
 * them stood in for.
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
import ObjectSelection from "../../../src/client/graphics/types/gizmo/objectSelection";
import "../../../src/client/object/types/objectTypeClientConfig/cannonObjectTypeClientConfig";
import CannonBallGameObject, { MAX_BOUNCES_PER_STEP, MAX_HELD_SECONDS, MAX_UNCONFIRMED_SECONDS,
    MAX_UNTOLD_BOUNCE_SECONDS } from "../../../src/client/object/types/gameObject/cannonBallGameObject";
import CannonGameObject from "../../../src/client/object/types/gameObject/cannonGameObject";
import CannonCompositionUtil from "../../../src/shared/graphics/mesh/composition/util/cannonCompositionUtil";
import CannonStateUtil from "../../../src/shared/object/util/cannonStateUtil";
import "../../../src/client/object/util/cannonBlastThrowUtil";
import { cameraShakeObservable, cannonBallBounceObservable, cannonBallBurstObservable, cannonBlastObservable,
    cannonSwitchedObservable, gameModeObservable, playModeSelectionObservable } from "../../../src/client/system/clientObservables";
import { CannonPhaseEnumMap } from "../../../src/shared/object/types/cannonPhase";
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
import PhysicsManager from "../../../src/shared/physics/physicsManager";
import PhysicsColliderStateUtil from "../../../src/shared/physics/util/physicsColliderStateUtil";
import AABB3 from "../../../src/shared/math/types/aabb3";
import Vec3 from "../../../src/shared/math/types/vec3";
import Vector3DUtil from "../../../src/shared/math/util/vector3DUtil";
import Room from "../../../src/shared/room/types/room";
import RoomRuntimeMemory from "../../../src/shared/room/types/roomRuntimeMemory";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import { MAX_ROOM_Z, STOREY_FLOOR_COLLISION_LAYER, UNIT_VEC3, VOXEL_CELL_SIZE }
    from "../../../src/shared/system/sharedConstants";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";

const ROOM_ID = me.roomID;
const BALL_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("CannonBall");
const PLAYER_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Player");
const MIRROR_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Mirror");
const NPC_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Npc");
const CANNON_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Cannon");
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
});
