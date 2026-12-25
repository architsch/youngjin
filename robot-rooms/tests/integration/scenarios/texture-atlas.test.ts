/** Texture atlases and label lettering. */
import { describe, it, expect, vi } from "vitest";

// The picture atlas is drawn on the GPU alone: this answers for reading it back (see
// TextureUtil.readAlphaOnRenderTarget), with whatever opacity a test paints.
const atlasOnGPU = vi.hoisted(() => ({
    alphaAt: (_texelX: number, _texelY: number): number => 255,
    readFails: false,
    readTexels: [] as {x: number, y: number}[],
}));

vi.mock("../../../src/client/graphics/graphicsManager", () => ({
    default: {
        getGameRenderer: () => ({
            readRenderTargetPixels(_renderTarget: unknown, x: number, y: number, width: number, height: number,
                buffer: Uint8Array)
            {
                for (let row = 0; row < height; ++row)
                {
                    for (let col = 0; col < width; ++col)
                    {
                        atlasOnGPU.readTexels.push({x: x + col, y: y + row});
                        if (!atlasOnGPU.readFails)
                            buffer[(row * width + col) * 4 + 3] = atlasOnGPU.alphaAt(x + col, y + row);
                    }
                }
            },
        }),
    },
}));

import fc from "fast-check";
import fs from "fs";
import path from "path";
import TextureAtlasAllocator from "../../../src/client/graphics/types/texture/textureAtlasAllocator";
import TextureAtlasRegion from "../../../src/client/graphics/types/texture/textureAtlasRegion";
import TextureAtlas from "../../../src/client/graphics/types/texture/textureAtlas";
import TextureAtlasHolder from "../../../src/client/graphics/types/texture/textureAtlasHolder";
import CanvasObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/canvasObjectTypeConfig";
import PropObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/propObjectTypeConfig";
import FontMetricsUtil from "../../../src/client/graphics/util/fontMetricsUtil";
import LabelTextLayoutUtil from "../../../src/client/object/util/labelTextLayoutUtil";
import ObjectCategoryConfigMap from "../../../src/shared/object/maps/objectCategoryConfigMap";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import ObjectScaleUtil from "../../../src/shared/object/util/objectScaleUtil";
import DoorObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/doorObjectTypeConfig";
import LabelObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/labelObjectTypeConfig";
import ZoneRentObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/zoneRentObjectTypeConfig";
import { LABEL_ATLAS_CELL_SIZE, LABEL_ATLAS_CELL_WORLD_SIZE, LABEL_ATLAS_SIZE, PICTURE_ATLAS_CELL_SIZE,
    PICTURE_ATLAS_MAX_REGION_CELLS, PICTURE_ATLAS_SIZE } from "../../../src/shared/system/sharedConstants";

const NUM_CELLS_PER_SIDE = LABEL_ATLAS_SIZE / LABEL_ATLAS_CELL_SIZE;

// As LabelText sizes a region: whole cells, a hair under so an exact fit isn't rounded up.
const toCells = (worldSize: number) => Math.max(1, Math.ceil(worldSize / LABEL_ATLAS_CELL_WORLD_SIZE - 1e-6));

function overlaps(a: TextureAtlasRegion, b: TextureAtlasRegion): boolean
{
    return a.col < b.col + b.numCols && b.col < a.col + a.numCols
        && a.row < b.row + b.numRows && b.row < a.row + a.numRows;
}

function expectDisjointAndInside(regions: TextureAtlasRegion[],
    allocator: {numCols: number, numRows: number, getNumFreeCells(): number})
{
    for (let i = 0; i < regions.length; ++i)
    {
        const r = regions[i];
        expect(r.col).toBeGreaterThanOrEqual(0);
        expect(r.row).toBeGreaterThanOrEqual(0);
        expect(r.col + r.numCols).toBeLessThanOrEqual(allocator.numCols);
        expect(r.row + r.numRows).toBeLessThanOrEqual(allocator.numRows);
        for (let j = i + 1; j < regions.length; ++j)
            expect(overlaps(r, regions[j]), "two regions share a cell").toBe(false);
    }
    const takenCells = regions.reduce((sum, r) => sum + r.numCols * r.numRows, 0);
    expect(allocator.getNumFreeCells()).toBe(allocator.numCols * allocator.numRows - takenCells);
}

// Largest first into an empty atlas, as LabelText packs when an allocation fails.
function packLargestFirst(sizes: {numCols: number, numRows: number}[]): (TextureAtlasRegion | undefined)[]
{
    const allocator = new TextureAtlasAllocator(NUM_CELLS_PER_SIDE, NUM_CELLS_PER_SIDE);
    return [...sizes]
        .sort((a, b) => b.numCols * b.numRows - a.numCols * a.numRows)
        .map(size => allocator.allocate(size.numCols, size.numRows));
}

