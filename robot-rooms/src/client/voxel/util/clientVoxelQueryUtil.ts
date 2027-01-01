import * as THREE from "three";
import App from "../../app";
import InstancedMeshGraphics from "../../object/components/instancedMeshGraphics";
import Voxel from "../../../shared/voxel/types/voxel";
import VoxelQueryUtil from "../../../shared/voxel/util/voxelQueryUtil";
import MeshDataUtil from "../../../shared/graphics/mesh/util/meshDataUtil";
import VoxelQuadInstanceUtil from "./voxelQuadInstanceUtil";
import RoomExposureUtil from "./roomExposureUtil";
import Vec3 from "../../../shared/math/types/vec3";
import ObjectTransform from "../../../shared/object/types/objectTransform";
import { roofShownObservable } from "../../system/clientObservables";
import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, MAX_ROOM_X, MAX_ROOM_Y, MAX_ROOM_Z,
    NEAR_EPSILON, NUM_VOXEL_COLS, NUM_VOXEL_ROWS, VOXEL_CELL_SIZE, VOXEL_QUAD_GEOMETRY_ID,
    VOXEL_TEXTURE_PACK_MATERIAL_ID } from "../../../shared/system/sharedConstants";

// Queries about the room as drawn (vs. VoxelQueryUtil's stored grid): blocks hidden by the orbit camera
// are still solid but not visible (see OrbitOcclusionHider). Always about the single current room.

// The voxel mesh (quad index = instance id).
const voxelInstancedMeshId = MeshDataUtil.getInstancedMeshId(
    VOXEL_QUAD_GEOMETRY_ID, VOXEL_TEXTURE_PACK_MATERIAL_ID);

// How far past the room the ray walk's box reaches (see getFirstDrawnFaceAlongRay): two blocks, since the
// walk never judges the block it ends in, and the one just past the floor is the one the floor tile tops.
const ROOM_BOX_MARGIN_IN_BLOCKS = 2;
const ROOM_BOX_MARGIN = ROOM_BOX_MARGIN_IN_BLOCKS * VOXEL_CELL_SIZE;

// Upper bound on walk steps: enough to cross the whole room, from as high over it as anyone gets, and the
// margin on either side of it along each axis, guarding against degenerate segments.
const maxGridWalkSteps = NUM_VOXEL_ROWS + NUM_VOXEL_COLS
    + Math.ceil(ObjectTransform.encodableBounds.maxY / COLLISION_LAYER_HEIGHT) + 6 * ROOM_BOX_MARGIN_IN_BLOCKS;

// How far short of a segment's end its walk stops (see walkBlocks), in world units. An end lying where blocks
// meet, as the middle of an attached object often does, rounds into any of them, and none of them hides it.
const SEGMENT_END_CLEARANCE = 0.01;

const roomBoxTemp = new THREE.Box3();
const segmentStartTemp = new THREE.Vector3();
const segmentEndTemp = new THREE.Vector3();
const entryPointTemp = new THREE.Vector3();

