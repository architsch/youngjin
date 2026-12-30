/** Light propagation through the voxel grid (three.js-free; see LightBlockMap). */
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import LightBlockPropagationUtil, { getDistanceAttenuation, LightPropagationScratch }
    from "../../../src/client/graphics/light/util/lightBlockPropagationUtil";
import LightBlockMapMaterialUtil from "../../../src/client/graphics/light/util/lightBlockMapMaterialUtil";
import LightSource from "../../../src/client/graphics/light/types/lightSource";
import LightBlockMap from "../../../src/client/graphics/light/maps/lightBlockMap";
import Voxel from "../../../src/shared/voxel/types/voxel";
import VoxelQuadsRuntimeMemory from "../../../src/shared/voxel/types/voxelQuadsRuntimeMemory";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import { COLLISION_LAYER_MAX, MAX_ROOM_X, MAX_ROOM_Y, MAX_ROOM_Z, NUM_COLLISION_LAYERS, NUM_VOXEL_COLS, NUM_VOXEL_ROWS,
    VOXEL_CELL_SIZE } from "../../../src/shared/system/sharedConstants";
import { LIGHT_BLOCK_MAP_FADE_DISTANCE, LIGHT_BLOCK_MAP_MAX_Y, LIGHT_BLOCK_MAP_NUM_BLOCKS, LIGHT_BLOCK_MAP_NUM_LAYERS,
    LIGHT_SOURCE_MIN_DISTANCE } from "../../../src/client/system/clientConstants";

// ─── Fixtures ───

/** The mask of a voxel holding a block in every layer. */
const FULL_COLLISION_LAYER_MASK = (1 << NUM_COLLISION_LAYERS) - 1;

/** That of one holding the ceiling's block alone. */
const CEILING_MASK = 1 << COLLISION_LAYER_MAX;

/** A grid whose every voxel holds a block in each layer the given mask names. */
function makeVoxels(maskAt: (row: number, col: number) => number): Voxel[]
{
    const quadsMem = new VoxelQuadsRuntimeMemory();
    const voxels: Voxel[] = [];
    for (let row = 0; row < NUM_VOXEL_ROWS; ++row)
    {
        for (let col = 0; col < NUM_VOXEL_COLS; ++col)
            voxels.push(new Voxel(quadsMem, row, col, maskAt(row, col)));
    }
    return voxels;
}

/** Every voxel hollow, so light spreads unobstructed except at the floor, ceiling and grid edge. */
const openRoom = () => makeVoxels(() => CEILING_MASK);

/** Every voxel solid. */
const solidRoom = () => makeVoxels(() => FULL_COLLISION_LAYER_MASK);

/** A stretch of the floor plan in world units, lying on voxel boundaries; x and z are its low corner. */
type Footprint = {x: number, z: number, sizeX: number, sizeZ: number};

function setColumns(voxels: Voxel[], footprint: Footprint, mask: number): Voxel[]
{
    const rowEnd = VoxelQueryUtil.getVoxelRowFromWorldZ(footprint.z + footprint.sizeZ);
    const colEnd = VoxelQueryUtil.getVoxelColFromWorldX(footprint.x + footprint.sizeX);
    for (let row = VoxelQueryUtil.getVoxelRowFromWorldZ(footprint.z); row < rowEnd; ++row)
    {
        for (let col = VoxelQueryUtil.getVoxelColFromWorldX(footprint.x); col < colEnd; ++col)
            VoxelQueryUtil.getVoxel(voxels, row, col)!.blockLayerMask = mask;
    }
    return voxels;
}

/** Stands blocks over a footprint, from the floor to the ceiling. */
const fill = (voxels: Voxel[], footprint: Footprint) => setColumns(voxels, footprint, FULL_COLLISION_LAYER_MASK);

/** Takes every block over a footprint out, but the ceiling's. */
const carve = (voxels: Voxel[], footprint: Footprint) => setColumns(voxels, footprint, CEILING_MASK);

