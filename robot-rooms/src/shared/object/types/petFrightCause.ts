export type PetFrightCause = number;

// What put a pet in a fright (see PetShownState.frightCause): a cannon ball that burst or bounced near it, someone a
// fan's wind threw about, two other pets' fight, a pet that set on it, or the rain or the snow coming down on it. Told to
// a server that may hold an older table, so never renumbered.
export const PetFrightCauseEnumMap: Record<string, PetFrightCause> =
{
    None: 0,
    Burst: 1,
    Bounce: 2,
    Gust: 3,
    Fight: 4,
    Attack: 5,
    Rain: 6,
    Snow: 7,
}
