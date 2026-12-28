/** Cannons and their balls (see @docs/gameplay/cannon.md). */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fc from "fast-check";
import { harness, ConnectedUser } from "../helpers/serverHarness";
import { getPendingSignals } from "../helpers/invariants";
import { addRestrictedZone } from "../helpers/restrictedZone";
import DBInventoryUtil from "../../../src/server/db/util/dbInventoryUtil";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ServerObjectManager from "../../../src/server/object/serverObjectManager";
import CannonUtil from "../../../src/server/object/util/cannonUtil";
import CannonBallUtil from "../../../src/server/object/util/cannonBallUtil";
import PetPlayUtil from "../../../src/server/object/util/petPlayUtil";
import DollarBillUtil, { DROP_SEARCH_RINGS, DROP_SEARCH_STEP } from "../../../src/server/inventory/util/dollarBillUtil";
import DollarBillFlightUtil from "../../../src/server/inventory/util/dollarBillFlightUtil";
import PlayerMotionCheckUtil, { ALLOWANCE, BLAST_GRACE_MS } from "../../../src/server/user/util/playerMotionCheckUtil";
import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import InventorySignal from "../../../src/shared/inventory/types/inventorySignal";
import SignalTypeConfigMap from "../../../src/shared/networking/maps/signalTypeConfigMap";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import CannonAim from "../../../src/shared/object/types/cannonAim";
import { CannonPhaseEnumMap } from "../../../src/shared/object/types/cannonPhase";
import CannonState from "../../../src/shared/object/types/cannonState";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import CannonBallObjectTypeConfig, { CANNON_BALL_BLAST_RADIUS, CANNON_BALL_BOUNCE_BOOST, CANNON_BALL_MAX_SPEED,
    CANNON_BALL_RADIUS, CANNON_BALL_SPEED, CANNON_BALL_VANISH_DISTANCE,
    CANNON_BALL_VOXEL_BOUNCES_IN_A_ROW, CANNON_BLAST_PUSH_SPEED }
    from "../../../src/shared/object/types/objectTypeConfig/cannonBallObjectTypeConfig";
import CannonObjectTypeConfig, { CANNON_AIM_TOLERANCE, CANNON_BALL_COUNT, CANNON_FIRE_INTERVAL_SECONDS,
    CANNON_INSTALLED_REST_SECONDS, CANNON_LOCK_SECONDS, CANNON_MAX_PITCH, CANNON_MAX_RANGE, CANNON_MIN_PITCH, CANNON_MIN_RANGE,
    CANNON_READY_SECONDS, CANNON_SHOTS_IN_A_ROW, CANNON_SPENT_SECONDS, CANNON_SWITCHED_ON_REST_SECONDS,
    CANNON_TURN_RATE } from "../../../src/shared/object/types/objectTypeConfig/cannonObjectTypeConfig";
import DollarBillObjectTypeConfig
    from "../../../src/shared/object/types/objectTypeConfig/dollarBillObjectTypeConfig";
import { PLAYER_HEIGHT, PLAYER_MAX_WALK_INPUT, PLAYER_RADIUS_XZ, PLAYER_WALK_SPEED_PER_INPUT }
    from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import RemoveObjectSignal from "../../../src/shared/object/types/removeObjectSignal";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import SetObjectTransformSignal from "../../../src/shared/object/types/setObjectTransformSignal";
import AdminPrefsUtil from "../../../src/shared/object/util/adminPrefsUtil";
import CannonAimUtil from "../../../src/shared/object/util/cannonAimUtil";
import CannonBallMotionUtil from "../../../src/shared/object/util/cannonBallMotionUtil";
import CannonBallStateUtil from "../../../src/shared/object/util/cannonBallStateUtil";
import PetBehaviorUtil, { PET_BLAST_FRIGHT, PET_BOUNCE_FRIGHT } from "../../../src/shared/object/util/petBehaviorUtil";
import PetBodyUtil from "../../../src/shared/object/util/petBodyUtil";
import PetIdentityUtil, { PET_FIXED_ENERGIES, PET_FIXED_HEALTHS } from "../../../src/shared/object/util/petIdentityUtil";
import CannonStateUtil, { MAX_BALLS_LEFT, MAX_TIME_LEFT } from "../../../src/shared/object/util/cannonStateUtil";
import ObjectAttachmentUtil from "../../../src/shared/object/util/objectAttachmentUtil";
import ObjectIdUtil from "../../../src/shared/object/util/objectIdUtil";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import QuarterTurnsUtil from "../../../src/shared/object/util/quarterTurnsUtil";
import PhysicsManager from "../../../src/shared/physics/physicsManager";
import PhysicsColliderStateUtil from "../../../src/shared/physics/util/physicsColliderStateUtil";
import PhysicsForceUtil from "../../../src/shared/physics/util/physicsForceUtil";
import AABB3 from "../../../src/shared/math/types/aabb3";
import Vec3 from "../../../src/shared/math/types/vec3";
import Geometry3DUtil from "../../../src/shared/math/util/geometry3DUtil";
import StringUtil from "../../../src/shared/math/util/stringUtil";
import Vector3DUtil from "../../../src/shared/math/util/vector3DUtil";
import Room from "../../../src/shared/room/types/room";
import { CANNON_PRICE_DOLLARS, COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MAX, GENERATED_WALL_THICKNESS, MAX_ROOM_X,
    MAX_ROOM_Y, MAX_ROOM_Z, SIGNAL_BATCH_SEND_INTERVAL, STOREY_FLOOR_COLLISION_LAYER, UNIT_VEC3,
    VOXEL_CELL_SIZE } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import VoxelUpdateUtil from "../../../src/shared/voxel/util/voxelUpdateUtil";

const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const CANNON_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(CannonObjectTypeConfig.objectType);
const BALL_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(CannonBallObjectTypeConfig.objectType);
const BILL_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(DollarBillObjectTypeConfig.objectType);
const STATE_KEY = ObjectMetadataKeyEnumMap.CannonState;
const DOLLAR = InventoryItemTypeEnumMap.Dollar;
const FLUSH_SECONDS = SIGNAL_BATCH_SEND_INTERVAL / 1000;
// About a second, in whole flushes, so that a ball's contact falls on the end of one.
const FLIGHT_SECONDS = Math.ceil(1 / FLUSH_SECONDS) * FLUSH_SECONDS;
const ADMIN = new User("an-admin", "Admin", UserTypeEnumMap.Admin, "", "");
const MEMBER = new User("a-member", "Member", UserTypeEnumMap.Member, "", "");
const GUEST = new User("a-guest", "Guest", UserTypeEnumMap.Guest, "", "");

// A cannon that stores nothing: as one just installed.
const NEW: CannonState = CannonStateUtil.decode("");
// How finely an aim's angles, a cannon's time, a ball's place and its speed are kept, with room for rounding.
const ANGLE_STEP = 2 * Math.PI / 8835 + 0.000001;
const PLACE_STEP = (MAX_ROOM_X + 2 * (CANNON_BALL_VANISH_DISTANCE + 4)) / 8835 + 0.000001;
const TIME_STEP = MAX_TIME_LEFT / 8835 + 0.000001;
const SPEED_STEP =2 * (CANNON_BALL_MAX_SPEED + 2) / 8835 + 0.000001;

// The lower storey: its floor is the room's own, and the slab over it the upper storey's floor.
const FLOOR_FACING: Vec3 = {x: 0, y: 1, z: 0};
const CEILING_FACING: Vec3 = {x: 0, y: -1, z: 0};
const WALL_FACINGS: Vec3[] = [{x: 1, y: 0, z: 0}, {x: -1, y: 0, z: 0}, {x: 0, y: 0, z: 1}, {x: 0, y: 0, z: -1}];
const SLAB_UNDERSIDE_Y = STOREY_FLOOR_COLLISION_LAYER * COLLISION_LAYER_HEIGHT;
const STANDING_Y = 0.5 * PLAYER_HEIGHT;
// Where the cannon of most scenes stands, on the floor, and where someone stands for it to fire at: well within
// its range, and clear of its near limit.
const CANNON_SPOT: Vec3 = {x: 10.5, y: 0, z: 16.5};
const TARGET_SPOT: Vec3 = {x: 18.5, y: STANDING_Y, z: 16.5};
// The height a ball flies at in the scenes that fly one across the lower storey, clear of its floor and its slab.
const FLIGHT_Y = 2;

function getRoom(): Room
{
    return ServerRoomManager.roomRuntimeMemories[HUB_ID].room;
}

function getObjects(objectTypeIndex: number): AddObjectSignal[]
{
    return Object.values(getRoom().objectById).filter(obj => obj.objectTypeIndex == objectTypeIndex);
}

function getBalls(): AddObjectSignal[] { return getObjects(BALL_TYPE_INDEX); }
function getBills(): AddObjectSignal[] { return getObjects(BILL_TYPE_INDEX); }

// The clock moved on, then a flush, as SocketsServer's interval makes them.
function flush(): void
{
    vi.setSystemTime(Date.now() + SIGNAL_BATCH_SEND_INTERVAL);
    DollarBillUtil.stepAll(FLUSH_SECONDS);
    CannonBallUtil.stepAll(FLUSH_SECONDS);
    CannonUtil.stepAll(FLUSH_SECONDS);
}

function flushFor(seconds: number): void
{
    for (let i = 0; i < Math.round(seconds / FLUSH_SECONDS); ++i)
        flush();
}

function flushUntil(done: () => boolean, withinSeconds: number): void
{
    for (let elapsed = 0; !done(); elapsed += FLUSH_SECONDS)
    {
        if (elapsed >= withinSeconds)
            throw new Error(`Still waiting after ${withinSeconds} seconds`);
        flush();
    }
}

// Long enough for a ball to fly a way, which it never does slower than it was fired, with a few flushes to spare.
function flightTime(distance: number): number
{
    return distance / CANNON_BALL_SPEED + 3 * FLUSH_SECONDS;
}

async function join(id: string, at: Vec3 = TARGET_SPOT, overrides: {userType?: number,
    playerMetadata?: {[key: string]: string}} = {}): Promise<ConnectedUser>
{
    const user = harness.connectUser({id, userName: id, ...overrides});
    await harness.joinRoom(user, HUB_ID);
    moveTo(user, at);
    return user;
}

// Where the room keeps their player, as the moves they send leave it, their body's box with it.
function moveTo(user: ConnectedUser, pos: Vec3): void
{
    const player = harness.getPlayerObject(user.user.id)!;
    Object.assign(player.transform.pos, pos);
    PhysicsManager.setObjectTransform(HUB_ID, player.objectId, player.transform, true);
}

function cannonSignal(owner: User, objectId: string, pos: Vec3 = CANNON_SPOT, dir: Vec3 = FLOOR_FACING,
    state: string = CannonStateUtil.encodeSwitch(true), roomID: string = HUB_ID): AddObjectSignal
{
    return new AddObjectSignal(roomID, owner.id, owner.userName, CANNON_TYPE_INDEX, objectId,
        new ObjectTransform({...pos}, {...dir}, {...UNIT_VEC3}), {[STATE_KEY]: new EncodableByteString(state)});
}