/** Stands a wall across the whole room along x, from z on and as thick as told, in a grid (an open room by default). */
const wallAcross = (z: number, thickness: number, voxels: Voxel[] = openRoom()) =>
    fill(voxels, {x: 0, z, sizeX: MAX_ROOM_X, sizeZ: thickness});

type Point = {x: number, y: number, z: number};

/** Where the lights below stand unless told otherwise: the middle of a block, in the middle of the room. */
const LAMP: Point = {x: 16.25, y: 1.75, z: 16.25};

/** A light standing in the open: its light comes out where it is measured from, unless told otherwise. */
function makeLight(overrides: Partial<LightSource> = {}): LightSource
{
    const worldPos = overrides.worldPos ?? {...LAMP};
    return {
        colorR: 1, colorG: 1, colorB: 1,
        range: 8,
        decay: 1,
        ...overrides,
        worldPos,
        outletPos: overrides.outletPos ?? worldPos,
    };
}

/** The light map's block holding a world point. */
function blockIndexAt(point: Point): number
{
    return (VoxelQueryUtil.getVoxelRowFromWorldZ(point.z) * NUM_VOXEL_COLS + VoxelQueryUtil.getVoxelColFromWorldX(point.x))
        * LIGHT_BLOCK_MAP_NUM_LAYERS + VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(point.y);
}

/** The world-space centre of a block, which is where its light is measured. */
function blockCenter(blockIndex: number): Point
{
    const column = Math.floor(blockIndex / LIGHT_BLOCK_MAP_NUM_LAYERS);
    return {
        x: VoxelQueryUtil.getWorldXAtVoxelColCenter(column % NUM_VOXEL_COLS),
        y: VoxelQueryUtil.getWorldYAtVoxelCollisionLayerCenter(blockIndex % LIGHT_BLOCK_MAP_NUM_LAYERS),
        z: VoxelQueryUtil.getWorldZAtVoxelRowCenter(Math.floor(column / NUM_VOXEL_COLS)),
    };
}

