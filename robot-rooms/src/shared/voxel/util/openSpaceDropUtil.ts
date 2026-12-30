import Vec3 from "../../math/types/vec3";
import { COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, NEAR_EPSILON, VOXEL_CELL_SIZE } from "../../system/sharedConstants";
import Voxel from "../types/voxel";
import VoxelQueryUtil from "./voxelQueryUtil";

// How far from the viewer the measure reaches, in world units.
const REACH = 5;

// The measure reads one voxel in so many along each side: a world unit apart, which is as fine as an
// average over that reach needs, and it is taken every frame.
const SAMPLE_STRIDE = Math.round(1 / VOXEL_CELL_SIZE);

const blockCenterTemp: Vec3 = {x: 0, y: 0, z: 0};

const OpenSpaceDropUtil =
{
    // How far the open space a viewer sees ahead drops below their standing level (>= 0). Measures
    // where there is room to look, which distinguishes a platform over a floor from an upper storey.
    // Space above standing level is ignored. Voxels with nothing to look down into (solid, level, or
    // out of sight) count as zero rather than being skipped, so walls weigh against pits. Weighted by
    // horizontal proximity and facing. forwardDir: level, and of length 1.
    getDropAhead(voxels: Voxel[], eye: Vec3, forwardDir: Vec3, standingLevelY: number): number
    {
        // The voxels read are fixed in the room, whichever way the square around the viewer falls on them, so
        // the measure doesn't waver as the viewer moves.
        const firstSampleAtOrBefore = (index: number) => Math.floor(index / SAMPLE_STRIDE) * SAMPLE_STRIDE;
        const minCol = firstSampleAtOrBefore(VoxelQueryUtil.getVoxelColFromWorldX(eye.x - REACH));
        const maxCol = VoxelQueryUtil.getVoxelColFromWorldX(eye.x + REACH);
        const minRow = firstSampleAtOrBefore(VoxelQueryUtil.getVoxelRowFromWorldZ(eye.z - REACH));
        const maxRow = VoxelQueryUtil.getVoxelRowFromWorldZ(eye.z + REACH);

        let weightedDropSum = 0;
        let weightSum = 0;
        for (let row = minRow; row <= maxRow; row += SAMPLE_STRIDE)
        {
            for (let col = minCol; col <= maxCol; col += SAMPLE_STRIDE)
            {
                // Also what keeps the square of voxels above from reaching outside the room.
                const voxel = VoxelQueryUtil.getVoxel(voxels, row, col);
                if (voxel == undefined)
                    continue;

                // Weight first: a zero-weight voxel can't affect the result.
                const weight = getVoxelProximityWeight(eye, forwardDir, row, col);
                if (weight <= 0)
                    continue;

                // Zero is a real answer (see above).
                weightedDropSum += weight * getVisibleDropBelow(voxels, voxel, row, col, eye, standingLevelY);
                weightSum += weight;
            }
        }
        return (weightSum > 0) ? (weightedDropSum / weightSum) : 0;
    },
}

// Weight in [0, 1]: distance falloff times horizontal facing, both fading smoothly to zero at limits.
function getVoxelProximityWeight(eye: Vec3, forwardDir: Vec3, row: number, col: number): number
{
    const offsetX = VoxelQueryUtil.getWorldXAtVoxelColCenter(col) - eye.x;
    const offsetZ = VoxelQueryUtil.getWorldZAtVoxelRowCenter(row) - eye.z;
    const dist = Math.hypot(offsetX, offsetZ);
    if (dist >= REACH)
        return 0;

    const nearness = 1 - dist / REACH;
    if (dist < NEAR_EPSILON)
        return nearness; // The voxel the viewer stands in, than which none is more in front of him.

    const forwardness = (offsetX * forwardDir.x + offsetZ * forwardDir.z) / dist; // = dot product between: (1) view direction and, (2) the voxel's offset direction from the view.
    return (forwardness > 0) ? (nearness * forwardness) : 0;
}

// Depth of the lowest visible empty block below the standing level, or 0. Uses empty blocks (room to
// look into) rather than surface heights, so a doorway differs from the wall beside it.
function getVisibleDropBelow(voxels: Voxel[], voxel: Voxel, row: number, col: number, eye: Vec3,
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
        blockCenterTemp.x = VoxelQueryUtil.getWorldXAtVoxelColCenter(col);
        blockCenterTemp.y = blockCenterY;
        blockCenterTemp.z = VoxelQueryUtil.getWorldZAtVoxelRowCenter(row);
        if (VoxelQueryUtil.isLineClear(voxels, eye, blockCenterTemp))
            return standingLevelY - blockCenterY;
    }
    return 0;
}

export default OpenSpaceDropUtil;
