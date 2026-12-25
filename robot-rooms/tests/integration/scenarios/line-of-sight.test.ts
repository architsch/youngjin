/**
 * Line of sight through the voxel grid (door prompts, speech bubbles). Browser-bound client modules are stubbed; grid,
 * room and door placement are real.
 */
import { describe, it, expect, beforeEach, vi, Mock } from "vitest";
import * as THREE from "three";

vi.mock("../../../src/client/graphics/graphicsManager", async () => {
    const THREE = await import("three");
    const camera = new THREE.PerspectiveCamera();
    const scene = new THREE.Scene();
    // Voxel edits invalidate the light map (see LightBlockMap); a stub suffices.
    const lightBlockMap = { requestRecomputation() {}, resetForRoom(_voxels?: unknown) {},
        getNearbyLightAt(_worldPos: unknown, out: any) { return out.setRGB(0, 0, 0); } };
    return { default: { getCamera: () => camera, getScene: () => scene,
        getLightBlockMap: () => lightBlockMap,
        setViewReferenceOffset: () => {}, setPointLightSurroundings: () => {},
        setRoomLightingPrefs: () => {} } };
});

vi.mock("../../../src/client/app", () => ({
    default: {
        getCurrentRoom: vi.fn(),
        getVoxelQuads: vi.fn(),
        getUser: vi.fn(),
        getEnv: vi.fn(),
    },
}));

import App from "../../../src/client/app";
import ClientVoxelQueryUtil from "../../../src/client/voxel/util/clientVoxelQueryUtil";
import BufferState from "../../../src/shared/networking/types/bufferState";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import DoorObjectTypeConfig, { ENTRANCE_DIST_IN_FRONT_OF_DOOR,
    SPAWN_DIST_BEHIND_DOOR } from "../../../src/shared/object/types/objectTypeConfig/doorObjectTypeConfig";
import { PLAYER_HEIGHT } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import Room from "../../../src/shared/room/types/room";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MIN, GENERATED_WALL_THICKNESS, MAX_ROOM_X, MAX_ROOM_Z, NUM_VOXEL_COLS, NUM_VOXEL_ROWS,
    STOREY_FLOOR_COLLISION_LAYER, VOXEL_CELL_SIZE } from "../../../src/shared/system/sharedConstants";
import { createTestRoom } from "../helpers/roomContent";

const ROOM_ID = "line-of-sight-room";

// How far in from the room's edge a boundary wall's room-facing side lies.
const WALL_DEPTH = GENERATED_WALL_THICKNESS * VOXEL_CELL_SIZE;

// A place along each boundary wall, taken well away from the corners so the wall opposite plays no part.
const ALONG_X_WALLS = 0.5 * MAX_ROOM_Z + 0.5;
const ALONG_Z_WALLS = 0.5 * MAX_ROOM_X + 0.5;

// Boundary walls by door facing, with where the foot of each one's door stands (see DoorObjectTypeConfig).
const WALLS = [
    {facing: "+x", foot: {x: WALL_DEPTH, y: 0, z: ALONG_X_WALLS}},
    {facing: "-x", foot: {x: MAX_ROOM_X - WALL_DEPTH, y: 0, z: ALONG_X_WALLS}},
    {facing: "+z", foot: {x: ALONG_Z_WALLS, y: 0, z: WALL_DEPTH}},
    {facing: "-z", foot: {x: ALONG_Z_WALLS, y: 0, z: MAX_ROOM_Z - WALL_DEPTH}},
];

// A voxel in the middle of the open floor, and where its middle lies in the world.
const MIDDLE_ROW = Math.floor(0.5 * NUM_VOXEL_ROWS);
const MIDDLE_COL = Math.floor(0.5 * NUM_VOXEL_COLS);
const MIDDLE_X = VoxelQueryUtil.getWorldXAtVoxelColCenter(MIDDLE_COL);
const MIDDLE_Z = VoxelQueryUtil.getWorldZAtVoxelRowCenter(MIDDLE_ROW);

// Viewpoint distance from the door, far enough to cross several blocks.
const VIEWING_DIST = 6;

let room: Room;

/** The door itself, as room generation hangs one on the boundary wall: its foot at the given place and layer. */
function makeDoor(foot: {x: number, z: number}, collisionLayer: number = COLLISION_LAYER_MIN): AddObjectSignal
{
    return DoorObjectTypeConfig.util.makeEntranceDoor(ROOM_ID,
        {x: foot.x, y: (collisionLayer - COLLISION_LAYER_MIN) * COLLISION_LAYER_HEIGHT, z: foot.z});
}

