/**
 * Integration tests: walking paths over the voxel grid (VoxelPathUtil) — where a body can stand, ways around and
 * through walls, climbing one layer at a time, going down no edge higher than whoever walks it goes down (a person, an
 * NPC or a pet), refusing what nobody could reach, and where a body walks straight across a floor; and where a pet going
 * straight comes to such an edge (PetBodyUtil), as it never does on a way planned for it.
 */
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

    it("finds the nearest place to stand, or none", () => {
        const voxels = openGrid();
        fill(voxels, [20, 24], [20, 24], ALL_LAYERS);
        const near = VoxelPathUtil.findStandingVertexNear(voxels, VoxelPathUtil.toWorld(vertex(22, 22)));
        expect(near).toBeDefined();
        expect(VoxelPathUtil.isStandable(voxels, near!)).toBe(true);

        const solid = VoxelGrid.createBaseGrid().voxels;
        fill(solid, [0, NUM_VOXEL_ROWS - 1], [0, NUM_VOXEL_COLS - 1], ALL_LAYERS);
        expect(VoxelPathUtil.findStandingVertexNear(solid, VoxelPathUtil.toWorld(vertex(22, 22)))).toBeUndefined();
        // Nor in an unloaded room, which a helper of it may still be played in for a moment.
        expect(VoxelPathUtil.findStandingVertexNear([], VoxelPathUtil.toWorld(vertex(22, 22)))).toBeUndefined();
    });

    it("finds no way into a sealed room", () => {
        const voxels = openGrid();
        fill(voxels, [20, 40], [20, 20], ALL_LAYERS);
        fill(voxels, [20, 40], [40, 40], ALL_LAYERS);
        fill(voxels, [20, 20], [20, 40], ALL_LAYERS);
        fill(voxels, [40, 40], [20, 40], ALL_LAYERS);
        expect(VoxelPathUtil.findPath(voxels, vertex(10, 10), vertex(30, 30))).toBeUndefined();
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

    it("walks straight across a layer's floor where a body could stand all along the line, and nowhere else", () => {
        const at = (row: number, col: number, layer: number = 0) => VoxelPathUtil.toWorld(vertex(row, col, layer));
        const open = openGrid();
        // At any slant, between points off the grid's vertices too.
        expect(VoxelPathUtil.canWalkStraight(open, {x: 5.1, y: 0, z: 5.3}, {x: 17.8, y: 0, z: 11.6}, 0)).toBe(true);
        // Never onto what the caller shuts.
        expect(VoxelPathUtil.canWalkStraight(open, at(10, 10), at(10, 30), 0, step => step.col != 20)).toBe(false);

        // Not through a pillar, but past it with room to spare.
        const pillar = openGrid();
        fill(pillar, [20, 20], [20, 20], ALL_LAYERS);
        expect(VoxelPathUtil.canWalkStraight(pillar, {x: 5.25, y: 0, z: 10.25}, {x: 15.25, y: 0, z: 10.25}, 0)).toBe(false);
        expect(VoxelPathUtil.canWalkStraight(pillar, at(18, 10), at(18, 30), 0)).toBe(true);

        // Through a gap in a wall two voxels wide, but not one.
        const wide = openGrid();
        fill(wide, [1, 29], [30, 30], ALL_LAYERS);
        fill(wide, [32, 62], [30, 30], ALL_LAYERS);
        expect(VoxelPathUtil.canWalkStraight(wide, at(31, 20), at(31, 40), 0)).toBe(true);
        const narrow = openGrid();
        fill(narrow, [1, 29], [30, 30], ALL_LAYERS);
        fill(narrow, [31, 62], [30, 30], ALL_LAYERS);
        expect(VoxelPathUtil.canWalkStraight(narrow, {x: 10, y: 0, z: 15.25}, {x: 20, y: 0, z: 15.25}, 0)).toBe(false);

        // Not up onto a platform, a way's climb, though across its top.
        const platform = openGrid();
        fill(platform, [20, 30], [20, 30], [0, 0]);
        expect(VoxelPathUtil.canWalkStraight(platform, at(25, 10), at(25, 40), 0)).toBe(false);
        expect(VoxelPathUtil.canWalkStraight(platform, at(22, 22, 1), at(28, 28, 1), 1)).toBe(true);

        // Over a trench a voxel wide, which a body is wider than, but not one two wide.
        const trench = (width: number) => {
            const voxels = openGrid();
            fill(voxels, [1, 62], [1, 19], [0, 0]);
            fill(voxels, [1, 62], [20 + width, 62], [0, 0]);
            return voxels;
        };
        expect(VoxelPathUtil.canWalkStraight(trench(1), at(30, 10, 1), at(30, 30, 1), 1)).toBe(true);
        expect(VoxelPathUtil.canWalkStraight(trench(2), at(30, 10, 1), at(30, 30, 1), 1)).toBe(false);

        // Under a ceiling only a lower walker clears.
        const low = openGrid();
        fill(low, [20, 30], [20, 30], [3, 3]);
        expect(VoxelPathUtil.canWalkStraight(low, at(25, 10), at(25, 40), 0)).toBe(false);
        expect(VoxelPathUtil.canWalkStraight(low, at(25, 10), at(25, 40), 0, undefined, {...PLAYER_WALKER, bodyLayers: 3}))
            .toBe(true);
    });

    it("reaches everywhere a body can walk to within a walk's length, round a wall too, each by a way of single steps",
        () => {
        const voxels = openGrid();
        fill(voxels, [1, 29], [30, 30], ALL_LAYERS);
        const start = vertex(20, 25);
        const reach = VoxelPathUtil.findReach(voxels, start, 40);
        expect(reach.vertices[0]).toEqual(start);
        expect(reach.vertices.every(reached => VoxelPathUtil.isStandable(voxels, reached))).toBe(true);

        // Behind the wall, by the gap past its end.
        const way = VoxelPathUtil.getPathWithin(reach, vertex(20, 35))!;
        expect(way[0]).toEqual(start);
        expect(way[way.length - 1]).toEqual(vertex(20, 35));
        expect(way.some(step => step.row > 30)).toBe(true);
        for (let i = 1; i < way.length; ++i)
        {
            expect(VoxelPathUtil.isStandable(voxels, way[i])).toBe(true);
            expect(Math.max(Math.abs(way[i].row - way[i - 1].row), Math.abs(way[i].col - way[i - 1].col))).toBe(1);
        }

        // A short walk reaches what is near, and not what is near only through the wall.
        const near = VoxelPathUtil.findReach(voxels, start, 5);
        expect(VoxelPathUtil.getPathWithin(near, vertex(20, 21))).toBeDefined();
        expect(VoxelPathUtil.getPathWithin(near, vertex(20, 33))).toBeUndefined();
        expect(near.vertices.length).toBeLessThan(reach.vertices.length);
    });

    it("reaches only through the vertices it is let onto, up a step and down a ledge as a path goes", () => {
        const voxels = openGrid();
        fill(voxels, [20, 30], [20, 30], [0, 0]);
        const reach = VoxelPathUtil.findReach(voxels, vertex(25, 10), 30, step => step.col < 40);
        expect(reach.vertices.some(reached => reached.layer == 1)).toBe(true);
        expect(reach.vertices.every(reached => reached.col < 40)).toBe(true);
        // Off the ledge's far side, back on the floor.
        expect(VoxelPathUtil.getPathWithin(reach, vertex(25, 35))!.map(step => step.layer)).toContain(1);
    });

    it("tells the vertex a body's feet stand exactly on, and none off one", () => {
        for (const on of [vertex(0, 0), vertex(31, 7, 3), vertex(64, 64, 15)])
            expect(VoxelPathUtil.toVertex(VoxelPathUtil.toWorld(on))).toEqual(on);
        expect(VoxelPathUtil.toVertex({x: 10.25, y: 0, z: 10})).toBeUndefined();
        expect(VoxelPathUtil.toVertex({x: 10, y: 0.3, z: 10})).toBeUndefined();
    });
});

