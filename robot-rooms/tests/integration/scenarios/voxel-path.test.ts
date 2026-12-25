/** Walking paths over the voxel grid (VoxelPathUtil). */
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import PetBodyUtil, { PET_WALKER } from "../../../src/shared/object/util/petBodyUtil";
import VoxelPathUtil, { BODY_LAYERS, NPC_WALKER, PLAYER_WALKER } from "../../../src/shared/voxel/util/voxelPathUtil";
import VoxelGrid from "../../../src/shared/voxel/types/voxelGrid";
import Voxel from "../../../src/shared/voxel/types/voxel";
import VoxelVertex from "../../../src/shared/voxel/types/voxelVertex";
import { NUM_COLLISION_LAYERS, NUM_VOXEL_COLS, NUM_VOXEL_ROWS } from "../../../src/shared/system/sharedConstants";

// A room with nothing in it: every voxel open, the room's own floor under all of them.
function openGrid(): Voxel[]
{
    const voxels = VoxelGrid.createBaseGrid().voxels;
    for (const voxel of voxels)
        voxel.blockLayerMask = 0;
    return voxels;
}

function fill(voxels: Voxel[], rows: [number, number], cols: [number, number], layers: [number, number]): void
{
    for (let row = rows[0]; row <= rows[1]; ++row)
        for (let col = cols[0]; col <= cols[1]; ++col)
            for (let layer = layers[0]; layer <= layers[1]; ++layer)
                voxels[row * NUM_VOXEL_COLS + col].blockLayerMask |= 1 << layer;
}

const ALL_LAYERS: [number, number] = [0, NUM_COLLISION_LAYERS - 1];
const vertex = (row: number, col: number, layer: number = 0): VoxelVertex => ({row, col, layer});

describe("walking paths", () => {
    it("crosses an open floor in one straight run, kept as its two ends", () => {
        const voxels = openGrid();
        expect(VoxelPathUtil.findPath(voxels, vertex(10, 10), vertex(10, 40))).toEqual([vertex(10, 10), vertex(10, 40)]);
    });

    it("goes round a wall through a gap two voxels wide, and finds no way through one a voxel wide", () => {
        const wide = openGrid();
        fill(wide, [1, 29], [30, 30], ALL_LAYERS);
        fill(wide, [32, 62], [30, 30], ALL_LAYERS);
        const path = VoxelPathUtil.findPath(wide, vertex(31, 10), vertex(31, 50));
        expect(path).toBeDefined();
        expect(path!.every(step => VoxelPathUtil.isStandable(wide, step))).toBe(true);

        const narrow = openGrid();
        fill(narrow, [1, 29], [30, 30], ALL_LAYERS);
        fill(narrow, [31, 62], [30, 30], ALL_LAYERS);
        expect(VoxelPathUtil.findPath(narrow, vertex(31, 10), vertex(31, 50))).toBeUndefined();
    });

    const CLIMB = Math.floor(PLAYER_WALKER.climbLayers);
    it.skipIf(CLIMB < 1 || CLIMB + 1 + BODY_LAYERS > NUM_COLLISION_LAYERS)(
        "climbs onto a platform as high as it can climb, but not one layer higher without a step", () => {
        const low = openGrid();
        fill(low, [20, 30], [20, 30], [0, CLIMB - 1]);
        const up = VoxelPathUtil.findPath(low, vertex(10, 10), vertex(25, 25, CLIMB));
        expect(up?.[up.length - 1]).toEqual(vertex(25, 25, CLIMB));

        const high = openGrid();
        fill(high, [20, 30], [20, 30], [0, CLIMB]);
        expect(VoxelPathUtil.findPath(high, vertex(10, 10), vertex(25, 25, CLIMB + 1))).toBeUndefined();

        // A single step beside it makes the way.
        fill(high, [24, 26], [18, 19], [0, 0]);
        expect(VoxelPathUtil.findPath(high, vertex(10, 10), vertex(25, 25, CLIMB + 1))).toBeDefined();
    });

    for (const [who, walker] of Object.entries({"a person": PLAYER_WALKER, "an NPC": NPC_WALKER, "a pet": PET_WALKER}))
    {
        it.skipIf(walker.dropLayers + 1 + walker.bodyLayers > NUM_COLLISION_LAYERS)(
            `takes ${who} down an edge as high as they go down, and over none a layer higher`, () => {
            for (const [layers, goesDown] of [[walker.dropLayers, true], [walker.dropLayers + 1, false]] as const)
            {
                // A platform with a sheer drop all round it.
                const voxels = openGrid();
                fill(voxels, [20, 30], [20, 30], [0, layers - 1]);
                const [top, below] = [vertex(25, 25, layers), vertex(10, 10)];
                expect(VoxelPathUtil.findPath(voxels, top, below, undefined, walker) != undefined, `${layers} layers`)
                    .toBe(goesDown);
                const reach = VoxelPathUtil.findReach(voxels, top, 20, undefined, undefined, walker);
                expect(VoxelPathUtil.getPathWithin(reach, below) != undefined, `${layers} layers`).toBe(goesDown);
            }
        });
    }

    it("stands a body only where all of it fits and something is under it", () => {
        const voxels = openGrid();
        // A ceiling low enough to stoop under, which nobody can.
        fill(voxels, [20, 30], [20, 30], [3, 3]);
        expect(VoxelPathUtil.isStandable(voxels, vertex(25, 25))).toBe(false);
        expect(VoxelPathUtil.isStandable(voxels, vertex(10, 10))).toBe(true);
        // Mid-air.
        expect(VoxelPathUtil.isStandable(voxels, vertex(10, 10, 3))).toBe(false);
        // Half on a block's edge is still standing.
        fill(voxels, [40, 40], [40, 40], [0, 0]);
        expect(VoxelPathUtil.isStandable(voxels, vertex(41, 41, 1))).toBe(true);
        // As high as its head clears the room's ceiling, and as far out as all of it is over the grid.
        const highest = NUM_COLLISION_LAYERS - BODY_LAYERS;
        for (const [layer, stands] of [[highest, true], [highest + 1, false]] as const)
        {
            fill(voxels, [50, 50], [50, 50], [0, layer - 1]);
            expect(VoxelPathUtil.isStandable(voxels, vertex(50, 50, layer)), `layer ${layer}`).toBe(stands);
        }
        for (const [inward, stands] of [[0, false], [1, true]] as const)
        {
            for (const row of [inward, NUM_VOXEL_ROWS - inward])
                expect(VoxelPathUtil.isStandable(voxels, vertex(row, 10)), `row ${row}`).toBe(stands);
            for (const col of [inward, NUM_VOXEL_COLS - inward])
                expect(VoxelPathUtil.isStandable(voxels, vertex(10, col)), `column ${col}`).toBe(stands);
        }
    });

    it("never cuts a corner past a block", () => {
        const voxels = openGrid();
        fill(voxels, [30, 30], [30, 30], ALL_LAYERS);
        const path = VoxelPathUtil.findPath(voxels, vertex(28, 28), vertex(33, 33))!;
        // Every leg between kept points is straight; none passes through the block's four corners.
        for (const step of path)
            expect(VoxelPathUtil.isStandable(voxels, step)).toBe(true);
        for (let i = 1; i < path.length; ++i)
        {
            const [a, b] = [path[i - 1], path[i]];
            const steps = Math.max(Math.abs(b.row - a.row), Math.abs(b.col - a.col));
            for (let s = 0; s <= steps; ++s)
            {
                const between = vertex(a.row + Math.round((b.row - a.row) * s / steps),
                    a.col + Math.round((b.col - a.col) * s / steps), a.layer);
                expect(VoxelPathUtil.isStandable(voxels, between), JSON.stringify(between)).toBe(true);
            }
        }
    });
});

