/** Voxel texture packs: the atlases the builder writes, and the packs as shipped. */
import { describe, it, expect, vi } from "vitest";

vi.mock("../../../src/client/graphics/graphicsManager", async () => {
    const THREE = await import("three");
    const camera = new THREE.PerspectiveCamera();
    const scene = new THREE.Scene();
    const lightBlockMap = { requestRecomputation() {}, resetForRoom(_voxels?: unknown) {} };
    return { default: { getCamera: () => camera, getScene: () => scene, getLightBlockMap: () => lightBlockMap } };
});

vi.mock("../../../src/client/app", () => ({
    default: { getCurrentRoom: vi.fn(), getVoxelQuads: vi.fn(), getUser: vi.fn(), getEnv: vi.fn() },
}));

vi.mock("../../../src/client/graphics/types/gizmo/generic/worldSpaceOutlineRect", () => ({
    default: class WorldSpaceOutlineRectStub
    {
        static async create() { return new WorldSpaceOutlineRectStub(); }
        addToParent() {}
        setTransform() {}
        setTransformRaw() {}
        setVisible() {}
        dispose() {}
    },
}));

// Imported by the modules under test; nothing here needs a running game.
vi.mock("../../../src/client/object/clientObjectManager", () => ({
    default: { getMyPlayer: vi.fn(), getObjectById: vi.fn() },
}));

import fs from "fs";
import os from "os";
import path from "path";
import sharp from "sharp";
import ProceduralTextureUtil from "../../../src/server/ssg/util/proceduralTextureUtil";
import { ProceduralVoxelTextures } from "../../../src/server/ssg/data/proceduralVoxelTextures";
import { ImageMapSeeds } from "../../../src/server/ssg/data/imageMapSeeds";
import VoxelTexturePackBuilder from "../../../src/server/ssg/builder/voxelTexturePackBuilder";
import ImageMapBuilder from "../../../src/server/ssg/builder/imageMapBuilder";
import { SRC_ROOT_DIR, STATIC_PAGE_ROOT_DIR } from "../../../src/server/system/serverConstants";
import ImageMapUtil from "../../../src/shared/graphics/image/util/imageMapUtil";
import { NUM_PACK_VOXEL_TEXTURES, NUM_VOXEL_TEXTURE_COLS,
    NUM_VOXEL_TEXTURE_ROWS, PROCEDURAL_VOXEL_TEXTURE_MARGIN, VOXEL_TEXTURE_CELL_SIZE } from "../../../src/shared/system/sharedConstants";

const CELL = VOXEL_TEXTURE_CELL_SIZE;
const MARGIN = PROCEDURAL_VOXEL_TEXTURE_MARGIN;
const ATLAS_WIDTH = NUM_VOXEL_TEXTURE_COLS * CELL;
const ATLAS_HEIGHT = NUM_VOXEL_TEXTURE_ROWS * CELL;
const PACK_HEIGHT = (NUM_PACK_VOXEL_TEXTURES / NUM_VOXEL_TEXTURE_COLS) * CELL;
const ROWS_HEIGHT = ATLAS_HEIGHT - PACK_HEIGHT; // of the procedural rows, above a pack's own

// From the directory a build is started in, as the builders read it.
const PACKS_DIR = `${STATIC_PAGE_ROOT_DIR}/app/assets/voxel_texture_packs`;
const SUFFIX = ImageMapSeeds.VoxelTexturePackImageMap.augmentedPathSuffix;
const ROWS_FILE = VoxelTexturePackBuilder.PROCEDURAL_ROWS_FILE_NAME;

// Where a texture's cell lies in an atlas image, whose rows run from the top (texture indices count from the bottom).
function cellOrigin(textureIndex: number): {left: number, top: number}
{
    return {left: (textureIndex % NUM_VOXEL_TEXTURE_COLS) * CELL,
        top: (NUM_VOXEL_TEXTURE_ROWS - 1 - Math.floor(textureIndex / NUM_VOXEL_TEXTURE_COLS)) * CELL};
}

// The average color of a rect of raw RGB pixels.
function meanColor(pixels: Uint8Array, imageWidth: number, left: number, top: number, width: number, height: number): number[]
{
    const sum = [0, 0, 0];
    for (let y = top; y < top + height; ++y)
    {
        for (let x = left; x < left + width; ++x)
        {
            for (let channel = 0; channel < 3; ++channel)
                sum[channel] += pixels[(y * imageWidth + x) * 3 + channel];
        }
    }
    return sum.map(value => value / (width * height));
}

// How far two images of the same size are apart, as the mean difference of a channel.
function meanDifference(a: Uint8Array, b: Uint8Array): number
{
    expect(a.length).toBe(b.length);
    let sum = 0;
    for (let i = 0; i < a.length; ++i)
        sum += Math.abs(a[i] - b[i]);
    return sum / a.length;
}

// From the file's bytes rather than its path: sharp keeps what it loaded from a path, and these tests build the
// same file more than once.
async function readPixels(filePath: string): Promise<Uint8Array>
{
    return new Uint8Array(await sharp(fs.readFileSync(filePath)).removeAlpha().raw().toBuffer());
}

async function readSize(filePath: string): Promise<(number | undefined)[]>
{
    const metadata = await sharp(fs.readFileSync(filePath)).metadata();
    return [metadata.width, metadata.height];
}

