export type PetSpeechTone = number;

// What a pet's words are, as its bubble shows them (see PetGameObject): anyone's, a warning that it is dying or out of
// battery, colored as one, or its answer to a line of whoever it is turned to (see PetShownState.targetId). Told to
// browsers that may hold an older table, so never renumbered.
export const PetSpeechToneEnumMap: Record<string, PetSpeechTone> =
{
    Normal: 0,
    Dying: 1,
    Powerless: 2,
    Answer: 3,
}
