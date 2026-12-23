import pictureManifest from "../../../../../public/app/assets/pictures/manifest.json";
import PetTheme from "../../../shared/object/types/petTheme";
import PetThemeData from "../../../shared/object/types/petThemeData";
import PetZodiacUtil from "../../../shared/object/util/petZodiacUtil";
import { PET_PICTURE_THEMES, PET_THEMES, UNSPOKEN_KEYWORDS } from "../data/petThemes";

const PetThemeUtil =
{
    // What the things in a room show to pets, as whoever plays one takes it (see PetThemeMap): the themes as written
    // (see petThemes.ts), and each picture's worked out here from its keywords, so that no browser reads a keyword. A
    // picture that isn't in use, or that shows what is never spoken of (see UNSPOKEN_KEYWORDS), has none.
    build: (): PetThemeData =>
    {
        const names = Object.keys(PET_THEMES);
        const themes: {[theme: string]: PetTheme} = {};
        const objectTypes: {[objectType: string]: string[]} = {};
        const themeByKeyword = new Map<string, string>();
        for (const name of names)
        {
            const source = PET_THEMES[name];
            themes[name] = ("everyone" in source) ? {everyone: source.everyone}
                : {sign: getSign(source.sign), leanings: source.leanings, disliked: source.disliked};
            for (const objectType of source.objectTypes ?? [])
                (objectTypes[objectType] ??= []).push(name);
            for (const keyword of source.keywords)
                themeByKeyword.set(keyword, name);
        }
        const pictures: {[imagePath: string]: string[]} = {};
        for (const picture of pictureManifest.images as {path: string, keywords?: string, disabled?: boolean}[])
        {
            const keywords = PetThemeUtil.getKeywords(picture);
            if (picture.disabled || keywords.some(keyword => UNSPOKEN_KEYWORDS.includes(keyword)))
                continue;
            const shown = new Set([...keywords.map(keyword => themeByKeyword.get(keyword)),
                ...(PET_PICTURE_THEMES[picture.path] ?? [])]);
            pictures[picture.path] = names.filter(name => shown.has(name));
        }
        return {themes, pictures, objectTypes};
    },
    // A picture's keywords, as its entry in the picture map's manifest lists them.
    getKeywords: (picture: {keywords?: string}): string[] =>
    {
        return (picture.keywords ?? "").split(",").map(keyword => keyword.trim()).filter(keyword => keyword.length > 0);
    },
}

function getSign(name: string): number
{
    const sign = PetZodiacUtil.getSign(name);
    if (sign == undefined)
        throw new Error(`PetThemeUtil :: "${name}" is no zodiac sign`);
    return sign;
}

export default PetThemeUtil;
