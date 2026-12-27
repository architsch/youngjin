import pictureManifest from "../../../../../public/app/assets/pictures/manifest.json";
import ColorUtil from "../../../shared/math/util/colorUtil";
import StringUtil from "../../../shared/math/util/stringUtil";
import ChatThingSubject from "../../../shared/object/types/chatThingSubject";
import LabelTextUtil from "../../../shared/object/util/labelTextUtil";
import { LIGHT_COLOR_PALETTE_NAME } from "../../../shared/system/sharedConstants";
import ChatThing from "../types/chatThing";

// Picture keywords of things neither a helper nor a pet ever speaks of, at the game's maker's wish: Korea and its food.
export const UNSPOKEN_KEYWORDS: string[] = ["gimbap", "kimbap", "kimchi", "korean"];
// The pictures canvases and props show, as the picture map's manifest has them (see image_map.md), bundled with the
// server: each one's title and who made it. The maker's own pictures are credited to OWN_AUTHOR. Those with an
// unspoken keyword are left out, so that none is named.
const PICTURES = new Map((pictureManifest.images as {path: string, author: string, title: string, keywords?: string,
    disabled?: boolean}[]).filter(picture => !picture.disabled && !(picture.keywords ?? "").split(",")
    .some(keyword => UNSPOKEN_KEYWORDS.includes(keyword.trim()))).map(picture => [picture.path, picture]));
export const OWN_AUTHOR = "thingspool";
// A light's color by its hue, in degrees up to each bound, and past the last the first again; white when hardly
// colored, pale when only a little.
export const HUE_COLORS: {upTo: number, name: string}[] = [{upTo: 15, name: "red"}, {upTo: 45, name: "orange"},
    {upTo: 70, name: "yellow"}, {upTo: 165, name: "green"}, {upTo: 255, name: "blue"}, {upTo: 285, name: "purple"},
    {upTo: 345, name: "pink"}];
export const WHITE_SATURATION = 0.15;
export const PALE_SATURATION = 0.45;
// The words on a sign, said only when this short and plain.
export const SAYABLE_TEXT_MAX_LENGTH = 24;
const PLAIN_TEXT = /^[\p{L}\p{N} ,.!?&-]+$/u;
// Those on a door's plate, which people ask after it by, are told whatever they are, up to this length.
const TOLD_PLATE_MAX_LENGTH = 60;
// Words a thing's name keeps as they are in the middle of a sentence: names of peoples, places and brands.
export const PROPER_WORDS: string[] = ["Japanese", "Mexican", "Italian", "Chinese", "Macintosh"];

// The things placed in a room by name, as a helper or a pet is told of what is around it (see ChatSceneWordsUtil).
const ChatThingUtil =
{
    // The pictures told by name, as the manifest has each.
    getPictures: () =>
    {
        return [...PICTURES.values()];
    },
    // A picture's sort and name on a thing of a type that shows one (a canvas, a prop), whether or not it is told.
    namePicture: (objectType: string, picture: {title: string, author: string}): ChatThing | undefined =>
    {
        if (objectType == "Canvas")
        {
            return (picture.author == OWN_AUTHOR) ? {kind: "photo", name: `the photo '${picture.title}'`}
                : {kind: "art", name: `'${picture.title}' by ${picture.author}`};
        }
        return (objectType == "Prop") ? {kind: "object", name: `the ${toMidSentence(withoutHalf(picture.title))}`}
            : undefined;
    },
    // A thing's sort and name, if it has a name to be told by: a picture the manifest has, a lamp, a fan, a cannon, a
    // door, a mirror or a sign (a home's too, at the kiosk it is rented at).
    describe: (subject: ChatThingSubject): ChatThing | undefined =>
    {
        const picture = (subject.picture == undefined) ? undefined : PICTURES.get(subject.picture);
        const shown = (picture == undefined) ? undefined : ChatThingUtil.namePicture(subject.objectType, picture);
        if (shown != undefined)
            return shown;
        if (subject.objectType == "Lamp")
            return {kind: "lamp", name: `the ${nameLightColor(subject.color ?? 0)} lamp`};
        if (subject.objectType == "Door")
        {
            // (No brackets, which would make a link or a picture of a control of it.)
            const plate = StringUtil.toOneLine((subject.text ?? "").replace(/[<>]/g, " "), TOLD_PLATE_MAX_LENGTH);
            return {kind: "door", name: `the ${(plate.length > 0) ? `'${plate}' ` : ""}door`};
        }
        const text = LabelTextUtil.toName(subject.text ?? "");
        const words = (text.length > 0 && text.length <= SAYABLE_TEXT_MAX_LENGTH && PLAIN_TEXT.test(text))
            ? `'${text}' ` : "";
        if (subject.objectType == "Label")
            return {kind: "sign", name: `the ${words}sign`};
        if (subject.objectType == "ZoneRent")
            return {kind: "sign", name: `the ${words || "home "}sign`};
        if (subject.objectType == "Fan")
            return {kind: "fan", name: "the fan"};
        if (subject.objectType == "Cannon")
            return {kind: "cannon", name: "the cannon"};
        return (subject.objectType == "Mirror") ? {kind: "mirror", name: "the mirror"} : undefined;
    },
}

// A picture's title as said in the middle of a sentence: in lower case, but for names (see PROPER_WORDS) and words
// written in capitals (TV).
function toMidSentence(title: string): string
{
    return title.replace(/[A-Za-z][A-Za-z']*/g, word =>
        (PROPER_WORDS.includes(word) || !/^[A-Z][a-z']*$/.test(word)) ? word : word.toLowerCase());
}

// A title without the half of a thing it shows, one picture of two ("Wide TV First Half").
function withoutHalf(title: string): string
{
    return title.replace(/,?\s+(upper|lower|first|second|left|right)\s+half$/i, "");
}

// A light's color as said ("pale blue"), by its hue (see HUE_COLORS).
function nameLightColor(index: number): string
{
    const {x: r, y: g, z: b} = ColorUtil.paletteIndexToRGB(LIGHT_COLOR_PALETTE_NAME, index);
    const max = Math.max(r, g, b);
    const range = max - Math.min(r, g, b);
    const saturation = (max == 0) ? 0 : range / max;
    if (saturation < WHITE_SATURATION)
        return "white";
    const sector = (max == r) ? ((g - b) / range + 6) % 6 : (max == g) ? (b - r) / range + 2 : (r - g) / range + 4;
    const {name} = HUE_COLORS.find(({upTo}) => 60 * sector < upTo) ?? HUE_COLORS[0];
    return (saturation < PALE_SATURATION) ? `pale ${name}` : name;
}

export default ChatThingUtil;