const ClientVoxelQueryUtil =
{
    getVoxelInstancedMeshId(): string
    {
        return voxelInstancedMeshId;
    },

    // Whether a quad is drawn: one of the room's faces, or, while its roof shows (see RoofViewUtil), a part of that.
    isVoxelQuadDrawn(voxels: Voxel[], quadIndex: number): boolean
    {
        return (!VoxelQueryUtil.isRoofVoxelQuad(quadIndex) || roofShownObservable.peek())
            && VoxelQueryUtil.isVoxelQuadOpen(voxels, quadIndex);
    },

    // Whether drawn room geometry lies between two points. Walks blocks along the segment (raycasting
    // the voxel mesh would test every instance). A block an end of the segment lies inside is excluded
    // (a camera inside a wall isn't blinded; the target's own block doesn't hide it). A block stops the
    // segment only if something is drawn where it enters, so the rock around the room — solid but, unless
    // it stands in the view (see RoomExposureUtil), with nothing drawn on the outside — lets the segment
    // through, just as it lets the eye through.
    lineSegmentIsBlockedByDrawnVoxelBlock(from: THREE.Vector3, to: THREE.Vector3): boolean
    {
        const room = App.getCurrentRoom();
        if (room == undefined)
            return false;
        const voxels = room.voxelGrid.voxels;
        return walkBlocks(from, to, (row, col, collisionLayer, entryAxis, entryOrientation) =>
            voxelBlockFaceIsDrawn(voxels, row, col, collisionLayer, entryAxis, entryOrientation)
            || solidIsDrawn(voxels, row, col, collisionLayer, entryAxis, entryOrientation));
    },

    // How many walls stand between two points, up to max: the blocks that would stop the segment, as
    // lineSegmentIsBlockedByDrawnVoxelBlock judges them. A wall however thick is entered once.
    countDrawnVoxelBlocksBetween(from: THREE.Vector3, to: THREE.Vector3, max: number): number
    {
        const room = App.getCurrentRoom();
        if (room == undefined || max <= 0)
            return 0;
        const voxels = room.voxelGrid.voxels;
        let count = 0;
        walkBlocks(from, to, (row, col, collisionLayer, entryAxis, entryOrientation) => {
            if (voxelBlockFaceIsDrawn(voxels, row, col, collisionLayer, entryAxis, entryOrientation)
                || solidIsDrawn(voxels, row, col, collisionLayer, entryAxis, entryOrientation))
            {
                ++count;
            }
            return count >= max;
        });
        return count;
    },

    // The first of the room's drawn faces the ray meets with nothing solid before it, as
    // lineSegmentIsBlockedByDrawnVoxelBlock judges both: where it is met, and the axis direction the face
    // looks along. Objects are not considered.
    getFirstDrawnFaceAlongRay(ray: THREE.Ray): {point: Vec3, normal: Vec3} | undefined
    {
        let hit: {point: Vec3, normal: Vec3} | undefined = undefined;
        walkRoomAlongRay(ray, (voxels, row, col, collisionLayer, entryAxis, entryOrientation, point) =>
        {
            if (solidIsDrawn(voxels, row, col, collisionLayer, entryAxis, entryOrientation))
                return true;
            if (!voxelBlockFaceIsDrawn(voxels, row, col, collisionLayer, entryAxis, entryOrientation))
                return false;
            const normal: Vec3 = {x: 0, y: 0, z: 0};
            normal[entryAxis] = (entryOrientation == "+") ? 1 : -1;
            hit = {point: {x: point.x, y: point.y, z: point.z}, normal};
            return true;
        });
        return hit;
    },

    // How far along a ray one sees before solid blocks that stand in the view (see RoomExposureUtil) hide the
    // rest: Infinity where none do.
    getSightDistanceAlongRay(ray: THREE.Ray): number
    {
        let distance = Infinity;
        if (RoomExposureUtil.solidStandsInView())
        {
            walkRoomAlongRay(ray, (voxels, row, col, collisionLayer, entryAxis, entryOrientation, point) =>
            {
                if (!solidIsDrawn(voxels, row, col, collisionLayer, entryAxis, entryOrientation))
                    return false;
                // (A hair short of it, since what covers the room's roof lies on that.)
                distance = ray.origin.distanceTo(point) - SEGMENT_END_CLEARANCE;
                return true;
            });
        }
        return distance;
    },
}

// Walks the blocks a ray passes through (see walkBlocks), handing visit the place each is entered at.
function walkRoomAlongRay(ray: THREE.Ray, visit: (voxels: Voxel[], row: number, col: number, collisionLayer: number,
    entryAxis: "x" | "y" | "z", entryOrientation: "-" | "+", point: THREE.Vector3) => boolean): void
{
    const room = App.getCurrentRoom();
    if (room == undefined)
        return;
    const voxels = room.voxelGrid.voxels;

    // Only the stretch through the room can meet a face, and the walk is bounded by the room's size.
    // The box reaches past the room so that a walk from outside enters every block through a face, and
    // one leaving through the floor crosses it before it ends.
    roomBoxTemp.min.set(-ROOM_BOX_MARGIN, -ROOM_BOX_MARGIN, -ROOM_BOX_MARGIN);
    roomBoxTemp.max.set(MAX_ROOM_X + ROOM_BOX_MARGIN, MAX_ROOM_Y + ROOM_BOX_MARGIN,
        MAX_ROOM_Z + ROOM_BOX_MARGIN);
    const span = getRaySpanInBox(ray, roomBoxTemp);
    if (span == undefined)
        return;
    ray.at(span.enter, segmentStartTemp);
    ray.at(span.exit, segmentEndTemp);
    walkBlocks(segmentStartTemp, segmentEndTemp, (row, col, collisionLayer, entryAxis, entryOrientation, along) =>
        visit(voxels, row, col, collisionLayer, entryAxis, entryOrientation,
            entryPointTemp.lerpVectors(segmentStartTemp, segmentEndTemp, along)));
}

