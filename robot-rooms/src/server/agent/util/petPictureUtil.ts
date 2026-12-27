// (Registers the picture map, which is read here as this loads.)
import "../../../shared/graphics/image/maps/pictureImageMap";
import ImageMap from "../../../shared/graphics/image/types/imageMap";
import ImageMapUtil from "../../../shared/graphics/image/util/imageMapUtil";
import { CANVAS_IMAGE_SUBFOLDER } from "../../../shared/object/types/objectTypeConfig/canvasObjectTypeConfig";
import PetLineData from "../../../shared/object/types/petLineData";
import PetPictureWords from "../../../shared/object/types/petPictureWords";
import { PET_PICTURE_LINES } from "../data/petPictureLines";
import ChatThingUtil from "./chatThingUtil";

// How many of an object's keywords a pet reads out, which come first: as many as an agent is told (see AgentObjectUtil).
const WORDS_READ_OUT = 3;

const PetPictureUtil =
{
    // What pets say of the pictures things show (see PET_PICTURE_LINES), with the words of each picture told by name
    // (see ChatThingUtil, which tells none of a picture never spoken of) worked out here, so that no browser reads a
    // title or a keyword. builtKeywords: the map's keywords by path, where the map has just been built again and this
    // process holds the one before (see PetLinesBuilder).
    build: (builtKeywords?: {[imagePath: string]: string | undefined})
        : Pick<PetLineData, "pictures" | "pictureRemarks" | "pictureTemplates"> =>
    {
        const keywordsByPath = builtKeywords ?? Object.fromEntries(ImageMapUtil.getImageMap("PictureImageMap")
            .getImageMetadataList().map(({path, keywords}) => [path, keywords]));
        const pictures: {[imagePath: string]: PetPictureWords} = {};
        for (const picture of ChatThingUtil.getPictures().filter(({path}) => path in keywordsByPath))
        {
            const words = PetPictureUtil.getWords(picture, keywordsByPath[picture.path]);
            if (words != undefined)
                pictures[picture.path] = words;
        }
        return {pictures, pictureTemplates: PET_PICTURE_LINES.templates, pictureRemarks: Object.fromEntries(
            Object.entries(PET_PICTURE_LINES.kinds).map(([kind, {lines}]) => [kind, lines]))};
    },
    // A picture's own words: its name, title and maker as helpers and pets are told them, its first keywords, and its
    // kinds, by its keywords as the picture map has them (see ImageMetadata.keywords; a painting's are its title and
    // its maker's name, whole).
    getWords: (picture: {path: string, title: string, author: string}, keywords: string | undefined)
        : PetPictureWords | undefined =>
    {
        const objectType = (ImageMap.getSubfolderName(picture.path) == CANVAS_IMAGE_SUBFOLDER) ? "Canvas" : "Prop";
        const thing = ChatThingUtil.namePicture(objectType, picture);
        if (thing == undefined)
            return undefined;
        const own = ImageMap.getOwnKeywords(keywords);
        const shown = new Set([...ImageMap.getCategories(keywords), ...own].flatMap(word => word.split(/[^a-z0-9]+/)));
        // (A keyword with no vowel is an abbreviation: TV, PC.)
        const said = own.slice(0, WORDS_READ_OUT).map(word => /^[b-df-hj-np-tv-xz]+$/.test(word) ? word.toUpperCase() : word);
        const slots: {[slot: string]: string} = (thing.kind != "object") ? {title: picture.title}
            : {thing: thing.name, ...((said.length > 0) ? {word: said[0], words: said.join(", ")} : {})};
        if (thing.kind == "art")
            slots.author = picture.author;
        const {kinds} = PET_PICTURE_LINES;
        return {sort: thing.kind, slots, kinds: Object.keys(kinds).filter(kind => kinds[kind].words.some(word => shown.has(word)))};
    },
}

export default PetPictureUtil;
