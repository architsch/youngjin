/** The image map editor's processing core (dev/scripts/imageMapEditor/core). */
import { describe, it, expect, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import sharp from "sharp";
import SourceLibrary from "../../../dev/scripts/imageMapEditor/node/sourceLibrary";
import EntryStore from "../../../dev/scripts/imageMapEditor/node/entryStore";
import EditorPaths from "../../../dev/scripts/imageMapEditor/node/editorPaths";
import RgbaImage from "../../../dev/scripts/imageMapEditor/core/rgbaImage";
import ImageRecipe from "../../../dev/scripts/imageMapEditor/core/imageRecipe";
import ImageProcessingUtil from "../../../dev/scripts/imageMapEditor/core/imageProcessingUtil";
import SampleRenderUtil from "../../../dev/scripts/imageMapEditor/core/sampleRenderUtil";
import EntryPathUtil from "../../../dev/scripts/imageMapEditor/core/entryPathUtil";
import ImageMapBuilder from "../../../src/server/ssg/builder/imageMapBuilder";
import { SRC_ROOT_DIR, STATIC_PAGE_ROOT_DIR } from "../../../src/server/system/serverConstants";
import { ADMIN_ASSET_SETTINGS_FILE_NAME } from "../../../src/shared/system/sharedConstants";

// An opaque image painted by a function of each pixel's position.
function paint(width: number, height: number, color: (x: number, y: number) => [number, number, number]): RgbaImage
{
    const image = ImageProcessingUtil.createImage(width, height);
    for (let y = 0; y < height; ++y)
    {
        for (let x = 0; x < width; ++x)
        {
            const [r, g, b] = color(x, y);
            image.data.set([r, g, b, 255], (y * width + x) * 4);
        }
    }
    return image;
}

function pixel(image: RgbaImage, x: number, y: number): number[]
{
    const index = (y * image.width + x) * 4;
    return Array.from(image.data.subarray(index, index + 4));
}

function recipe(overrides: Partial<ImageRecipe>): ImageRecipe
{
    return {sourceSha1: "", sourceFileName: "", corners: [[0, 0], [1, 0], [1, 1], [0, 1]], retouches: [],
        output: {preserveScale: false, longSide: 64}, ...overrides};
}

describe("sampling a source", () => {
    // Four quadrants of distinct colors.
    const quadrants = paint(100, 100, (x, y) => (x < 50) ? ((y < 50) ? [255, 0, 0] : [0, 0, 255])
        : ((y < 50) ? [0, 255, 0] : [255, 255, 0]));

    it("takes the quad's corners to the sample's, however the quad is turned", () => {
        // The quad's top-left corner in the source's bottom-right quadrant, so the sample is the source turned
        // half a turn.
        const sample = SampleRenderUtil.renderSample(quadrants,
            recipe({corners: [[1, 1], [0, 1], [0, 0], [1, 0]]}), 20);
        expect(pixel(sample, 2, 2)).toEqual([255, 255, 0, 255]);
        expect(pixel(sample, 17, 2)).toEqual([0, 0, 255, 255]);
        expect(pixel(sample, 17, 17)).toEqual([255, 0, 0, 255]);
        expect(pixel(sample, 2, 17)).toEqual([0, 255, 0, 255]);
    });
});

describe("the game image made from a sample", () => {
    const keepingScale = {preserveScale: true as const, numCols: 2, numRows: 2};

    it("fits the whole sample in its cells, centred, keeping its shape", () => {
        expect(SampleRenderUtil.getGameImageLayout(keepingScale, 200, 100, 64))
            .toEqual({width: 128, height: 128, content: {x: 0, y: 32, width: 128, height: 64}});
        expect(SampleRenderUtil.getGameImageLayout(keepingScale, 50, 100, 64))
            .toEqual({width: 128, height: 128, content: {x: 32, y: 0, width: 64, height: 128}});
        expect(SampleRenderUtil.getGameImageLayout({preserveScale: false, longSide: 64}, 200, 100, 64))
            .toEqual({width: 64, height: 32, content: {x: 0, y: 0, width: 64, height: 32}});
    });
});

// A workspace's paths, all under dir, as main.ts lays one out.
function pathsIn(dir: string): EditorPaths
{
    return {repoRoot: dir, imagesDir: path.join(dir, "pictures"), samplesDir: path.join(dir, "samples"),
        disabledImagesDir: path.join(dir, "disabled_images"), recipesPath: path.join(dir, "recipes.json"),
        noticesPath: path.join(dir, "notices.md"), sourcesDir: path.join(dir, "sources"), workDir: path.join(dir, "work"),
        rebuildsMap: false};
}

describe("the source library", () => {
    const libraryIn = (dir: string) => new SourceLibrary(pathsIn(dir));
    const png = (r: number, width: number, height: number) =>
        sharp({create: {width, height, channels: 3, background: {r, g: 0, b: 0}}}).png().toBuffer();

    it("keeps each photo once, listed by name with where it came from and when it was first added, and never drops one an entry uses", async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "source-library-"));
        try
        {
            vi.useFakeTimers({toFake: ["Date"]});
            const library = libraryIn(dir);
            vi.setSystemTime(new Date("2026-09-27T05:00:00.000Z"));
            const zebra = await library.add(await png(10, 30, 20), "zebra.png", {url: "https://example.com/z.png"});
            vi.setSystemTime(new Date("2026-09-28T05:00:00.000Z"));
            const apple = await library.add(await png(200, 8, 12), "apple.png");
            expect(await library.add(await png(10, 30, 20), "again.png")).toEqual(zebra);
            expect(library.list().map(source => [source.fileName, source.addedAt])).toEqual(
                [["apple.png", "2026-09-28T05:00:00.000Z"], ["zebra.png", "2026-09-27T05:00:00.000Z"]]);
            expect([apple.width, apple.height]).toEqual([8, 12]);
            // One line per source in the committed index.
            expect(fs.readFileSync(library.getIndexPath(), "utf8").split("\n").filter(line => line.includes("sha1")))
                .toHaveLength(2);

            expect(() => library.delete(zebra.sha1, ["2/7"])).toThrow(/2\/7/);
            library.delete(zebra.sha1, []);
            expect(library.list().map(source => source.sha1)).toEqual([apple.sha1]);
            expect(library.findFile(zebra.sha1)).toBeUndefined();
            expect((await library.decode(apple.sha1)).width).toBe(8);
        }
        finally
        {
            vi.useRealTimers();
            fs.rmSync(dir, {recursive: true, force: true});
        }
    });
});