describe("label atlas allocation", () => {
    const anySize = fc.record({numCols: fc.integer({min: 1, max: 7}), numRows: fc.integer({min: 1, max: 7})});
    const anyOperation = fc.oneof(
        anySize.map(size => ({kind: "allocate" as const, ...size})),
        fc.nat().map(pick => ({kind: "free" as const, pick})));

    it("never hands out a cell twice, or one outside the atlas, however regions come and go", () => {
        fc.assert(fc.property(fc.array(anyOperation, {maxLength: 150}), (operations) => {
            const allocator = new TextureAtlasAllocator(NUM_CELLS_PER_SIDE, NUM_CELLS_PER_SIDE);
            const live: TextureAtlasRegion[] = [];
            for (const operation of operations)
            {
                if (operation.kind == "allocate")
                {
                    const region = allocator.allocate(operation.numCols, operation.numRows);
                    if (region != undefined)
                    {
                        expect(region.numCols).toBe(operation.numCols);
                        expect(region.numRows).toBe(operation.numRows);
                        live.push(region);
                    }
                }
                else if (live.length > 0)
                {
                    allocator.free(live.splice(operation.pick % live.length, 1)[0]);
                }
            }
            expectDisjointAndInside(live, allocator);
        }), {numRuns: 200});
    });

    it("hands out a freed region again once the atlas is full", () => {
        const allocator = new TextureAtlasAllocator(NUM_CELLS_PER_SIDE, NUM_CELLS_PER_SIDE);
        const cells: TextureAtlasRegion[] = [];
        for (let i = 0; i < NUM_CELLS_PER_SIDE * NUM_CELLS_PER_SIDE; ++i)
            cells.push(allocator.allocate(1, 1)!);
        expect(allocator.allocate(1, 1)).toBeUndefined();

        allocator.free(cells[137]);
        expect(allocator.allocate(1, 1)).toEqual(cells[137]);
    });

    it("always has room for a room's worth of labels, rent kiosks and door plates, packed largest first", () => {
        // Every label and every kiosk at any size its scaling allows, and every door's plate, at the room caps.
        const boards = [LabelObjectTypeConfig, ZoneRentObjectTypeConfig].map(({objectType, category, scaling}) => {
            const typeIndex = ObjectTypeConfigMap.getIndexByType(objectType);
            const toRegion = (scale: {x: number, y: number}) => {
                const size = ObjectScaleUtil.getObjectSize(typeIndex, {...scale, z: 1});
                return {numCols: toCells(size.x), numRows: toCells(size.y)};
            };
            const anyScale = (axis: "x" | "y") => fc.integer({min: 0,
                max: Math.round((scaling.maxScale[axis] - scaling.minScale[axis]) / scaling.scaleStep[axis])})
                .map(step => scaling.minScale[axis] + step * scaling.scaleStep[axis]);
            const count = ObjectCategoryConfigMap.getMaxCountPerRoom(category);
            return {
                anyRegions: fc.array(fc.record({x: anyScale("x"), y: anyScale("y")}).map(toRegion),
                    {minLength: count, maxLength: count}),
                largestRegions: Array(count).fill(toRegion(scaling.maxScale)),
            };
        });
        const plate = DoorObjectTypeConfig.components.spawnedByAny.labelText.localTransform.scale;
        const doorPlate = {numCols: toCells(plate.x), numRows: toCells(plate.y)};
        const doorPlates = Array(ObjectCategoryConfigMap.getMaxCountPerRoom(DoorObjectTypeConfig.category)).fill(doorPlate);

        fc.assert(fc.property(boards[0].anyRegions, boards[1].anyRegions, (labels, kiosks) => {
            const regions = packLargestFirst([...labels, ...kiosks, ...doorPlates]);
            expect(regions.every(region => region != undefined), "a label found no room").toBe(true);
        }), {numRuns: 300});

        // The largest of each all at once, the tightest case.
        expect(packLargestFirst([...boards[0].largestRegions, ...boards[1].largestRegions, ...doorPlates])
            .every(region => region != undefined)).toBe(true);
    });
});

// A holder that remembers the region it was last shown.
function createHolder(): TextureAtlasHolder & {region: TextureAtlasRegion | undefined}
{
    const holder = {
        region: undefined as TextureAtlasRegion | undefined,
        onAtlasRegionChanged: (region: TextureAtlasRegion | undefined) => { holder.region = region; },
    };
    return holder;
}

