/** Pictures: the images of the picture map, and the two types that show them. */
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import ImageChoiceUtil from "../../../src/client/ui/util/imageChoiceUtil";
import IMAGE_LICENSES from "../../../dev/scripts/imageMapEditor/core/imageLicenses";
import ImageMapUtil from "../../../src/shared/graphics/image/util/imageMapUtil";
import ImageMapSettingsUtil from "../../../src/shared/graphics/image/util/imageMapSettingsUtil";
import ImageMap from "../../../src/shared/graphics/image/types/imageMap";
import ImageMetadata from "../../../src/shared/graphics/image/types/imageMetadata";
import ImageMapSubfolderTab from "../../../src/shared/graphics/image/types/imageMapSubfolderTab";
import PreEncodedCompositionIndexMap from "../../../src/shared/graphics/mesh/composition/maps/preEncodedCompositionIndexMap";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import CanvasObjectTypeConfig, { CANVAS_IMAGE_SUBFOLDER } from "../../../src/shared/object/types/objectTypeConfig/canvasObjectTypeConfig";
import PropObjectTypeConfig, { PROP_IMAGE_SUBFOLDER } from "../../../src/shared/object/types/objectTypeConfig/propObjectTypeConfig";
import ObjectScaleUtil from "../../../src/shared/object/util/objectScaleUtil";
import QuarterTurnsUtil from "../../../src/shared/object/util/quarterTurnsUtil";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import { FIXTURE_PICTURES, useFixturePictures } from "../helpers/pictureFixture";
import CompositionMetadataUtil from "../../../src/shared/graphics/mesh/composition/util/compositionMetadataUtil";
import { PICTURE_ATLAS_CELL_SIZE, PICTURE_ATLAS_CELL_WORLD_SIZE,
    UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";

const ROOM_ID = "picture-room";
const USER = {id: "user-1"} as any;
const ASSETS_DIR = path.join(__dirname, "../../../../public/app/assets");
const PICTURES_DIR = path.join(ASSETS_DIR, "pictures");
const CANVAS_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Canvas");
const PROP_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Prop");

describe("the picture map", () => {
    const imageMap = ImageMapUtil.getImageMap("PictureImageMap");
    const inOrder = (images: {path: string}[]) => images.map(image => image.path);
    // A map of its own under a name of its own, registered as the game's are: that is what gives its images their
    // places (see ImageMapUtil.setImageMap).
    const register = (images: ImageMetadata[], subfolderTabs?: ImageMapSubfolderTab[]): ImageMap => {
        const map = new ImageMap("pictures", 0, {}, images.map(image => ({...image})), undefined, 0, subfolderTabs);
        ImageMapUtil.setImageMap("OrderTestImageMap", map);
        return map;
    };

    it("holds everyday objects, which props show, and paintings, which canvases show, and nothing else", () => {
        expect(readManifest().subfolders.map(tab => ({name: tab.name, title: tab.title}))).toEqual([
            {name: PROP_IMAGE_SUBFOLDER, title: "Objects"}, {name: CANVAS_IMAGE_SUBFOLDER, title: "Arts"}]);
        for (const image of readManifest().images)
            expect([PROP_IMAGE_SUBFOLDER, CANVAS_IMAGE_SUBFOLDER], image.path).toContain(ImageMap.getSubfolderName(image.path));
    });

    // The same images in no order: the built map keeps each subfolder's together, and the manifest lists them as
    // they were added.
    it("builds every image the manifest lists but the disabled ones, which keep their paths, and marks the staging and the new ones", () => {
        const manifest = readManifest();
        const paths = (images: {path: string}[]) => images.map(image => image.path).sort();
        expect(paths(imageMap.getImageMetadataList())).toEqual(
            paths(manifest.images.filter(image => !image.disabled)));
        expect(paths(imageMap.getImageMetadataList().filter(image => image.staging))).toEqual(
            paths(manifest.images.filter(image => image.staging)));
        expect(paths(imageMap.getImageMetadataList().filter(image => image.isNew))).toEqual(
            paths(manifest.images.filter(image => image.isNew && !image.disabled)));
        expect(manifest.images.filter(image => image.disabled && image.staging).map(image => image.path)).toEqual([]);
    });

    // One rule for every tab: the editor edits any entry, painting or everyday object, from its recipe.
    it("keeps a recipe and a full-resolution sample for every image, in every tab", () => {
        const recipes = JSON.parse(fs.readFileSync(path.join(__dirname,
            "../../../dev/scripts/imageMapEditor/recipes/pictures.json"), "utf8")).recipes;
        for (const image of readManifest().images)
        {
            expect(recipes[image.path], image.path).toBeDefined();
            expect(recipes[image.path].output.preserveScale == true, image.path).toBe(image.preserveScale == true);
            expect(fs.existsSync(path.join(__dirname, `../../../dev/assets/pictures/${image.path}.webp`)), image.path)
                .toBe(true);
        }
    });

    it("names every third party's image that ships in the notices, with its author, source and license, and nothing else", () => {
        const manifest = readManifest();
        const notices = fs.readFileSync(path.join(__dirname, "../../../../THIRD-PARTY-NOTICES.md"), "utf8");
        const section = /<!-- pictures:begin[^>]*-->([\s\S]*?)<!-- pictures:end -->/.exec(notices)?.[1];
        expect(section, "the notices' table of pictures").toBeDefined();
        const rows = section!.split("\n").filter(line => line.startsWith("| `"));

        const thirdParty = manifest.images.filter(image => image.license && !image.disabled);
        expect(rows.length).toBe(thirdParty.length);
        for (const image of thirdParty)
        {
            expect(IMAGE_LICENSES, image.path).toContain(image.license);
            const row = rows.find(line => line.startsWith(`| \`${image.path}.webp\` |`));
            expect(row, image.path).toBeDefined();
            for (const text of [image.title, image.author, `(${image.source})`, image.license!])
                expect(row, image.path).toContain(text);
        }
        // An everyday object is someone else's photo, with both its source and license, or ThingsPool's own, with
        // neither (see LICENSE-CONTENT.md).
        for (const image of manifest.images.filter(other => ImageMap.getSubfolderName(other.path) == PROP_IMAGE_SUBFOLDER))
        {
            expect(!!image.source, image.path).toBe(!!image.license);
            if (!image.source)
                expect(image.author, image.path).toBe("thingspool");
        }
    });

    it("searches for every word typed but filler words, anywhere in an image's keywords, as typed or singular", () => {
        const items = [{path: "2/a", keywords: "crate,red pepper,vegetable"}, {path: "2/b", keywords: "box,cereal"},
            {path: "1/c", keywords: "the houses of parliament,claude monet"}, {path: "2/d", keywords: "bucket"},
            {path: "2/e", keywords: "meatball,sweet,sour"}];
        const find = (input: string) => ImageChoiceUtil.getFilteredItems(items, input).map(item => item.path);
        expect(find("")).toEqual(["2/a", "2/b", "1/c", "2/d", "2/e"]);
        expect(find("the")).toEqual(["2/a", "2/b", "1/c", "2/d", "2/e"]);
        expect(find("sweet and sour")).toEqual(["2/e"]);
        expect(find("houses of parliament")).toEqual(["1/c"]);
        expect(find("  Red CRATE ")).toEqual(["2/a"]);
        expect(find("peppers")).toEqual(["2/a"]);
        expect(find("boxes, cereal")).toEqual(["2/b"]);
        expect(find("monet parliament")).toEqual(["1/c"]);
        expect(find("pepper monet")).toEqual([]);
        // Too short a word to take a letter off: "bus" is not "bu".
        expect(find("bus")).toEqual([]);
    });

    it("offers a staging image only off the live server, tabs and all, and finds every one by a search for staging", () => {
        const map = new ImageMap("pictures", 0, {}, [{path: "2/1", keywords: "kitchen*,oven,stove"},
            {path: "2/2", keywords: "office*,screen,computer", staging: true},
            {path: "2/3", keywords: "kitchen*,oven,toaster", staging: true}],
            undefined, 0, [{name: "2", title: "Objects", categories: [{name: "kitchen", title: "Kitchen"},
                {name: "office", title: "Office"}]}]);
        const paths = (items: {path: string}[]) => items.map(item => item.path).sort();

        // On the live server, neither the staging images nor a tab only they fill, so the word finds nothing.
        const live = ImageChoiceUtil.getItems(map, "2", false);
        expect(paths(live)).toEqual(["2/1"]);
        expect(paths(ImageChoiceUtil.getOffered(map, "2", false))).toEqual(["2/1"]);
        expect(ImageChoiceUtil.getCategoryTabs(map, "2", live)).toEqual([ImageMap.ALL_TAB, "kitchen"]);
        expect(ImageChoiceUtil.getFilteredItems(live, "staging")).toEqual([]);

        // Off it, every image; the word finds the staging ones as one of their keywords would, alone or with others.
        const offLive = ImageChoiceUtil.getItems(map, "2", true);
        expect(paths(offLive)).toEqual(["2/1", "2/2", "2/3"]);
        expect(ImageChoiceUtil.getCategoryTabs(map, "2", offLive)).toEqual([ImageMap.ALL_TAB, "kitchen", "office"]);
        expect(paths(ImageChoiceUtil.getFilteredItems(offLive, "staging"))).toEqual(["2/2", "2/3"]);
        expect(paths(ImageChoiceUtil.getFilteredItems(offLive, "Staging oven"))).toEqual(["2/3"]);
        expect(paths(ImageChoiceUtil.getFilteredItems(offLive, "oven"))).toEqual(["2/1", "2/3"]);
    });

    it("offers the new images before the others, whatever their places", () => {
        const map = register([{path: "2/1"}, {path: "2/2", isNew: true}, {path: "2/3"}, {path: "2/4", isNew: true}]);
        expect(inOrder(ImageChoiceUtil.getItems(map, "2", true))).toEqual(["2/2", "2/4", "2/1", "2/3"]);
        // What an admin arranges stays by place alone.
        expect(inOrder(ImageChoiceUtil.getOrdered(map, "2"))).toEqual(["2/1", "2/2", "2/3", "2/4"]);
    });

    it("offers a tab for each category its images name, each image under every one it names and Misc for the rest", () => {
        const map = new ImageMap("pictures", 0, {}, [{path: "2/1", keywords: "kitchen*,dining*,plate,bread"},
            {path: "2/2", keywords: "kitchen*,oven,stove"}, {path: "2/3", keywords: "dining*,plate,steak"},
            {path: "2/4", keywords: "sock,clothes,bedroom"},
            {path: "1/1", keywords: "apollo and daphne,john singer sargent"}],
            undefined, 0, [{name: "2", title: "Objects", categories: [{name: "kitchen", title: "Kitchen"},
                {name: "dining", title: "Dining Room"}, {name: "bedroom", title: "Bedroom"}]}, {name: "1", title: "Arts"}]);
        const items = ImageChoiceUtil.getItems(map, "2", true);
        expect(items.map(item => item.path)).toEqual(["2/1", "2/2", "2/3", "2/4"]);

        // Bedroom holds none, as a keyword unmarked is only a word, so it offers no tab.
        expect(ImageChoiceUtil.getCategoryTabs(map, "2", items)).toEqual([ImageMap.ALL_TAB, "kitchen", "dining",
            ImageMap.MISC_TAB]);
        const inTab = (tab: string) => ImageChoiceUtil.getItemsInTab(map, "2", items, tab).map(item => item.path);
        expect(inTab("kitchen")).toEqual(["2/1", "2/2"]);
        expect(inTab("dining")).toEqual(["2/1", "2/3"]);
        expect(inTab(ImageMap.MISC_TAB)).toEqual(["2/4"]);
        expect(inTab(ImageMap.ALL_TAB)).toEqual(["2/1", "2/2", "2/3", "2/4"]);
        // A subfolder listing no categories offers no tabs, and All is the one order.
        const paintings = ImageChoiceUtil.getItems(map, "1", true);
        expect(ImageChoiceUtil.getCategoryTabs(map, "1", paintings)).toEqual([]);
        expect(ImageChoiceUtil.getItemsInTab(map, "1", paintings, ImageMap.ALL_TAB)).toEqual(paintings);
    });

    it("files an image under the categories an admin sets", () => {
        const map = register([{path: "2/1", keywords: "kitchen*,oven"}, {path: "2/2", keywords: "kitchen*,office*,kettle"},
            {path: "2/3", keywords: "sock"}],
            [{name: "2", title: "Objects", categories: [{name: "kitchen", title: "Kitchen"}, {name: "office", title: "Office"}]}]);
        const items = () => ImageChoiceUtil.getItems(map, "2", true);
        const inTab = (tab: string) => inOrder(ImageChoiceUtil.getItemsInTab(map, "2", items(), tab));
        expect(ImageChoiceUtil.getCategories(map, "2/2")).toEqual(["kitchen", "office"]);
        expect(ImageChoiceUtil.getCategories(map, "2/3")).toEqual([]);

        // Taken out of a tab, and put under others, the first being the one a chooser opens on.
        ImageChoiceUtil.setCategories(map, "2/1", []);
        ImageChoiceUtil.setCategories(map, "2/3", ["office", "kitchen"]);
        expect(map.getImageMetadataByPath("2/1").keywords).toBe("oven");
        expect(map.getImageMetadataByPath("2/3").keywords).toBe("office*,kitchen*,sock");
        expect(inTab("kitchen")).toEqual(["2/2", "2/3"]);
        expect(inTab("office")).toEqual(["2/2", "2/3"]);
        expect(inTab(ImageMap.MISC_TAB)).toEqual(["2/1"]);
        expect(ImageChoiceUtil.getFirstCategoryTab(map, "2", "2/3")).toBe("office");
        expect(ImageChoiceUtil.getFirstCategoryTab(map, "2", "2/1")).toBe(ImageMap.MISC_TAB);

        // A tab emptied that way is offered no longer.
        ImageChoiceUtil.setCategories(map, "2/2", ["kitchen"]);
        ImageChoiceUtil.setCategories(map, "2/3", ["kitchen"]);
        expect(ImageChoiceUtil.getCategoryTabs(map, "2", items())).toEqual([ImageMap.ALL_TAB, "kitchen", ImageMap.MISC_TAB]);
    });

    it("adds, renames and deletes a category for an admin, the images filed under it following", () => {
        const kitchen = {name: "kitchen", title: "Kitchen"}, office = {name: "office", title: "Office"};
        const map = register([{path: "2/1", keywords: "kitchen*,oven"},
            {path: "2/2", keywords: "office*,kitchen*,kettle", staging: true}, {path: "2/3", keywords: "sock"},
            {path: "1/1", keywords: "kitchen*,still life"}],
            [{name: "2", title: "Objects", categories: [kitchen, office]}, {name: "1", title: "Arts"}]);
        const keywords = () => map.getImageMetadataList().map(image => image.keywords);
        const names = (subfolderName: string) => map.getSubfolderCategories(subfolderName).map(category => category.name);

        // Added after the others, unless it can't be one beside them.
        const dining = ImageMapSettingsUtil.toCategory("Dining Room");
        expect(ImageChoiceUtil.addCategory(map, "2", dining)).toBeUndefined();
        expect(map.getSubfolderCategories("2")).toEqual([kitchen, office, dining]);

        // Renamed in its place, every image under it following, offered or not; the other subfolder's are not its own.
        expect(ImageChoiceUtil.renameCategory(map, "2", "kitchen", ImageMapSettingsUtil.toCategory("Galley"))).toBeUndefined();
        expect(names("2")).toEqual(["galley", "office", "diningroom"]);
        expect(keywords()).toEqual(["galley*,oven", "office*,galley*,kettle", "sock", "kitchen*,still life"]);

        // Deleted, it is gone from the list and from every image.
        ImageChoiceUtil.removeCategory(map, "2", "galley");
        expect(names("2")).toEqual(["office", "diningroom"]);
        expect(keywords()).toEqual(["oven", "office*,kettle", "sock", "kitchen*,still life"]);
    });

    it("writes the settings back as their file holds them: each subfolder on a line, its images in the order shown", () => {
        const kitchen = {name: "kitchen", title: "Kitchen"}, office = {name: "office", title: "Office"};
        const map = register([{path: "2/5", keywords: "kitchen*,oven"}, {path: "1/2"},
            {path: "2/1", keywords: "office*,kitchen*,screen"}, {path: `${PROP_IMAGE_SUBFOLDER}/fixture-square`},
            {path: "1/7"}, {path: "2/30", keywords: "sock"}],
            [{name: "2", title: "Objects", categories: [kitchen, office]}, {name: "1", title: "Arts"}]);
        ImageChoiceUtil.moveItem(map, "2/30", 0);
        ImageChoiceUtil.setCategories(map, "2/30", ["office"]);
        // One whose path ends in no number can't be listed.
        const settings = ImageChoiceUtil.getSettings(map);
        expect(settings).toEqual({categoryTabsBySubfolder: {"1": [], "2": [kitchen, office]},
            orderedIndicesBySubfolder: {"1": [2, 7], "2": [30, 5, 1]},
            categoriesBySubfolderAndIndex: {"1": {"2": [], "7": []},
                "2": {"30": ["office"], "5": ["kitchen"], "1": ["office", "kitchen"]}}});
        expect(ImageMapSettingsUtil.getMapKey("OrderTestImageMap")).toBe("orderTestImageMap");
        const text = ImageMapSettingsUtil.serializeFile({orderTestImageMap: settings});
        expect(text).toBe(`{\n    "orderTestImageMap": {\n        "categoryTabsBySubfolder": {\n            "1": [],\n`
            + `            "2": [{"name": "kitchen", "title": "Kitchen"}, {"name": "office", "title": "Office"}]\n        },\n`
            + `        "orderedIndicesBySubfolder": {\n`
            + `            "1": [2, 7],\n            "2": [30, 5, 1]\n        },\n`
            + `        "categoriesBySubfolderAndIndex": {\n            "1": {"2": [], "7": []},\n`
            + `            "2": {"30": ["office"], "5": ["kitchen"], "1": ["office", "kitchen"]}\n        }\n    }\n}\n`);
        expect(JSON.parse(text)).toEqual({orderTestImageMap: settings});
    });
});

describe("with an image of each kind", () => {
    useFixturePictures();

    const setImage = (config: typeof CanvasObjectTypeConfig | typeof PropObjectTypeConfig, imagePath: string) =>
        config.canUserSetObjectMetadata(USER, {objectById: {}} as any, objectOf(PROP_TYPE_INDEX) as any,
            new SetObjectMetadataSignal(ROOM_ID, "x", ObjectMetadataKeyEnumMap.ImagePath, imagePath));

    it("a canvas shows only paintings, and a prop only everyday objects", () => {
        for (const object of [FIXTURE_PICTURES.square, FIXTURE_PICTURES.wide, FIXTURE_PICTURES.tall])
        {
            expect(setImage(PropObjectTypeConfig, object), object).toBe(true);
            expect(setImage(CanvasObjectTypeConfig, object), object).toBe(false);
        }
        expect(setImage(CanvasObjectTypeConfig, FIXTURE_PICTURES.painting)).toBe(true);
        expect(setImage(PropObjectTypeConfig, FIXTURE_PICTURES.painting)).toBe(false);
        for (const config of [CanvasObjectTypeConfig, PropObjectTypeConfig])
        {
            expect(setImage(config, "no/such/image")).toBe(false);
            expect(setImage(config, `${PROP_IMAGE_SUBFOLDER}/no-such-image`)).toBe(false);
        }
    });

    it("a user may change a prop's image and quarter-turns, and nothing else", () => {
        const setMetadata = (metadataKey: number, metadataValue: string) =>
            PropObjectTypeConfig.canUserSetObjectMetadata(USER, {objectById: {}} as any, objectOf(PROP_TYPE_INDEX) as any,
                new SetObjectMetadataSignal(ROOM_ID, "x", metadataKey, metadataValue));
        expect(setMetadata(ObjectMetadataKeyEnumMap.ImagePath, FIXTURE_PICTURES.wide)).toBe(true);
        expect(setMetadata(ObjectMetadataKeyEnumMap.QuarterTurns, QuarterTurnsUtil.encode(1))).toBe(true);
        // Not even a canvas's look, framed or not: a prop has none.
        for (const compositionIndex of PreEncodedCompositionIndexMap.Canvas.slice(0, 2))
        {
            expect(setMetadata(ObjectMetadataKeyEnumMap.InstancedMeshComposition,
                CompositionMetadataUtil.encodeIndexed(compositionIndex, 0))).toBe(false);
        }
        expect(setMetadata(ObjectMetadataKeyEnumMap.Label, "hello")).toBe(false);
    });

    it("pins a prop to its image's own size, turned with it, and leaves a canvas at any size", () => {
        const objects = [FIXTURE_PICTURES.square, FIXTURE_PICTURES.wide, FIXTURE_PICTURES.tall, FIXTURE_PICTURES.small];
        const imageMap = ImageMapUtil.getImageMap("PictureImageMap");
        for (const imagePath of objects)
        {
            const image = imageMap.getImageMetadataByPath(imagePath);
            const scale = PropObjectTypeConfig.util.getImageScale(imagePath, 0)!;
            expect(scale, imagePath).toEqual({x: image.width! / PICTURE_ATLAS_CELL_SIZE * PICTURE_ATLAS_CELL_WORLD_SIZE,
                y: image.height! / PICTURE_ATLAS_CELL_SIZE * PICTURE_ATLAS_CELL_WORLD_SIZE, z: 1});
            expect(PropObjectTypeConfig.util.getImageScale(imagePath, 3), imagePath).toEqual({x: scale.y, y: scale.x, z: 1});
            // A size a prop can have, and the one its metadata holds it to.
            expect(ObjectScaleUtil.sanitize(PROP_TYPE_INDEX, scale), imagePath).toEqual(scale);
            const metadata = {[ObjectMetadataKeyEnumMap.ImagePath]: new EncodableByteString(imagePath)};
            expect(ObjectScaleUtil.getFixedScale(PROP_TYPE_INDEX, metadata), imagePath).toEqual(scale);
            expect(ObjectScaleUtil.allowsScale(PROP_TYPE_INDEX, metadata, {x: 0.5, y: 0.5, z: 1}), imagePath)
                .toBe(scale.x == 0.5 && scale.y == 0.5);
            expect(ObjectScaleUtil.getFixedScale(CANVAS_TYPE_INDEX, metadata), imagePath).toBeUndefined();
        }
        expect(PropObjectTypeConfig.util.getImageScale(FIXTURE_PICTURES.painting, 0)).toBeUndefined();
        expect(PropObjectTypeConfig.util.getImageScale("no/such/image", 0)).toBeUndefined();
        const painting = {[ObjectMetadataKeyEnumMap.ImagePath]: new EncodableByteString(FIXTURE_PICTURES.painting)};
        expect(ObjectScaleUtil.allowsScale(CANVAS_TYPE_INDEX, painting, {x: 3.5, y: 0.5, z: 1})).toBe(true);
    });
});

function objectOf(objectTypeIndex: number, metadata: {[key: number]: string} = {},
    sourceUserID: string = USER.id): AddObjectSignal
{
    const encodableMetadata: {[key: number]: EncodableByteString} = {};
    for (const key of Object.keys(metadata))
        encodableMetadata[Number(key)] = new EncodableByteString(metadata[Number(key)]);
    return new AddObjectSignal(ROOM_ID, sourceUserID, "User One", objectTypeIndex, "x",
        new ObjectTransform({x: 10.5, y: 2, z: 4.5}, {x: 0, y: 0, z: 1}, {...UNIT_VEC3}), encodableMetadata);
}

function readManifest(): {subfolders: ImageMapSubfolderTab[], images: {path: string, author: string, title: string,
    keywords?: string, preserveScale?: boolean, source?: string, license?: string, disabled?: boolean, staging?: boolean,
    isNew?: boolean}[]}
{
    return JSON.parse(fs.readFileSync(path.join(PICTURES_DIR, "manifest.json"), "utf8"));
}

