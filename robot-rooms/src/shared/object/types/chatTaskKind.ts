export type ChatTaskKind = number;

// What a helper or a pet sets about doing after an answer of its own (see ChatTask). Told to browsers that may hold an
// older table, so never renumbered.
export const ChatTaskKindEnumMap: Record<string, ChatTaskKind> =
{
    // Going to a place, or a thing that stands still, and having a word there.
    Go: 1,
    // Likewise, as a guide to whoever asked: at a pace they keep up with, waiting for them when they fall behind.
    Lead: 2,
    // Going up to someone else (a person, a pet, a helper), having a word with them and keeping to them a while.
    Join: 3,
    // Keeping to whoever asked, wherever they go, until it excuses itself.
    Follow: 4,
    // Keeping away from whoever asked.
    Avoid: 5,
    Hop: 6,
    RunAbout: 7,
    // Giving up whatever an answer before had set it about.
    Stop: 8,
    // Going up to whoever asked, or to someone else their line names, and pressing up against them for a moment: a
    // pet's alone.
    Hug: 9,
    // Going up to someone else to tell them what whoever asked wants them told, which a pet or a helper answers; or
    // saying that it can't, where it finds no way to them.
    Tell: 10,
    // Going over to another pet and attacking it: a pet's alone, and only one it was found to attack if asked (see
    // PetBiddenAttackUtil).
    Attack: 11,
}
