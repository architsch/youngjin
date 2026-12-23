import { PetEmotion } from "../../../shared/object/types/petEmotion";
import PetTraits from "../../../shared/object/types/petTraits";

// A theme as it is written down (see petThemes.ts): the picture keywords that show it, the types of object that are it
// whatever they show, and how pets take it (see PetTheme), its sign by name.
type PetThemeSource = {keywords: string[], objectTypes?: string[]} & ({everyone: PetEmotion}
    | {sign: string, leanings: {[trait in Exclude<keyof PetTraits, "zodiac">]?: number}, disliked: PetEmotion});

export default PetThemeSource;