// A directory of its own holding the given packs, where `run` builds as SSG does: their atlases (everything, or
// only what is out of date), and their image map, whose module it gets back. The builders read and write under the
// directory a build was started in (PWD). Taken away afterwards.
async function withPacks<T>(packs: {name: string, image: Buffer}[],
    run: (site: {packsDir: string, build: (alwaysRebuild: boolean) => Promise<void>,
        buildMap: () => Promise<string>}) => Promise<T>): Promise<T>
{
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "voxel-texture-pack-"));
    const startedIn = process.env.PWD;
    try
    {
        // The site's pages lie beside the project a build starts in, so the project gets a directory of its own.
        const projectDir = path.join(dir, "project");
        const packsDir = path.join(projectDir, PACKS_DIR);
        const mapsDir = path.join(projectDir, SRC_ROOT_DIR, "shared/graphics/image/maps");
        fs.mkdirSync(packsDir, {recursive: true});
        fs.mkdirSync(mapsDir, {recursive: true});
        fs.writeFileSync(path.join(packsDir, "manifest.json"),
            JSON.stringify({images: packs.map(pack => ({path: pack.name, author: "", title: pack.name}))}));
        for (const pack of packs)
            fs.writeFileSync(path.join(packsDir, `${pack.name}.webp`), pack.image);

        process.env.PWD = projectDir;
        return await run({
            packsDir,
            build: (alwaysRebuild) => new VoxelTexturePackBuilder(alwaysRebuild).build(),
            buildMap: async () => {
                await new ImageMapBuilder(ImageMapSeeds.VoxelTexturePackImageMap).build();
                return fs.readFileSync(path.join(mapsDir, "voxelTexturePackImageMap.ts"), "utf8");
            },
        });
    }
    finally
    {
        process.env.PWD = startedIn;
        fs.rmSync(dir, {recursive: true, force: true});
    }
}

// The rows of procedural cells as they are drawn now, laid out as an atlas has them.
function drawProceduralRows(): Buffer
{
    const pixels = Buffer.alloc(ATLAS_WIDTH * ROWS_HEIGHT * 3);
    ProceduralVoxelTextures.forEach((spec, index) => {
        const cell = ProceduralTextureUtil.generateCell(spec, CELL, MARGIN, index);
        const {left, top} = cellOrigin(NUM_PACK_VOXEL_TEXTURES + index);
        for (let y = 0; y < CELL; ++y)
            pixels.set(cell.subarray(y * CELL * 3, (y + 1) * CELL * 3), ((top + y) * ATLAS_WIDTH + left) * 3);
    });
    return pixels;
}

// A pack image whose cells are each one flat color of their own.
function packColor(col: number, row: number): number[]
{
    return [40 + col * 24, 40 + row * 24, 200 - (col + row) * 10];
}
async function makePackImage(width: number = ATLAS_WIDTH, height: number = PACK_HEIGHT): Promise<Buffer>
{
    const pixels = Buffer.alloc(width * height * 3);
    for (let y = 0; y < height; ++y)
    {
        for (let x = 0; x < width; ++x)
            pixels.set(packColor(Math.floor(x / CELL), Math.floor(y / CELL)), (y * width + x) * 3);
    }
    return await sharp(pixels, {raw: {width, height, channels: 3}}).webp({lossless: true}).toBuffer();
}

describe("building a pack's atlas", () => {
    it("leaves the pack's image as it is and keeps its cells where they were, under the procedural rows", async () => {
        const image = await makePackImage();
        await withPacks([{name: "pack", image}], async ({packsDir, build}) => {
            await build(true);
            expect(fs.readFileSync(path.join(packsDir, "pack.webp")).equals(image)).toBe(true);

            const atlasPath = path.join(packsDir, `pack${SUFFIX}.webp`);
            expect(await readSize(atlasPath)).toEqual([ATLAS_WIDTH, ATLAS_HEIGHT]);

            const atlas = await readPixels(atlasPath);
            const own = await readPixels(path.join(packsDir, "pack.webp"));
            const packTop = ATLAS_HEIGHT - PACK_HEIGHT;
            expect(meanDifference(atlas.subarray(packTop * ATLAS_WIDTH * 3), own)).toBeLessThan(3);

            // The pack's top cells keep their upper edge: no color comes down into it from the cells above.
            for (let col = 0; col < NUM_VOXEL_TEXTURE_COLS; ++col)
            {
                const inAtlas = meanColor(atlas, ATLAS_WIDTH, col * CELL, packTop, CELL, 1);
                const inPack = meanColor(own, ATLAS_WIDTH, col * CELL, 0, CELL, 1);
                inPack.forEach((wanted, channel) =>
                    expect(Math.abs(inAtlas[channel] - wanted), `the top line of the pack's cell in column ${col}`)
                        .toBeLessThan(3));
            }
        });
    });
});

describe("the shipped packs", () => {
    const map = () => ImageMapUtil.getImageMap("VoxelTexturePackImageMap");

    it("ship the procedural rows as they are drawn today", async () => {
        expect(drawProceduralRows().equals(await readPixels(path.join(PACKS_DIR, ROWS_FILE))),
            `${PACKS_DIR}/${ROWS_FILE} is out of date with the procedural textures: run SSG`).toBe(true);
    });

    it("ship the atlases the builder makes of them today", async () => {
        const packs = map().getImageMetadataList().map(image =>
            ({name: image.path, image: fs.readFileSync(path.join(PACKS_DIR, `${image.path}.webp`))}));
        await withPacks(packs, async ({packsDir, build}) => {
            await build(true);
            for (const pack of packs)
            {
                const fileName = `${pack.name}${SUFFIX}.webp`;
                const shipped = await readPixels(path.join(PACKS_DIR, fileName));
                const built = await readPixels(path.join(packsDir, fileName));
                expect(meanDifference(shipped, built),
                    `${PACKS_DIR}/${fileName} is out of date with its pack or the procedural textures: run SSG`)
                    .toBeLessThan(1);
            }
        });
    });
});