describe("a pet going straight from point to point", () => {
    const {bodyLayers, dropLayers} = PET_WALKER;

    // Whether one comes to an edge higher than it goes down, on its way from the middle of the first of these floors to
    // the middle of the last: each so many layers high and so many columns wide, one after another. The same held up in
    // the air over the first as standing on it.
    function comesToEdge(...floors: [layers: number, cols: number][]): boolean
    {
        const voxels = openGrid();
        let col = 10;
        const middles = floors.map(([layers, cols]) => {
            fill(voxels, [20, 40], [col, col + cols - 1], [0, layers - 1]);
            col += cols;
            return VoxelPathUtil.toWorld(vertex(30, col - 0.5 * cols, layers));
        });
        const [from, to] = [middles[0], middles[middles.length - 1]];
        const onIt = PetBodyUtil.leadsOverEdge(voxels, from, [to]);
        expect(PetBodyUtil.leadsOverEdge(voxels, {...from, y: from.y + 1.7}, [to])).toBe(onIt);
        return onIt;
    }

    it("comes to an edge where nothing under any part of its body is as near as it goes down, and nowhere else", () => {
        const [low, high] = [dropLayers, dropLayers + 1];
        expect(comesToEdge([low, 4], [0, 4])).toBe(false);
        expect(comesToEdge([high, 4], [0, 4])).toBe(true);
        expect(comesToEdge([2 * low, 4], [low, 4], [0, 4])).toBe(false);
        // Across a gap that its body is wider than, and one that it is not.
        expect(comesToEdge([high, 4], [0, 1], [high, 4])).toBe(false);
        expect(comesToEdge([low, 4], [0, 2], [low, 4])).toBe(false);
        expect(comesToEdge([high, 4], [0, 2], [high, 4])).toBe(true);
    });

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