// Walks the blocks a segment passes through after from's own, handing visit each one with the face it is
// entered through (the face looking back the way the segment came) and how far along the segment that is,
// from 0 to 1. Stops before to's block and any entered right at the segment's end (see SEGMENT_END_CLEARANCE),
// or when visit returns true, which the walk then returns.
function walkBlocks(from: THREE.Vector3, to: THREE.Vector3,
    visit: (row: number, col: number, collisionLayer: number, entryAxis: "x" | "y" | "z",
        entryOrientation: "-" | "+", along: number) => boolean): boolean
{
    // A block of the walk is one collision layer of one voxel.
    let col = VoxelQueryUtil.getVoxelColFromWorldX(from.x);
    let row = VoxelQueryUtil.getVoxelRowFromWorldZ(from.z);
    let collisionLayer = VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(from.y);

    const endCol = VoxelQueryUtil.getVoxelColFromWorldX(to.x);
    const endRow = VoxelQueryUtil.getVoxelRowFromWorldZ(to.z);
    const endCollisionLayer = VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(to.y);

    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const absDx = Math.abs(dx), absDy = Math.abs(dy), absDz = Math.abs(dz);
    const colStep = Math.sign(dx), rowStep = Math.sign(dz), layerStep = Math.sign(dy);
    // How far along the segment the last block to be judged may be entered.
    const lastEntry = 1 - SEGMENT_END_CLEARANCE / Math.hypot(dx, dy, dz);

    // Per-axis cost of one block (as a segment fraction) and distance to the next boundary.
    const colStride = (absDx > 0) ? (VOXEL_CELL_SIZE / absDx) : Infinity;
    const rowStride = (absDz > 0) ? (VOXEL_CELL_SIZE / absDz) : Infinity;
    const layerStride = (absDy > 0) ? (COLLISION_LAYER_HEIGHT / absDy) : Infinity;

    let colBoundary = (absDx > 0)
        ? (((colStep > 0) ? ((col + 1) * VOXEL_CELL_SIZE - from.x) : (from.x - col * VOXEL_CELL_SIZE)) / absDx)
        : Infinity;
    let rowBoundary = (absDz > 0)
        ? (((rowStep > 0) ? ((row + 1) * VOXEL_CELL_SIZE - from.z) : (from.z - row * VOXEL_CELL_SIZE)) / absDz)
        : Infinity;
    let layerBoundary = (absDy > 0)
        ? (((layerStep > 0)
            ? ((collisionLayer + 1) * COLLISION_LAYER_HEIGHT - from.y)
            : (from.y - collisionLayer * COLLISION_LAYER_HEIGHT)) / absDy)
        : Infinity;

    // The segment ends in the block it starts in, so there is no block in between to speak of.
    if (col === endCol && row === endRow && collisionLayer === endCollisionLayer)
        return false;

    for (let step = 0; step < maxGridWalkSteps; ++step)
    {
        // Cross into the next block over whichever boundary the segment reaches first.
        let boundaryCrossed: number;
        let entryAxis: "x" | "y" | "z";
        let entryStep: number;
        if (colBoundary <= rowBoundary && colBoundary <= layerBoundary)
        {
            boundaryCrossed = colBoundary;
            col += colStep;
            colBoundary += colStride;
            entryAxis = "x";
            entryStep = colStep;
        }
        else if (rowBoundary <= layerBoundary)
        {
            boundaryCrossed = rowBoundary;
            row += rowStep;
            rowBoundary += rowStride;
            entryAxis = "z";
            entryStep = rowStep;
        }
        else
        {
            boundaryCrossed = layerBoundary;
            collisionLayer += layerStep;
            layerBoundary += layerStride;
            entryAxis = "y";
            entryStep = layerStep;
        }

        if (boundaryCrossed >= lastEntry)
            return false; // Entered at the segment's end, or past it.

        // Arrival is checked before the block is judged: the block the segment ends in doesn't hide its end.
        if (col === endCol && row === endRow && collisionLayer === endCollisionLayer)
            return false;

        if (visit(row, col, collisionLayer, entryAxis, (entryStep > 0) ? "-" : "+", boundaryCrossed))
            return true;
    }
    return false;
}

// Where along the ray (in ray lengths) it enters and leaves the box, from its origin at the earliest.
// Undefined if it misses the box.
function getRaySpanInBox(ray: THREE.Ray, box: THREE.Box3): {enter: number, exit: number} | undefined
{
    let enter = 0;
    let exit = Infinity;
    for (const axis of ["x", "y", "z"] as const)
    {
        const origin = ray.origin[axis];
        const direction = ray.direction[axis];
        if (Math.abs(direction) < NEAR_EPSILON)
        {
            if (origin < box.min[axis] || origin > box.max[axis])
                return undefined;
            continue;
        }
        const t1 = (box.min[axis] - origin) / direction;
        const t2 = (box.max[axis] - origin) / direction;
        enter = Math.max(enter, Math.min(t1, t2));
        exit = Math.min(exit, Math.max(t1, t2));
    }
    return (enter <= exit) ? {enter, exit} : undefined;
}

