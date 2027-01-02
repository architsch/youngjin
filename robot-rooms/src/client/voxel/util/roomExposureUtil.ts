import AABB3 from "../../../shared/math/types/aabb3";
import Vec3 from "../../../shared/math/types/vec3";
import { OpenAreaExposureEnumMap } from "../../../shared/room/types/openAreaExposure";
import { RoomOutsideEnumMap } from "../../../shared/room/types/roomOutside";
import RoomPrefs from "../../../shared/room/types/roomPrefs";
import VoxelQueryUtil from "../../../shared/voxel/util/voxelQueryUtil";
import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MAX, MAX_ROOM_X, MAX_ROOM_Y, MAX_ROOM_Z, NUM_COLLISION_LAYERS,
    NUM_VOXEL_COLS, NUM_VOXEL_ROWS, VOXEL_CELL_SIZE } from "../../../shared/system/sharedConstants";
import { roofShownObservable } from "../../system/clientObservables";

export const NUM_ROOM_CELLS = NUM_VOXEL_ROWS * NUM_VOXEL_COLS * NUM_COLLISION_LAYERS;

const BLOCK_SIZE: Readonly<Vec3> = {x: VOXEL_CELL_SIZE, y: COLLISION_LAYER_HEIGHT, z: VOXEL_CELL_SIZE};

// What is orbited is held in by this much as what is near it is told, or a block its side only touches would count as
// reached into.
const ORBITED_INSET = 0.001;

// 1 for each cell that is carved; the cells that are, in the order the sweep came to them; and those of the sweep before.
const carvedFlags = new Uint8Array(NUM_ROOM_CELLS);
let carvedCells: number[] = [];
let carvedCellsBefore: number[] = [];
let carvingVersion = 0;

const nearRegion: AABB3 = {center: {x: 0, y: 0, z: 0}, halfSize: {x: 0, y: 0, z: 0}};

let orbitViewIsOn = false;
let onlyNearIsExposed = false;
let outsideIsOneColor = false;
let clearRange = 0; // in blocks

