import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, NUM_VOXEL_COLS, NUM_VOXEL_ROWS, NUM_VOXEL_QUADS_PER_VOXEL, NUM_VOXEL_QUADS_PER_ROOM, NUM_VOXEL_QUADS_PER_COLLISION_LAYER, COLLISION_LAYER_NULL, VOXEL_CELL_SIZE } from "../../system/sharedConstants";
import Voxel from "../types/voxel";
import VoxelQuadTransformDimensions from "../types/voxelQuadTransformDimensions";
import AABB3 from "../../math/types/aabb3";
import Vec3 from "../../math/types/vec3";

const VoxelQueryUtil =
{
    // Basic

    getVoxel(voxels: Voxel[], row: number, col: number): Voxel | undefined
    {
        if (row < 0 || row >= NUM_VOXEL_ROWS || col < 0 || col >= NUM_VOXEL_COLS)
            return undefined;
        return voxels[row * NUM_VOXEL_COLS + col];
    },

    // World coordinates: a cell every VOXEL_CELL_SIZE on X/Z, one layer per layer height on Y, origin at the
    // world origin. Out-of-room coordinates map to out-of-range cells (not clamped), so callers can detect them.

    getVoxelColFromWorldX(worldX: number): number
    {
        return Math.floor(worldX / VOXEL_CELL_SIZE);
    },

    getVoxelRowFromWorldZ(worldZ: number): number
    {
        return Math.floor(worldZ / VOXEL_CELL_SIZE);
    },

    getVoxelCollisionLayerFromWorldY(worldY: number): number
    {
        return Math.floor(worldY / COLLISION_LAYER_HEIGHT);
    },

    getWorldXAtVoxelColCenter(col: number): number
    {
        return (col + 0.5) * VOXEL_CELL_SIZE;
    },

    getWorldZAtVoxelRowCenter(row: number): number
    {
        return (row + 0.5) * VOXEL_CELL_SIZE;
    },

    getWorldYAtVoxelCollisionLayerCenter(collisionLayer: number): number
    {
        return (collisionLayer + 0.5) * COLLISION_LAYER_HEIGHT;
    },

    // Voxel blocks: one layer of one voxel, which holds a block or doesn't (see Voxel.blockLayerMask).
    // Under the layer range, and outside the grid at any height, all counts as blocks, so grid walks stop at the
    // floor and the boundary. Over the range is open air, without end.

    isVoxelBlockPresent(voxel: Voxel, collisionLayer: number): boolean
    {
        if (collisionLayer < COLLISION_LAYER_MIN)
            return true;
        return collisionLayer <= COLLISION_LAYER_MAX && (voxel.blockLayerMask & (1 << collisionLayer)) != 0;
    },

    isVoxelBlockPresentAt(voxels: Voxel[], row: number, col: number, collisionLayer: number): boolean
    {
        const voxel = VoxelQueryUtil.getVoxel(voxels, row, col);
        return voxel == undefined || VoxelQueryUtil.isVoxelBlockPresent(voxel, collisionLayer);
    },

    isPointInVoxelBlock(voxels: Voxel[], point: Vec3): boolean
    {
        return VoxelQueryUtil.isVoxelBlockPresentAt(voxels, VoxelQueryUtil.getVoxelRowFromWorldZ(point.z),
            VoxelQueryUtil.getVoxelColFromWorldX(point.x), VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(point.y));
    },

    // Whether no block stands on the straight line between two points, the cells holding them included. A walk through
    // every cell the line crosses, so that it cuts no corner unseen.
    isLineClear(voxels: Voxel[], from: Vec3, to: Vec3): boolean
    {
        let col = VoxelQueryUtil.getVoxelColFromWorldX(from.x);
        let layer = VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(from.y);
        let row = VoxelQueryUtil.getVoxelRowFromWorldZ(from.z);
        const x = getLineAxisWalk(from.x, to.x, col, VOXEL_CELL_SIZE);
        const y = getLineAxisWalk(from.y, to.y, layer, COLLISION_LAYER_HEIGHT);
        const z = getLineAxisWalk(from.z, to.z, row, VOXEL_CELL_SIZE);
        const numCrossings = Math.abs(VoxelQueryUtil.getVoxelColFromWorldX(to.x) - col)
            + Math.abs(VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(to.y) - layer)
            + Math.abs(VoxelQueryUtil.getVoxelRowFromWorldZ(to.z) - row);
        for (let i = 0; ; ++i)
        {
            if (VoxelQueryUtil.isVoxelBlockPresentAt(voxels, row, col, layer))
                return false;
            if (i == numCrossings)
                return true;
            // On into the next cell along whichever axis the line next crosses a cell's boundary on.
            if (x.next <= y.next && x.next <= z.next)
            {
                col += x.step;
                x.next += x.delta;
            }
            else if (y.next <= z.next)
            {
                layer += y.step;
                y.next += y.delta;
            }
            else
            {
                row += z.step;
                z.next += z.delta;
            }
        }
    },

    // The box in the world of a cell layer, which a block in it fills.
    getVoxelBlockBox(row: number, col: number, collisionLayer: number): AABB3
    {
        return {
            center: {
                x: VoxelQueryUtil.getWorldXAtVoxelColCenter(col),
                y: VoxelQueryUtil.getWorldYAtVoxelCollisionLayerCenter(collisionLayer),
                z: VoxelQueryUtil.getWorldZAtVoxelRowCenter(row),
            },
            halfSize: {x: 0.5 * VOXEL_CELL_SIZE, y: 0.5 * COLLISION_LAYER_HEIGHT, z: 0.5 * VOXEL_CELL_SIZE},
        };
    },

    isVoxelBlockWithinBound(row: number, col: number, collisionLayer: number): boolean
    {
        return row >= 0 && row < NUM_VOXEL_ROWS &&
            col >= 0 && col < NUM_VOXEL_COLS &&
            collisionLayer >= COLLISION_LAYER_MIN && collisionLayer <= COLLISION_LAYER_MAX;
    },

    // How far from origin, along an axis direction, the first block begins: 0 if origin is inside one,
    // Infinity if none begins within maxDistance. A grid walk, one cell layer at a time.
    getDistanceToOccupiedBlock(voxels: Voxel[], origin: Vec3, axisDir: Vec3, maxDistance: number): number
    {
        const axis: "x" | "y" | "z" = (axisDir.x != 0) ? "x" : (axisDir.y != 0) ? "y" : "z";
        const sign = Math.sign(axisDir[axis]);
        const blockSize = (axis === "y") ? COLLISION_LAYER_HEIGHT : VOXEL_CELL_SIZE;
        const start = origin[axis] / blockSize;
        const probe: Vec3 = {x: origin.x, y: origin.y, z: origin.z};
        for (let block = Math.floor(start); ; block += sign)
        {
            // Where this block's near face lies ahead of the origin.
            const distance = Math.max(0, ((sign > 0) ? block - start : start - (block + 1)) * blockSize);
            if (distance > maxDistance)
                return Infinity;
            probe[axis] = (block + 0.5) * blockSize;
            if (VoxelQueryUtil.isVoxelBlockPresentAt(voxels, VoxelQueryUtil.getVoxelRowFromWorldZ(probe.z),
                VoxelQueryUtil.getVoxelColFromWorldX(probe.x), VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(probe.y)))
                return distance;
        }
    },

    // Get quadIndex from properties

    getVoxelQuadIndex(row: number, col: number, facingAxis: "x" | "y" | "z", orientation: "-" | "+",
        collisionLayer: number): number
    {
        const firstIndex = VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(row, col, collisionLayer);
        if (firstIndex < 0)
            return -1; // invalid voxel
        const offset = VoxelQueryUtil.getVoxelQuadIndexOffsetInsideLayer(facingAxis, orientation);
        if (offset >= NUM_VOXEL_QUADS_PER_COLLISION_LAYER)
            return -1; // invalid quad
        else
            return firstIndex + offset;
    },

    // The quad drawing the room's own floor (facing up) under a cell (see COLLISION_LAYER_NULL).
    getFloorVoxelQuadIndex(row: number, col: number): number
    {
        return VoxelQueryUtil.getVoxelQuadIndex(row, col, "y", "+", COLLISION_LAYER_NULL);
    },

    // The top of a voxel's block in the highest layer: a part of the room's roof (see isRoofVoxelQuad).
    getRoofVoxelQuadIndex(row: number, col: number): number
    {
        return VoxelQueryUtil.getVoxelQuadIndex(row, col, "y", "+", COLLISION_LAYER_MAX);
    },

    getFirstVoxelQuadIndexInLayer(row: number, col: number, collisionLayer: number): number
    {
        const firstIndex = VoxelQueryUtil.getFirstVoxelQuadIndexInVoxel(row, col);
        if (firstIndex < 0)
            return -1; // invalid voxel
        return firstIndex + NUM_VOXEL_QUADS_PER_COLLISION_LAYER * collisionLayer;
    },

    // -1 outside the grid (otherwise an out-of-range col would wrap to a voxel in another row).
    getFirstVoxelQuadIndexInVoxel(row: number, col: number): number
    {
        if (row < 0 || row >= NUM_VOXEL_ROWS || col < 0 || col >= NUM_VOXEL_COLS)
            return -1; // invalid voxel
        const voxelIndex = row * NUM_VOXEL_COLS + col;
        return NUM_VOXEL_QUADS_PER_VOXEL * voxelIndex;
    },

    // [-y, +y, -x, +x, -z, +z]
    getVoxelQuadIndexOffsetInsideLayer(facingAxis: "x" | "y" | "z", orientation: "-" | "+"): number
    {
        return 2 * (facingAxis == "y" ? 0 : (facingAxis == "x" ? 1 : 2)) +
            (orientation == "-" ? 0 : 1);
    },

    // Get properties from quadIndex

    // Whether quadIndex is in range. The getters below return coordinates for any number, so check
    // external indices first.
    isValidVoxelQuadIndex(quadIndex: number): boolean
    {
        return Number.isInteger(quadIndex) && quadIndex >= 0 && quadIndex < NUM_VOXEL_QUADS_PER_ROOM;
    },

    getVoxelQuadFacingAxisFromQuadIndex(quadIndex: number): "x" | "y" | "z"
    {
        const facingAxisCode = Math.floor(
            ((quadIndex % NUM_VOXEL_QUADS_PER_VOXEL) % NUM_VOXEL_QUADS_PER_COLLISION_LAYER) * 0.5
        );
        return (facingAxisCode == 0 ? "y" : (facingAxisCode == 1 ? "x" : "z"));
    },

    getVoxelQuadOrientationFromQuadIndex(quadIndex: number): "-" | "+"
    {
        return (quadIndex % 2 == 0) ? "-" : "+";
    },

    getVoxelQuadCollisionLayerFromQuadIndex(quadIndex: number): number
    {
        return Math.floor((quadIndex % NUM_VOXEL_QUADS_PER_VOXEL) / NUM_VOXEL_QUADS_PER_COLLISION_LAYER);
    },

    getVoxelQuadCollisionLayerAfterOffset(quadIndex: number, collisionLayerOffset: number): number
    {
        const newCollisionLayer = VoxelQueryUtil.getVoxelQuadCollisionLayerFromQuadIndex(quadIndex) + collisionLayerOffset;
        if (newCollisionLayer < COLLISION_LAYER_MIN || newCollisionLayer > COLLISION_LAYER_MAX)
            return COLLISION_LAYER_NULL;
        return newCollisionLayer;
    },

    // The layer of the block a quad is a face of. The room's own floor is a face of the solid under the layer
    // range, so its layer lies just past that; the quad paired with it, which nothing draws, is put just over it.
    getVoxelBlockCollisionLayerFromQuadIndex(quadIndex: number): number
    {
        const collisionLayer = VoxelQueryUtil.getVoxelQuadCollisionLayerFromQuadIndex(quadIndex);
        if (collisionLayer >= COLLISION_LAYER_MIN && collisionLayer <= COLLISION_LAYER_MAX)
            return collisionLayer;
        return (VoxelQueryUtil.getVoxelQuadOrientationFromQuadIndex(quadIndex) == "+")
            ? COLLISION_LAYER_MIN - 1 : COLLISION_LAYER_MAX + 1;
    },

    // Whether a quad is the top of a block in the highest layer. Those make up the room's roof: a floor in the open, which
    // people and objects stand on and which can be broken, but takes no block and no texture (see isVoxelQuadVisible).
    isRoofVoxelQuad(quadIndex: number): boolean
    {
        return quadIndex % NUM_VOXEL_QUADS_PER_VOXEL == ROOF_QUAD_INDEX_WITHIN_VOXEL;
    },

    getVoxelRowFromQuadIndex(quadIndex: number): number
    {
        const voxelIndex = Math.floor(quadIndex / NUM_VOXEL_QUADS_PER_VOXEL);
        return Math.floor(voxelIndex / NUM_VOXEL_COLS);
    },

    getVoxelColFromQuadIndex(quadIndex: number): number
    {
        const voxelIndex = Math.floor(quadIndex / NUM_VOXEL_QUADS_PER_VOXEL);
        return voxelIndex % NUM_VOXEL_COLS;
    },

    // Visibility

    // Whether a quad is one of the room's faces, which is never stored: a block's face shows unless it looks at
    // another block. Those faces are drawn, painted, selected, built on and hung on. Out-of-grid cells count as
    // blocks, so the room has no outer shell (it would hide the room from an orbit camera outside the walls). The
    // roof is none of its faces either: it takes objects alone, and is drawn for whoever is over it (see
    // ClientVoxelQueryUtil).
    isVoxelQuadVisible(voxels: Voxel[], quadIndex: number): boolean
    {
        return !VoxelQueryUtil.isRoofVoxelQuad(quadIndex) && VoxelQueryUtil.isVoxelQuadOpen(voxels, quadIndex);
    },

    // Whether a quad is a block's face that looks into the open: one of the room's faces, or a part of its roof.
    isVoxelQuadOpen(voxels: Voxel[], quadIndex: number): boolean
    {
        const row = VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex);
        const col = VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex);
        const facingAxis = VoxelQueryUtil.getVoxelQuadFacingAxisFromQuadIndex(quadIndex);
        const step = (VoxelQueryUtil.getVoxelQuadOrientationFromQuadIndex(quadIndex) == "+") ? 1 : -1;
        const collisionLayer = VoxelQueryUtil.getVoxelBlockCollisionLayerFromQuadIndex(quadIndex);

        return collisionLayer <= COLLISION_LAYER_MAX &&
            VoxelQueryUtil.isVoxelBlockPresentAt(voxels, row, col, collisionLayer) &&
            !VoxelQueryUtil.isVoxelBlockPresentAt(voxels,
                row + ((facingAxis == "z") ? step : 0),
                col + ((facingAxis == "x") ? step : 0),
                collisionLayer + ((facingAxis == "y") ? step : 0));
    },

    // The quad the room's surface runs on into from a quad's face, along one of the face's own two axes:
    // the face of whatever stands in the way, else the face carrying straight on, else the next face
    // round the edge of its own block (onto its roof, up a hole in its ceiling). -1 for a quad that looks at
    // another block, or where the surface runs out of the room.
    getVoxelQuadNextAlong(voxels: Voxel[], quadIndex: number, axisDir: Vec3): number
    {
        const facingAxis = VoxelQueryUtil.getVoxelQuadFacingAxisFromQuadIndex(quadIndex);
        const alongAxis: "x" | "y" | "z" = (axisDir.x != 0) ? "x" : (axisDir.y != 0) ? "y" : "z";
        if (alongAxis == facingAxis || !VoxelQueryUtil.isVoxelQuadOpen(voxels, quadIndex))
            return -1;
        const facingSign = (VoxelQueryUtil.getVoxelQuadOrientationFromQuadIndex(quadIndex) == "+") ? 1 : -1;
        const alongSign = Math.sign(axisDir[alongAxis]);

        // The face's own block, and the cell layers a step along from it: behind the face, and before it.
        const row = VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex);
        const col = VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex);
        const collisionLayer = VoxelQueryUtil.getVoxelBlockCollisionLayerFromQuadIndex(quadIndex);
        const rowOn = row + ((alongAxis == "z") ? alongSign : 0);
        const colOn = col + ((alongAxis == "x") ? alongSign : 0);
        const layerOn = collisionLayer + ((alongAxis == "y") ? alongSign : 0);
        const rowBefore = rowOn + ((facingAxis == "z") ? facingSign : 0);
        const colBefore = colOn + ((facingAxis == "x") ? facingSign : 0);
        const layerBefore = layerOn + ((facingAxis == "y") ? facingSign : 0);

        if (VoxelQueryUtil.isVoxelBlockPresentAt(voxels, rowBefore, colBefore, layerBefore))
            return getVoxelQuadIndexOfBlock(rowBefore, colBefore, layerBefore, alongAxis, -alongSign);
        if (VoxelQueryUtil.isVoxelBlockPresentAt(voxels, rowOn, colOn, layerOn))
            return getVoxelQuadIndexOfBlock(rowOn, colOn, layerOn, facingAxis, facingSign);
        return getVoxelQuadIndexOfBlock(row, col, collisionLayer, alongAxis, alongSign);
    },

    // The way a walk along axisDir carries on once it has come off a quad's face onto the next one's (see
    // getVoxelQuadNextAlong): unchanged over a face turned the same way; the way the face left is
    // turned, over one that stood in its way; against that, over one round the edge of its own block.
    getVoxelQuadWalkDirectionOnto(quadIndex: number, axisDir: Vec3, nextQuadIndex: number): Vec3
    {
        const facingAxis = VoxelQueryUtil.getVoxelQuadFacingAxisFromQuadIndex(quadIndex);
        const nextFacingAxis = VoxelQueryUtil.getVoxelQuadFacingAxisFromQuadIndex(nextQuadIndex);
        if (nextFacingAxis == facingAxis)
            return {x: axisDir.x, y: axisDir.y, z: axisDir.z};

        const facingSign = (VoxelQueryUtil.getVoxelQuadOrientationFromQuadIndex(quadIndex) == "+") ? 1 : -1;
        const nextFacingSign = (VoxelQueryUtil.getVoxelQuadOrientationFromQuadIndex(nextQuadIndex) == "+") ? 1 : -1;
        const roundTheEdge = (nextFacingSign == Math.sign(axisDir[nextFacingAxis]));

        const direction: Vec3 = {x: 0, y: 0, z: 0};
        direction[facingAxis] = roundTheEdge ? -facingSign : facingSign;
        return direction;
    },

    // The quad naming the cell layer a block added on a face goes into, which is the one the face looks
    // into. -1 where there is none.
    getVoxelBlockAddTargetQuadIndex(quadIndex: number): number
    {
        const facingAxis = VoxelQueryUtil.getVoxelQuadFacingAxisFromQuadIndex(quadIndex);
        const orientation = VoxelQueryUtil.getVoxelQuadOrientationFromQuadIndex(quadIndex);
        const step = (orientation == "+") ? 1 : -1;

        const collisionLayer = VoxelQueryUtil.getVoxelBlockCollisionLayerFromQuadIndex(quadIndex) +
            ((facingAxis == "y") ? step : 0);
        if (collisionLayer < COLLISION_LAYER_MIN || collisionLayer > COLLISION_LAYER_MAX)
            return -1;

        return VoxelQueryUtil.getVoxelQuadIndex(
            VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex) + ((facingAxis == "z") ? step : 0),
            VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex) + ((facingAxis == "x") ? step : 0),
            facingAxis, orientation, collisionLayer);
    },

    // The same side of the block behind a quad's own, where digging on from it leads: under the lowest layer, the
    // room's own floor. The quad itself where nothing is behind: at the grid's edge, and over the ceiling.
    getVoxelQuadBehind(quadIndex: number): number
    {
        const facingAxis = VoxelQueryUtil.getVoxelQuadFacingAxisFromQuadIndex(quadIndex);
        const facingSign = (VoxelQueryUtil.getVoxelQuadOrientationFromQuadIndex(quadIndex) == "+") ? 1 : -1;
        const quadIndexBehind = getVoxelQuadIndexOfBlock(
            VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex) - ((facingAxis == "z") ? facingSign : 0),
            VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex) - ((facingAxis == "x") ? facingSign : 0),
            VoxelQueryUtil.getVoxelBlockCollisionLayerFromQuadIndex(quadIndex) - ((facingAxis == "y") ? facingSign : 0),
            facingAxis, facingSign);
        return (quadIndexBehind >= 0) ? quadIndexBehind : quadIndex;
    },

    // Get transform dimensions from properties

    // Where a quad lies, from its voxel's middle, and how large it is: a side of its block. scaleX and
    // scaleY run along the face's right and up (see Geometry3DUtil.getAxisFacingBasis).
    getVoxelQuadTransformDimensions(voxels: Voxel[], quadIndex: number, ignoreVisibility: boolean = false): VoxelQuadTransformDimensions
    {
        if (!ignoreVisibility && !VoxelQueryUtil.isVoxelQuadVisible(voxels, quadIndex)) // quad is hidden
            return { offsetX: 0, offsetY: -9999, offsetZ: 0, dirX: 0, dirY: -1, dirZ: 0, scaleX: 1, scaleY: 1, scaleZ: 1 };

        const facingAxis = VoxelQueryUtil.getVoxelQuadFacingAxisFromQuadIndex(quadIndex);
        const orientation = VoxelQueryUtil.getVoxelQuadOrientationFromQuadIndex(quadIndex);
        const collisionLayer = VoxelQueryUtil.getVoxelQuadCollisionLayerFromQuadIndex(quadIndex);

        let offsetX = 0, offsetY = 0, offsetZ = 0, dirX = 0, dirY = 0, dirZ = 0,
            scaleX = VOXEL_CELL_SIZE, scaleY = COLLISION_LAYER_HEIGHT, scaleZ = 1;

        // (Outside the layers is only the room's own floor, at 0.)
        if (collisionLayer >= COLLISION_LAYER_MIN && collisionLayer <= COLLISION_LAYER_MAX)
        {
            if (facingAxis == "y")
            {
                offsetY = ((orientation == "-") ? 0 : COLLISION_LAYER_HEIGHT) +
                    COLLISION_LAYER_HEIGHT * collisionLayer;
            }
            else
                offsetY = VoxelQueryUtil.getWorldYAtVoxelCollisionLayerCenter(collisionLayer);
        }

        switch (facingAxis)
        {
            case "x":
                if (orientation == "+") { dirX = 1; dirY = 0; dirZ = 0; offsetX = 0.5 * VOXEL_CELL_SIZE; }
                else { dirX = -1; dirY = 0; dirZ = 0; offsetX = -0.5 * VOXEL_CELL_SIZE; }
                break;
            case "y":
                if (orientation == "+") { dirX = 0; dirY = 1; dirZ = 0; }
                else { dirX = 0; dirY = -1; dirZ = 0; }
                scaleY = VOXEL_CELL_SIZE;
                break;
            case "z":
                if (orientation == "+") { dirX = 0; dirY = 0; dirZ = 1; offsetZ = 0.5 * VOXEL_CELL_SIZE; }
                else { dirX = 0; dirY = 0; dirZ = -1; offsetZ = -0.5 * VOXEL_CELL_SIZE; }
                break;
            default:
                throw new Error(`Unknown facingAxis (${facingAxis})`);
        }
        return { offsetX, offsetY, offsetZ, dirX, dirY, dirZ, scaleX, scaleY, scaleZ };
    },
};