describe("texture atlas entries", () => {
    it("draws a key's content once, into one region every holder of it is shown", () => {
        const atlas = new TextureAtlas("test", 8, 8);
        let numDraws = 0;
        const draw = () => { ++numDraws; };
        const a = createHolder();
        const b = createHolder();
        atlas.acquire("image", a, 2, 2, draw);
        atlas.acquire("image", b, 2, 2, draw);

        expect(numDraws).toBe(1);
        expect(a.region).toBeDefined();
        expect(b.region).toBe(a.region);
        expect(atlas.getNumFreeCells()).toBe(64 - 4);
    });

    it("shows every picture a room can hold, however they come and go, shrinking what doesn't fit", () => {
        // The picture atlas as PictureGameObject makes it, and a canvas or prop at every size either type's scaling
        // allows (in cells), up to the cap the two share.
        const numCellsPerSide = PICTURE_ATLAS_SIZE / PICTURE_ATLAS_CELL_SIZE;
        const createCanvasAtlas = () => new TextureAtlas("test", numCellsPerSide, numCellsPerSide,
            {shrinkWhenFull: true, maxRegionSide: PICTURE_ATLAS_MAX_REGION_CELLS});
        expect(PropObjectTypeConfig.category).toBe(CanvasObjectTypeConfig.category);
        const maxCanvases = ObjectCategoryConfigMap.getMaxCountPerRoom(CanvasObjectTypeConfig.category);
        const maxCells = Math.max(...[CanvasObjectTypeConfig, PropObjectTypeConfig].map(config =>
            config.scaling.maxScale.x / config.scaling.scaleStep.x));
        const anyCells = fc.integer({min: 1, max: maxCells});
        // Mostly acquiring, so the atlas fills up.
        const anyOperation = fc.oneof(
            {weight: 4, arbitrary: fc.record({kind: fc.constant("acquire" as const), key: fc.nat(maxCanvases - 1),
                numCols: anyCells, numRows: anyCells})},
            {weight: 1, arbitrary: fc.record({kind: fc.constant("release" as const), key: fc.nat(maxCanvases - 1)})});

        fc.assert(fc.property(fc.array(anyOperation, {maxLength: 400}), (operations) => {
            const atlas = createCanvasAtlas();
            const holders = new Map<string, ReturnType<typeof createHolder>>();
            for (const operation of operations)
            {
                const key = `${operation.key}`;
                if (operation.kind == "acquire")
                {
                    const holder = holders.get(key) ?? createHolder();
                    holders.set(key, holder);
                    atlas.acquire(key, holder, operation.numCols, operation.numRows, () => {});
                }
                else if (holders.has(key))
                {
                    atlas.release(key, holders.get(key)!);
                    holders.delete(key);
                }
            }
            const regions = [...holders.entries()].map(([key, holder]) => {
                expect(holder.region, "an image was left out").toBeDefined();
                expect(holder.region).toBe(atlas.getRegion(key));
                expect(Math.max(holder.region!.numCols, holder.region!.numRows)).toBeLessThanOrEqual(
                    PICTURE_ATLAS_MAX_REGION_CELLS);
                return holder.region!;
            });
            expectDisjointAndInside(regions,
                {numCols: numCellsPerSide, numRows: numCellsPerSide, getNumFreeCells: () => atlas.getNumFreeCells()});
        }), {numRuns: 200});
    });
});

describe("label lettering layout", () => {
    // A monospaced stand-in for the font: every character is half the font size wide.
    const CHAR_WIDTH = 0.5;
    const measureWidth = (str: string) => Array.from(str).length * CHAR_WIDTH;
    const lineSpacing = LabelTextLayoutUtil.lineSpacing;

    const layOut = (text: string, width: number, height: number, autoSize: boolean, fontSize: number) =>
        LabelTextLayoutUtil.layOut(text, width, height, autoSize, fontSize, measureWidth);

    const anyWord = fc.array(fc.constantFrom(..."abcdefghij".split("")), {minLength: 1, maxLength: 12})
        .map(chars => chars.join(""));
    const anyText = fc.array(anyWord, {minLength: 1, maxLength: 60}).map(words => words.join(" "));
    const anyBox = fc.record({width: fc.integer({min: 40, max: 900}), height: fc.integer({min: 20, max: 900})});

    it("fits the whole text when sizing it automatically, every word whole and in order", () => {
        fc.assert(fc.property(anyText, anyBox, (text, box) => {
            const {lines, fontSize} = layOut(text, box.width, box.height, true, 64);
            expect(lines.join(" ")).toBe(text);
            expect(lines.length * fontSize * lineSpacing).toBeLessThanOrEqual(box.height * (1 + 1e-9));
            for (const line of lines)
                expect(measureWidth(line) * fontSize).toBeLessThanOrEqual(box.width * (1 + 1e-9));
        }), {numRuns: 300});
    });
});

describe("the label font", () => {
    const file = fs.readFileSync(path.join(__dirname, "../../../../public/app/assets/resources/Tinos/Tinos-Regular-Latin.ttf"));
    const metrics = FontMetricsUtil.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
    const advanceOf = (char: string) => metrics.advanceByCodePoint.get(char.codePointAt(0)!);

    it("is read from the file's own tables, as fontTools reads them", () => {
        expect(metrics.unitsPerEm).toBe(2048);
        expect([metrics.ascent, metrics.descent]).toEqual([1825, 443]);
        expect(metrics.advanceByCodePoint.size).toBe(321);
        expect(["A", "W", " ", "é", "�"].map(advanceOf)).toEqual([1479, 1933, 512, 909, 1721]);
        expect(metrics.missingAdvance).toBe(1593);
    });
});
