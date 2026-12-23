export type PetEmotionShift = number;

// How an answer of its own changed what a pet feels, as the answer itself says (see ChatReplyUtil): one of its emotional
// needs roused or settled (see PetEmotionUtil.getShift). Told to the browser that plays the pet, where 0 is none (see
// PetChatSignal), so never renumbered.
export const PetEmotionShiftEnumMap: Record<string, PetEmotionShift> =
{
    // Its anger, up and down.
    Annoyed: 1,
    Soothed: 2,
    // Its horror.
    Spooked: 3,
    Reassured: 4,
    // Its fatigue.
    Bored: 5,
    Thrilled: 6,
    // Its sadness.
    Saddened: 7,
    Cheered: 8,
}
