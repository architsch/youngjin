import { PetEmotion } from "./petEmotion";
import PetTraits from "./petTraits";

// Something a thing in a room shows, as pets take it (see PetTasteUtil). What common sense settles, every pet feels
// alike (everyone). The rest is a matter of taste: the sign the theme goes with, which a pet's own is drawn to or put
// off by (see PetZodiacUtil); what in a pet's nature warms it to the theme (above 0) or puts it off (below), for each
// level a trait is past its middle one; and what a pet that can't stand the theme feels at it.
type PetTheme = {everyone: PetEmotion}
    | {sign: number, leanings: {[trait in Exclude<keyof PetTraits, "zodiac">]?: number}, disliked: PetEmotion};

export default PetTheme;