describe("a pet going straight from point to point", () => {
    const {bodyLayers, dropLayers} = PET_WALKER;

    it("comes to none on a way planned for it, whatever blocks it goes over and under", () => {
        // Stacks of blocks side by side, each from any layer up to any other, in the middle of open floor: ways from the
        // floor beside them to where a pet stands among them, and back, by nowhere farther off.
        const TILES = 6;
        const top = Math.min(2 * dropLayers + 2, NUM_COLLISION_LAYERS - bodyLayers);
        const stack = fc.tuple(fc.nat(top), fc.nat(top));
        fc.assert(fc.property(fc.constantFrom(1, 2, 3), fc.array(stack, {minLength: TILES * TILES, maxLength: TILES * TILES}),
            (cols, stacks) => {
            const voxels = openGrid();
            stacks.forEach(([a, b], i) => {
                const [row, col] = [20 + cols * Math.floor(i / TILES), 20 + cols * (i % TILES)];
                fill(voxels, [row, row + cols - 1], [col, col + cols - 1], [Math.min(a, b), Math.max(a, b) - 1]);
            });
            const isNear = ({row, col}: VoxelVertex) => Math.min(row, col) >= 18 && Math.max(row, col) <= 22 + cols * TILES;
            const beside = vertex(18, 18);
            const middle = 20 + 0.5 * cols * TILES;
            const among = VoxelPathUtil.findStandingVertexNear(voxels, VoxelPathUtil.toWorld(vertex(middle, middle, top)),
                3, undefined, PET_WALKER);
            for (const [start, goal] of (among == undefined) ? [] : [[beside, among], [among, beside]])
            {
                const way = VoxelPathUtil.findPath(voxels, start, goal, isNear, PET_WALKER)?.map(VoxelPathUtil.toWorld);
                if (way != undefined)
                    expect(PetBodyUtil.leadsOverEdge(voxels, way[0], way)).toBe(false);
            }
        }));
    });
});
