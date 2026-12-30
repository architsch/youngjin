import * as THREE from "three";
import App from "../../app";
import InstancedMeshGraphics from "../../object/components/instancedMeshGraphics";
import Voxel from "../../../shared/voxel/types/voxel";
import VoxelQueryUtil from "../../../shared/voxel/util/voxelQueryUtil";
import MeshDataUtil from "../../../shared/graphics/mesh/util/meshDataUtil";
import VoxelQuadInstanceUtil from "./voxelQuadInstanceUtil";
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

// Reach for the open-space measure (see getOpenSpaceDropAhead).
const openSpaceReach = 5; // in world units

// The measure reads one voxel in so many along each side: a world unit apart, which is as fine as an
// average over that reach needs, and it is taken every frame.
const openSpaceSampleStride = Math.round(1 / VOXEL_CELL_SIZE);

const blockCenterTemp = new THREE.Vector3();
const roomBoxTemp = new THREE.Box3();
const segmentStartTemp = new THREE.Vector3();
const segmentEndTemp = new THREE.Vector3();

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
    // segment only if the face it enters through is drawn, so the rock around the room — solid but with
    // nothing drawn on the outside — lets the segment through, just as it lets the eye through.
    lineSegmentIsBlockedByDrawnVoxelBlock(from: THREE.Vector3, to: THREE.Vector3): boolean
    {
        const room = App.getCurrentRoom();
        if (room == undefined)
            return false;
        const voxels = room.voxelGrid.voxels;
        return walkBlocks(from, to, (row, col, collisionLayer, entryAxis, entryOrientation) =>
            voxelBlockFaceIsDrawn(voxels, row, col, collisionLayer, entryAxis, entryOrientation));
    },

    // How many walls stand between two points, up to max: the blocks the segment enters through a drawn face, as
    // lineSegmentIsBlockedByDrawnVoxelBlock judges one. A wall however thick is entered once.
    countDrawnVoxelBlocksBetween(from: THREE.Vector3, to: THREE.Vector3, max: number): number
    {
        const room = App.getCurrentRoom();
        if (room == undefined || max <= 0)
            return 0;
        const voxels = room.voxelGrid.voxels;
        let count = 0;
        walkBlocks(from, to, (row, col, collisionLayer, entryAxis, entryOrientation) => {
            if (voxelBlockFaceIsDrawn(voxels, row, col, collisionLayer, entryAxis, entryOrientation))
                ++count;
            return count >= max;
        });
        return count;
    },

    // The first drawn face the ray meets, as lineSegmentIsBlockedByDrawnVoxelBlock judges one: where it
    // is met, and the axis direction the face looks along. Objects are not considered.
    getFirstDrawnFaceAlongRay(ray: THREE.Ray): {point: Vec3, normal: Vec3} | undefined
    {
        const room = App.getCurrentRoom();
        if (room == undefined)
            return undefined;
        const voxels = room.voxelGrid.voxels;

        // Only the stretch through the room can meet a face, and the walk is bounded by the room's size.
        // The box reaches past the room so that a walk from outside enters every block through a face, and
        // one leaving through the floor crosses it before it ends.
        roomBoxTemp.min.set(-ROOM_BOX_MARGIN, -ROOM_BOX_MARGIN, -ROOM_BOX_MARGIN);
        roomBoxTemp.max.set(MAX_ROOM_X + ROOM_BOX_MARGIN, MAX_ROOM_Y + ROOM_BOX_MARGIN,
            MAX_ROOM_Z + ROOM_BOX_MARGIN);
        const span = getRaySpanInBox(ray, roomBoxTemp);
        if (span == undefined)
            return undefined;
        ray.at(span.enter, segmentStartTemp);
        ray.at(span.exit, segmentEndTemp);

        let hit: {point: Vec3, normal: Vec3} | undefined = undefined;
        walkBlocks(segmentStartTemp, segmentEndTemp, (row, col, collisionLayer, entryAxis,
            entryOrientation, along) =>
        {
            if (!voxelBlockFaceIsDrawn(voxels, row, col, collisionLayer, entryAxis, entryOrientation))
                return false;
            const point = segmentStartTemp.clone().lerp(segmentEndTemp, along);
            const normal: Vec3 = {x: 0, y: 0, z: 0};
            normal[entryAxis] = (entryOrientation == "+") ? 1 : -1;
            hit = {point: {x: point.x, y: point.y, z: point.z}, normal};
            return true;
        });
        return hit;
    },

    // How far the visible open space ahead drops below the viewer's standing level (>= 0). Measures
    // where there is room to look, which distinguishes a platform over a floor from an upper storey.
    // Space above standing level is ignored. Voxels with nothing to look down into (solid, level, or
    // occluded) count as zero rather than being skipped, so walls weigh against pits. Weighted by
    // horizontal proximity and facing.
    getOpenSpaceDropAhead(viewPosition: THREE.Vector3, forwardDir: THREE.Vector3,
        standingLevelY: number): number
    {
        const room = App.getCurrentRoom();
        if (room == undefined)
            return 0;
        const voxels = room.voxelGrid.voxels;

        // An eye buried in solid rock — an arrival still standing in the wall behind its door — has no
        // open space to measure, and its sight lines would leave through buried faces (see above).
        if (VoxelQueryUtil.isPointInVoxelBlock(voxels, viewPosition))
            return 0;

        const forwardLength = Math.hypot(forwardDir.x, forwardDir.z);
        if (forwardLength < NEAR_EPSILON)
            return 0; // Facing straight up or down, leaving no direction on the plane to be ahead of.
        const forwardX = forwardDir.x / forwardLength;
        const forwardZ = forwardDir.z / forwardLength;

        // The voxels read are fixed in the room, whichever way the square around the viewer falls on them, so
        // the measure doesn't waver as the viewer moves.
        const firstSampleAtOrBefore = (index: number) => Math.floor(index / openSpaceSampleStride) * openSpaceSampleStride;
        const minCol = firstSampleAtOrBefore(VoxelQueryUtil.getVoxelColFromWorldX(viewPosition.x - openSpaceReach));
        const maxCol = VoxelQueryUtil.getVoxelColFromWorldX(viewPosition.x + openSpaceReach);
        const minRow = firstSampleAtOrBefore(VoxelQueryUtil.getVoxelRowFromWorldZ(viewPosition.z - openSpaceReach));
        const maxRow = VoxelQueryUtil.getVoxelRowFromWorldZ(viewPosition.z + openSpaceReach);

        let weightedDropSum = 0;
        let weightSum = 0;
        for (let row = minRow; row <= maxRow; row += openSpaceSampleStride)
        {
            for (let col = minCol; col <= maxCol; col += openSpaceSampleStride)
            {
                // Also what keeps the square of voxels above from reaching outside the room.
                const voxel = VoxelQueryUtil.getVoxel(voxels, row, col);
                if (voxel == undefined)
                    continue;

                // Weight first: a zero-weight voxel can't affect the result.
                const weight = getVoxelProximityWeight(viewPosition, forwardX, forwardZ, row, col);
                if (weight <= 0)
                    continue;

                // Zero is a real answer (see above).
                const drop = getVisibleDropBelow(voxel, row, col, viewPosition, standingLevelY);

                weightedDropSum += weight * drop;
                weightSum += weight;
            }
        }
        return (weightSum > 0) ? (weightedDropSum / weightSum) : 0;
    },
}

