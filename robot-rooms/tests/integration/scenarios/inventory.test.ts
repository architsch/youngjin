/** What users hold, and the $1 bills that fill it (see @docs/gameplay/inventory.md). */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fc from "fast-check";
import { harness, ConnectedUser } from "../helpers/serverHarness";
import { getPendingSignals } from "../helpers/invariants";
import { createTestRoom } from "../helpers/roomContent";
import DBFileStorageUtil from "../../../src/server/db/util/dbFileStorageUtil";
import DBInventoryUtil from "../../../src/server/db/util/dbInventoryUtil";
import ObjectGroup from "../../../src/shared/object/types/objectGroup";
import VoxelGrid from "../../../src/shared/voxel/types/voxelGrid";
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import ClientInventoryManager from "../../../src/client/inventory/clientInventoryManager";
import { dollarsInFlightObservable, inventoryGainObservable,
    inventoryObservable } from "../../../src/client/system/clientObservables";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ServerObjectManager from "../../../src/server/object/serverObjectManager";
import DollarBillUtil, { GUST_INTERVAL_MS, REACH_ANGLE, SPAWN_INTERVAL_MS } from "../../../src/server/inventory/util/dollarBillUtil";
import DollarBillFlightUtil from "../../../src/server/inventory/util/dollarBillFlightUtil";
import ServerInventoryManager from "../../../src/server/inventory/serverInventoryManager";
import { LOGIN_REWARD_INTERVAL_MS } from "../../../src/server/system/serverConstants";
import UserSessionUtil from "../../../src/server/user/util/userSessionUtil";
import InventorySignal from "../../../src/shared/inventory/types/inventorySignal";
import LoginRewardSignal from "../../../src/shared/inventory/types/loginRewardSignal";
import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import EncodingUtil from "../../../src/shared/networking/util/encodingUtil";
import SignalTypeConfigMap from "../../../src/shared/networking/maps/signalTypeConfigMap";
import BufferState from "../../../src/shared/networking/types/bufferState";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import ObjectCollectedSignal from "../../../src/shared/object/types/objectCollectedSignal";
import ObjectWaypoint from "../../../src/shared/object/types/objectWaypoint";
import RemoveObjectSignal from "../../../src/shared/object/types/removeObjectSignal";
import SetObjectPathSignal from "../../../src/shared/object/types/setObjectPathSignal";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import DollarBillObjectTypeConfig, { DOLLAR_BILL_REACH, DOLLAR_BILL_REST_HEIGHT,
    DOLLAR_BILL_SPAWN_CAP } from "../../../src/shared/object/types/objectTypeConfig/dollarBillObjectTypeConfig";
import FanObjectTypeConfig, { FAN_SETTINGS } from "../../../src/shared/object/types/objectTypeConfig/fanObjectTypeConfig";
import { PLAYER_HEIGHT, PLAYER_MAX_WALK_INPUT, PLAYER_WALK_SPEED_PER_INPUT } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import SetObjectTransformSignal from "../../../src/shared/object/types/setObjectTransformSignal";
import PlayerMotionCheckUtil, { ALLOWANCE, DISTRUST_MS } from "../../../src/server/user/util/playerMotionCheckUtil";
import UserSignalDispatchUtil from "../../../src/server/user/util/userSignalDispatchUtil";
import Vector3DUtil from "../../../src/shared/math/util/vector3DUtil";
import ObjectPathUtil from "../../../src/shared/object/util/objectPathUtil";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import PhysicsManager from "../../../src/shared/physics/physicsManager";
import Vec3 from "../../../src/shared/math/types/vec3";
import Geometry3DUtil from "../../../src/shared/math/util/geometry3DUtil";
import Room from "../../../src/shared/room/types/room";
import RoomFile from "../../../src/shared/room/types/roomFile";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { COLLISION_LAYER_HEIGHT, GENERATED_WALL_THICKNESS, INITIAL_MULTI_PLAYER_ENTRANCE_POS,
    LOGIN_REWARD_DOLLARS, SIGNAL_BATCH_SEND_INTERVAL, STOREY_FLOOR_COLLISION_LAYER,
    TUTORIAL_SINGLE_PLAYER_MODE, UNIT_VEC3, VOXEL_CELL_SIZE, WELCOME_REWARD_DOLLARS } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import Voxel from "../../../src/shared/voxel/types/voxel";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import VoxelUpdateUtil from "../../../src/shared/voxel/util/voxelUpdateUtil";

const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const BILL_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(DollarBillObjectTypeConfig.objectType);
const FAN_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(FanObjectTypeConfig.objectType);
// As many as a room brings by itself: with that many in it, whatever left them there, it brings no more.
const MAX_BILLS = DOLLAR_BILL_SPAWN_CAP;
// How far ahead of someone a bill lies well within their reach, and how far it lies in the scenes with something in
// the way, whose walls and steps are laid out for it.
const WITHIN_REACH = 0.75 * DOLLAR_BILL_REACH;
const DOLLAR = InventoryItemTypeEnumMap.Dollar;
const FLUSH_MS = 200;
// Long enough for a bill lying still to be blown, even should the first gust find no way to go.
const GUST_WITHIN_MS = 2.5 * GUST_INTERVAL_MS[1];
const ADMIN = new User("an-admin", "Admin", UserTypeEnumMap.Admin, "", "");
// The middle of the lower storey's floor, a bill lying on it, and a player standing on it.
const MIDDLE_X = 16, MIDDLE_Z = 16;
const LYING_Y = DOLLAR_BILL_REST_HEIGHT;
const STANDING_Y = 0.5 * PLAYER_HEIGHT;

function getRoom(): Room
{
    return ServerRoomManager.roomRuntimeMemories[HUB_ID].room;
}

function getBills(): AddObjectSignal[]
{
    return Object.values(getRoom().objectById).filter(obj => obj.objectTypeIndex == BILL_TYPE_INDEX);
}