// How the room on screen is shown in the orbit view, by its own settings (see RoomPrefs and
// @docs/graphics/camera_control.md): whatever draws the room, sees through it or sounds its weather asks here. In first
// person none of it holds.
const RoomExposureUtil =
{
    setRoomPrefs: (prefs: RoomPrefs): void =>
    {
        onlyNearIsExposed = prefs.openAreaExposure == OpenAreaExposureEnumMap.Near;
        outsideIsOneColor = prefs.outside == RoomOutsideEnumMap.Color;
        clearRange = prefs.nearSelectionClearRange;
    },
    // On while the camera orbits something, and until it is back from that at the player's eyes (see PlayerCamera).
    setOrbitViewOn: (on: boolean): void =>
    {
        orbitViewIsOn = on;
    },
    isOrbitViewOn: (): boolean =>
    {
        return orbitViewIsOn;
    },
    // Whether the room's solid blocks stand in the view and hide what lies among them, but for the cells carved out for
    // the camera to see what it orbits. Otherwise they are not drawn, and every open area is seen through them.
    solidStandsInView: (): boolean =>
    {
        return orbitViewIsOn && onlyNearIsExposed;
    },
    // Whether one color is all there is outside the room, and the sky shows through its openings alone.
    outsideIsPlain: (): boolean =>
    {
        return orbitViewIsOn && outsideIsOneColor;
    },
    // Whether that color covers the room as well, but for what is carved out of it or near what is orbited.
    roomIsCovered: (): boolean =>
    {
        return orbitViewIsOn && onlyNearIsExposed && outsideIsOneColor;
    },

    // The highest layer of the room in the view: the one under its highest, while that is left out (see RoofViewUtil).
    getHighestLayerInView: (): number =>
    {
        return roofShownObservable.peek() ? COLLISION_LAYER_MAX : COLLISION_LAYER_MAX - 1;
    },
    getRoomTopInView: (): number =>
    {
        return roofShownObservable.peek() ? MAX_ROOM_Y : MAX_ROOM_Y - COLLISION_LAYER_HEIGHT;
    },
    pointIsInRoomInView: ({x, y, z}: Vec3): boolean =>
    {
        return x > 0 && x < MAX_ROOM_X && y > 0 && y < RoomExposureUtil.getRoomTopInView() && z > 0 && z < MAX_ROOM_Z;
    },

    // A sweep for what is in the camera's way (see OrbitOcclusionHider) names each cell to carve between these two.
    beginCarving: (): void =>
    {
        for (const cellIndex of carvedCells)
            carvedFlags[cellIndex] = 0;
        [carvedCells, carvedCellsBefore] = [carvedCellsBefore, carvedCells];
        carvedCells.length = 0;
    },
    carve: (row: number, col: number, collisionLayer: number): void =>
    {
        const cellIndex = RoomExposureUtil.getCellIndex(row, col, collisionLayer);
        if (carvedFlags[cellIndex] == 1)
            return;
        carvedFlags[cellIndex] = 1;
        carvedCells.push(cellIndex);
    },
    endCarving: (): void =>
    {
        if (carvedCells.length != carvedCellsBefore.length
            || carvedCells.some((cellIndex, i) => cellIndex != carvedCellsBefore[i]))
        {
            ++carvingVersion;
        }
    },
    clearCarving: (): void =>
    {
        RoomExposureUtil.beginCarving();
        RoomExposureUtil.endCarving();
    },
    // Rises whenever other cells are carved than were.
    getCarvingVersion: (): number =>
    {
        return carvingVersion;
    },
    getCarvedCells: (): readonly number[] =>
    {
        return carvedCells;
    },
    getCarvedFlags: (): Readonly<Uint8Array> =>
    {
        return carvedFlags;
    },
    cellIsCarved: (row: number, col: number, collisionLayer: number): boolean =>
    {
        return VoxelQueryUtil.isVoxelBlockWithinBound(row, col, collisionLayer)
            && carvedFlags[RoomExposureUtil.getCellIndex(row, col, collisionLayer)] == 1;
    },

    // What lies within the room's clear range of what is orbited (see RoomPrefs). Nothing there is hidden for being near the
    // line of sight (see OrbitOcclusionHider), and the outside's color leaves the room's roof and its openings there to be
    // seen, so that a face selected among them still has its surroundings, and a pet on the roof something under its feet.
    setNearRegion: (orbited: AABB3): void =>
    {
        for (const axis of ["x", "y", "z"] as const)
        {
            nearRegion.center[axis] = orbited.center[axis];
            nearRegion.halfSize[axis] = Math.max(0, orbited.halfSize[axis] - ORBITED_INSET) + clearRange * BLOCK_SIZE[axis];
        }
    },
    getClearRange: (): number =>
    {
        return clearRange;
    },
    // Always the same object, kept up to date.
    getNearRegion: (): Readonly<AABB3> =>
    {
        return nearRegion;
    },
    // Whether it reaches into a cell.
    cellIsNear: (row: number, col: number, collisionLayer: number): boolean =>
    {
        const {center, halfSize} = nearRegion;
        return Math.abs(VoxelQueryUtil.getWorldXAtVoxelColCenter(col) - center.x) < halfSize.x + 0.5 * BLOCK_SIZE.x
            && Math.abs(VoxelQueryUtil.getWorldYAtVoxelCollisionLayerCenter(collisionLayer) - center.y)
                < halfSize.y + 0.5 * BLOCK_SIZE.y
            && Math.abs(VoxelQueryUtil.getWorldZAtVoxelRowCenter(row) - center.z) < halfSize.z + 0.5 * BLOCK_SIZE.z;
    },

    // Layer fastest, then column, then row.
    getCellIndex: (row: number, col: number, collisionLayer: number): number =>
    {
        return (row * NUM_VOXEL_COLS + col) * NUM_COLLISION_LAYERS + collisionLayer;
    },
}

export default RoomExposureUtil;