// Weight in [0, 1]: distance falloff times horizontal facing, both fading smoothly to zero at limits.
function getVoxelProximityWeight(viewPosition: THREE.Vector3, forwardX: number, forwardZ: number,
    row: number, col: number): number
{
    const offsetX = VoxelQueryUtil.getWorldXAtVoxelColCenter(col) - viewPosition.x;
    const offsetZ = VoxelQueryUtil.getWorldZAtVoxelRowCenter(row) - viewPosition.z;
    const dist = Math.hypot(offsetX, offsetZ);
    if (dist >= openSpaceReach)
        return 0;

    const nearness = 1 - dist / openSpaceReach;
    if (dist < NEAR_EPSILON)
        return nearness; // The voxel the viewer stands in, than which none is more in front of him.

    const forwardness = (offsetX * forwardX + offsetZ * forwardZ) / dist; // = dot product between: (1) view direction and, (2) the voxel's offset direction from the view.
    return (forwardness > 0) ? (nearness * forwardness) : 0;
}

// Depth of the lowest visible empty block below the standing level, or 0. Uses empty blocks (room to
// look into) rather than surface heights, so a doorway differs from the wall beside it.
function getVisibleDropBelow(voxel: Voxel, row: number, col: number, viewPosition: THREE.Vector3,
    standingLevelY: number): number
{
    for (let collisionLayer = COLLISION_LAYER_MIN; collisionLayer <= COLLISION_LAYER_MAX; ++collisionLayer)
    {
        // Stop at standing level; also bounds the cost.
        const blockCenterY = VoxelQueryUtil.getWorldYAtVoxelCollisionLayerCenter(collisionLayer);
        if (blockCenterY >= standingLevelY)
            break;

        if (VoxelQueryUtil.isVoxelBlockPresent(voxel, collisionLayer))
            continue;

        // Block centre is precise enough, given the neighbourhood average.
        blockCenterTemp.set(VoxelQueryUtil.getWorldXAtVoxelColCenter(col), blockCenterY,
            VoxelQueryUtil.getWorldZAtVoxelRowCenter(row));
        if (ClientVoxelQueryUtil.lineSegmentIsBlockedByDrawnVoxelBlock(viewPosition, blockCenterTemp))
            continue;

        return standingLevelY - blockCenterY;
    }
    return 0;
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

// Quads not on show hold no instance (see VoxelQuadInstanceUtil), so they aren't "taken out of sight".
function quadIsTakenOutOfSight(quadIndex: number): boolean
{
    const instanceId = VoxelQuadInstanceUtil.getInstanceId(quadIndex);
    return instanceId >= 0 && InstancedMeshGraphics.instanceIsHidden(voxelInstancedMeshId, instanceId);
}

export default ClientVoxelQueryUtil;