// The clock moved on, then a flush, as SocketsServer's interval makes them.
function flush(ms: number = FLUSH_MS): void
{
    vi.setSystemTime(Date.now() + ms);
    DollarBillUtil.stepAll(ms / 1000);
}

function flushFor(ms: number): void
{
    for (let elapsed = 0; elapsed < ms; elapsed += FLUSH_MS)
        flush();
}

function flushUntil(done: () => boolean, withinMs: number = SPAWN_INTERVAL_MS[1] + 30_000): void
{
    for (let elapsed = 0; !done(); elapsed += FLUSH_MS)
    {
        if (elapsed >= withinMs)
            throw new Error(`Still waiting after ${withinMs} ms`);
        flush();
    }
}

async function join(id: string, at: Vec3 = {x: 4, y: STANDING_Y, z: 4}): Promise<ConnectedUser>
{
    const user = harness.connectUser({id, userName: id});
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

// Turns them toward a place, as the moves they send do. A player's transform's direction points behind them.
function faceToward(user: ConnectedUser, x: number, z: number): void
{
    const {transform} = harness.getPlayerObject(user.user.id)!;
    const length = Math.hypot(x - transform.pos.x, z - transform.pos.z);
    transform.dir = {x: (transform.pos.x - x) / length, y: 0, z: (transform.pos.z - z) / length};
}

// A bill come into the room in its own time, lying on the floor at last.
function spawnBill(x: number = MIDDLE_X, z: number = MIDDLE_Z): AddObjectSignal
{
    const before = getBills().length;
    flushUntil(() => getBills().length > before);
    const bill = getBills()[before];
    Object.assign(bill.transform.pos, {x, y: LYING_Y, z});
    return bill;
}

// No gust blows, for a test about something else: one could carry a bill anywhere, into someone's reach included.
function holdGusts(): void
{
    vi.spyOn(DollarBillFlightUtil, "planGust").mockReturnValue([]);
}

function pathsSentTo(user: ConnectedUser, objectId: string): ObjectWaypoint[][]
{
    return getPendingSignals(user, "setObjectPathSignal")
        .filter((signal: SetObjectPathSignal) => signal.objectId == objectId)
        .map((signal: SetObjectPathSignal) => signal.waypoints);
}

function removalsSentTo(user: ConnectedUser): string[]
{
    return getPendingSignals(user, "removeObjectSignal").map((signal: RemoveObjectSignal) => signal.objectId);
}

function collectionsSentTo(user: ConnectedUser): {objectId: string, collectorUserID: string}[]
{
    return getPendingSignals(user, "objectCollectedSignal")
        .map(({objectId, collectorUserID}: ObjectCollectedSignal) => ({objectId, collectorUserID}));
}

// The types of what is queued for a user, in order.
function signalTypesSentTo(user: ConnectedUser): string[]
{
    return (user.socketUserContext as any).pendingSignalsToUser.runs.map((run: {typeIndex: number}) =>
        SignalTypeConfigMap.getConfigByIndex(run.typeIndex).signalType);
}

function inventoriesSentTo(user: ConnectedUser): {[itemType: string]: number}[]
{
    return getPendingSignals(user, "inventorySignal").map((signal: InventorySignal) => signal.inventory);
}

function addFan(id: string, pos: Vec3, dir: Vec3, setting: (typeof FAN_SETTINGS)[number] = FAN_SETTINGS[1]): void
{
    const metadata = {[ObjectMetadataKeyEnumMap.ForceProperties]:
        new EncodableByteString(FanObjectTypeConfig.util.encodeForceProperties(setting))};
    const fan = new AddObjectSignal(HUB_ID, ADMIN.id, ADMIN.userName, FAN_TYPE_INDEX, id,
        new ObjectTransform(pos, dir, {...UNIT_VEC3}), metadata);
    expect(ServerObjectManager.addObjectAsServer(getRoom(), ADMIN, fan)).toBe(true);
}

function placeBlock(row: number, col: number, layer: number): void
{
    expect(VoxelUpdateUtil.addVoxelBlock(ADMIN, getRoom().voxelGrid.voxels,
        VoxelQueryUtil.getVoxelQuadIndex(row, col, "y", "-", layer), undefined, getRoom())).toBe(true);
}

function roundTrip(signal: {encode: (bufferState: BufferState) => void}): BufferState
{
    const bufferState = EncodingUtil.startEncoding();
    signal.encode(bufferState);
    return new BufferState(new Uint8Array(EncodingUtil.endEncoding(bufferState)));
}

// A wind that blows the same all through, along a direction across the room and upward.
function steadyWind(direction: Vec3, speed: number, lift: number = 0): () => Vec3
{
    return () => ({x: direction.x * speed, y: lift, z: direction.z * speed});
}

function colOf(x: number): number { return VoxelQueryUtil.getVoxelColFromWorldX(x); }
function rowOf(z: number): number { return VoxelQueryUtil.getVoxelRowFromWorldZ(z); }

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    // Only the clock: promises and the harness's own timers run as usual.
    vi.useFakeTimers({toFake: ["Date"]});
    harness.reset();
    harness.seedHub(HUB_ID);
    vi.mocked(DBInventoryUtil.addItem).mockClear();
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe("what goes over the wire", () => {
    it("tells all a user holds, however much", () => {
        const inventory = {dollar: 4_000_000_000, somethingElse: 3};
        expect((InventorySignal.decode(roundTrip(new InventorySignal(inventory))) as InventorySignal).inventory)
            .toEqual(inventory);
    });

    it("says a path, each place near to where it was given and each speed as near as a byte can", () => {
        const waypoints = [{pos: {x: 1.25, y: 0.5, z: 30}, speed: 3.5}, {pos: {x: 31.9, y: 7.9, z: 0}, speed: 1.4}];
        const decoded = SetObjectPathSignal.decode(roundTrip(new SetObjectPathSignal("a-room", "@7", waypoints))) as SetObjectPathSignal;
        expect([decoded.roomID, decoded.objectId]).toEqual(["a-room", "@7"]);
        decoded.waypoints.forEach((waypoint, i) => {
            for (const axis of ["x", "y", "z"] as const)
                expect(waypoint.pos[axis]).toBeCloseTo(waypoints[i].pos[axis], 2);
            expect(Math.abs(waypoint.speed - waypoints[i].speed)).toBeLessThan(1 / 16);
            // Nothing carries a thing along a path that doesn't say so.
            expect(waypoint.carried).toBeUndefined();
        });
    });
});

describe("a path", () => {
    it("goes from waypoint to waypoint at each one's speed", () => {
        const waypoints = [{pos: {x: 2, y: 0, z: 0}, speed: 2}, {pos: {x: 2, y: 1, z: 0}, speed: 0.5}];
        const pos = {x: 0, y: 0, z: 0};
        expect(ObjectPathUtil.advance(waypoints, 0, pos, 0.5)).toBe(0);
        expect(pos).toEqual({x: 1, y: 0, z: 0});
        // The first half second reaches the corner, the rest goes up at the slower speed.
        expect(ObjectPathUtil.advance(waypoints, 0, pos, 1)).toBe(1);
        expect(pos.x).toBe(2);
        expect(pos.y).toBeCloseTo(0.25);
        expect(ObjectPathUtil.advance(waypoints, 1, pos, 10)).toBe(2);
        expect(pos).toEqual({x: 2, y: 1, z: 0});
    });
});

describe("a bill's flight", () => {
    // A storey of open room with blocks strewn about it, a floor of the room's own.
    function strewnRoom(blocks: {row: number, col: number, layer: number}[]): Voxel[]
    {
        const voxels: Voxel[] = createTestRoom("strewn", "strewn", RoomTypeEnumMap.Hub).voxelGrid.voxels;
        for (const {row, col, layer} of blocks)
            VoxelQueryUtil.getVoxel(voxels, row, col)!.blockLayerMask |= 1 << layer;
        return voxels;
    }

    // Walks a path finely, asking at every step whether the bill is in a block.
    function expectClearOfBlocks(voxels: Voxel[], from: Vec3, path: ObjectWaypoint[]): void
    {
        let at = from;
        for (const {pos} of path)
        {
            const numSteps = Math.ceil(Math.sqrt((pos.x - at.x) ** 2 + (pos.y - at.y) ** 2 + (pos.z - at.z) ** 2) / 0.02);
            for (let step = 1; step <= numSteps; ++step)
            {
                const t = step / numSteps;
                expect(DollarBillFlightUtil.isInBlock(voxels, {x: at.x + (pos.x - at.x) * t, y: at.y + (pos.y - at.y) * t,
                    z: at.z + (pos.z - at.z) * t})).toBe(false);
            }
            at = pos;
        }
    }

    const BLOCK_NEAR_MIDDLE = fc.record({row: fc.integer({min: 26, max: 38}), col: fc.integer({min: 26, max: 38}),
        layer: fc.integer({min: 0, max: 5})});
    // Over the highest any of them lies, so that it starts clear of them all, and under the storey's slab.
    const HIGH_UP = {x: MIDDLE_X, y: 6 * COLLISION_LAYER_HEIGHT + LYING_Y + 0.05, z: MIDDLE_Z};
    const DIRECTION_ANGLE = fc.double({min: 0, max: 2 * Math.PI, noNaN: true});

    it("never passes through a block or stops in the air, however the room is strewn with them", () => {
        fc.assert(fc.property(fc.array(BLOCK_NEAR_MIDDLE, {maxLength: 60}), DIRECTION_ANGLE,
            fc.integer({min: 2, max: 30}), fc.integer({min: 5, max: 90}), fc.integer({min: 0, max: 40}),
            (blocks, angle, tenthsLong, tenthsFast, tenthsUp) => {
                const voxels = strewnRoom(blocks);
                const path = DollarBillFlightUtil.planFlight(voxels, HIGH_UP, steadyWind(
                    {x: Math.cos(angle), y: 0, z: Math.sin(angle)}, tenthsFast / 10, tenthsUp / 10), tenthsLong / 10);
                expectClearOfBlocks(voxels, HIGH_UP, path);
                expect(DollarBillFlightUtil.isLying(voxels, path[path.length - 1]?.pos ?? HIGH_UP)).toBe(true);
            }), {numRuns: 60});
    });

    it("is seen exactly where no block's box meets the line, whatever the line and the blocks", () => {
        // Each block's box the line passes through, found by clipping the line to each in turn.
        const anyBlockOnLine = (voxels: Voxel[], from: Vec3, to: Vec3): boolean => {
            const point = {center: from, halfSize: {x: 0, y: 0, z: 0}};
            for (let row = Math.min(rowOf(from.z), rowOf(to.z)); row <= Math.max(rowOf(from.z), rowOf(to.z)); ++row)
                for (let col = Math.min(colOf(from.x), colOf(to.x)); col <= Math.max(colOf(from.x), colOf(to.x)); ++col)
                    for (let layer = 0; layer < 6; ++layer)
                    {
                        if (VoxelQueryUtil.isVoxelBlockPresentAt(voxels, row, col, layer) && Geometry3DUtil.castAABBAgainstAABB(
                            point, to, VoxelQueryUtil.getVoxelBlockBox(row, col, layer)).hitRayScale < 1)
                            return true;
                    }
            return false;
        };
        // Off the grid's lines by odd amounts, so that no line is drawn exactly through a corner, where it touches a box.
        const placeNearMiddle = fc.record({x: fc.integer({min: 1300, max: 1900}), y: fc.integer({min: 5, max: 295}),
            z: fc.integer({min: 1300, max: 1900})}).map(({x, y, z}) => ({x: x / 100 + 0.00313, y: y / 100 + 0.00471,
            z: z / 100 + 0.00719}));
        fc.assert(fc.property(fc.array(BLOCK_NEAR_MIDDLE, {maxLength: 60}), placeNearMiddle, placeNearMiddle,
            (blocks, from, to) => {
                const voxels = strewnRoom(blocks);
                expect(VoxelQueryUtil.isLineClear(voxels, from, to)).toBe(!anyBlockOnLine(voxels, from, to));
            }), {numRuns: 400});
    });
});

describe("bills in a room", () => {
    it("are no one's to add, move, change or remove by any signal", () => {
        const config = DollarBillObjectTypeConfig;
        expect(config.persistent).toBe(false);
        expect(config.canUserAddObject()).toBe(false);
        expect(config.canUserRemoveObject()).toBe(false);
        expect(config.canUserSetObjectTransform()).toBe(false);
        expect(config.canUserSetObjectMetadata()).toBe(false);
    });

    it("refuses a user's signal to take one or forge one", async () => {
        holdGusts();
        const user = await join("someone");
        const bill = spawnBill();
        expect(ServerObjectManager.onRemoveObjectSignalReceived(user.socketUserContext,
            new RemoveObjectSignal(HUB_ID, bill.objectId))).toBe(false);
        expect(getBills()).toHaveLength(1);
        expect(ServerObjectManager.onAddObjectSignalReceived(user.socketUserContext, new AddObjectSignal(HUB_ID, user.user.id,
            user.user.userName, BILL_TYPE_INDEX, "forged", new ObjectTransform({x: 10, y: 1, z: 10}, {x: 0, y: 0, z: 1},
                {...UNIT_VEC3})))).toBe(false);
        expect(getBills()).toHaveLength(1);
    });

    it("come at places someone can walk to, in no block and at no one's feet, each new each time", async () => {
        holdGusts();
        const user = await join("someone", {x: MIDDLE_X, y: STANDING_Y, z: MIDDLE_Z});
        const places = new Set<string>();
        for (let i = 0; i < MAX_BILLS; ++i)
        {
            const before = getBills().length;
            flushUntil(() => getBills().length > before);
            const {pos} = getBills()[before].transform;
            expect(DollarBillFlightUtil.isInBlock(getRoom().voxelGrid.voxels, pos)).toBe(false);
            const toUser = harness.getPlayerObject(user.user.id)!.transform.pos;
            expect(Math.hypot(pos.x - toUser.x, pos.z - toUser.z)).toBeGreaterThan(DOLLAR_BILL_REACH);
            // Over the floor the user stands on, which a generated room's other storey isn't.
            expect(pos.y).toBeLessThan(STOREY_FLOOR_COLLISION_LAYER * COLLISION_LAYER_HEIGHT);
            places.add(`${pos.x},${pos.z}`);
        }
        expect(places.size).toBe(MAX_BILLS);
    });

    it("stop once the room holds as many as it brings by itself, however long it stays so", async () => {
        holdGusts();
        await join("someone");
        flushUntil(() => getBills().length == MAX_BILLS, MAX_BILLS * SPAWN_INTERVAL_MS[1] + 60_000);
        flushFor(MAX_BILLS * SPAWN_INTERVAL_MS[1]);
        expect(getBills()).toHaveLength(MAX_BILLS);
    });

    it("are announced to everyone in the room, and are in what a newcomer is sent", async () => {
        const watcher = await join("watcher");
        const bill = spawnBill();
        expect(getPendingSignals(watcher, "addObjectSignal").map((added: AddObjectSignal) => added.objectId))
            .toContain(bill.objectId);
        expect(getRoom().objectById[bill.objectId]).toBeDefined();
    });

    it("are kept by the room's saves, under ids of their own, but by no file of it, and mark nothing to save", async () => {
        const user = await join("someone");
        const bill = spawnBill();
        const room = getRoom();
        expect(room.dirty).toBe(false);
        expect(Object.keys(RoomFile.fromRoom(room).objectGroup.objectById)).not.toContain(bill.objectId);
        // Not one of the server's own, which start over with each restart that the saves keep it through.
        expect(bill.objectId[0]).not.toBe(ServerObjectManager.generateNonPersistentObjectId()[0]);

        // The real save, what it would store kept here.
        const {default: storingDBRoomUtil} = await vi.importActual<typeof import("../../../src/server/db/util/dbRoomUtil")>(
            "../../../src/server/db/util/dbRoomUtil");
        const saveFile = vi.spyOn(DBFileStorageUtil, "saveBinaryFile").mockResolvedValue(true);
        expect(await storingDBRoomUtil.saveRoomContent(room)).toBe(true);
        const bufferState = new BufferState(new Uint8Array(saveFile.mock.calls[0][1]));
        const voxelGrid = VoxelGrid.decode(bufferState) as VoxelGrid;
        const storedObjects = (ObjectGroup.decodeWithParams(bufferState, room.id, voxelGrid) as ObjectGroup).objectById;
        const storedBill = storedObjects[bill.objectId];
        expect(storedBill).toBeDefined();
        // As finely as a room stores where anything is.
        for (const axis of ["x", "y", "z"] as const)
            expect(storedBill.transform.pos[axis]).toBeCloseTo(bill.transform.pos[axis], 2);
        expect(storedObjects[harness.getPlayerObject(user.user.id)!.objectId]).toBeUndefined();
    });
});

describe("a gust", () => {
    it("comes now and then, blows a bill elsewhere, and leaves it lying", async () => {
        const watcher = await join("watcher");
        const bill = spawnBill();
        flushUntil(() => pathsSentTo(watcher, bill.objectId).length > 0, GUST_WITHIN_MS);
        const [path] = pathsSentTo(watcher, bill.objectId);

        const end = path[path.length - 1].pos;
        flushUntil(() => DollarBillUtil.getCatchUpSignals(HUB_ID).length == 0, 20_000);
        expect(bill.transform.pos).toEqual(end);
        expect(end.y).toBeCloseTo(LYING_Y);
    });
});

describe("a fan's stream", () => {
    const WALL_FAN = {x: INITIAL_MULTI_PLAYER_ENTRANCE_POS.x - 5, y: 0.5, z: INITIAL_MULTI_PLAYER_ENTRANCE_POS.z};
    const INTO_THE_ROOM = {x: 0, y: 0, z: -1};

    it("blows a bill lying in it along it, to the end of its reach and down", async () => {
        const watcher = await join("watcher", {x: 28, y: STANDING_Y, z: 4});
        const bill = spawnBill(20, 20);
        addFan("fan", WALL_FAN, INTO_THE_ROOM);
        Object.assign(bill.transform.pos, {x: WALL_FAN.x, z: WALL_FAN.z - 1});
        flush();

        const paths = pathsSentTo(watcher, bill.objectId);
        expect(paths).toHaveLength(1);
        const end = paths[0][paths[0].length - 1].pos;
        // Give or take how it glides and swings as it drops.
        const reach = WALL_FAN.z - FAN_SETTINGS[1].range;
        expect(Math.abs(end.z - reach)).toBeLessThan(2);
        expect(Math.abs(end.x - WALL_FAN.x)).toBeLessThan(1.25);
        expect(end.y).toBeCloseTo(LYING_Y);
    });
});

describe("a bill under what the room does", () => {
    it("is destroyed by a block laid over it, with nobody the richer", async () => {
        const watcher = await join("watcher");
        holdGusts();
        const bill = spawnBill();
        placeBlock(rowOf(MIDDLE_Z), colOf(MIDDLE_X), 0);
        flush();
        expect(getBills()).toHaveLength(0);
        expect(removalsSentTo(watcher)).toContain(bill.objectId);
        expect(collectionsSentTo(watcher)).toEqual([]);
        expect(watcher.socketUserContext.inventory[DOLLAR]).toBeUndefined();
    });

    it("falls when what it lies on is taken away", async () => {
        const watcher = await join("watcher");
        holdGusts();
        const bill = spawnBill();
        placeBlock(rowOf(MIDDLE_Z), colOf(MIDDLE_X), 0);
        Object.assign(bill.transform.pos, {y: COLLISION_LAYER_HEIGHT + LYING_Y});
        flush();
        expect(getBills()).toHaveLength(1);

        expect(VoxelUpdateUtil.removeVoxelBlock(ADMIN, getRoom().voxelGrid.voxels,
            VoxelQueryUtil.getVoxelQuadIndex(rowOf(MIDDLE_Z), colOf(MIDDLE_X), "y", "-", 0), getRoom())).toBe(true);
        flushFor(2_000);
        expect(bill.transform.pos.y).toBeCloseTo(LYING_Y);
        expect(pathsSentTo(watcher, bill.objectId)).toHaveLength(1);
    });
});

describe("collecting a bill", () => {
    const REACH_DEGREES = Math.round(REACH_ANGLE * 180 / Math.PI);

    // Someone in the middle of the floor looking east, and a bill as far ahead of them and to the south of that as asked.
    async function withBillBeforeUser(ahead: number, aside: number = 0, upward: number = 0)
    {
        const user = await join("someone", {x: MIDDLE_X, y: STANDING_Y, z: MIDDLE_Z});
        holdGusts();
        faceToward(user, 28, MIDDLE_Z);
        flush();
        const bill = spawnBill(4, 4);
        Object.assign(bill.transform.pos, {x: MIDDLE_X + ahead, y: LYING_Y + upward, z: MIDDLE_Z + aside});
        return {user, bill};
    }

    function atAngle(degrees: number, distance: number): [number, number]
    {
        return [distance * Math.cos(degrees * Math.PI / 180), distance * Math.sin(degrees * Math.PI / 180)];
    }

    it("takes having it right ahead, at the farthest of a reach well past touching", async () => {
        const {user} = await withBillBeforeUser(DOLLAR_BILL_REACH - 0.01);
        flush();
        expect(getBills()).toHaveLength(0);
        expect(user.socketUserContext.inventory[DOLLAR]).toBe(1);
    });

    it(`works up to ${REACH_DEGREES} degrees to either side of the way they face`, async () => {
        for (const side of [1, -1])
        {
            harness.reset();
            harness.seedHub(HUB_ID);
            const [ahead, aside] = atAngle(side * (REACH_DEGREES - 1), WITHIN_REACH);
            await withBillBeforeUser(ahead, aside);
            flush();
            expect(getBills()).toHaveLength(0);
        }
    });

    it("doesn't work on one behind them, touching them or not, until they turn to it", async () => {
        const {user} = await withBillBeforeUser(-0.5);
        flushFor(2_000);
        expect(getBills()).toHaveLength(1);

        faceToward(user, 4, MIDDLE_Z);
        flush();
        expect(getBills()).toHaveLength(0);
        expect(user.socketUserContext.inventory[DOLLAR]).toBe(1);
    });

    it("goes to the nearest of two who have it before them, once", async () => {
        const near = await join("near", {x: MIDDLE_X - 1, y: STANDING_Y, z: MIDDLE_Z});
        const far = await join("far", {x: MIDDLE_X + WITHIN_REACH, y: STANDING_Y, z: MIDDLE_Z});
        holdGusts();
        flush();
        const bill = spawnBill(28, 28);
        faceToward(near, MIDDLE_X, MIDDLE_Z);
        faceToward(far, MIDDLE_X, MIDDLE_Z);
        Object.assign(bill.transform.pos, {x: MIDDLE_X, z: MIDDLE_Z});
        flush();
        expect(near.socketUserContext.inventory[DOLLAR]).toBe(1);
        expect(far.socketUserContext.inventory[DOLLAR]).toBeUndefined();
    });

    it("shows the whole room it gone, and tells only whoever collected it what they hold", async () => {
        const {user, bill} = await withBillBeforeUser(0.5);
        const other = await join("other", {x: 4, y: STANDING_Y, z: 4});
        flush();
        expect(removalsSentTo(user)).toContain(bill.objectId);
        expect(removalsSentTo(other)).toContain(bill.objectId);
        expect(inventoriesSentTo(user)).toEqual([{[DOLLAR]: 1}]);
        expect(inventoriesSentTo(other)).toEqual([]);
    });

    it("counts up, once each, and keeps count in the row at once", async () => {
        const {user} = await withBillBeforeUser(0.5);
        flush();
        for (let i = 0; i < 2; ++i)
        {
            const bill = spawnBill(4, 4);
            Object.assign(bill.transform.pos, {x: MIDDLE_X + 0.5, z: MIDDLE_Z});
            flush();
        }
        expect(user.socketUserContext.inventory[DOLLAR]).toBe(3);
        expect(vi.mocked(DBInventoryUtil.addItem).mock.calls).toEqual([[user.user.id, DOLLAR, 1], [user.user.id, DOLLAR, 1],
            [user.user.id, DOLLAR, 1]]);
    });
});

describe("believing how someone got near a bill", () => {
    const WALK_SPEED = PLAYER_WALK_SPEED_PER_INPUT * PLAYER_MAX_WALK_INPUT;
    // How often a browser reports its player's move (see PeriodicTransformEmitter).
    const REPORT_MS = SIGNAL_BATCH_SEND_INTERVAL;
    const SUB_STEP = 1 / 60;

    // A move as their browser reports it, through the server's own handling of it.
    async function report(user: ConnectedUser, pos: Vec3): Promise<void>
    {
        const player = harness.getPlayerObject(user.user.id)!;
        const bufferState = EncodingUtil.startEncoding();
        new SetObjectTransformSignal(HUB_ID, player.objectId, new ObjectTransform({...pos}, {...player.transform.dir},
            {...player.transform.scale}), false).encode(bufferState);
        await UserSignalDispatchUtil.dispatch(user.socketUserContext, "setObjectTransformSignal",
            EncodingUtil.endEncoding(bufferState));
    }

    // Walks their body as the room's physics walks any, a browser's or an agent's, at a walk along a heading (standing
    // still where there is none), the server noting where it got to five times a second, as a browser reports it, or
    // all at once after a stall. Says whether it believed every move, how many a stream had a part in, and where each
    // move it noted ended.
    function walkByPhysics(user: ConnectedUser, heading: (seconds: number) => number | undefined, seconds: number,
        stall?: {from: number, to: number}): {believed: boolean, forced: number, reports: Vec3[]}
    {
        const player = harness.getPlayerObject(user.user.id)!;
        const ctx = user.socketUserContext;
        let pos = {...player.transform.pos};
        let reported = {...pos};
        const held: Vec3[] = [];
        const result = {believed: true, forced: 0, reports: [] as Vec3[]};
        let forced = false;
        for (let step = 1; step <= Math.round(seconds / SUB_STEP); ++step)
        {
            const angle = heading(step * SUB_STEP);
            const steering = (angle == undefined) ? {x: 0, y: 0, z: 0}
                : {x: Math.cos(angle) * WALK_SPEED, y: 0, z: Math.sin(angle) * WALK_SPEED};
            const move = PhysicsManager.getStepVelocity(HUB_ID, player.objectId, steering, SUB_STEP);
            forced ||= move.underForce;
            pos = {...PhysicsManager.setObjectTransform(HUB_ID, player.objectId, new ObjectTransform(
                Vector3DUtil.add(pos, Vector3DUtil.scale(move.velocity, SUB_STEP)), player.transform.dir,
                player.transform.scale), false).transform.pos};
            if (step % Math.round(REPORT_MS / 1000 / SUB_STEP) != 0)
                continue;
            vi.setSystemTime(Date.now() + REPORT_MS);
            result.forced += forced ? 1 : 0;
            forced = false;
            held.push({...pos});
            if (stall != undefined && step * SUB_STEP >= stall.from && step * SUB_STEP < stall.to)
                continue;
            for (const at of held.splice(0))
            {
                PlayerMotionCheckUtil.noteMove(ctx, getRoom(), reported, at);
                reported = at;
                result.reports.push(at);
                result.believed &&= PlayerMotionCheckUtil.isTrusted(ctx);
            }
        }
        Object.assign(player.transform.pos, pos);
        return result;
    }

    // Somewhere on the floor inside the room's walls, by hundredths, and somewhere along them, by half blocks.
    const FLOOR_SPOT = fc.record({x: fc.integer({min: 200, max: 3000}), z: fc.integer({min: 200, max: 3000})})
        .map(({x, z}) => ({x: x / 100, z: z / 100}));
    const HALF_SPOT = fc.integer({min: 4, max: 60}).map(halves => halves / 2);
    const HEADINGS = fc.array(fc.option(fc.integer({min: 0, max: 359}), {nil: undefined, freq: 5}),
        {minLength: 8, maxLength: 8});
    // Single blocks low in the room, and flights of steps up to a ledge as high as a person can't climb.
    const BLOCK_ANYWHERE_LOW = fc.record({row: fc.integer({min: 2, max: 61}), col: fc.integer({min: 2, max: 61}),
        layer: fc.integer({min: 0, max: 1})});
    const STAIRS = fc.record({row: fc.integer({min: 2, max: 61}), col: fc.integer({min: 2, max: 55})});
    // A fan on the floor blowing up, or on a wall of the room blowing across it, at any strength.
    const FAN = fc.record({onWall: fc.integer({min: 0, max: 4}), along: HALF_SPOT, across: HALF_SPOT,
        setting: fc.integer({min: 0, max: 2})});
    const WALL_FACE = GENERATED_WALL_THICKNESS * VOXEL_CELL_SIZE;
    const WALLS = [{pos: (at: number) => ({x: WALL_FACE, y: 0.5, z: at}), dir: {x: 1, y: 0, z: 0}},
        {pos: (at: number) => ({x: 32 - WALL_FACE, y: 0.5, z: at}), dir: {x: -1, y: 0, z: 0}},
        {pos: (at: number) => ({x: at, y: 0.5, z: WALL_FACE}), dir: {x: 0, y: 0, z: 1}},
        {pos: (at: number) => ({x: at, y: 0.5, z: 32 - WALL_FACE}), dir: {x: 0, y: 0, z: -1}}];

    // (An allowance that comes back slower than a walk spends it believes no long walk.)
    it.skipIf(ALLOWANCE.refillPerSecond < WALK_SPEED)("believes any walk the room's physics makes: up steps, off ledges and "
        + "thrown about by fans", async () => {
        let forced = 0;
        await fc.assert(fc.asyncProperty(FLOOR_SPOT, fc.array(BLOCK_ANYWHERE_LOW, {maxLength: 120}),
            fc.array(STAIRS, {maxLength: 6}), fc.array(FAN, {maxLength: 4}), HEADINGS,
            async (start, blocks, stairs, fans, headings) => {
                harness.reset();
                harness.seedHub(HUB_ID);
                const user = await join("walker", {x: start.x, y: STANDING_Y, z: start.z});
                const voxels = getRoom().voxelGrid.voxels;
                const steps = stairs.flatMap(({row, col}) => Array.from({length: 6}, (_, i) =>
                    Array.from({length: 1 + (i >> 1)}, (_, layer) => ({row, col: col + i, layer}))).flat());
                for (const {row, col, layer} of [...blocks, ...steps])
                {
                    if (Math.abs(row - rowOf(start.z)) > 1 || Math.abs(col - colOf(start.x)) > 1)
                        VoxelQueryUtil.getVoxel(voxels, row, col)!.blockLayerMask |= 1 << layer;
                }
                for (const [i, {onWall, along, across, setting}] of fans.entries())
                {
                    const wall = WALLS[onWall];
                    const fan = new AddObjectSignal(HUB_ID, ADMIN.id, ADMIN.userName, FAN_TYPE_INDEX, `fan${i}`,
                        new ObjectTransform(wall?.pos(along) ?? {x: along, y: 0, z: across},
                            wall?.dir ?? {x: 0, y: 1, z: 0}, {...UNIT_VEC3}),
                        {[ObjectMetadataKeyEnumMap.ForceProperties]: new EncodableByteString(
                            FanObjectTypeConfig.util.encodeForceProperties(FAN_SETTINGS[setting]))});
                    ServerObjectManager.addObjectAsServer(getRoom(), ADMIN, fan);
                }
                const walk = walkByPhysics(user, seconds => {
                    const degrees = headings[Math.floor(seconds) % headings.length];
                    return (degrees == undefined) ? undefined : degrees * Math.PI / 180;
                }, 8);
                forced += walk.forced;
                expect(walk.believed).toBe(true);
            }), {numRuns: 60, examples: [[{x: 16, z: 16}, [], [], [{onWall: WALLS.length, along: 16, across: 16, setting: 2}],
                Array(8).fill(undefined)]]});
        // Not believed for want of a fan to doubt: the first walk stands over one on the floor. (Falls come too rarely here
        // to count on; the walks off a ledge below are sure of them.)
        expect(forced).toBeGreaterThan(0);
    });

    it("keeps a bill from someone who leapt to it, until a while after, through the moves the server is sent", async () => {
        const user = await join("leaper", {x: 4, y: STANDING_Y, z: MIDDLE_Z});
        holdGusts();
        faceToward(user, 28, MIDDLE_Z);
        const bill = spawnBill(28, 4);
        Object.assign(bill.transform.pos, {x: MIDDLE_X + WITHIN_REACH, y: LYING_Y, z: MIDDLE_Z});
        await report(user, {x: MIDDLE_X, y: STANDING_Y, z: MIDDLE_Z});
        flushFor(DISTRUST_MS);
        expect(getBills()).toHaveLength(1);
        expect(user.socketUserContext.inventory[DOLLAR]).toBeUndefined();
        flushFor(2_000);
        expect(user.socketUserContext.inventory[DOLLAR]).toBe(1);
    });
});

describe("what a browser makes of what it is told", () => {
    const gains: string[] = [];

    beforeEach(() => {
        gains.length = 0;
        inventoryGainObservable.addListener("inventoryTest", itemType => { gains.push(itemType); });
        dollarsInFlightObservable.set(0);
        ClientInventoryManager.onInventorySignalReceived(new InventorySignal({[DOLLAR]: 7}));
    });

    afterEach(() => {
        inventoryGainObservable.removeListener("inventoryTest");
    });

    it("shows what it is told, with no fuss over what the user held already", () => {
        expect(inventoryObservable.peek()).toEqual({[DOLLAR]: 7});
        expect(ClientInventoryManager.getDollarsShown()).toBe(7);
        expect(gains).toEqual([]);

        // A reconnection, or a gain elsewhere, with no bill to fly.
        ClientInventoryManager.onInventorySignalReceived(new InventorySignal({[DOLLAR]: 8}));
        expect(ClientInventoryManager.getDollarsShown()).toBe(8);
        expect(gains).toEqual([]);
    });

    it("holds a dollar back until its bill reaches the count, then says it has come", () => {
        ClientInventoryManager.onDollarTakingOff();
        ClientInventoryManager.onInventorySignalReceived(new InventorySignal({[DOLLAR]: 8}));
        expect(ClientInventoryManager.getDollarsShown()).toBe(7);
        expect(gains).toEqual([]);

        ClientInventoryManager.onDollarArrived();
        expect(ClientInventoryManager.getDollarsShown()).toBe(8);
        expect(gains).toEqual([DOLLAR]);
    });
});

describe("what coming back earns", () => {
    function rewardsSentTo(user: ConnectedUser): number[]
    {
        return getPendingSignals(user, "loginRewardSignal").map((signal: LoginRewardSignal) => signal.dollars);
    }

    // Someone joining this long after their last reward, or after they first came, holding this much.
    async function arrive(sinceLastReward: number, dollars: number = 3): Promise<ConnectedUser>
    {
        const user = harness.connectUser({id: "someone", userName: "someone"});
        (await DBUserUtil.findUserById("someone"))!.lastLoginRewardAt = Date.now() - sinceLastReward;
        user.socketUserContext.inventory[DOLLAR] = dollars;
        await UserSessionUtil.joinFirstRoom(user.socketUserContext);
        return user;
    }

    it("comes once its time is up, as they arrive, in what they are told they hold and then told of", async () => {
        const user = await arrive(LOGIN_REWARD_INTERVAL_MS);
        expect(inventoriesSentTo(user)).toEqual([{[DOLLAR]: 3}, {[DOLLAR]: 3 + LOGIN_REWARD_DOLLARS}]);
        expect(rewardsSentTo(user)).toEqual([LOGIN_REWARD_DOLLARS]);
        const sent = signalTypesSentTo(user);
        expect(sent.lastIndexOf("inventorySignal")).toBeLessThan(sent.indexOf("loginRewardSignal"));
    });

    it("isn't there on someone's first login, nor on any visit before its time is up", async () => {
        const firstVisit = harness.connectUser({id: "new", userName: "new"});
        await UserSessionUtil.joinFirstRoom(firstVisit.socketUserContext);
        expect(rewardsSentTo(firstVisit)).toEqual([]);
        expect(inventoriesSentTo(firstVisit)).toEqual([{}]);

        const user = await arrive(LOGIN_REWARD_INTERVAL_MS - 1);
        expect(inventoriesSentTo(user)).toEqual([{[DOLLAR]: 3}]);
        expect(rewardsSentTo(user)).toEqual([]);
    });

    it("comes once however often they connect, and again the next time it is up", async () => {
        const user = await arrive(LOGIN_REWARD_INTERVAL_MS);

        const reconnected = await harness.reconnectCaseB(user);
        await UserSessionUtil.joinFirstRoom(reconnected.socketUserContext);
        expect(rewardsSentTo(reconnected)).toEqual([]);

        vi.setSystemTime(Date.now() + LOGIN_REWARD_INTERVAL_MS);
        const nextDay = await harness.reconnectCaseB(reconnected);
        await UserSessionUtil.joinFirstRoom(nextDay.socketUserContext);
        expect(rewardsSentTo(nextDay)).toEqual([LOGIN_REWARD_DOLLARS]);
    });

    it("still tells them what they hold if the row can't give it, and comes the next time they connect", async () => {
        vi.mocked(DBInventoryUtil.claimLoginReward).mockResolvedValueOnce(false);
        const user = await arrive(LOGIN_REWARD_INTERVAL_MS);
        expect(inventoriesSentTo(user)).toEqual([{[DOLLAR]: 3}]);
        expect(rewardsSentTo(user)).toEqual([]);

        const reconnected = await harness.reconnectCaseB(user);
        await UserSessionUtil.joinFirstRoom(reconnected.socketUserContext);
        expect(rewardsSentTo(reconnected)).toEqual([LOGIN_REWARD_DOLLARS]);
    });
});

describe("a new guest's welcome", () => {
    beforeEach(() => {
        vi.mocked(DBInventoryUtil.claimWelcomeReward).mockClear();
    });

    // Connected with a row saying their welcome is still to come, as a new guest's row does.
    async function connectNewcomer(id: string = "newcomer", userType: number = UserTypeEnumMap.Guest): Promise<ConnectedUser>
    {
        const user = harness.connectUser({id, userName: id, userType});
        (await DBUserUtil.findUserById(id))!.welcomeRewardDue = true;
        return harness.reconnectUser(user);
    }

    // Through the room change, which gives it without waiting for the row.
    async function enter(user: ConnectedUser, roomID: string): Promise<void>
    {
        await harness.joinRoom(user, roomID);
        await new Promise(resolve => setTimeout(resolve, 0));
    }

    function rewardsSentTo(user: ConnectedUser): {dollars: number, welcome: boolean}[]
    {
        return getPendingSignals(user, "loginRewardSignal")
            .map(({dollars, welcome}: LoginRewardSignal) => ({dollars, welcome}));
    }

    it("comes as they first enter a multiplayer room, in what they are told they hold and then told of", async () => {
        const user = await connectNewcomer();
        await enter(user, HUB_ID);
        expect(inventoriesSentTo(user).pop()).toEqual({[DOLLAR]: WELCOME_REWARD_DOLLARS});
        expect(rewardsSentTo(user)).toEqual([{dollars: WELCOME_REWARD_DOLLARS, welcome: true}]);
        const sent = signalTypesSentTo(user);
        expect(sent.lastIndexOf("inventorySignal")).toBeLessThan(sent.indexOf("loginRewardSignal"));
        expect((await DBUserUtil.findUserById("newcomer"))!.inventory).toEqual({[DOLLAR]: WELCOME_REWARD_DOLLARS});
    });

    it("comes once, however often they change rooms or connect again", async () => {
        const user = await connectNewcomer();
        await enter(user, HUB_ID);
        await enter(user, TUTORIAL_SINGLE_PLAYER_MODE);
        await enter(user, HUB_ID);
        expect(rewardsSentTo(user)).toHaveLength(1);

        const reconnected = await harness.reconnectCaseB(user);
        await enter(reconnected, HUB_ID);
        expect(rewardsSentTo(reconnected)).toEqual([]);
        expect(DBInventoryUtil.claimWelcomeReward).toHaveBeenCalledTimes(1);
        expect((await DBUserUtil.findUserById("newcomer"))!.inventory).toEqual({[DOLLAR]: WELCOME_REWARD_DOLLARS});
    });
});

describe("what a user holds", () => {
    it("is told to them as they join their first room", async () => {
        const user = harness.connectUser({id: "someone", userName: "someone"});
        user.socketUserContext.inventory[DOLLAR] = 12;
        await UserSessionUtil.joinFirstRoom(user.socketUserContext);
        expect(inventoriesSentTo(user)).toEqual([{[DOLLAR]: 12}]);
    });

    it("comes back after a reconnection, from the row", async () => {
        const user = await join("someone");
        ServerInventoryManager.addItem(user.socketUserContext, DOLLAR, 5);
        const again = await harness.reconnectCaseB(user);
        expect(again.socketUserContext.inventory).toEqual({[DOLLAR]: 5});
    });
});