describe("paths of new entries", () => {
    const entries = [{path: "2/1", author: "", title: ""}, {path: "2/4", author: "", title: ""}, {path: "1/9", author: "", title: ""}];

    it("take the number after the highest their subfolder has used, deleted ones included", () => {
        expect(EntryPathUtil.getNextPath("2", entries, [])).toBe("2/5");
        expect(EntryPathUtil.getNextPath("2", entries, ["2/7"])).toBe("2/8");
        expect(EntryPathUtil.getNextPath("1", entries, ["2/7"])).toBe("1/10");
        expect(EntryPathUtil.getNextPath("3", entries, [])).toBe("3/1");
    });
});

describe("a disabled entry", () => {
    it("parks its game image where it doesn't ship and leaves the notices, and comes back when enabled", async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "entry-store-"));
        try
        {
            const paths = pathsIn(dir);
            fs.mkdirSync(paths.imagesDir, {recursive: true});
            fs.writeFileSync(path.join(paths.imagesDir, "manifest.json"),
                JSON.stringify({subfolders: [{name: "2", title: "Objects"}], images: []}));
            fs.writeFileSync(paths.noticesPath,
                "# Notices\n<!-- pictures:begin (written by the image map editor) -->\n<!-- pictures:end -->\n");
            const store = new EntryStore(paths);
            const photo = await store.library.add(await sharp({create: {width: 40, height: 40, channels: 3,
                background: {r: 90, g: 120, b: 30}}}).png().toBuffer(), "photo.png");
            const fields = {title: "Crate", author: "Someone", source: "https://example.com/crate", license: "CC0 1.0"};
            const save = async (disabled: boolean, withRecipe: boolean) => store.saveEntry({
                path: withRecipe && !disabled ? undefined : "2/1", subfolder: "2", fields: {...fields, disabled},
                recipe: withRecipe ? recipe({sourceSha1: photo.sha1, output: {preserveScale: true, numCols: 2, numRows: 2}})
                    : undefined,
                baseHash: store.readState().hash});
            const shipped = path.join(paths.imagesDir, "2/1.webp");
            const thumbnail = path.join(paths.imagesDir, "2/1.thumbnail.webp");
            const parked = path.join(paths.disabledImagesDir, "2/1.webp");
            const noticeRows = () => fs.readFileSync(paths.noticesPath, "utf8").split("\n").filter(line => line.startsWith("| `"));

            expect(await save(false, true)).toBe("2/1");
            fs.writeFileSync(thumbnail, "");
            expect([fs.existsSync(shipped), fs.existsSync(parked)]).toEqual([true, false]);
            expect(noticeRows()).toHaveLength(1);

            await save(true, false);
            expect([fs.existsSync(shipped), fs.existsSync(thumbnail), fs.existsSync(parked)]).toEqual([false, false, true]);
            expect(store.readState().entries[0].disabled).toBe(true);
            expect(store.findGameImage("2/1")).toBe(parked);
            expect(noticeRows()).toHaveLength(0);

            await save(false, false);
            expect([fs.existsSync(shipped), fs.existsSync(parked)]).toEqual([true, false]);
            expect(store.readState().entries[0].disabled).toBeUndefined();
            expect(noticeRows()).toHaveLength(1);
        }
        finally
        {
            fs.rmSync(dir, {recursive: true, force: true});
        }
    });
});

