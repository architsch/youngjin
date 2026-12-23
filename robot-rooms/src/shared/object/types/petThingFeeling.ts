import { PetEmotion } from "./petEmotion";

// What a thing stirs in a pet (see PetTasteUtil): the emotion, how strongly (up to 1), and the theme that does it.
type PetThingFeeling = {
    emotion: PetEmotion,
    strength: number,
    theme: string,
};

export default PetThingFeeling;
