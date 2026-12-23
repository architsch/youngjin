export type PetEmotion = number;

// The state a pet is in, by its needs (see PetEmotionUtil.getEmotion). It is also what a thing near it stirs in it (see
// PetTasteUtil), and what its fixed words are filed under (see PetLineData). Told to browsers that may hold an older
// table, so never renumbered.
export const PetEmotionEnumMap: Record<string, PetEmotion> =
{
    // Unsad, with nothing else the matter: its joyful state, and that of a pet just generated.
    Glad: 0,
    // Nothing in particular.
    Plain: 1,
    Sad: 2,
    Angry: 3,
    Scared: 4,
    // Tired, or bored.
    Sleepy: 5,
}
