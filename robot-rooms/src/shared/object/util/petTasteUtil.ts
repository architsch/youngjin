import StringUtil from "../../math/util/stringUtil";
import ObjectTypeConfigMap from "../maps/objectTypeConfigMap";
import PetThemeMap from "../maps/petThemeMap";
import AddObjectSignal from "../types/addObjectSignal";
import { ObjectMetadataKeyEnumMap } from "../types/objectMetadataKey";
import { PetEmotionEnumMap } from "../types/petEmotion";
import PetTheme from "../types/petTheme";
import PetThingFeeling from "../types/petThingFeeling";
import PetTraits from "../types/petTraits";
import { PET_TRAIT_LEVELS } from "./petIdentityUtil";
import PetZodiacUtil from "./petZodiacUtil";

// How much each thing weighs in how a pet takes to a theme that is a matter of taste: its sign first, then what it is
// like, then luck. A score past TASTE either way is a love or a loathing, as strong as can be from STRONG_TASTE; in
// between, the theme is nothing to it.
export const TASTE_SIGN_WEIGHT = 2;
export const TASTE_LUCK_WEIGHT = 0.75;
export const TASTE = 1.5;
export const STRONG_TASTE = 3;

// What the things in a room stir in a pet (see PetThemeMap for what they show): decided by its sign and its nature
// alone, so the same every time, and the same for any two pets alike in both.
const PetTasteUtil =
{
    // The luck of a pet of such a sign and nature with a theme, from -1 to 1: no reason to it, but always the same.
    getLuck: (traits: PetTraits, name: string): number =>
    {
        const nature = [traits.zodiac, traits.dependence, traits.sociability, traits.aggressiveness, traits.bravery,
            traits.curiosity].join(",");
        return (((StringUtil.getHashCode(`${nature}>${name}`) % 2001) + 2001) % 2001) / 1000 - 1;
    },
    // How it takes to a theme that is a matter of taste (see PetTheme), by that theme's name.
    getScore: (traits: PetTraits, name: string, theme: Extract<PetTheme, {sign: number}>): number =>
    {
        const middleLevel = 0.5 * (PET_TRAIT_LEVELS - 1);
        let score = TASTE_SIGN_WEIGHT * PetZodiacUtil.getPull(traits.zodiac, theme.sign);
        for (const trait of Object.keys(theme.leanings) as (keyof typeof theme.leanings)[])
            score += (theme.leanings[trait] ?? 0) * (traits[trait] - middleLevel);
        return score + TASTE_LUCK_WEIGHT * PetTasteUtil.getLuck(traits, name);
    },
    // What a theme stirs in it: what it stirs in every pet, in full; and else gladness at one it loves, or what one it
    // can't stand makes a pet feel. Nothing at one it takes neither way, nor at one there is no telling of here.
    getFeeling: (traits: PetTraits, name: string): PetThingFeeling | undefined =>
    {
        const theme = PetThemeMap.getTheme(name);
        if (theme == undefined)
            return undefined;
        if ("everyone" in theme)
            return {emotion: theme.everyone, strength: 1, theme: name};
        const score = PetTasteUtil.getScore(traits, name, theme);
        if (Math.abs(score) < TASTE)
            return undefined;
        return {emotion: (score > 0) ? PetEmotionEnumMap.Glad : theme.disliked,
            strength: Math.min(1, Math.abs(score) / STRONG_TASTE), theme: name};
    },
    // What a thing placed in a room stirs in it, by the thing's type and the picture it shows: the first of its themes
    // that every pet takes alike, and else the one this pet takes most strongly.
    getStirred: (traits: PetTraits, obj: AddObjectSignal): PetThingFeeling | undefined =>
    {
        const objectType = ObjectTypeConfigMap.getConfigByIndex(obj.objectTypeIndex).objectType;
        const imagePath = obj.metadata[ObjectMetadataKeyEnumMap.ImagePath]?.str ?? "";
        let strongest: PetThingFeeling | undefined = undefined;
        for (const name of PetThemeMap.getThemesOf(objectType, imagePath))
        {
            const feeling = PetTasteUtil.getFeeling(traits, name);
            if (feeling == undefined)
                continue;
            if (PetTasteUtil.isForEveryone(name))
                return feeling;
            if (strongest == undefined || feeling.strength > strongest.strength)
                strongest = feeling;
        }
        return strongest;
    },
    // Whether every pet takes a theme alike, whatever it is like.
    isForEveryone: (name: string): boolean =>
    {
        const theme = PetThemeMap.getTheme(name);
        return theme != undefined && "everyone" in theme;
    },
    // How much of what a thing stirs reaches a pet so far from it, of how far anything reaches it at all: all of it
    // right beside the thing, most of it for much of the way, none from the reach on.
    getNearness: (distance: number, reach: number): number =>
    {
        return (reach > 0) ? Math.max(0, 1 - (distance / reach) ** 2) : 0;
    },
}

export default PetTasteUtil;
