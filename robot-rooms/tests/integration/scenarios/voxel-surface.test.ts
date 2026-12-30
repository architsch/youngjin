/**
 * The room's surface as its blocks make it: a cell layer holds a block or none (see Voxel), and all else follows from
 * that.
 */
import { describe, it, expect } from "vitest";

import PhysicsRoom from "../../../src/shared/physics/types/physicsRoom";
import PhysicsColliderStateUtil from "../../../src/shared/physics/util/physicsColliderStateUtil";
import Room from "../../../src/shared/room/types/room";
import Vec3 from "../../../src/shared/math/types/vec3";
import VoxelGrid from "../../../src/shared/voxel/types/voxelGrid";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, NUM_VOXEL_COLS, NUM_VOXEL_ROWS,
    VOXEL_CELL_SIZE } from "../../../src/shared/system/sharedConstants";

type FacingAxis = "x" | "y" | "z";
type Orientation = "-" | "+";

const FACES: {axis: FacingAxis, orientation: Orientation}[] = [
    {axis: "y", orientation: "-"}, {axis: "y", orientation: "+"},
    {axis: "x", orientation: "-"}, {axis: "x", orientation: "+"},
    {axis: "z", orientation: "-"}, {axis: "z", orientation: "+"},
];

// The voxels whose quads are asked about: a corner of the grid and the middle of a side, so that the room's
// edge, its corner and its inside all come into it.
const SAMPLED_ROWS = [...range(0, 8), ...range(NUM_VOXEL_ROWS - 6, NUM_VOXEL_ROWS)];
const SAMPLED_COLS = [...range(0, 8), ...range(0.5 * NUM_VOXEL_COLS - 3, 0.5 * NUM_VOXEL_COLS + 3)];

function range(from: number, to: number): number[]
{
    return Array.from({length: to - from}, (_, i) => from + i);
}

// A room whose every cell layer holds a block or not at random, about as often as not.
function randomGrid(seed: number, solidShare: number = 0.5): VoxelGrid
{
    let state = seed >>> 0;
    const random = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 0x100000000;
    };
    const grid = VoxelGrid.createBaseGrid();
    for (const voxel of grid.voxels)
    {
        voxel.blockLayerMask = 0;
        for (let layer = COLLISION_LAYER_MIN; layer <= COLLISION_LAYER_MAX; ++layer)
        {
            if (random() < solidShare)
                voxel.blockLayerMask |= (1 << layer);
        }
    }
    return grid;
}

// A room with nothing in it but what a test stands there.
function emptyGrid(): VoxelGrid
{
    const grid = VoxelGrid.createBaseGrid();
    for (const voxel of grid.voxels)
        voxel.blockLayerMask = 0;
    return grid;
}

function setBlock(grid: VoxelGrid, row: number, col: number, layer: number): void
{
    grid.voxels[row * NUM_VOXEL_COLS + col].blockLayerMask |= (1 << layer);
}

// The oracle: a cell layer is solid if it holds a block, lies under the layers or lies outside the grid. Over the
// layers is open air.
function isSolid(grid: VoxelGrid, row: number, col: number, layer: number): boolean
{
    if (row < 0 || row >= NUM_VOXEL_ROWS || col < 0 || col >= NUM_VOXEL_COLS || layer < COLLISION_LAYER_MIN)
        return true;
    return layer <= COLLISION_LAYER_MAX && (grid.voxels[row * NUM_VOXEL_COLS + col].blockLayerMask & (1 << layer)) != 0;
}

describe("what counts as a block", () => {
    it("is a cell layer's own bit, with solid rock under the layers and outside the grid", () => {
        const grid = randomGrid(1);
        let numBlocks = 0;
        for (const row of [-1, ...SAMPLED_ROWS, NUM_VOXEL_ROWS])
        {
            for (const col of [-1, ...SAMPLED_COLS, NUM_VOXEL_COLS])
            {
                for (let layer = COLLISION_LAYER_MIN - 1; layer <= COLLISION_LAYER_MAX + 1; ++layer)
                {
                    const expected = isSolid(grid, row, col, layer);
                    expect(VoxelQueryUtil.isVoxelBlockPresentAt(grid.voxels, row, col, layer), `${row},${col},${layer}`)
                        .toBe(expected);

                    // A point anywhere inside the cell layer is in the block, or in none.
                    const point = {x: (col + 0.3) * VOXEL_CELL_SIZE, y: (layer + 0.7) * COLLISION_LAYER_HEIGHT,
                        z: (row + 0.9) * VOXEL_CELL_SIZE};
                    expect(VoxelQueryUtil.isPointInVoxelBlock(grid.voxels, point), `${row},${col},${layer}`).toBe(expected);
                    if (expected)
                        ++numBlocks;
                }
            }
        }
        // (Both answers were asked for often.)
        expect(numBlocks).toBeGreaterThan(1000);
    });
});