// A cannon as the room keeps one, with whatever state: taken up by the server as it finds it.
function placeCannon(state: Partial<CannonState> = {}, pos: Vec3 = CANNON_SPOT, dir: Vec3 = FLOOR_FACING,
    objectId: string = "a-cannon"): AddObjectSignal
{
    const cannon = cannonSignal(ADMIN, objectId, pos, dir, CannonStateUtil.encode({...NEW, ...state}));
    expect(ServerObjectManager.addObjectAsServer(getRoom(), ADMIN, cannon)).toBe(true);
    return getRoom().objectById[objectId];
}

function stateOf(cannon: AddObjectSignal): CannonState
{
    return CannonStateUtil.getObjectState(cannon);
}

function placeBlock(x: number, y: number, z: number): {row: number, col: number, layer: number}
{
    const row = VoxelQueryUtil.getVoxelRowFromWorldZ(z), col = VoxelQueryUtil.getVoxelColFromWorldX(x);
    const layer = VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(y);
    expect(VoxelUpdateUtil.addVoxelBlock(ADMIN, getRoom().voxelGrid.voxels,
        VoxelQueryUtil.getVoxelQuadIndex(row, col, "y", "-", layer), undefined, getRoom())).toBe(true);
    return {row, col, layer};
}

// Every block the room has, to compare with later.
function getBlockMasks(): number[]
{
    return getRoom().voxelGrid.voxels.map(voxel => voxel.blockLayerMask);
}

// A wall a block thick across the lower storey at one x, from wall to wall and floor to slab, but for a gap.
function placeWallAcross(x: number, exceptZ?: number): void
{
    for (let z = 0.5 * VOXEL_CELL_SIZE; z < MAX_ROOM_Z; z += VOXEL_CELL_SIZE)
    {
        for (let y = 0.5 * COLLISION_LAYER_HEIGHT; y < SLAB_UNDERSIDE_Y; y += COLLISION_LAYER_HEIGHT)
        {
            const row = VoxelQueryUtil.getVoxelRowFromWorldZ(z), col = VoxelQueryUtil.getVoxelColFromWorldX(x);
            const voxel = VoxelQueryUtil.getVoxel(getRoom().voxelGrid.voxels, row, col)!;
            if (exceptZ == undefined || Math.abs(z - exceptZ) > 1)
                voxel.blockLayerMask |= 1 << VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(y);
        }
    }
}

// That wall taken away again, the room's own walls at its ends left standing.
function removeWallAcross(x: number): void
{
    const ends = GENERATED_WALL_THICKNESS * VOXEL_CELL_SIZE;
    for (let z = ends + 0.5 * VOXEL_CELL_SIZE; z < MAX_ROOM_Z - ends; z += VOXEL_CELL_SIZE)
    {
        for (let y = 0.5 * COLLISION_LAYER_HEIGHT; y < SLAB_UNDERSIDE_Y; y += COLLISION_LAYER_HEIGHT)
        {
            VoxelQueryUtil.getVoxel(getRoom().voxelGrid.voxels, VoxelQueryUtil.getVoxelRowFromWorldZ(z),
                VoxelQueryUtil.getVoxelColFromWorldX(x))!.blockLayerMask &= ~(1 << VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(y));
        }
    }
}

// A pet the server plays, on the lower storey's floor, as the room keeps one. Its box, as physics has it.
function standPet(near: {x: number, z: number}): {pet: AddObjectSignal, box: AABB3}
{
    const identity = PetIdentityUtil.encode({name: "Rex", fixedHealthLevel: PET_FIXED_HEALTHS.length,
        fixedEnergyLevel: PET_FIXED_ENERGIES.length, colorIndex: 0, traits: {dependence: 1, sociability: 1,
            aggressiveness: 1, bravery: 1, curiosity: 1, zodiac: 0}});
    expect(ServerObjectManager.addObjectAsServer(getRoom(), ADMIN, new AddObjectSignal(HUB_ID, ADMIN.id, ADMIN.userName,
        ObjectTypeConfigMap.getIndexByType("ServerPet"), "petAAAA1",
        new ObjectTransform(PetBodyUtil.getStandingPos({x: near.x, y: 0, z: near.z}), PetBodyUtil.getDir(0), {...UNIT_VEC3}),
        {[ObjectMetadataKeyEnumMap.PetIdentity]: new EncodableByteString(identity)}))).toBe(true);
    return {pet: getRoom().objectById["petAAAA1"],
        box: PhysicsManager.physicsRooms[HUB_ID].objectById["petAAAA1"].colliderState.hitbox};
}

// The types of what is queued for a user, in order.
function signalTypesSentTo(user: ConnectedUser): string[]
{
    return (user.socketUserContext as any).pendingSignalsToUser.runs.flatMap((run: {typeIndex: number, signals: any[]}) =>
        run.signals.map(() => SignalTypeConfigMap.getConfigByIndex(run.typeIndex).signalType));
}

function forget(user: ConnectedUser): void
{
    (user.socketUserContext as any).pendingSignalsToUser.runs.length = 0;
}

function statesToldTo(user: ConnectedUser, objectId: string): string[]
{
    return getPendingSignals(user, "setObjectMetadataSignal")
        .filter((signal: SetObjectMetadataSignal) => signal.objectId == objectId && signal.metadataKey == STATE_KEY)
        .map((signal: SetObjectMetadataSignal) => signal.metadataValue);
}

function removalsSentTo(user: ConnectedUser): string[]
{
    return getPendingSignals(user, "removeObjectSignal").map((signal: RemoveObjectSignal) => signal.objectId);
}

function distanceToBox(point: Vec3, box: AABB3): number
{
    const gap = (p: number, c: number, h: number) => Math.max(0, Math.abs(p - c) - h);
    return Math.hypot(gap(point.x, box.center.x, box.halfSize.x), gap(point.y, box.center.y, box.halfSize.y),
        gap(point.z, box.center.z, box.halfSize.z));
}

function dist(a: Vec3, b: Vec3): number
{
    return Math.sqrt(Vector3DUtil.distSqr(a, b));
}

// A direction along an axis, whichever zero its other parts are written as.
function expectAxis(direction: Vec3 | undefined, axis: Vec3): void
{
    expect(direction).toBeDefined();
    expect(dist(direction!, axis)).toBeLessThan(0.000001);
}

function along(from: Vec3, to: Vec3, share: number): Vec3
{
    return Vector3DUtil.add(from, Vector3DUtil.scale(Vector3DUtil.subtract(to, from), share));
}

function angleBetween(a: Vec3, b: Vec3): number
{
    return Math.acos(Math.max(-1, Math.min(1, Vector3DUtil.dot(Vector3DUtil.normalize(a), Vector3DUtil.normalize(b)))));
}

// Whole numbers scaled into a range, which spread evenly where fc.double clusters at zero.
function scaled(min: number, max: number, steps: number = 2000): fc.Arbitrary<number>
{
    return fc.integer({min: 0, max: steps}).map(n => min + (max - min) * n / steps);
}

const vec3In = (min: number, max: number) => fc.record({x: scaled(min, max), y: scaled(min, max), z: scaled(min, max)});
// (Short of its limits by a hair, which rounding would put it past.)
const aimArb: fc.Arbitrary<CannonAim> = fc.record({yaw: scaled(0, 2 * Math.PI - 0.001),
    pitch: scaled(CANNON_MIN_PITCH + 0.001, CANNON_MAX_PITCH - 0.001)});
// (With as many balls as a cannon may hold, however many a new one comes with.)
const stateArb: fc.Arbitrary<CannonState> = fc.record({on: fc.boolean(),
    phase: fc.constantFrom(...Object.values(CannonPhaseEnumMap)), ballsLeft: fc.integer({min: 0, max: MAX_BALLS_LEFT}),
    aim: aimArb, timeLeft: scaled(0, MAX_TIME_LEFT - 1), shotsInARow: fc.integer({min: 0, max: CANNON_SHOTS_IN_A_ROW})});

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    // Only the clock: promises and the harness's own timers run as usual.
    vi.useFakeTimers({toFake: ["Date"]});
    harness.reset();
    harness.seedHub(HUB_ID);
    // No bill comes by itself, nor is blown about, in a scene about something else.
    vi.spyOn(DollarBillFlightUtil, "planGust").mockReturnValue([]);
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe("a cannon's state", () => {
    it("reads from nothing as a cannon just installed: on, resting, with every ball and none of its row fired", () => {
        expect(NEW).toMatchObject({on: true, phase: CannonPhaseEnumMap.Resting, ballsLeft: CANNON_BALL_COUNT,
            timeLeft: CANNON_INSTALLED_REST_SECONDS[0], shotsInARow: 0});
        expect(NEW.aim.yaw).toBe(0);
        // As does its switch alone, which is all a user adds one with.
        expect(CannonStateUtil.decode(CannonStateUtil.encodeSwitch(true))).toEqual(NEW);
        expect(CannonStateUtil.decode(CannonStateUtil.encodeSwitch(false))).toEqual({...NEW, on: false});
    });

    it("reads from anything at all as some state a cannon can be in", () => {
        fc.assert(fc.property(fc.string({maxLength: 40}), text => {
            const state = CannonStateUtil.decode(text);
            expect(Object.values(CannonPhaseEnumMap)).toContain(state.phase);
            expect(Number.isInteger(state.ballsLeft)).toBe(true);
            expect(state.ballsLeft).toBeGreaterThanOrEqual(0);
            expect(state.ballsLeft).toBeLessThanOrEqual(MAX_BALLS_LEFT);
            expect(state.aim.yaw).toBeGreaterThanOrEqual(0);
            expect(state.aim.yaw).toBeLessThanOrEqual(2 * Math.PI);
            expect(state.aim.pitch).toBeGreaterThanOrEqual(CANNON_MIN_PITCH);
            expect(state.aim.pitch).toBeLessThanOrEqual(CANNON_MAX_PITCH);
            expect(state.timeLeft).toBeGreaterThanOrEqual(0);
            expect(Number.isInteger(state.shotsInARow)).toBe(true);
            expect(state.shotsInARow).toBeGreaterThanOrEqual(0);
            expect(state.shotsInARow).toBeLessThanOrEqual(CANNON_SHOTS_IN_A_ROW);
            // And is kept as read.
            const kept = CannonStateUtil.decode(CannonStateUtil.encode(state));
            expect(kept).toMatchObject({on: state.on, phase: state.phase, ballsLeft: state.ballsLeft,
                shotsInARow: state.shotsInARow});
            expect(CannonAimUtil.getAngleBetween(kept.aim, state.aim)).toBeLessThan(ANGLE_STEP);
            expect(Math.abs(kept.timeLeft - state.timeLeft)).toBeLessThan(TIME_STEP);
        }));
    });

    it("keeps its switch, its phase, its balls and its row exactly, and its aim and its time to a fine step", () => {
        fc.assert(fc.property(stateArb, state => {
            const encoded = CannonStateUtil.encode(state);
            const kept = CannonStateUtil.decode(encoded);
            expect(kept).toMatchObject({on: state.on, phase: state.phase, ballsLeft: state.ballsLeft,
                shotsInARow: state.shotsInARow});
            expect(Math.abs(kept.aim.yaw - state.aim.yaw)).toBeLessThan(ANGLE_STEP);
            expect(Math.abs(kept.aim.pitch - state.aim.pitch)).toBeLessThan(ANGLE_STEP);
            expect(Math.abs(kept.timeLeft - state.timeLeft)).toBeLessThan(TIME_STEP);
            // In few enough characters that every one of them is visible ASCII.
            expect(encoded.length).toBeLessThanOrEqual(10);
            expect(encoded).toMatch(/^[\x21-\x7e]*$/);
        }));
    });
});