/** Round-trips a transform through storage, yielding the coordinate a client really receives. */
function asStored(transform: ObjectTransform): ObjectTransform
{
    const view = new Uint8Array(64);
    transform.encode(new BufferState(view, 0));
    return ObjectTransform.decode(new BufferState(view, 0)) as ObjectTransform;
}

function vec(v: {x: number, y: number, z: number}): THREE.Vector3
{
    return new THREE.Vector3(v.x, v.y, v.z);
}

/** Where a player stands to look at the given door: a few paces out from its face, at its height. */
function viewpointFacing(door: AddObjectSignal): THREE.Vector3
{
    const {pos, dir} = door.transform;
    return new THREE.Vector3(
        pos.x + dir.x * VIEWING_DIST, pos.y, pos.z + dir.z * VIEWING_DIST);
}

function isBlocked(from: THREE.Vector3, to: THREE.Vector3): boolean
{
    return ClientVoxelQueryUtil.lineSegmentIsBlockedByDrawnVoxelBlock(from, to);
}

beforeEach(() => {
    room = createTestRoom(ROOM_ID, ROOM_ID, RoomTypeEnumMap.Hub, "owner-user", "Owner", "default");
    (App.getCurrentRoom as Mock).mockReturnValue(room);
    (App.getVoxelQuads as Mock).mockReturnValue(room.voxelQuads);
});

describe("Seeing a door from inside the room", () => {
    it("finds every wall's door in sight, whichever way it faces", () => {
        for (const wall of WALLS)
        {
            const door = makeDoor(wall.foot);
            const viewpoint = viewpointFacing(door);
            expect(isBlocked(viewpoint, vec(asStored(door.transform).pos)),
                `${wall.facing} door as stored`).toBe(false);
            expect(isBlocked(viewpoint, vec(door.transform.pos)),
                `${wall.facing} door as placed`).toBe(false);
        }
    });
});

describe("Seeing past the room's own geometry", () => {
    it("reports the storey's own floor slab as standing in the way", () => {
        const belowSlab = new THREE.Vector3(MIDDLE_X, 1.75, MIDDLE_Z);
        const aboveSlab = new THREE.Vector3(MIDDLE_X, (STOREY_FLOOR_COLLISION_LAYER + 2.5) * 0.5, MIDDLE_Z);
        expect(isBlocked(belowSlab, aboveSlab)).toBe(true);
        // One wall, from either storey.
        expect(ClientVoxelQueryUtil.countDrawnVoxelBlocksBetween(belowSlab, aboveSlab, 9)).toBe(1);
        expect(ClientVoxelQueryUtil.countDrawnVoxelBlocksBetween(aboveSlab, belowSlab, 9)).toBe(1);
    });
});

describe("The drop the first-person camera pitches by", () => {
    // The upper storey's lowest layer, and the floor a player stands on there.
    const UPPER_STOREY_LAYER = STOREY_FLOOR_COLLISION_LAYER + 1;
    const UPPER_STOREY_FLOOR_Y = UPPER_STOREY_LAYER * COLLISION_LAYER_HEIGHT;

    /** The measure as FirstPersonCameraPose takes it, from where the player's feet are. */
    function dropAheadOf(footX: number, footZ: number, footY: number, forward: THREE.Vector3): number
    {
        const eye = new THREE.Vector3(footX, footY + 0.8 * PLAYER_HEIGHT, footZ);
        return ClientVoxelQueryUtil.getOpenSpaceDropAhead(eye, forward, footY);
    }

    it("finds nothing below an upper storey, either side of an arrival's walk out of the doorway", () => {
        // Arrivals spawn inside the wall behind their door and walk out (see SpawnHotspotUtil). From in
        // there, sight lines down to the storey below leave through buried faces, which draw nothing —
        // so the sealed storey would read as a drop and tip the camera down for the length of the walk.
        const door = makeDoor(WALLS[0].foot, UPPER_STOREY_LAYER);
        const {pos, dir} = door.transform;
        const forward = new THREE.Vector3(dir.x, 0, dir.z);

        const spawn = dropAheadOf(pos.x - dir.x * SPAWN_DIST_BEHIND_DOOR,
            pos.z - dir.z * SPAWN_DIST_BEHIND_DOOR, UPPER_STOREY_FLOOR_Y, forward);
        const walkedOut = dropAheadOf(pos.x + dir.x * ENTRANCE_DIST_IN_FRONT_OF_DOOR,
            pos.z + dir.z * ENTRANCE_DIST_IN_FRONT_OF_DOOR, UPPER_STOREY_FLOOR_Y, forward);

        expect(spawn, "still in the wall").toBe(0);
        expect(walkedOut, "clear of the wall").toBe(0);
    });
});