describe("the face a face runs on into along the room's surface", () => {
    // A slab of the room's floor with a step up on it, seen from above (rows down, columns across), at
    // layers 0 and 1:
    //   layer 0: columns 10..13 of row 10 solid      layer 1: column 12 of row 10 solid
    const ROW = 10;
    function steppedGrid(): VoxelGrid
    {
        const grid = emptyGrid();
        for (const col of [10, 11, 12, 13])
            setBlock(grid, ROW, col, 0);
        setBlock(grid, ROW, 12, 1);
        return grid;
    }
    const top = (col: number, layer: number) => VoxelQueryUtil.getVoxelQuadIndex(ROW, col, "y", "+", layer);
    const side = (col: number, layer: number, orientation: Orientation) =>
        VoxelQueryUtil.getVoxelQuadIndex(ROW, col, "x", orientation, layer);
    const next = (grid: VoxelGrid, quadIndex: number, step: Vec3) => VoxelQueryUtil.getVoxelQuadNextAlong(grid.voxels, quadIndex, step);

    it("is the face carrying straight on, where the surface does", () => {
        const grid = steppedGrid();
        expect(next(grid, top(10, 0), {x: 1, y: 0, z: 0})).toBe(top(11, 0));
        expect(next(grid, top(11, 0), {x: -1, y: 0, z: 0})).toBe(top(10, 0));
    });

    it("is the face of whatever stands in the way, where something does", () => {
        const grid = steppedGrid();
        // Up to the step from either side: its riser, looking back the way the walk came.
        expect(next(grid, top(11, 0), {x: 1, y: 0, z: 0})).toBe(side(12, 1, "-"));
        expect(next(grid, top(13, 0), {x: -1, y: 0, z: 0})).toBe(side(12, 1, "+"));
        // And up the riser onto nothing in the way: round the step's edge onto its top.
        expect(next(grid, side(12, 1, "-"), {x: 0, y: 1, z: 0})).toBe(top(12, 1));
    });

    it("is the next face round the edge of its own block, where the surface falls away", () => {
        const grid = steppedGrid();
        // Off the step's top onto its riser, and off the end of the slab onto its end.
        expect(next(grid, top(12, 1), {x: 1, y: 0, z: 0})).toBe(side(12, 1, "+"));
        expect(next(grid, top(13, 0), {x: 1, y: 0, z: 0})).toBe(side(13, 0, "+"));
        // Down the slab's end, the room's own floor stands in the way.
        expect(next(grid, side(13, 0, "+"), {x: 0, y: -1, z: 0})).toBe(VoxelQueryUtil.getFloorVoxelQuadIndex(ROW, 14));
    });
});

describe("adding a block on a face", () => {
    it("puts it in the cell layer the face looks into, on whichever face", () => {
        for (const {axis, orientation} of FACES)
        {
            const quadIndex = VoxelQueryUtil.getVoxelQuadIndex(20, 30, axis, orientation, 6);
            const targetQuadIndex = VoxelQueryUtil.getVoxelBlockAddTargetQuadIndex(quadIndex);
            const step = (orientation == "+") ? 1 : -1;
            expect([VoxelQueryUtil.getVoxelRowFromQuadIndex(targetQuadIndex), VoxelQueryUtil.getVoxelColFromQuadIndex(targetQuadIndex),
                VoxelQueryUtil.getVoxelQuadCollisionLayerFromQuadIndex(targetQuadIndex)], `${orientation}${axis}`).toEqual([
                20 + ((axis == "z") ? step : 0), 30 + ((axis == "x") ? step : 0), 6 + ((axis == "y") ? step : 0)]);
            // (It names the new block by the same face, which the selection then moves to.)
            expect([VoxelQueryUtil.getVoxelQuadFacingAxisFromQuadIndex(targetQuadIndex),
                VoxelQueryUtil.getVoxelQuadOrientationFromQuadIndex(targetQuadIndex)]).toEqual([axis, orientation]);
        }
    });
});

describe("the colliders physics makes of a room", () => {
    it("are one box per block: solid exactly where a block is", () => {
        const grid = randomGrid(31, 0.3);
        const room = {id: "surface-physics", voxelGrid: grid} as unknown as Room;
        const physicsRoom = new PhysicsRoom(room);

        let numSolid = 0, numOpen = 0;
        for (const row of SAMPLED_ROWS)
        {
            for (const col of SAMPLED_COLS)
            {
                for (let layer = COLLISION_LAYER_MIN; layer <= COLLISION_LAYER_MAX; ++layer)
                {
                    // A probe well inside the cell layer, clear of its neighbours.
                    const probe = {center: VoxelQueryUtil.getVoxelBlockBox(row, col, layer).center,
                        halfSize: {x: 0.2 * VOXEL_CELL_SIZE, y: 0.2 * COLLISION_LAYER_HEIGHT, z: 0.2 * VOXEL_CELL_SIZE}};
                    const solid = isSolid(grid, row, col, layer);
                    expect(PhysicsColliderStateUtil.boxOverlapsHardCollider(physicsRoom, probe), `${row},${col},${layer}`)
                        .toBe(solid);
                    solid ? ++numSolid : ++numOpen;
                }
            }
        }
        expect(numSolid).toBeGreaterThan(500);
        expect(numOpen).toBeGreaterThan(500);
    });
});