describe("a cannon ball's state", () => {
    // The most a character of it counts to: what the highest character there is reads as.
    const MOST_COUNTED = StringUtil.convertVisibleASCIIToRawNumber(String.fromCharCode(0xffff), 0);
    const placeArb = fc.record({x: scaled(-CANNON_BALL_VANISH_DISTANCE, MAX_ROOM_X + CANNON_BALL_VANISH_DISTANCE),
        y: scaled(-CANNON_BALL_VANISH_DISTANCE, MAX_ROOM_Y + CANNON_BALL_VANISH_DISTANCE),
        z: scaled(-CANNON_BALL_VANISH_DISTANCE, MAX_ROOM_Z + CANNON_BALL_VANISH_DISTANCE)});

    it("keeps where it is and how it moves to a fine step, as far past the room as a ball ever flies, how many times " +
        "it has bounced, and off how many voxel blocks in a row", () => {
        fc.assert(fc.property(placeArb, vec3In(-CANNON_BALL_MAX_SPEED, CANNON_BALL_MAX_SPEED), fc.nat({max: MOST_COUNTED}),
            fc.nat({max: MOST_COUNTED}), (pos, vel, bounces, voxelBouncesInARow) => {
                const encoded = CannonBallStateUtil.encode({pos, vel, exploded: false, hitObjectIds: [], bounces,
                    voxelBouncesInARow});
                const kept = CannonBallStateUtil.decode(encoded);
                expect(kept.exploded).toBe(false);
                expect(kept.hitObjectIds).toEqual([]);
                expect(kept.struck).toBeUndefined();
                expect(kept.bounces).toBe(bounces);
                expect(kept.voxelBouncesInARow).toBe(voxelBouncesInARow);
                for (const axis of ["x", "y", "z"] as const)
                {
                    expect(Math.abs(kept.pos[axis] - pos[axis])).toBeLessThan(PLACE_STEP);
                    expect(Math.abs(kept.vel[axis] - vel[axis])).toBeLessThan(SPEED_STEP);
                }
                expect(encoded.length).toBeLessThanOrEqual(16);
                expect(encoded).toMatch(/^[\x21-\x7e]*$/);
                // One that ends before either is of a ball going the same way that bounced off no block last, and, ending
                // before its bounces too, that never bounced.
                expect(CannonBallStateUtil.decode(encoded.slice(0, -1))).toEqual({...kept, voxelBouncesInARow: 0});
                expect(CannonBallStateUtil.decode(encoded.slice(0, -2))).toEqual({...kept, bounces: 0,
                    voxelBouncesInARow: 0});
                // More blocks in a row than a character counts to are as many as it does.
                expect(CannonBallStateUtil.encode({pos, vel, exploded: false, hitObjectIds: [], bounces,
                    voxelBouncesInARow: MOST_COUNTED + 1 + voxelBouncesInARow})).toBe(CannonBallStateUtil.encode({pos, vel,
                    exploded: false, hitObjectIds: [], bounces, voxelBouncesInARow: MOST_COUNTED}));
            }));
    });

    it("keeps where it burst, whom its blast threw, and which of them it struck, thrown which way to a fine step", () => {
        fc.assert(fc.property(placeArb, fc.array(fc.stringMatching(/^[A-Za-z0-9#@]{1,12}$/), {maxLength: 6}), fc.nat(),
            scaled(-Math.PI, Math.PI), (pos, ids, pick, heading) => {
                // It struck any one of them, or none of them.
                const struckId: string | undefined = ids[pick % (ids.length + 1)];
                const struck = (struckId == undefined) ? undefined : {objectId: struckId, heading};
                const kept = CannonBallStateUtil.decode(CannonBallStateUtil.encode({pos, vel: {x: 1, y: 2, z: 3},
                    exploded: true, hitObjectIds: ids, struck, bounces: 5, voxelBouncesInARow: 1}));
                expect(kept.exploded).toBe(true);
                expect(kept.hitObjectIds).toEqual(ids);
                expect(kept.vel).toEqual({x: 0, y: 0, z: 0});
                expect(kept.bounces).toBe(0);
                expect(kept.voxelBouncesInARow).toBe(0);
                for (const axis of ["x", "y", "z"] as const)
                    expect(Math.abs(kept.pos[axis] - pos[axis])).toBeLessThan(PLACE_STEP);
                expect(kept.struck?.objectId).toBe(struckId);
                if (struck != undefined)
                    expect(Math.abs(kept.struck!.heading - heading)).toBeLessThan(ANGLE_STEP);
            }));
    });
});

describe("where a cannon's barrel points", () => {
    const facings = [FLOOR_FACING, ...WALL_FACINGS];

    it("is told in the frame of the face it stands on, and read back from any way it can tilt to", () => {
        fc.assert(fc.property(fc.constantFrom(...facings), aimArb, (facing, aim) => {
            const direction = CannonAimUtil.getDirection(facing, aim);
            expect(Vector3DUtil.length(direction)).toBeCloseTo(1, 9);
            // How far out of the face it points is its pitch.
            expect(Math.asin(Vector3DUtil.dot(direction, facing))).toBeCloseTo(aim.pitch, 9);
            const back = CannonAimUtil.getAim(facing, direction);
            expect(back.reachable).toBe(true);
            expect(CannonAimUtil.getAngleBetween(back.aim, aim)).toBeLessThan(0.000001);
        }));
    });
});

describe("a sphere swept through a room", () => {
    const box: AABB3 = {center: {x: 0, y: 0, z: 0}, halfSize: {x: 1, y: 0.5, z: 0.75}};

    it("strikes a box where it first touches it, as a slow walk along the same way finds", () => {
        fc.assert(fc.property(vec3In(-4, 4), vec3In(-4, 4), scaled(0, 0.8), (from, to, radius) => {
            const hit = Geometry3DUtil.castSphereAgainstAABB(from, to, radius, box);
            const steps = 400;
            if (hit.hitNormal == undefined)
            {
                for (let i = 0; i <= steps; ++i)
                    expect(distanceToBox(along(from, to, i / steps), box)).toBeGreaterThan(radius - 0.000001);
                return;
            }
            expect(hit.hitRayScale).toBeGreaterThanOrEqual(0);
            expect(hit.hitRayScale).toBeLessThanOrEqual(1);
            const touching = distanceToBox(along(from, to, hit.hitRayScale), box);
            // Touching as it sets off, it may reach in; struck on its way, it only touches.
            if (hit.hitRayScale > 0)
                expect(touching).toBeCloseTo(radius, 6);
            else
                expect(touching).toBeLessThanOrEqual(radius + 0.000001);
            for (let i = 0; i < steps && i / steps < hit.hitRayScale - 0.000001; ++i)
                expect(distanceToBox(along(from, to, i / steps), box)).toBeGreaterThan(radius - 0.000001);
            expect(Vector3DUtil.length(hit.hitNormal)).toBeCloseTo(1, 6);
        }), {numRuns: 300});
    });
});

describe("what a ball strikes in a room, and what a blast reaches", () => {
    const NONE = new Set<string>();
    // Along the lower storey, from west to east.
    const from: Vec3 = {x: 8, y: FLIGHT_Y, z: 16.25};
    const to: Vec3 = {x: 24, y: FLIGHT_Y, z: 16.25};
    const cast = (a: Vec3 = from, b: Vec3 = to, ignored: ReadonlySet<string> = NONE) =>
        PhysicsManager.castSphere(HUB_ID, a, b, CANNON_BALL_RADIUS, ignored);

    beforeEach(async () => {
        await harness.loadRoom(HUB_ID);
    });

    it("is the first block in its way, at the ball's radius from it, and never one it leaves or flies along", () => {
        const block = placeBlock(16.25, FLIGHT_Y, 16.25);
        placeBlock(20.25, FLIGHT_Y, 16.25);
        const hit = cast()!;
        expect(hit.block).toEqual({row: block.row, col: block.col, collisionLayer: block.layer});
        expect(hit.object).toBeUndefined();
        expect(hit.center.x).toBeCloseTo(16 - CANNON_BALL_RADIUS, 9);
        expect(hit.contact.x).toBeCloseTo(16, 9);
        expectAxis(hit.normal, {x: -1, y: 0, z: 0});
        expect(hit.rayScale).toBeCloseTo((16 - CANNON_BALL_RADIUS - from.x) / (to.x - from.x), 9);

        // Touching it, a ball that flies off it, or along it, is free of it.
        expect(cast(hit.center, from)).toBeUndefined();
        expect(cast(hit.center, {...hit.center, z: hit.center.z - 0.4})).toBeUndefined();
    });

    it("is a player's body, but no ghost's, nor one it is told to pass", async () => {
        const user = await join("someone", {x: 16.25, y: STANDING_Y, z: 16.25});
        const playerId = harness.getPlayerObject("someone")!.objectId;
        const low = {from: {...from, y: STANDING_Y}, to: {...to, y: STANDING_Y}};
        const hit = cast(low.from, low.to)!;
        expect(hit.object?.objectId).toBe(playerId);
        expect(hit.center.x).toBeCloseTo(16.25 - PLAYER_RADIUS_XZ - CANNON_BALL_RADIUS, 6);
        expect(cast(low.from, low.to, new Set([playerId]))).toBeUndefined();
        // Over their head, it passes.
        expect(cast({...from, y: PLAYER_HEIGHT + CANNON_BALL_RADIUS + 0.1}, {...to, y: PLAYER_HEIGHT + CANNON_BALL_RADIUS + 0.1}))
            .toBeUndefined();

        await harness.disconnectUser(user);
        await join("a-ghost", {x: 16.25, y: STANDING_Y, z: 16.25}, {userType: UserTypeEnumMap.Admin,
            playerMetadata: {[ObjectMetadataKeyEnumMap.AdminPrefs]: AdminPrefsUtil.encode({ghostMode: true})}});
        expect(AdminPrefsUtil.isGhost(harness.getPlayerObject("a-ghost"))).toBe(true);
        expect(cast(low.from, low.to)).toBeUndefined();
    });

    it("reaches every body and ball its blast comes nearer than its radius to, and none it only touches", async () => {
        const side = 15.75;
        await join("someone", {x: side - PLAYER_RADIUS_XZ, y: FLIGHT_Y, z: 16.25});
        const playerId = harness.getPlayerObject("someone")!.objectId;
        expect(CannonBallUtil.launch(getRoom(), {x: 22 + CANNON_BALL_RADIUS, y: FLIGHT_Y, z: 16.25}, {x: 0, y: 0, z: 0})).toBe(true);
        const [ball] = getBalls();
        const reachedFrom = (x: number, ignored?: ReadonlySet<string>) => PhysicsManager.getObjectsReachedBySphere(HUB_ID,
            {x, y: FLIGHT_Y, z: 16.25}, CANNON_BALL_BLAST_RADIUS, ignored).map(object => object.objectId);

        // To the player's east side, and to the ball's west.
        expect(reachedFrom(side + 0.9 * CANNON_BALL_BLAST_RADIUS)).toEqual([playerId]);
        expect(reachedFrom(side + CANNON_BALL_BLAST_RADIUS)).toEqual([]);
        expect(reachedFrom(22 - 0.9 * CANNON_BALL_BLAST_RADIUS)).toEqual([ball.objectId]);
        expect(reachedFrom(22 - CANNON_BALL_BLAST_RADIUS)).toEqual([]);
        // Nor one it is told to pass.
        expect(reachedFrom(side, new Set([playerId]))).toEqual([]);
    });
});

describe("a cannon in a room", () => {
    it("is anyone's to add, in their own name, for its price, on a floor or a wall but no ceiling", async () => {
        await harness.loadRoom(HUB_ID);
        const room = getRoom();
        for (const user of [GUEST, MEMBER, ADMIN])
        {
            expect(ObjectUpdateUtil.canAddObject(user, room, cannonSignal(user, "new"))).toBe(true);
            expect(ObjectUpdateUtil.canAddObject(user, room, cannonSignal(ADMIN.id == user.id ? GUEST : ADMIN, "new"))).toBe(false);
        }

        const place = (center: Vec3, facing: Vec3) => ObjectAttachmentUtil.findPlacement(room, CANNON_TYPE_INDEX, center,
            facing, {...UNIT_VEC3}, transform => ObjectUpdateUtil.canAddObject(GUEST, room,
                new AddObjectSignal(HUB_ID, GUEST.id, GUEST.userName, CANNON_TYPE_INDEX, "new", transform)));
        expect(place(CANNON_SPOT, FLOOR_FACING)).toBeDefined();
        expect(ObjectAttachmentUtil.allowsFacing(CANNON_TYPE_INDEX, CEILING_FACING)).toBe(false);
        expect(place({x: CANNON_SPOT.x, y: SLAB_UNDERSIDE_Y, z: CANNON_SPOT.z}, CEILING_FACING)).toBeUndefined();
        for (const facing of WALL_FACINGS)
            expect(ObjectAttachmentUtil.allowsFacing(CANNON_TYPE_INDEX, facing)).toBe(true);
    });

    it("lets a user set its switch and nothing else of its state, anyone move it, nobody turn it, and an admin alone " +
        "take it away", async () => {
        await harness.loadRoom(HUB_ID);
        const room = getRoom();
        const cannon = placeCannon({ballsLeft: 4, phase: CannonPhaseEnumMap.Waiting});
        const set = (value: string) => new SetObjectMetadataSignal(HUB_ID, cannon.objectId, STATE_KEY, value);
        for (const user of [GUEST, MEMBER, ADMIN])
        {
            expect(ObjectUpdateUtil.canSetObjectMetadata(user, room, set(CannonStateUtil.encodeSwitch(false)))).toBe(true);
            expect(ObjectUpdateUtil.canSetObjectMetadata(user, room, set(CannonStateUtil.encode({...NEW})))).toBe(false);
            expect(ObjectUpdateUtil.canSetObjectMetadata(user, room, new SetObjectMetadataSignal(HUB_ID, cannon.objectId,
                ObjectMetadataKeyEnumMap.QuarterTurns, QuarterTurnsUtil.encode(1)))).toBe(false);
            expect(ObjectUpdateUtil.canSetObjectTransform(user, room, new SetObjectTransformSignal(HUB_ID, cannon.objectId,
                new ObjectTransform({x: 12.5, y: 0, z: 12.5}, {...FLOOR_FACING}, {...UNIT_VEC3}), true))).toBe(true);
        }
        for (const userType of Object.values(UserTypeEnumMap))
        {
            expect(ObjectUpdateUtil.canRemoveObject(new User("a-user", "User", userType, "", ""), room,
                new RemoveObjectSignal(HUB_ID, cannon.objectId)), `type ${userType}`).toBe(userType == UserTypeEnumMap.Admin);
        }
        // Nor does one come with more than its switch.
        expect(ObjectUpdateUtil.canAddObject(GUEST, room, cannonSignal(GUEST, "forged", {x: 12.5, y: 0, z: 12.5}, FLOOR_FACING,
            CannonStateUtil.encode({...NEW, ballsLeft: CANNON_BALL_COUNT})))).toBe(false);

        // The switch thrown, the rest stays as the server kept it.
        expect(ObjectUpdateUtil.setObjectMetadata(GUEST, room, set(CannonStateUtil.encodeSwitch(false)))).toBe(true);
        expect(stateOf(cannon)).toMatchObject({on: false, ballsLeft: 4, phase: CannonPhaseEnumMap.Waiting});
    });

    it("is held by a restricted zone against whoever the zone isn't kept for, as any object is, all but its switch, " +
        "which is anyone's to throw there too", async () => {
        await harness.loadRoom(HUB_ID);
        const room = getRoom();
        const cannon = placeCannon();
        addRestrictedZone(room, {rowMin: VoxelQueryUtil.getVoxelRowFromWorldZ(CANNON_SPOT.z) - 2,
            rowMax: VoxelQueryUtil.getVoxelRowFromWorldZ(CANNON_SPOT.z) + 2,
            colMin: VoxelQueryUtil.getVoxelColFromWorldX(CANNON_SPOT.x) - 2,
            colMax: VoxelQueryUtil.getVoxelColFromWorldX(CANNON_SPOT.x) + 2}, MEMBER.userName);
        const off = new SetObjectMetadataSignal(HUB_ID, cannon.objectId, STATE_KEY, CannonStateUtil.encodeSwitch(false));
        const move = new SetObjectTransformSignal(HUB_ID, cannon.objectId,
            new ObjectTransform({x: CANNON_SPOT.x + 1, y: 0, z: CANNON_SPOT.z}, {...FLOOR_FACING}, {...UNIT_VEC3}), true);
        for (const user of [GUEST, MEMBER, ADMIN])
        {
            expect(ObjectUpdateUtil.canSetObjectMetadata(user, room, off)).toBe(true);
            expect(ObjectUpdateUtil.canSetObjectTransform(user, room, move)).toBe(user != GUEST);
        }
        expect(ObjectUpdateUtil.canAddObject(GUEST, room, cannonSignal(GUEST, "new", {x: CANNON_SPOT.x, y: 0, z: CANNON_SPOT.z + 1})))
            .toBe(false);
    });
});

describe("paying for a cannon", () => {
    function add(user: ConnectedUser, objectId: string, pos: Vec3 = CANNON_SPOT): boolean
    {
        return ServerObjectManager.onAddObjectSignalReceived(user.socketUserContext, cannonSignal(user.user, objectId, pos));
    }

    it(`takes its price from whoever adds it, as it is added, and tells them and the room: for ${CANNON_BALL_COUNT} balls`,
        async () => {
        const user = await join("someone");
        const other = await join("another", {x: 20, y: STANDING_Y, z: 20});
        user.socketUserContext.inventory[DOLLAR] = CANNON_PRICE_DOLLARS + 3;
        forget(user);
        forget(other);

        expect(add(user, "mine")).toBe(true);
        expect(getRoom().objectById["mine"]).toBeDefined();
        expect(stateOf(getRoom().objectById["mine"])).toMatchObject({on: true, ballsLeft: CANNON_BALL_COUNT});
        expect(user.socketUserContext.inventory[DOLLAR]).toBe(3);
        expect(getPendingSignals(user, "inventorySignal").map((signal: InventorySignal) => signal.inventory[DOLLAR])).toEqual([3]);
        expect(getPendingSignals(other, "addObjectSignal").map((signal: AddObjectSignal) => signal.objectId)).toEqual(["mine"]);
        expect(getPendingSignals(other, "inventorySignal")).toEqual([]);
        // The row follows.
        expect(vi.mocked(DBInventoryUtil.addItem)).toHaveBeenLastCalledWith(user.user.id, DOLLAR, -CANNON_PRICE_DOLLARS);
    });

    it("refuses whoever has less than its price, who is told to take theirs away again, and pays nothing", async () => {
        const user = await join("someone");
        user.socketUserContext.inventory[DOLLAR] = CANNON_PRICE_DOLLARS - 1;
        forget(user);
        expect(add(user, "mine")).toBe(false);
        expect(getRoom().objectById["mine"]).toBeUndefined();
        expect(user.socketUserContext.inventory[DOLLAR]).toBe(CANNON_PRICE_DOLLARS - 1);
        expect(removalsSentTo(user)).toEqual(["mine"]);
        expect(getPendingSignals(user, "inventorySignal")).toEqual([]);

        // With nothing at all, the same.
        delete user.socketUserContext.inventory[DOLLAR];
        expect(add(user, "mine")).toBe(false);
    });

    it("can't be taken away by whoever bought it before it is scrap, and gives nothing back once it is", async () => {
        const user = await join("someone");
        user.socketUserContext.inventory[DOLLAR] = CANNON_PRICE_DOLLARS;
        expect(add(user, "mine")).toBe(true);
        expect(ServerObjectManager.onRemoveObjectSignalReceived(user.socketUserContext, new RemoveObjectSignal(HUB_ID, "mine")))
            .toBe(false);
        expect(getRoom().objectById["mine"]).toBeDefined();
        // As the server leaves it once it has fired its last ball.
        getRoom().objectById["mine"].metadata[STATE_KEY] = new EncodableByteString(
            CannonStateUtil.encode({...NEW, phase: CannonPhaseEnumMap.Scrap, ballsLeft: 0}));
        expect(ServerObjectManager.onRemoveObjectSignalReceived(user.socketUserContext, new RemoveObjectSignal(HUB_ID, "mine")))
            .toBe(true);
        expect(user.socketUserContext.inventory[DOLLAR]).toBe(0);
    });
});

describe("a cannon the server plays", () => {
    // Every wait it picks is its shortest, unless a scene says otherwise. (The ids drawn by the same chance, of its
    // balls and of the bills a long scene sees come, still differ.)
    beforeEach(() => {
        vi.spyOn(Math, "random").mockReturnValue(0);
        let idsDrawn = 0;
        vi.spyOn(ObjectIdUtil, "generateRandomObjectId").mockImplementation(() => `drawn-${idsDrawn++}`);
    });

    // Draws that tell a while picked between two from any other, and what each picks.
    const DRAWS = [0, 0.5, 0.999999];
    const pick = ([shortest, longest]: number[], draw: number): number => shortest + draw * (longest - shortest);
    // Long enough for a shot, from just switched on or after another: the longest it keeps still before one, a turn
    // from any way it points, its while on them and its standing aimed.
    const SHOT_SECONDS = Math.max(CANNON_SWITCHED_ON_REST_SECONDS[1], CANNON_FIRE_INTERVAL_SECONDS[1])
        + Math.PI / CANNON_TURN_RATE + CANNON_LOCK_SECONDS + CANNON_READY_SECONDS + 1;

    function throwSwitch(user: ConnectedUser, cannon: AddObjectSignal, on: boolean): void
    {
        expect(ServerObjectManager.onSetObjectMetadataSignalReceived(user.socketUserContext, new SetObjectMetadataSignal(
            HUB_ID, cannon.objectId, STATE_KEY, CannonStateUtil.encodeSwitch(on)))).toBe(true);
    }

    // That a cannon stays in a phase for some seconds from now, to within a flush, and which comes next.
    function expectToLast(cannon: AddObjectSignal, phase: number, seconds: number, next: number): void
    {
        flushFor(seconds - FLUSH_SECONDS);
        expect(stateOf(cannon).phase).toBe(phase);
        flushFor(2 * FLUSH_SECONDS);
        expect(stateOf(cannon).phase).toBe(next);
    }

    it.skipIf(CANNON_SHOTS_IN_A_ROW < 2).each(DRAWS)(`waits between ${CANNON_FIRE_INTERVAL_SECONDS.join(" and ")} seconds ` +
        "after a shot, as chance has it, before it turns to someone again (a draw of %s)", async draw => {
        await join("someone");
        vi.mocked(Math.random).mockReturnValue(draw);
        const cannon = placeCannon({phase: CannonPhaseEnumMap.Ready, timeLeft: 0, ballsLeft: 2});
        flush();
        expect(stateOf(cannon).ballsLeft).toBe(1);
        expectToLast(cannon, CannonPhaseEnumMap.Waiting, pick(CANNON_FIRE_INTERVAL_SECONDS, draw), CannonPhaseEnumMap.Aiming);
    });

    it("turns to whoever is nearest, at the rate it turns, telling the room each step of it", async () => {
        const user = await join("someone");
        await join("farther", {x: TARGET_SPOT.x + 4, y: STANDING_Y, z: TARGET_SPOT.z + 3});
        const cannon = placeCannon({phase: CannonPhaseEnumMap.Waiting, timeLeft: 0, aim: {yaw: 0, pitch: 0}});
        const pivot = CannonAimUtil.getPivot(cannon.transform.pos, cannon.transform.dir);
        const wanted = CannonAimUtil.getAim(cannon.transform.dir, Vector3DUtil.subtract(TARGET_SPOT, pivot)).aim;
        const turn = CannonAimUtil.getAngleBetween({yaw: 0, pitch: 0}, wanted);
        expect(turn, "the scene has it turn a good way").toBeGreaterThan(1);

        forget(user);
        flush();
        expect(stateOf(cannon).phase).toBe(CannonPhaseEnumMap.Aiming);
        let last = stateOf(cannon).aim;
        let turns = 0;
        while (CannonAimUtil.getAngleBetween(stateOf(cannon).aim, wanted) > CANNON_AIM_TOLERANCE + ANGLE_STEP)
        {
            flush();
            const aim = stateOf(cannon).aim;
            expect(CannonAimUtil.getAngleBetween(last, aim)).toBeLessThanOrEqual(Math.SQRT2 * CANNON_TURN_RATE * FLUSH_SECONDS + ANGLE_STEP);
            last = aim;
            expect(++turns).toBeLessThan(Math.ceil(Math.PI / (CANNON_TURN_RATE * FLUSH_SECONDS)) + 2);
        }
        expect(turns).toBeGreaterThanOrEqual(Math.floor(turn / (Math.SQRT2 * CANNON_TURN_RATE * FLUSH_SECONDS)));
        // On them, it is not aimed yet.
        expect(stateOf(cannon).phase).toBe(CannonPhaseEnumMap.Aiming);
        // One word to the room for the turn's start, and one for each step of it.
        expect(statesToldTo(user, cannon.objectId).length).toBe(turns + 1);
    });

    it(`stands aimed about ${CANNON_READY_SECONDS} seconds, then fires a ball from its barrel's mouth the way it points, ` +
        "wherever they have gone meanwhile", async () => {
        const user = await join("someone");
        const cannon = placeCannon({phase: CannonPhaseEnumMap.Waiting, timeLeft: 0});
        flushUntil(() => stateOf(cannon).phase == CannonPhaseEnumMap.Ready, 10);
        const aim = stateOf(cannon).aim;
        // They step well aside as it stands aimed.
        moveTo(user, {x: TARGET_SPOT.x, y: STANDING_Y, z: TARGET_SPOT.z + 6});
        forget(user);
        flushFor(CANNON_READY_SECONDS - FLUSH_SECONDS);
        expect(getBalls()).toEqual([]);
        expect(stateOf(cannon).aim).toEqual(aim);
        flushFor(2 * FLUSH_SECONDS);

        const [ball] = getBalls();
        expect(ball).toBeDefined();
        const flight = CannonBallStateUtil.getObjectState(ball);
        const {dir} = cannon.transform;
        expect(Vector3DUtil.length(flight.vel)).toBeCloseTo(CANNON_BALL_SPEED, 2);
        expect(angleBetween(flight.vel, CannonAimUtil.getDirection(dir, aim))).toBeLessThan(0.01);
        expect(stateOf(cannon)).toMatchObject({ballsLeft: CANNON_BALL_COUNT - 1, phase: CannonPhaseEnumMap.Waiting});
    });

    describe("turning after someone it may not fire at", () => {
        // Long enough for it to turn to someone from any way it points, and to stay on them its while several times.
        const LONG_ENOUGH = Math.PI / CANNON_TURN_RATE + 3 * CANNON_LOCK_SECONDS + 1;
        const aimAt = (cannon: AddObjectSignal, spot: Vec3): CannonAim => CannonAimUtil.getAim(cannon.transform.dir,
            Vector3DUtil.subtract(spot, CannonAimUtil.getPivot(cannon.transform.pos, cannon.transform.dir))).aim;
        const isOn = (cannon: AddObjectSignal, spot: Vec3): boolean =>
            CannonAimUtil.getAngleBetween(stateOf(cannon).aim, aimAt(cannon, spot)) <= CANNON_AIM_TOLERANCE + ANGLE_STEP;
        // The phases it goes through over a while.
        const watch = (cannon: AddObjectSignal, seconds: number = LONG_ENOUGH): number[] => {
            const phases = new Set<number>();
            for (let i = 0; i < Math.round(seconds / FLUSH_SECONDS); ++i)
            {
                flush();
                phases.add(stateOf(cannon).phase);
            }
            return [...phases];
        };

        it("goes on with someone it has no clear line to, from its barrel's mouth to their middle, and has them in its " +
            "sights only from where the line is clear", async () => {
            const user = await join("someone");
            const cannon = placeCannon({phase: CannonPhaseEnumMap.Waiting, timeLeft: 0, aim: {yaw: 0, pitch: 0}});
            placeWallAcross(14.25);
            expect(watch(cannon)).toEqual([CannonPhaseEnumMap.Aiming]);
            expect(isOn(cannon, TARGET_SPOT)).toBe(true);
            // They walk on behind the wall, and it follows.
            const along = {x: TARGET_SPOT.x, y: STANDING_Y, z: TARGET_SPOT.z + 5};
            moveTo(user, along);
            expect(watch(cannon)).toEqual([CannonPhaseEnumMap.Aiming]);
            expect(isOn(cannon, along)).toBe(true);
            expect(getBalls()).toEqual([]);

            // The wall gone from between them: its while starts there.
            removeWallAcross(14.25);
            expect(watch(cannon, CANNON_LOCK_SECONDS)).toEqual([CannonPhaseEnumMap.Aiming]);
            flushFor(2 * FLUSH_SECONDS);
            expect(stateOf(cannon).phase).toBe(CannonPhaseEnumMap.Ready);
        });
    });

    // Whether a cannon on its spot may fire at someone on theirs.
    const TARGET_DISTANCE = dist(CannonAimUtil.getPivot(CANNON_SPOT, FLOOR_FACING), TARGET_SPOT);
    const TARGET_IN_RANGE = TARGET_DISTANCE >= CANNON_MIN_RANGE && TARGET_DISTANCE <= CANNON_MAX_RANGE;

    it.skipIf(!TARGET_IN_RANGE).each([["another cannon", {on: false}], ["scrap", {phase: CannonPhaseEnumMap.Scrap, ballsLeft: 0}]] as const)(
        "fires at someone behind %s all the same, which a ball bounces off too, and its ball bounces off that, which " +
        "stays", async (_what, state) => {
        const user = await join("someone");
        const cannon = placeCannon({phase: CannonPhaseEnumMap.Waiting, timeLeft: 0});
        // Switched off, or scrap, midway on the line from the first one's barrel's mouth to their middle.
        const between = placeCannon(state, {x: 0.5 * (CANNON_SPOT.x + TARGET_SPOT.x), y: 0, z: TARGET_SPOT.z},
            FLOOR_FACING, "another-cannon");
        const box = PhysicsColliderStateUtil.getObjectColliderState(CANNON_TYPE_INDEX, between.transform)!.hitbox;
        const pivot = CannonAimUtil.getPivot(cannon.transform.pos, cannon.transform.dir);
        expect(Geometry3DUtil.castSphereAgainstAABB(pivot, TARGET_SPOT, 0, box).hitNormal).toBeDefined();

        flushUntil(() => getBalls().length == 1, Math.PI / CANNON_TURN_RATE + CANNON_LOCK_SECONDS + CANNON_READY_SECONDS + 2);
        const [ball] = getBalls();
        const fired = CannonBallStateUtil.getObjectState(ball).vel;
        expect(angleBetween(fired, Vector3DUtil.subtract(TARGET_SPOT, pivot))).toBeLessThanOrEqual(CANNON_AIM_TOLERANCE + 0.01);
        forget(user);
        // Back off the other cannon, toward the first, and nobody is thrown.
        const isFlying = () => getRoom().objectById[ball.objectId] != undefined;
        flushUntil(() => !isFlying() || CannonBallStateUtil.getObjectState(ball).vel.x < 0,
            (box.center.x - pivot.x) / fired.x + 2 * FLUSH_SECONDS);
        expect(isFlying()).toBe(true);
        expect(CannonBallStateUtil.getObjectState(ball).vel.x).toBeLessThan(0);
        expect(statesToldTo(user, ball.objectId).map(value => CannonBallStateUtil.decode(value).exploded)).toEqual([false]);
        expect(getRoom().objectById[between.objectId]).toBeDefined();
        expect(getBills()).toEqual([]);
    });

    it(`fires ${CANNON_BALL_COUNT} balls in all, the last of which leaves it empty a moment, and then turns to scrap ` +
        "where it stands, as the room is told once", async () => {
        const user = await join("someone");
        const cannon = placeCannon({phase: CannonPhaseEnumMap.Waiting, timeLeft: 0, ballsLeft: 2});
        flushUntil(() => stateOf(cannon).ballsLeft == 1, 12);
        expect(stateOf(cannon).phase).not.toBe(CannonPhaseEnumMap.Scrap);
        flushUntil(() => stateOf(cannon).ballsLeft == 0, CANNON_FIRE_INTERVAL_SECONDS[0] + 12);
        // Empty, it still stands a cannon, for those who watch its counter run out.
        const aim = stateOf(cannon).aim;
        forget(user);
        flushFor(CANNON_SPENT_SECONDS - FLUSH_SECONDS);
        expect(stateOf(cannon).phase).toBe(CannonPhaseEnumMap.Waiting);
        expect(statesToldTo(user, cannon.objectId)).toEqual([]);
        getRoom().dirty = false;
        flushFor(2 * FLUSH_SECONDS);
        expect(stateOf(cannon)).toMatchObject({phase: CannonPhaseEnumMap.Scrap, ballsLeft: 0, on: true});
        expect(stateOf(cannon).aim).toEqual(aim);
        expect(getRoom().dirty).toBe(true);
        const told = statesToldTo(user, cannon.objectId);
        expect(told).toHaveLength(1);
        expect(CannonStateUtil.tellsOfScrap(told[0])).toBe(true);
        // Nothing is taken away: it is the same object, as solid as it was.
        expect(getRoom().objectById[cannon.objectId]).toBe(cannon);
        expect(removalsSentTo(user)).toEqual([]);
        expect(PhysicsManager.hasObject(HUB_ID, cannon.objectId)).toBe(true);
    });

    it.skipIf(!TARGET_IN_RANGE)("does nothing while switched off, and starts over rested once switched on", async () => {
        const user = await join("someone");
        const cannon = placeCannon({phase: CannonPhaseEnumMap.Waiting, timeLeft: 0, ballsLeft: 9, aim: {yaw: 3, pitch: 0.4}});
        flush();
        expect(stateOf(cannon).phase).toBe(CannonPhaseEnumMap.Aiming);
        throwSwitch(user, cannon, false);
        const aim = stateOf(cannon).aim;
        flushFor(3 * CANNON_FIRE_INTERVAL_SECONDS[1]);
        expect(getBalls()).toEqual([]);
        expect(stateOf(cannon)).toMatchObject({on: false, ballsLeft: 9, phase: CannonPhaseEnumMap.Resting});
        expect(stateOf(cannon).aim).toEqual(aim);

        throwSwitch(user, cannon, true);
        flush();
        expect(stateOf(cannon)).toMatchObject({on: true, phase: CannonPhaseEnumMap.Resting});
        flushUntil(() => getBalls().length == 1, SHOT_SECONDS);
        expect(stateOf(cannon).ballsLeft).toBe(8);
    });

    // Balls enough for the most shots any of these scenes has a cannon fire, which a cannon has to be able to hold.
    const ENOUGH_BALLS = 4 * CANNON_SHOTS_IN_A_ROW;
    describe.skipIf(ENOUGH_BALLS > MAX_BALLS_LEFT)(`firing ${CANNON_SHOTS_IN_A_ROW} in a row`, () => {
        const fire = (cannon: AddObjectSignal, count: number) => {
            const left = stateOf(cannon).ballsLeft - count;
            flushUntil(() => stateOf(cannon).ballsLeft == left, count * SHOT_SECONDS);
        };
        // How many it fires before it switches itself off.
        const fireUntilOff = (cannon: AddObjectSignal): number => {
            const before = stateOf(cannon).ballsLeft;
            flushUntil(() => !stateOf(cannon).on, CANNON_SHOTS_IN_A_ROW * SHOT_SECONDS + CANNON_SPENT_SECONDS + 1);
            return before - stateOf(cannon).ballsLeft;
        };

        it("it then stands a moment and switches itself off, the room told of its switch alone, as its own doing and " +
            "nobody's throw, and keeps its other balls for whoever switches it on again", async () => {
            const user = await join("someone");
            const cannon = placeCannon({phase: CannonPhaseEnumMap.Waiting, timeLeft: 0, ballsLeft: ENOUGH_BALLS});
            fire(cannon, CANNON_SHOTS_IN_A_ROW);
            expect(stateOf(cannon)).toMatchObject({on: true, shotsInARow: CANNON_SHOTS_IN_A_ROW});
            forget(user);
            flushFor(CANNON_SPENT_SECONDS - FLUSH_SECONDS);
            expect(stateOf(cannon).on).toBe(true);
            flushFor(2 * FLUSH_SECONDS);
            expect(stateOf(cannon)).toMatchObject({on: false, phase: CannonPhaseEnumMap.Resting, shotsInARow: 0,
                ballsLeft: ENOUGH_BALLS - CANNON_SHOTS_IN_A_ROW});
            const [thrown, ...after] = statesToldTo(user, cannon.objectId);
            expect(thrown).toBe(CannonStateUtil.encodeSwitchedItselfOff());
            expect(after.map(value => CannonStateUtil.decode(value).phase)).toEqual([CannonPhaseEnumMap.Resting]);

            flushFor(2 * SHOT_SECONDS);
            expect(stateOf(cannon)).toMatchObject({on: false, ballsLeft: ENOUGH_BALLS - CANNON_SHOTS_IN_A_ROW});
            throwSwitch(user, cannon, true);
            expect(fireUntilOff(cannon)).toBe(CANNON_SHOTS_IN_A_ROW);
        });
    });

    describe("as scrap", () => {
        const SCRAP: Partial<CannonState> = {phase: CannonPhaseEnumMap.Scrap, ballsLeft: 0, timeLeft: 0};

        it("is anyone's to move or take away, as a working cannon is only an admin's to take, with nothing given back " +
            "for it", async () => {
            const user = await join("someone");
            const other = await join("another", {x: 22, y: STANDING_Y, z: 22});
            const scrap = placeCannon(SCRAP);
            for (const who of [GUEST, MEMBER, ADMIN])
            {
                expect(ObjectUpdateUtil.canRemoveObject(who, getRoom(), new RemoveObjectSignal(HUB_ID, scrap.objectId))).toBe(true);
                expect(ObjectUpdateUtil.canSetObjectTransform(who, getRoom(), new SetObjectTransformSignal(HUB_ID,
                    scrap.objectId, new ObjectTransform({x: 12.5, y: 0, z: 12.5}, {...FLOOR_FACING}, {...UNIT_VEC3}), true)))
                    .toBe(true);
            }
            user.socketUserContext.inventory[DOLLAR] = 1;
            forget(other);
            expect(ServerObjectManager.onRemoveObjectSignalReceived(user.socketUserContext,
                new RemoveObjectSignal(HUB_ID, scrap.objectId))).toBe(true);
            expect(getRoom().objectById[scrap.objectId]).toBeUndefined();
            expect(PhysicsManager.hasObject(HUB_ID, scrap.objectId)).toBe(false);
            expect(removalsSentTo(other)).toEqual([scrap.objectId]);
            expect(user.socketUserContext.inventory[DOLLAR]).toBe(1);
        });
    });

    it("refuses a user's word of anything but its switch, and tells the room of a switch thrown", async () => {
        const user = await join("someone");
        const other = await join("another", {x: 22, y: STANDING_Y, z: 22});
        const cannon = placeCannon({ballsLeft: 1});
        // Nor may one say the cannon switched itself off, which is the cannon's own to say.
        for (const word of [CannonStateUtil.encode({...NEW}), CannonStateUtil.encodeSwitchedItselfOff()])
        {
            expect(ServerObjectManager.onSetObjectMetadataSignalReceived(user.socketUserContext, new SetObjectMetadataSignal(
                HUB_ID, cannon.objectId, STATE_KEY, word))).toBe(false);
        }
        expect(stateOf(cannon)).toMatchObject({on: true, ballsLeft: 1});

        forget(other);
        expect(ServerObjectManager.onSetObjectMetadataSignalReceived(user.socketUserContext, new SetObjectMetadataSignal(
            HUB_ID, cannon.objectId, STATE_KEY, CannonStateUtil.encodeSwitch(false)))).toBe(true);
        expect(statesToldTo(other, cannon.objectId)).toEqual([CannonStateUtil.encodeSwitch(false)]);
    });

    it.skipIf(!TARGET_IN_RANGE)("is kept by the room's saves as it stands: its balls, its aim, its switch, and where in " +
        "its round it is", async () => {
        const user = await join("someone");
        const cannon = placeCannon({phase: CannonPhaseEnumMap.Waiting, timeLeft: 0, ballsLeft: 12});
        flushUntil(() => stateOf(cannon).ballsLeft == 11, SHOT_SECONDS);
        flushFor(1);
        throwSwitch(user, cannon, false);
        flush();
        const kept = stateOf(cannon);
        expect(kept).toMatchObject({on: false, ballsLeft: 11});
        expect(kept.aim).not.toEqual(NEW.aim);

        await harness.disconnectUser(user);
        // As after a restart or its unloading: the harness's store hands back the room as it was kept.
        ServerRoomManager.unloadRoom(HUB_ID);
        await harness.loadRoom(HUB_ID);
        const back = getRoom().objectById[cannon.objectId];
        expect(back).toBeDefined();
        expect(stateOf(back)).toEqual(kept);

        // Switched on again, it goes on from there with the balls it had.
        throwSwitch(await join("newcomer"), back, true);
        flushUntil(() => stateOf(back).ballsLeft == 10, SHOT_SECONDS);
    });
});

describe("a cannon ball the server flies", () => {
    // A ball that has bounced off this many blocks in a row bursts on the next.
    const MOST_IN_A_ROW = CANNON_BALL_VOXEL_BOUNCES_IN_A_ROW;
    const BOUNCES_OFF_BLOCKS = MOST_IN_A_ROW > 0;

    function launch(pos: Vec3, vel: Vec3): AddObjectSignal
    {
        const before = new Set(getBalls().map(ball => ball.objectId));
        expect(CannonBallUtil.launch(getRoom(), pos, vel)).toBe(true);
        return getBalls().find(ball => !before.has(ball.objectId))!;
    }

    // A ball as a room loaded with one in the air has it, which the server takes up as it first flies the room's balls
    // (so ahead of any launched): having bounced off so many blocks in a row.
    function placeBall(pos: Vec3, vel: Vec3, voxelBouncesInARow: number): AddObjectSignal
    {
        const objectId = `kept-${getBalls().length}`;
        const state = CannonBallStateUtil.encode({pos, vel, exploded: false, hitObjectIds: [], bounces: 0,
            voxelBouncesInARow});
        expect(ServerObjectManager.addObjectAsServer(getRoom(), ADMIN, new AddObjectSignal(HUB_ID, "", "", BALL_TYPE_INDEX,
            objectId, new ObjectTransform({...pos}, {x: 0, y: 0, z: 1}, {...UNIT_VEC3}),
            {[STATE_KEY]: new EncodableByteString(state)}))).toBe(true);
        return getRoom().objectById[objectId];
    }

    function flightOf(ball: AddObjectSignal)
    {
        return CannonBallStateUtil.getObjectState(ball);
    }

    function isFlying(ball: AddObjectSignal): boolean
    {
        return getRoom().objectById[ball.objectId] != undefined;
    }

    // What the room was told of a ball, as a newcomer to the words would read them.
    function wordsOf(user: ConnectedUser, ball: AddObjectSignal)
    {
        return statesToldTo(user, ball.objectId).map(value => CannonBallStateUtil.decode(value));
    }

    // How fast a ball leaves a bounce it came to at some speed.
    function speedAfterBounce(speed: number): number
    {
        return Math.max(speed, Math.min(speed + CANNON_BALL_BOUNCE_BOOST, CANNON_BALL_MAX_SPEED));
    }

    // How a ball goes on from a bounce off something that stands still, which turns it some way: that way, faster.
    function boosted(turned: Vec3): Vec3
    {
        const speed = Vector3DUtil.length(turned);
        return Vector3DUtil.scale(turned, speedAfterBounce(speed) / speed);
    }

    // That a ball left one bill where it burst, or as near to there as a bill has room.
    function expectBillBy(burstAt: Vec3): void
    {
        expect(getBills()).toHaveLength(1);
        expect(dist(getBills()[0].transform.pos, burstAt))
            .toBeLessThan(DROP_SEARCH_STEP * DROP_SEARCH_RINGS + 2 * PLACE_STEP);
    }

    // A ball let go eastward between two walls facing each other, to go to and fro between them, with where its middle is
    // at each strike, counted from 0, and time enough for as many. (Too far apart for more than one strike a flush.)
    function launchBetweenWalls(): {ball: AddObjectSignal, strikeAt: (strike: number) => Vec3, timeFor: (strikes: number) => number}
    {
        placeWallAcross(8.25);
        placeWallAcross(16.25);
        const from = {x: 13, y: FLIGHT_Y, z: 16.25};
        return {
            ball: launch(from, {x: CANNON_BALL_SPEED, y: 0, z: 0}),
            strikeAt: strike => ({...from, x: (strike % 2 == 0) ? 16 - CANNON_BALL_RADIUS : 8.5 + CANNON_BALL_RADIUS}),
            timeFor: strikes => flightTime(16 - from.x + (strikes - 1) * (16 - 8.5)),
        };
    }

    // What a ball takes for a block: where one coming at a slant touches each, and the way out of it there.
    const VOXEL_HITS: {what: string, build: () => void, touching: Vec3, out: Vec3}[] = [
        {what: "a block", build: () => placeWallAcross(16.25), touching: {x: 16 - CANNON_BALL_RADIUS, y: 1.5, z: 16.5},
            out: {x: -1, y: 0, z: 0}},
        {what: "the slab between the storeys", build: () => {}, touching: {x: 16, y: SLAB_UNDERSIDE_Y - CANNON_BALL_RADIUS, z: 16.5},
            out: CEILING_FACING},
        {what: "the room's own floor", build: () => {}, touching: {x: 16, y: CANNON_BALL_RADIUS, z: 16.5}, out: FLOOR_FACING},
    ];
    // A velocity into one of those, at a slant: as steep as keeps a ball in its storey for a second either side of it.
    function velocityInto(out: Vec3): Vec3
    {
        return Vector3DUtil.scale(Vector3DUtil.normalize({x: 2, y: (out.y == 0) ? 0.3 : -0.7 * out.y, z: -0.8}), CANNON_BALL_SPEED);
    }

    it("is no one's to add, move, change or remove by any signal", async () => {
        const user = await join("someone", {x: 26, y: STANDING_Y, z: 26});
        const ball = launch({x: 10, y: FLIGHT_Y, z: 10}, {x: 1, y: 0, z: 0});
        const config = CannonBallObjectTypeConfig;
        expect(config.canUserAddObject()).toBe(false);
        expect(config.canUserRemoveObject()).toBe(false);
        expect(config.canUserSetObjectTransform()).toBe(false);
        expect(config.canUserSetObjectMetadata()).toBe(false);
        expect(ServerObjectManager.onRemoveObjectSignalReceived(user.socketUserContext,
            new RemoveObjectSignal(HUB_ID, ball.objectId))).toBe(false);
        expect(ServerObjectManager.onSetObjectMetadataSignalReceived(user.socketUserContext, new SetObjectMetadataSignal(
            HUB_ID, ball.objectId, STATE_KEY, CannonBallStateUtil.encode({pos: {x: 1, y: 1, z: 1}, vel: {x: 0, y: 0, z: 0},
                exploded: true, hitObjectIds: [], bounces: 0, voxelBouncesInARow: 0})))).toBe(false);
        expect(isFlying(ball)).toBe(true);
    });

    it.skipIf(!BOUNCES_OFF_BLOCKS).each(VOXEL_HITS.map(hit => [hit.what, hit] as const))("bounces off %s as light does, " +
        "faster than it came by what a bounce adds, and the room is told how it now goes: nothing bursts, nothing breaks, " +
        "and no bill is left", async (_what, {build, touching, out}) => {
        const user = await join("someone", {x: 26, y: STANDING_Y, z: 26});
        build();
        const blocksBefore = getBlockMasks();
        // From a second's flight away.
        const vel = velocityInto(out);
        const ball = launch(Vector3DUtil.subtract(touching, Vector3DUtil.scale(vel, FLIGHT_SECONDS)), vel);
        expect(flightOf(ball).voxelBouncesInARow).toBe(0);
        forget(user);
        flushFor(2 * FLIGHT_SECONDS);

        expect(isFlying(ball)).toBe(true);
        // What carried it into the thing now carries it out of it, the rest as it was, and it goes that way faster.
        const after = boosted(Vector3DUtil.subtract(vel, Vector3DUtil.scale(out, 2 * Vector3DUtil.dot(vel, out))));
        expect(dist(flightOf(ball).vel, after)).toBeLessThan(2 * SPEED_STEP);
        expect(dist(flightOf(ball).pos, Vector3DUtil.add(touching, Vector3DUtil.scale(after, FLIGHT_SECONDS))))
            .toBeLessThan(0.001 + 2 * PLACE_STEP);
        const words = wordsOf(user, ball);
        expect(words).toMatchObject([{exploded: false, bounces: 1, voxelBouncesInARow: 1}]);
        expect(dist(words[0].vel, after)).toBeLessThan(2 * SPEED_STEP);
        expect(signalTypesSentTo(user)).toEqual(["setObjectMetadataSignal"]);
        expect(getBlockMasks()).toEqual(blocksBefore);
        expect(getBills()).toEqual([]);
    });

    it(`bounces off ${MOST_IN_A_ROW} blocks in a row and bursts on the next: the room is told of each bounce, then of the ` +
        "burst, the ball's going and the bill it leaves", async () => {
        const user = await join("someone", {x: 26, y: STANDING_Y, z: 26});
        const {ball, strikeAt, timeFor} = launchBetweenWalls();
        const blocksBefore = getBlockMasks();
        forget(user);
        flushUntil(() => !isFlying(ball), timeFor(MOST_IN_A_ROW + 1));

        const words = wordsOf(user, ball);
        expect(words).toMatchObject([
            ...Array.from({length: MOST_IN_A_ROW}, (_, i) => ({exploded: false, bounces: i + 1, voxelBouncesInARow: i + 1})),
            {exploded: true, hitObjectIds: [], voxelBouncesInARow: 0}]);
        const burstAt = strikeAt(MOST_IN_A_ROW);
        expect(dist(words[MOST_IN_A_ROW].pos, burstAt)).toBeLessThan(0.001 + 2 * PLACE_STEP);
        expect(signalTypesSentTo(user).filter(type => type != "setObjectPathSignal")).toEqual([
            ...words.map(() => "setObjectMetadataSignal"), "removeObjectSignal", "addObjectSignal"]);
        expect(removalsSentTo(user)).toEqual([ball.objectId]);
        expectBillBy(burstAt);
        expect(PhysicsManager.hasObject(HUB_ID, ball.objectId)).toBe(false);
        expect(getBlockMasks()).toEqual(blocksBefore);
    });

    it.skipIf(!BOUNCES_OFF_BLOCKS).each(ObjectTypeConfigMap.getAllConfigs().filter(config => config.attachment != undefined
        && !config.components.spawnedByAny?.collider?.bouncesSpheres).map(config => config.objectType))(
        "strikes a %s as the block it hangs on, which bursts it or turns it as a bare one would, and leaves both as they were",
        async objectType => {
        const user = await join("someone", {x: 26, y: STANDING_Y, z: 26});
        // (Whatever wind it makes is another scene's.)
        vi.spyOn(PhysicsManager, "getPush").mockReturnValue({x: 0, y: 0, z: 0});
        placeWallAcross(16.25);
        const blocksBefore = getBlockMasks();
        const typeIndex = ObjectTypeConfigMap.getIndexByType(objectType);
        const transform = ObjectAttachmentUtil.findPlacement(getRoom(), typeIndex, {x: 16, y: 1.5, z: 16.5},
            {x: -1, y: 0, z: 0}, {...UNIT_VEC3}, () => true)!;
        expect(ServerObjectManager.addObjectAsServer(getRoom(), ADMIN, new AddObjectSignal(HUB_ID, ADMIN.id, ADMIN.userName,
            typeIndex, "a-thing", transform))).toBe(true);
        const before = JSON.stringify(getRoom().objectById["a-thing"]);

        // At its middle: one that has bounced off as many blocks in a row as it may, and then one that has off none.
        const away = 3;
        const from = {...transform.pos, x: 16 - CANNON_BALL_RADIUS - away};
        const bursting = placeBall(from, {x: CANNON_BALL_SPEED, y: 0, z: 0}, MOST_IN_A_ROW);
        forget(user);
        flushUntil(() => !isFlying(bursting), flightTime(away));
        const [burst] = wordsOf(user, bursting);
        expect(burst).toMatchObject({exploded: true, hitObjectIds: []});
        expect(dist(burst.pos, {...from, x: from.x + away})).toBeLessThan(0.1);
        expectBillBy(burst.pos);

        const bouncing = launch(from, {x: CANNON_BALL_SPEED, y: 0, z: 0});
        flushUntil(() => !isFlying(bouncing) || flightOf(bouncing).bounces > 0, flightTime(away));
        expect(wordsOf(user, bouncing)).toMatchObject([{exploded: false, bounces: 1, voxelBouncesInARow: 1}]);
        expect(flightOf(bouncing).vel.x).toBeLessThan(0);

        expect(JSON.stringify(getRoom().objectById["a-thing"])).toBe(before);
        expect(removalsSentTo(user)).toEqual([bursting.objectId]);
        expect(getBlockMasks()).toEqual(blocksBefore);
    });

    // Someone beside where a ball strikes a block: nearer to there than a blast reaches, and out of the ball's way.
    const BESIDE = 0.5 * (CANNON_BALL_RADIUS + CANNON_BALL_BLAST_RADIUS);
    const REACHES_BESIDE = CANNON_BALL_BLAST_RADIUS > CANNON_BALL_RADIUS;

    it.skipIf(!REACHES_BESIDE)("throws whoever is within its blast of a block it bursts on, and leaves its bill there all " +
        "the same", async () => {
        const at = {x: 15.75, y: STANDING_Y, z: 16.25 + BESIDE + PLAYER_RADIUS_XZ};
        const user = await join("someone", at);
        const other = await join("another", {...at, z: 16.25 - CANNON_BALL_BLAST_RADIUS - PLAYER_RADIUS_XZ - 0.5});
        const playerId = harness.getPlayerObject("someone")!.objectId;
        placeBlock(16.25, 1.25, 16.25);
        const blocksBefore = getBlockMasks();
        const noted = vi.spyOn(PlayerMotionCheckUtil, "noteBlast");
        const away = 3;
        const ball = placeBall({x: 16 - CANNON_BALL_RADIUS - away, y: 1.25, z: 16.25}, {x: CANNON_BALL_SPEED, y: 0, z: 0},
            MOST_IN_A_ROW);
        forget(user);
        forget(other);
        flushUntil(() => !isFlying(ball), flightTime(away));
        // The ball struck the block, and nobody.
        for (const told of [user, other])
            expect(wordsOf(told, ball)).toMatchObject([{exploded: true, hitObjectIds: [playerId], struck: undefined}]);
        expect(noted.mock.calls).toEqual([[user.socketUserContext]]);
        expectBillBy({x: 16 - CANNON_BALL_RADIUS, y: 1.25, z: 16.25});
        expect(getBlockMasks()).toEqual(blocksBefore);
    });

    // How many blocks in a row it has bounced off as it strikes a body, which makes no difference to that.
    const BEFORE_A_BODY = [["it has bounced off nothing", 0],
        ["it has bounced off as many blocks in a row as it may", MOST_IN_A_ROW]] as const;

    it.each(BEFORE_A_BODY)("throws a player it strikes where %s, names them in its burst, and leaves no bill",
        async (_when, voxelBouncesInARow) => {
        const user = await join("someone", {x: 16.25, y: STANDING_Y, z: 16.25});
        const playerId = harness.getPlayerObject("someone")!.objectId;
        const noted = vi.spyOn(PlayerMotionCheckUtil, "noteBlast");
        const ball = placeBall({x: 12, y: STANDING_Y, z: 16.25}, {x: CANNON_BALL_SPEED, y: 0, z: 0}, voxelBouncesInARow);
        forget(user);
        flushUntil(() => !isFlying(ball), flightTime(16.25 - 12));
        const [word] = wordsOf(user, ball);
        expect(word).toMatchObject({exploded: true, hitObjectIds: [playerId]});
        expect(word.pos.x).toBeCloseTo(16.25 - PLAYER_RADIUS_XZ - CANNON_BALL_RADIUS, 1);
        // Struck in the middle (but for what rounding the place it set off from comes to), they are thrown straight on
        // along its way.
        expect(word.struck?.objectId).toBe(playerId);
        expect(Math.abs(word.struck!.heading)).toBeLessThan(0.05);
        expect(getBills()).toEqual([]);
        // Their browser throws them; the server believes how far they then go. (The cookie is for the hit, noted among
        // what they did of late: see ActivityLogUtil.)
        expect(noted).toHaveBeenCalledWith(user.socketUserContext);
        expect(signalTypesSentTo(user).filter(signalType => signalType != "setCookieSignal"))
            .toEqual(["setObjectMetadataSignal", "removeObjectSignal"]);
    });

    it("believes of someone a blast threw as far as it carries a body, even told all at once after a stall, but no " +
        "longer than its while", async () => {
        const walkSpeed = PLAYER_WALK_SPEED_PER_INPUT * PLAYER_MAX_WALK_INPUT;
        const reach = PhysicsForceUtil.getCarriedReach(CANNON_BLAST_PUSH_SPEED);
        const thrown = (await join("someone", {x: 4.25, y: STANDING_Y, z: 12.25})).socketUserContext;
        const from = {x: 4.25, y: STANDING_Y, z: 12.25};
        PlayerMotionCheckUtil.noteMove(thrown, getRoom(), from, from);
        PlayerMotionCheckUtil.noteBlast(thrown);
        // Nothing heard of them for a second: then the whole throw, with that second's walk on top.
        vi.setSystemTime(Date.now() + 1000);
        PlayerMotionCheckUtil.noteMove(thrown, getRoom(), from, {...from, x: from.x + reach + walkSpeed});
        expect(PlayerMotionCheckUtil.isTrusted(thrown)).toBe(true);

        // Nor twice as far: back the way they came, in the next flush, is more than is left to believe of them.
        vi.setSystemTime(Date.now() + SIGNAL_BATCH_SEND_INTERVAL);
        PlayerMotionCheckUtil.noteMove(thrown, getRoom(), {...from, x: from.x + reach + walkSpeed}, {...from, x: from.x - 1});
        expect(PlayerMotionCheckUtil.isTrusted(thrown)).toBe(false);

        // One the blast left where they stood can't go as far on their own, once its while is over.
        const still = (await join("another", {x: 4.25, y: STANDING_Y, z: 20.25})).socketUserContext;
        const spot = {x: 4.25, y: STANDING_Y, z: 20.25};
        PlayerMotionCheckUtil.noteMove(still, getRoom(), spot, spot);
        PlayerMotionCheckUtil.noteBlast(still);
        vi.setSystemTime(Date.now() + BLAST_GRACE_MS + SIGNAL_BATCH_SEND_INTERVAL);
        PlayerMotionCheckUtil.noteMove(still, getRoom(), spot, {...spot, x: spot.x + reach + ALLOWANCE.capacity});
        expect(PlayerMotionCheckUtil.isTrusted(still)).toBe(false);
    });

    // A pet the server plays, out of every ball's way; and what frights it is told of from then on, each with where.
    function playPet(): {petId: string, frights: {petId: string, fright: object, at: Vec3}[]}
    {
        const {pet} = standPet({x: 26, z: 6});
        PetPlayUtil.stepAll(FLUSH_SECONDS);
        const frights: {petId: string, fright: object, at: Vec3}[] = [];
        const expose = PetBehaviorUtil.expose;
        vi.spyOn(PetBehaviorUtil, "expose").mockImplementation((b, s, at, fright, fighterIds) => {
            frights.push({petId: b.objectId, fright, at: {...at}});
            expose(b, s, at, fright, fighterIds);
        });
        return {petId: pet.objectId, frights};
    }

    it("frightens the pets the server plays each time it bounces off a block, and again as it bursts on one: each time from " +
        "where it is, as a bounce and then as a burst does", async () => {
        await join("someone", {x: 26, y: STANDING_Y, z: 26});
        const {petId, frights} = playPet();
        const {ball, strikeAt, timeFor} = launchBetweenWalls();
        flushUntil(() => !isFlying(ball), timeFor(MOST_IN_A_ROW + 1));
        expect(frights).toMatchObject([...Array.from({length: MOST_IN_A_ROW}, () => ({petId, fright: PET_BOUNCE_FRIGHT})),
            {petId, fright: PET_BLAST_FRIGHT}]);
        frights.forEach(({at}, strike) => expect(dist(at, strikeAt(strike))).toBeLessThan(0.001));
    });

    it("goes out through a gap in the room's wall and is taken away far past it, with no burst and no bill", async () => {
        const user = await join("someone", {x: 26, y: STANDING_Y, z: 26});
        // The west wall taken down in its way.
        for (let x = 0.5 * VOXEL_CELL_SIZE; x < 4; x += VOXEL_CELL_SIZE)
        {
            for (const z of [15.75, 16.25, 16.75])
            {
                for (const y of [FLIGHT_Y - COLLISION_LAYER_HEIGHT, FLIGHT_Y, FLIGHT_Y + COLLISION_LAYER_HEIGHT])
                {
                    const voxel = VoxelQueryUtil.getVoxel(getRoom().voxelGrid.voxels,
                        VoxelQueryUtil.getVoxelRowFromWorldZ(z), VoxelQueryUtil.getVoxelColFromWorldX(x))!;
                    voxel.blockLayerMask &= ~(1 << VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(y));
                }
            }
        }
        const fast = CANNON_BALL_MAX_SPEED;
        const ball = launch({x: 6, y: FLIGHT_Y, z: 16.25}, {x: -fast, y: 0, z: 0});
        forget(user);
        // Still flying a little short of how far out a ball goes, and its place is kept though no transform holds it.
        flushFor((6 + CANNON_BALL_VANISH_DISTANCE - 1) / fast);
        expect(isFlying(ball)).toBe(true);
        expect(flightOf(ball).pos.x).toBeLessThan(-CANNON_BALL_VANISH_DISTANCE + 2);
        expect(ball.transform.pos.x).toBe(0);
        expect(CannonBallMotionUtil.isGone(flightOf(ball).pos)).toBe(false);
        flushFor(2 / fast + 2 * FLUSH_SECONDS);
        expect(isFlying(ball)).toBe(false);
        expect(wordsOf(user, ball)).toEqual([]);
        expect(signalTypesSentTo(user)).toEqual(["removeObjectSignal"]);
        expect(getBills()).toEqual([]);
    });

    it("goes out where the ceiling is broken open, past where a person's head stops, and leaves no bill", async () => {
        const user = await join("someone", {x: 26, y: STANDING_Y, z: 26});
        for (const voxel of getRoom().voxelGrid.voxels)
            voxel.blockLayerMask &= ~(1 << COLLISION_LAYER_MAX);
        const from = {x: 16.25, y: COLLISION_LAYER_MAX * COLLISION_LAYER_HEIGHT - 1, z: 16.25};
        const ball = launch(from, {x: 0, y: CANNON_BALL_MAX_SPEED, z: 0});
        flushFor((MAX_ROOM_Y - from.y + CANNON_BALL_VANISH_DISTANCE) / CANNON_BALL_MAX_SPEED + 2 * FLUSH_SECONDS);
        expect(isFlying(ball)).toBe(false);
        expect(wordsOf(user, ball)).toEqual([]); // no bounce, no burst
        expect(getBills()).toEqual([]);
    });
});