// Whether a block shows anything on the side a line enters it from: false for an empty block, for a
// face buried against its neighbour or turned away from the room, and for a block the orbit camera has
// hidden. The room's own floor counts as the face of the space under the layer range, which has no sides.
function voxelBlockFaceIsDrawn(voxels: Voxel[], row: number, col: number, collisionLayer: number,
    facingAxis: "x" | "y" | "z", orientation: "-" | "+"): boolean
{
    const voxel = VoxelQueryUtil.getVoxel(voxels, row, col);
    if (voxel == undefined)
        return false; // Outside the room, where the room has nothing left to put in the way.

    if (collisionLayer < COLLISION_LAYER_MIN || collisionLayer > COLLISION_LAYER_MAX)
    {
        // Under the room or over it, where the only thing standing is the room's own floor: one flat tile
        // lying at the boundary with the room, so a line meets it only on the step that leaves the room
        // through it, and only from the room's side, which is the side it is drawn on. Deeper out, from the
        // side, and over the room, there is nothing there at all.
        return facingAxis == "y" && orientation == "+" && collisionLayer == COLLISION_LAYER_MIN - 1
            && !quadIsTakenOutOfSight(VoxelQueryUtil.getFloorVoxelQuadIndex(row, col));
    }

    // Most of what a line passes through is open air, which is told before a quad is worked out.
    if (!VoxelQueryUtil.isVoxelBlockPresent(voxel, collisionLayer))
        return false;

    const quadIndex = VoxelQueryUtil.getVoxelQuadIndex(row, col, facingAxis, orientation, collisionLayer);
    if (!ClientVoxelQueryUtil.isVoxelQuadDrawn(voxels, quadIndex))
        return false; // Nothing drawn on that side, so nothing there to stop the line.

    return !quadIsTakenOutOfSight(quadIndex);
}

// Whether solid blocks that stand in the view (see RoomExposureUtil) are drawn where a line enters a cell, over what
// voxelBlockFaceIsDrawn tells of: RoomSolidSystem's side of it, which the two keep alike.
function solidIsDrawn(voxels: Voxel[], row: number, col: number, collisionLayer: number,
    facingAxis: "x" | "y" | "z", orientation: "-" | "+"): boolean
{
    if (!RoomExposureUtil.solidStandsInView() || !cellIsInView(row, col, collisionLayer)
        || RoomExposureUtil.cellIsCarved(row, col, collisionLayer))
    {
        return false;
    }
    const holdsBlock = VoxelQueryUtil.isVoxelBlockPresentAt(voxels, row, col, collisionLayer);
    const step = (orientation == "+") ? 1 : -1;
    const rowBefore = row + ((facingAxis == "z") ? step : 0);
    const colBefore = col + ((facingAxis == "x") ? step : 0);
    const layerBefore = collisionLayer + ((facingAxis == "y") ? step : 0);
    if (cellIsInView(rowBefore, colBefore, layerBefore))
    {
        // Inside the room, only round what is carved out of the blocks.
        return holdsBlock && RoomExposureUtil.cellIsCarved(rowBefore, colBefore, layerBefore)
            && VoxelQueryUtil.isVoxelBlockPresentAt(voxels, rowBefore, colBefore, layerBefore);
    }
    if (RoomExposureUtil.outsideIsPlain() && !RoomExposureUtil.cellIsNear(row, col, collisionLayer))
        return true;
    // (A roof that shows is the room's own.)
    const isRoof = facingAxis == "y" && orientation == "+" && collisionLayer == COLLISION_LAYER_MAX;
    const isUnderside = facingAxis == "y" && orientation == "-";
    return isUnderside || (holdsBlock && !isRoof);
}

function cellIsInView(row: number, col: number, collisionLayer: number): boolean
{
    return VoxelQueryUtil.isVoxelBlockWithinBound(row, col, collisionLayer)
        && collisionLayer <= RoomExposureUtil.getHighestLayerInView();
}

// Quads not on show hold no instance (see VoxelQuadInstanceUtil), so they aren't "taken out of sight".
function quadIsTakenOutOfSight(quadIndex: number): boolean
{
    const instanceId = VoxelQuadInstanceUtil.getInstanceId(quadIndex);
    return instanceId >= 0 && InstancedMeshGraphics.instanceIsHidden(voxelInstancedMeshId, instanceId);
}

export default ClientVoxelQueryUtil;
