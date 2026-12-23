export type PetUpset = number;

// How shaken a pet is past what its needs tell (see PetShownState.upset): in a fight, a fright or tears, by what it is
// at or what a talk keeps it from, or just woken to answer someone. Told to browsers that may hold an older table, so
// never renumbered.
export const PetUpsetEnumMap: Record<string, PetUpset> =
{
    None: 0,
    Woken: 1,
    Fright: 2,
    Fight: 3,
    Grief: 4,
}
