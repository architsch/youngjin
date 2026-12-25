/**
 * The picture preparation tool (dev/scripts/imagePrep). Upscaling and the model itself are not covered: they run
 * programs fetched from elsewhere, and a stand-in finds the masks here.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import sharp from "sharp";
import RgbaImage from "../../../dev/scripts/imageMapEditor/core/rgbaImage";
import ImageProcessingUtil from "../../../dev/scripts/imageMapEditor/core/imageProcessingUtil";
import PrepOrder from "../../../dev/scripts/imagePrep/core/prepOrder";
import PrepCutOut from "../../../dev/scripts/imagePrep/core/prepCutOut";
import CutoutUtil from "../../../dev/scripts/imagePrep/core/cutoutUtil";
import MaskUtil from "../../../dev/scripts/imagePrep/core/maskUtil";
import MaskFinder from "../../../dev/scripts/imagePrep/core/maskFinder";
import PrepCommands from "../../../dev/scripts/imagePrep/node/prepCommands";

type Point = [number, number];

// An image painted by a function of each pixel's middle.
function paint(width: number, height: number, color: (x: number, y: number) => [number, number, number, number]): RgbaImage
{
    const image = ImageProcessingUtil.createImage(width, height);
    for (let y = 0; y < height; ++y)
    {
        for (let x = 0; x < width; ++x)
            image.data.set(color(x + 0.5, y + 0.5), (y * width + x) * 4);
    }
    return image;
}

function pixel(image: RgbaImage, x: number, y: number): number[]
{
    const index = (Math.round(y) * image.width + Math.round(x)) * 4;
    return Array.from(image.data.subarray(index, index + 4));
}

// A flat face 300 by 200, with a red disc on it, seen by a camera tilted 50 degrees off its normal: the far side up.
// Around the face the picture is see-through, over white.
const SIZE = 400;
const FACE = {width: 300, height: 200};
const DISC = {x: 20, y: 10, radius: 40};
const TILT = 50 * Math.PI / 180, FOCAL = 500, DISTANCE = 600, MIDDLE: Point = [200, 190];

// From the face's own coordinates (about its middle) to the picture's pixels, and back.
function toPicture(x: number, y: number): Point
{
    const depth = DISTANCE - y * Math.sin(TILT);
    return [MIDDLE[0] + FOCAL * x / depth, MIDDLE[1] + FOCAL * y * Math.cos(TILT) / depth];
}

function toFace(x: number, y: number): Point
{
    const faceY = (y - MIDDLE[1]) * DISTANCE / (FOCAL * Math.cos(TILT) + (y - MIDDLE[1]) * Math.sin(TILT));
    return [(x - MIDDLE[0]) * (DISTANCE - faceY * Math.sin(TILT)) / FOCAL, faceY];
}

const tiltedFace = paint(SIZE, SIZE, (x, y) => {
    const [faceX, faceY] = toFace(x, y);
    if (Math.abs(faceX) > FACE.width / 2 || Math.abs(faceY) > FACE.height / 2)
        return [255, 255, 255, 0];
    return (Math.hypot(faceX - DISC.x, faceY - DISC.y) <= DISC.radius) ? [220, 40, 40, 255] : [128, 128, 128, 255];
});
const asFraction = ([x, y]: Point): Point => [x / SIZE, y / SIZE];
const faceCorners = ([[-150, -100], [150, -100], [150, 100], [-150, 100]] as Point[]).map(([x, y]) => asFraction(toPicture(x, y)));
const discOutline = Array.from({length: 8}, (_, i): Point => asFraction(toPicture(
    DISC.x + DISC.radius * Math.cos(i * Math.PI / 4), DISC.y + DISC.radius * Math.sin(i * Math.PI / 4))));

describe("a cut-out's edge", () => {
    it("loses the strays of a rough cut, and keeps every piece of some size and the haze along it", () => {
        const rough = paint(100, 60, (x, y) => {
            const inPiece = (left: number) => x > left && x < left + 20 && y > 20 && y < 40;
            if (inPiece(10) || inPiece(60))
                return [0, 0, 0, 255];
            if (x > 45 && x < 47 && y > 5 && y < 7)
                return [0, 0, 0, 255];
            // Haze: one pixel beside a piece, one away from everything.
            return ((x > 30 && x < 31 && y > 30 && y < 31) || (x > 50 && x < 51 && y > 50 && y < 51)) ? [0, 0, 0, 40] : [0, 0, 0, 0];
        });
        expect(CutoutUtil.dropStrays(rough)).toBe(5);
        expect(pixel(rough, 20, 30)[3]).toBe(255);
        expect(pixel(rough, 70, 30)[3]).toBe(255);
        expect(pixel(rough, 30, 30)[3]).toBe(40);
        expect(pixel(rough, 45, 5)[3]).toBe(0);
        expect(pixel(rough, 50, 50)[3]).toBe(0);
        expect(CutoutUtil.getBounds(rough)).toEqual({x: 10, y: 20, width: 70, height: 20});
    });
});

// A green wall with a red disc on it, two blue slabs that meet at 500 (a yellow dot on the left one), and a third
// slab standing apart. Each shape tells how far inside it a position lies, in pixels; below zero outside it.
type Shape = (x: number, y: number) => number;
type Call = {frame: number[], part: PrepCutOut, guess?: Float32Array};
const WALL = {width: 1000, height: 600};
const inDisc: Shape = (x, y) => 70 - Math.hypot(x - 100, y - 300);
const inDot: Shape = (x, y) => 40 - Math.hypot(x - 350, y - 300);
const inSlab = (left: number, right: number): Shape => (x, y) => Math.min(x - left, right - x, y - 150, 450 - y);
const wall = paint(WALL.width, WALL.height, (x, y) => (inDisc(x, y) > 0) ? [220, 40, 40, 255]
    : (inDot(x, y) > 0) ? [230, 220, 40, 255]
    : (inSlab(200, 800)(x, y) > 0 || inSlab(830, 900)(x, y) > 0) ? [40, 60, 200, 255] : [20, 200, 20, 255]);

// Stands in for the model: the mask of the first shape that the part's first point (or its rect's middle) lies in,
// on a grid 64 cells a side, as steep across the shape's edge as the model's are. calls takes down what was asked.
const GRID = 64;
function findAmong(shapes: Shape[], calls: Call[] = []): MaskFinder
{
    return async (picture, frame, part, guess) => {
        calls.push({frame, part, guess});
        const [left, top, width, height] = frame;
        const [x, y] = part.on?.[0] ?? [part.rect![0] + part.rect![2] / 2, part.rect![1] + part.rect![3] / 2];
        const shape = shapes.find(candidate => candidate(x * picture.width, y * picture.height) > 0);
        const logits = new Float32Array(GRID * GRID).fill(-20);
        const cell = Math.max(width, height) / GRID;
        for (let row = 0; shape != undefined && row < GRID; ++row)
        {
            for (let column = 0; column < GRID; ++column)
            {
                const depth = shape(left + (column + 0.5) / GRID * width, top + (row + 0.5) / GRID * height);
                logits[row * GRID + column] = Math.max(-20, Math.min(20, 12 * depth / cell));
            }
        }
        return {logits, score: 0.97};
    };
}

describe("cutting a thing out", () => {
    const onDisc: PrepCutOut = {on: [[0.1, 0.5]]};

    it("keeps the thing and nothing else, crisp at its edge and its own color there", async () => {
        const {image, notes} = await MaskUtil.cutOut(wall, [onDisc], findAmong([inDisc]));
        expect([image.width, image.height]).toEqual([WALL.width, WALL.height]);
        expect(pixel(image, 100, 300)).toEqual([220, 40, 40, 255]);
        expect(pixel(image, 165, 300)[3]).toBe(255);
        expect(pixel(image, 175, 300)).toEqual([0, 0, 0, 0]);
        expect(pixel(image, 500, 50)).toEqual([0, 0, 0, 0]);

        // Across the disc's edge, which lies at 170: see-through within a pixel of it, over a few pixels at most.
        const row = Array.from({length: 30}, (_, i) => pixel(image, 155 + i, 300)[3]);
        expect(row.filter(alpha => alpha > 0 && alpha < 255).length).toBeLessThanOrEqual(3);
        expect(Math.abs(155 + row.findIndex(alpha => alpha < 128) - 170)).toBeLessThanOrEqual(1);
        // Nothing of the wall's green shows, and the disc's red is carried under the edge.
        for (let i = 0; i < image.data.length; i += 4)
        {
            if (image.data[i + 3] > 0)
                expect(image.data[i + 1]).toBeLessThan(60);
        }
        expect(pixel(image, 155 + row.indexOf(0), 300)).toEqual([220, 40, 40, 0]);
        expect(notes).toHaveLength(1);
        expect(notes[0]).toMatch(/^cut out: part 1 at x 0\.0\d\d-0\.1\d\d, y 0\.3\d\d-0\.6\d\d, scored 0\.97, \d+% of it faint$/);
    });

    it("is refused where the model finds nothing, and leaves see-through what was so", async () => {
        await expect(MaskUtil.cutOut(wall, [onDisc, {on: [[0.5, 0.05]]}], findAmong([inDisc])))
            .rejects.toThrow(/found nothing for part 2/);

        const holed = ImageProcessingUtil.copyImage(wall);
        for (let y = 0; y < WALL.height; ++y)
        {
            for (let x = 100; x < 110; ++x)
                holed.data[(y * WALL.width + x) * 4 + 3] = 0;
        }
        const {image} = await MaskUtil.cutOut(holed, [onDisc], findAmong([inDisc]));
        expect(pixel(image, 105, 300)[3]).toBe(0);
        expect(pixel(image, 120, 300)[3]).toBe(255);
    });
});

describe("the preparation commands", () => {
    beforeEach(() => {
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    const encode = (image: RgbaImage) => sharp(Buffer.from(image.data.buffer, image.data.byteOffset, image.data.length),
        {raw: {width: image.width, height: image.height, channels: 4}}).png();

    it("carry out a plan to its results and a contact sheet, all under the work directory, replacing only results of their own", async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "image-prep-"));
        try
        {
            await encode(tiltedFace).toFile(path.join(dir, "face.png"));
            const workDir = path.join(dir, "work");
            const planPath = path.join(dir, "plan.json");
            const writePlan = (orders: PrepOrder[]) => fs.writeFileSync(planPath, JSON.stringify(orders));

            writePlan([
                {source: "face.png", tidy: true, square: {corners: faceCorners, circle: discOutline}},
                {source: "face.png", name: "disc", square: {corners: faceCorners, aspect: 1.5},
                    keep: {shape: "ellipse", rect: [0.3, 0.15, 0.5333, 0.8]}, maxSide: 64},
            ]);
            const written = await PrepCommands.run(dir, workDir, planPath);
            expect(written.map(file => path.relative(workDir, file))).toEqual([path.join("out", "face.png"), path.join("out", "disc.png")]);
            const face = await sharp(written[0]).metadata();
            expect(face.width! / face.height!).toBeCloseTo(1.5, 1);
            expect(await sharp(written[1]).metadata()).toMatchObject({width: 64, height: 64, hasAlpha: true});
            expect(fs.existsSync(path.join(workDir, "contact_sheet.png"))).toBe(true);
            // Nothing is written beside the plan or the picture.
            expect(fs.readdirSync(dir).sort()).toEqual(["face.png", "plan.json", "work"]);

            // Its own results are replaced by a second run; a file put among them by hand, or one of them changed
            // since, is not, and nothing else of that run is written either.
            await PrepCommands.run(dir, workDir, planPath);
            const byHand = Buffer.from("a finished picture kept here by hand");
            fs.writeFileSync(path.join(workDir, "out", "mine.png"), byHand);
            const disc = fs.readFileSync(written[1]);
            writePlan([{source: "face.png", name: "disc"}, {source: "face.png", name: "mine"}]);
            await expect(PrepCommands.run(dir, workDir, planPath)).rejects.toThrow(/"mine": .*not as this tool wrote it/);
            expect(fs.readFileSync(path.join(workDir, "out", "mine.png"))).toEqual(byHand);
            expect(fs.readFileSync(written[1])).toEqual(disc);
        }
        finally
        {
            fs.rmSync(dir, {recursive: true, force: true});
        }
    });
});