// See isRoofVoxelQuad: the first voxel's own, since its quads are counted from 0.
const ROOF_QUAD_INDEX_WITHIN_VOXEL = VoxelQueryUtil.getRoofVoxelQuadIndex(0, 0);

// The quad that the block in a cell layer turns one way: the room's own floor for the layer under the range. -1
// where there is no such quad: any other side of that solid, over the range, and outside the grid.
function getVoxelQuadIndexOfBlock(row: number, col: number, collisionLayer: number,
    facingAxis: "x" | "y" | "z", facingSign: number): number
{
    if (collisionLayer >= COLLISION_LAYER_MIN && collisionLayer <= COLLISION_LAYER_MAX)
        return VoxelQueryUtil.getVoxelQuadIndex(row, col, facingAxis, (facingSign > 0) ? "+" : "-", collisionLayer);

    const isFloor = collisionLayer < COLLISION_LAYER_MIN && facingAxis == "y" && facingSign > 0;
    return isFloor ? VoxelQueryUtil.getFloorVoxelQuadIndex(row, col) : -1;
}

// One axis of a line from a to b that starts in the given cell, in shares of the line's length: where it first crosses
// into the next cell, how far apart such crossings lie, and which way the cells it crosses into count.
function getLineAxisWalk(a: number, b: number, cell: number, cellSize: number): {step: number, next: number, delta: number}
{
    const length = b - a;
    if (length == 0)
        return {step: 0, next: Infinity, delta: Infinity};
    const step = Math.sign(length);
    const boundary = ((step > 0) ? cell + 1 : cell) * cellSize;
    return {step, next: (boundary - a) / length, delta: cellSize / Math.abs(length)};
}

export default VoxelQueryUtil;