function distanceBetween(a: Point, b: Point): number
{
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

interface PropagationResult
{
    light: Float64Array;
    flux: Float64Array;
    isOpen: Uint8Array;
    /** Red channel of the block holding a point, which every fixture here uses as "how much light is in it". */
    at: (point: Point) => number;
    fluxAt: (point: Point) => Point;
}

function propagate(voxels: Voxel[], lights: LightSource[]): PropagationResult
{
    const light = new Float64Array(LIGHT_BLOCK_MAP_NUM_BLOCKS * 3);
    const flux = new Float64Array(LIGHT_BLOCK_MAP_NUM_BLOCKS * 3);
    const isOpen = new Uint8Array(LIGHT_BLOCK_MAP_NUM_BLOCKS);
    LightBlockPropagationUtil.markOpen(voxels, isOpen);
    const scratch = new LightPropagationScratch();
    for (const lightSource of lights)
        LightBlockPropagationUtil.accumulate(isOpen, lightSource, 1, light, flux, scratch);

    return {
        light,
        flux,
        isOpen,
        at: (point) => light[blockIndexAt(point) * 3],
        fluxAt: (point) => ({
            x: flux[blockIndexAt(point) * 3],
            y: flux[blockIndexAt(point) * 3 + 1],
            z: flux[blockIndexAt(point) * 3 + 2],
        }),
    };
}

// Scanned into one number and asserted once; per-entry assertions in property tests cost minutes.
function maxAbsoluteDifference(a: ArrayLike<number>, b: ArrayLike<number>): number
{
    let worst = 0;
    for (let i = 0; i < a.length; ++i)
        worst = Math.max(worst, Math.abs(a[i] - b[i]));
    return worst;
}

/** How many blocks hold light, among those the predicate picks. */
function countLit(result: PropagationResult, pick: (center: Point) => boolean): number
{
    let numLit = 0;
    for (let blockIndex = 0; blockIndex < LIGHT_BLOCK_MAP_NUM_BLOCKS; ++blockIndex)
    {
        if (result.light[blockIndex * 3] !== 0 && pick(blockCenter(blockIndex)))
            ++numLit;
    }
    return numLit;
}

//------------------------------------------------------------------------------

describe("Light propagation", () =>
{
    describe("occlusion", () =>
    {
        it("keeps a sealed room's light inside it", () =>
        {
            // One hollow shaft a world unit wide, walled in on every side.
            const voxels = carve(solidRoom(), {x: 16, z: 16, sizeX: 1, sizeZ: 1});
            const result = propagate(voxels, [makeLight({range: 30})]);

            expect(result.at(LAMP)).toBeGreaterThan(0);
            expect(countLit(result, center => Math.floor(center.x) !== 16 || Math.floor(center.z) !== 16)).toBe(0);
        });

        it("leaves the far side of a wall dark, and lights it once the wall comes down", () =>
        {
            // A wall running the width of the room, a world unit thick, with the lamp on one side of it.
            const wallZ = 20;
            const walled = wallAcross(wallZ, 1);
            const unwalled = openRoom();
            const light = makeLight({range: 20});

            const behindWall = {x: LAMP.x, y: LAMP.y, z: wallZ + 1.25};

            expect(propagate(walled, [light]).at(behindWall)).toBe(0);
            expect(propagate(unwalled, [light]).at(behindWall)).toBeGreaterThan(0);
        });
    });

    describe("falloff", () =>
    {
        it("delivers exactly three.js's own point-light attenuation at a known distance", () =>
        {
            // A lamp must match a THREE.PointLight of the same range and decay.
            const light = makeLight({range: 8, decay: 1, colorR: 2});
            const result = propagate(openRoom(), [light]);

            // A lamp is treated as having a size (point falloff is infinite at zero distance).
            expect(result.at(LAMP)).toBeCloseTo(2 * getDistanceAttenuation(LIGHT_SOURCE_MIN_DISTANCE, 8, 1), 5);
            const expectedAt = (distance: number) =>
                2 * getDistanceAttenuation(Math.max(LIGHT_SOURCE_MIN_DISTANCE, distance), 8, 1);

            // A block is as far along any axis as it is tall.
            expect(result.at({...LAMP, x: LAMP.x + 1})).toBeCloseTo(expectedAt(1), 5);
            expect(result.at({...LAMP, x: LAMP.x + 1.5})).toBeCloseTo(expectedAt(1.5), 5);
            expect(result.at({...LAMP, y: LAMP.y + 1.5})).toBeCloseTo(expectedAt(1.5), 5);

            // Diagonally: distance is straight-line, not the grid route (3 + 3 is 6 by route, ~4.24 straight).
            expect(result.at({...LAMP, x: LAMP.x + 3, z: LAMP.z + 3})).toBeCloseTo(expectedAt(Math.hypot(3, 3)), 5);
        });

        it("reaches nothing past its own range", () =>
        {
            const range = 5;
            const result = propagate(openRoom(), [makeLight({range})]);

            // Straight-line distance bounds the travelled distance, so nothing lit lies beyond range.
            expect(countLit(result, center => distanceBetween(center, LAMP) >= range)).toBe(0);
        });
    });

    describe("directionality", () =>
    {
        it("records the direction light travelled, not the direction back to the lamp", () =>
        {
            const result = propagate(openRoom(), [makeLight({range: 20})]);

            // Blocks on opposite sides of the lamp record opposite directions.
            const rightward = result.fluxAt({...LAMP, x: LAMP.x + 4});
            const leftward = result.fluxAt({...LAMP, x: LAMP.x - 4});
            expect(rightward.x).toBeGreaterThan(0);
            expect(leftward.x).toBeLessThan(0);
            expect(Math.abs(rightward.y)).toBeCloseTo(0, 6);
            expect(Math.abs(rightward.z)).toBeCloseTo(0, 6);

            const forward = result.fluxAt({...LAMP, z: LAMP.z + 4});
            expect(forward.z).toBeGreaterThan(0);
        });
    });

    describe("accumulation", () =>
    {
        it("adds one light's contribution to another's", () =>
        {
            const a = makeLight({worldPos: {x: 10.5, y: 1.75, z: 16.5}, range: 20});
            const b = makeLight({worldPos: {x: 22.5, y: 1.75, z: 16.5}, range: 20});

            const onlyA = propagate(openRoom(), [a]);
            const onlyB = propagate(openRoom(), [b]);
            const both = propagate(openRoom(), [a, b]);

            expect(maxAbsoluteDifference(both.light,
                onlyA.light.map((value, i) => value + onlyB.light[i]))).toBeLessThan(1e-5);
        });
    });

    describe("reading the map back", () =>
    {
        // The head lamp asks the map how lit the surroundings are, and dims in lit rooms (see GraphicsManager).
        function mapWithLampAt(worldPos: Point): LightBlockMap
        {
            const map = new LightBlockMap();
            map.resetForRoom(openRoom());
            map.addLightSource("lamp", makeLight({worldPos, range: 20, colorR: 2, colorG: 2, colorB: 2}));
            map.update();
            return map;
        }

        const probe = new THREE.Color();
        const luminanceAt = (map: LightBlockMap, worldPos: Point) =>
        {
            map.getNearbyLightAt(worldPos, probe);
            return 0.2126 * probe.r + 0.7152 * probe.g + 0.0722 * probe.b;
        };

        it("goes dark again once its last lamp is taken away, and stays so through block edits", () =>
        {
            // A lampless room is skipped rather than worked out, which must not leave the last lamp's light standing.
            const map = mapWithLampAt({x: 16.5, y: 1.75, z: 16.5});
            expect(luminanceAt(map, {x: 16.5, y: 1.75, z: 17.5})).toBeGreaterThan(0);

            map.removeLightSource("lamp");
            map.update();
            expect(luminanceAt(map, {x: 16.5, y: 1.75, z: 17.5})).toBe(0);

            map.requestRecomputation();
            map.update();
            expect(luminanceAt(map, {x: 16.5, y: 1.75, z: 17.5})).toBe(0);

            // And a lamp put back lights it as before.
            map.addLightSource("lamp", makeLight({worldPos: {x: 16.5, y: 1.75, z: 16.5}, range: 20,
                colorR: 2, colorG: 2, colorB: 2}));
            map.update();
            expect(luminanceAt(map, {x: 16.5, y: 1.75, z: 17.5}))
                .toBe(luminanceAt(mapWithLampAt({x: 16.5, y: 1.75, z: 16.5}), {x: 16.5, y: 1.75, z: 17.5}));
        });

        it("follows a lamp that is moved, by both of its points", () =>
        {
            const map = mapWithLampAt({x: 6.5, y: 1.75, z: 6.5});
            const far = {x: 26.5, y: 1.75, z: 26.5};
            const before = luminanceAt(map, far);

            map.setLightSourcePosition("lamp", far, far);
            map.update();
            expect(luminanceAt(map, far)).toBeGreaterThan(before * 2);
            expect(luminanceAt(map, far)).toBe(luminanceAt(mapWithLampAt(far), far));

            // Its outlet alone, into a block: it goes out.
            const voxels = fill(openRoom(), {x: 20, z: 20, sizeX: 1, sizeZ: 1});
            const walled = new LightBlockMap();
            walled.resetForRoom(voxels);
            walled.addLightSource("lamp", makeLight({worldPos: far, range: 20}));
            walled.update();
            expect(luminanceAt(walled, far)).toBeGreaterThan(0);
            walled.setLightSourcePosition("lamp", far, {x: 20.25, y: 1.75, z: 20.25});
            walled.update();
            expect(luminanceAt(walled, far)).toBe(0);
        });

        it("tells the light of a lamp on the roof, which fades out past the map's edges on every axis", () =>
        {
            // In a corner of the room.
            const lamp = {x: MAX_ROOM_X - 0.5 * VOXEL_CELL_SIZE, y: MAX_ROOM_Y + 0.5 * VOXEL_CELL_SIZE,
                z: MAX_ROOM_Z - 0.5 * VOXEL_CELL_SIZE};
            const map = mapWithLampAt(lamp);
            const edges = {x: MAX_ROOM_X, y: LIGHT_BLOCK_MAP_MAX_Y, z: MAX_ROOM_Z};
            for (const axis of ["x", "y", "z"] as const)
            {
                // So much of the way from the edge to where none of the light is left.
                const lightAt = (share: number) =>
                    luminanceAt(map, {...lamp, [axis]: edges[axis] + share * LIGHT_BLOCK_MAP_FADE_DISTANCE});
                expect(lightAt(0.5), axis).toBeGreaterThan(0);
                expect(lightAt(0.5), axis).toBeLessThan(lightAt(0));
                expect(lightAt(1.01), axis).toBe(0);
            }
        });
    });

    describe("an edit in a lit room", () =>
    {
        /** A map of these lamps, with its color texture's bytes, which its later updates write into. */
        function buildMap(voxels: Voxel[], lights: Map<string, LightSource>)
        {
            const map = new LightBlockMap();
            const shader = {uniforms: {} as {[name: string]: {value: THREE.Data3DTexture}}};
            LightBlockMapMaterialUtil.bindColorUniform(shader as unknown as THREE.WebGLProgramParametersWithUniforms);
            const bytes = shader.uniforms.lightBlockMapColor.value.image.data as Uint8Array;
            map.resetForRoom(voxels);
            lights.forEach((light, id) => map.addLightSource(id, light));
            map.update();
            return {map, bytes};
        }

        it("leaves the light a map made anew has", () =>
        {
            // Lamps spread over the room, each reaching none of the others, so that an edit concerns few of them.
            const voxels = openRoom();
            const lights = new Map<string, LightSource>();
            for (let i = 0; i < 16; ++i)
            {
                const worldPos = {x: 4.25 + 8 * (i % 4), y: 1.75, z: 4.25 + 8 * Math.floor(i / 4)};
                lights.set(`lamp${i}`, makeLight({range: 6, worldPos}));
            }
            const {map, bytes} = buildMap(voxels, lights);

            const {x, z} = lights.get("lamp5")!.worldPos;
            const wall = {x: x + 0.75, z: z - 2.25, sizeX: 0.5, sizeZ: 4};
            const cover = {x: x - 0.25, z: z - 0.25, sizeX: 0.5, sizeZ: 0.5};
            const raised = makeLight({range: 6, worldPos: {x, y: 3.75, z}});
            const edits: {[name: string]: () => void} = {
                "a lamp moved": () => { lights.set("lamp5", raised); map.addLightSource("lamp5", raised); },
                "a lamp removed": () => { lights.delete("lamp9"); map.removeLightSource("lamp9"); },
                "a wall put up beside a lamp": () => fill(voxels, wall),
                "a lamp built over": () => fill(voxels, cover),
                "both taken down again": () => { carve(voxels, wall); carve(voxels, cover); },
            };
            for (const [name, edit] of Object.entries(edits))
            {
                edit();
                map.requestRecomputation();
                map.update();
                expect(maxAbsoluteDifference(bytes, buildMap(voxels, lights).bytes), name).toBe(0);
            }
        });
    });

    describe("robustness", () =>
    {
        it("lights nothing, rather than hanging, from a position that is no position", () =>
        {
            for (const coordinate of [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN, 1e300])
            {
                const result = propagate(openRoom(), [makeLight({worldPos: {x: coordinate, y: 1.75, z: 16.25}})]);
                expect(result.light.some(value => value !== 0)).toBe(false);
            }
        });
    });
});