describe("the new mark", () => {
    it("goes to the entries named and off every other of their subfolder", () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "entry-store-"));
        try
        {
            const paths = pathsIn(dir);
            fs.mkdirSync(paths.imagesDir, {recursive: true});
            const entry = (entryPath: string, isNew: boolean) => ({path: entryPath, author: "Someone", title: "Crate",
                ...(isNew ? {isNew} : {})});
            fs.writeFileSync(path.join(paths.imagesDir, "manifest.json"), JSON.stringify({
                subfolders: [{name: "2", title: "Objects"}, {name: "1", title: "Arts"}],
                images: [entry("2/1", true), entry("2/2", false), entry("2/3", false), entry("1/1", true)]}));
            const store = new EntryStore(paths);

            store.markNew(["2/2", "2/3"]);
            expect(store.readState().entries).toEqual(
                [entry("2/1", false), entry("2/2", true), entry("2/3", true), entry("1/1", true)]);
            expect(() => store.markNew(["2/9"])).toThrow();
        }
        finally
        {
            fs.rmSync(dir, {recursive: true, force: true});
        }
    });
});

describe("building a map", () => {
    // The builder reads and writes under the directory the build was started in (PWD), as SSG runs it. The admin's
    // settings are put at the assets' root as given: the file's text, or what it holds.
    async function build(images: {path: string, disabled?: boolean, staging?: boolean, title?: string, author?: string,
        keywords?: string}[], settings?: unknown,
        subfolders: unknown[] = [{name: "a", title: "A"}, {name: "b", title: "B"}]): Promise<string>
    {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "image-map-"));
        const startedIn = process.env.PWD;
        try
        {
            // The site's pages lie beside the project a build starts in, so the project gets a directory of its own.
            const projectDir = path.join(dir, "project");
            const assetsDir = path.join(projectDir, STATIC_PAGE_ROOT_DIR, "app/assets");
            const mapsDir = path.join(projectDir, SRC_ROOT_DIR, "shared/graphics/image/maps");
            const root = path.join(assetsDir, "test_images");
            fs.mkdirSync(root, {recursive: true});
            fs.mkdirSync(mapsDir, {recursive: true});
            fs.writeFileSync(path.join(root, "manifest.json"), JSON.stringify({subfolders,
                images: images.map(image => ({author: "", title: image.path, ...image}))}));
            if (settings != undefined)
            {
                fs.writeFileSync(path.join(assetsDir, ADMIN_ASSET_SETTINGS_FILE_NAME),
                    (typeof settings == "string") ? settings : JSON.stringify(settings));
            }
            for (const image of images)
            {
                fs.mkdirSync(path.dirname(path.join(root, `${image.path}.webp`)), {recursive: true});
                await sharp({create: {width: 8, height: 8, channels: 3, background: {r: 0, g: 0, b: 0}}}).webp()
                    .toFile(path.join(root, `${image.path}.webp`));
            }
            process.env.PWD = projectDir;
            await new ImageMapBuilder({rootDirName: "test_images", mapName: "TestImageMap", hasGrid: false}).build();
            return fs.readFileSync(path.join(mapsDir, "testImageMap.ts"), "utf8");
        }
        finally
        {
            process.env.PWD = startedIn;
            fs.rmSync(dir, {recursive: true, force: true});
        }
    }

    it("leaves out a tab whose images are all disabled, and refuses one with no images enabled at all", async () => {
        const built = await build([{path: "a/1"}, {path: "b/1", disabled: true}]);
        expect(built).toContain(`{path:"a/1"`);
        expect(built).not.toContain(`b/1`);
        expect(built).toContain(`const subfolderTabs: ImageMapSubfolderTab[] = [{name:"a",title:"A"}]`);
        await expect(build([{path: "a/1", disabled: true}, {path: "b/1", disabled: true}])).rejects.toThrow(/Every image is disabled/);
    });

    it("files each image under the categories the admin's settings give it, marked ahead of its own keywords, and refuses any that are no categories", async () => {
        const images = [{path: "a/1"}, {path: "a/2", keywords: "Kitchen, sink"}, {path: "a/3", disabled: true},
            {path: "a/4"}, {path: "b/1"}];
        const categoryTabsBySubfolder = {a: [{name: "kitchen", title: "Kitchen"}, {name: "office", title: "Office"}]};
        const filed = (categoriesBySubfolderAndIndex: unknown, shown: {path: string, keywords?: string}[] = images) =>
            build(shown, {testImageMap: {categoryTabsBySubfolder, orderedIndicesBySubfolder: {}, categoriesBySubfolderAndIndex}});
        const keywords = (built: string) => Object.fromEntries([...built.matchAll(/\{path:"([^"]+)",keywords:"([^"]*)"/g)]
            .map(match => [match[1], match[2]]));

        // An image they leave out is under none, and names what it did. A word a category already says is not said
        // twice. They may name what the map doesn't hold (a/3, a/9, c), and a category its subfolder doesn't list
        // (garden, and any under b), which is passed over.
        expect(keywords(await filed({a: {"1": ["office", "kitchen"], "2": ["kitchen", "garden"], "3": ["office"],
            "9": ["office"]}, b: {"1": ["kitchen"]}, c: {"1": ["office"]}})))
            .toEqual({"a/1": "office*,kitchen*,a/1", "a/2": "kitchen*,sink", "a/4": "a/4", "b/1": "b/1"});
        expect(keywords(await build(images))).toEqual({"a/1": "a/1", "a/2": "kitchen,sink", "a/4": "a/4", "b/1": "b/1"});

        // Only the settings mark a keyword as a category.
        await expect(filed({}, [{path: "a/1", keywords: "kitchen*, sink"}]))
            .rejects.toThrow(/Image "a\/1" marks its keyword "kitchen\*" as a category/);
        await expect(filed({a: ["kitchen"]})).rejects.toThrow(/other than image numbers under categories in "a"/);
        await expect(filed({a: {"01": ["kitchen"]}})).rejects.toThrow(/other than image numbers under categories in "a"/);
        await expect(filed({a: {"1": "kitchen"}})).rejects.toThrow(/files image 1 of "a" under something other than category names/);
        await expect(filed({a: {"1": ["Kitchen"]}})).rejects.toThrow(/files image 1 of "a" under something other than category names/);
        await expect(filed({a: {"1": ["kitchen", "office", "kitchen"]}})).rejects.toThrow(/files image 1 of "a" under "kitchen" twice/);
    });
});
