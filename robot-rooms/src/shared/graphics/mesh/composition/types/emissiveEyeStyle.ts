export type EmissiveEyeStyle = number;

// How a face's eyes are drawn (see EmissiveGlyph), as the shader reads them, so never renumbered. Fewer than
// EMISSIVE_ANIMATION_STEP, which the animations are packed above.
export const EmissiveEyeStyleEnumMap: Record<string, EmissiveEyeStyle> =
{
    Round: 0,
    // Cut aslant from above, each lower toward the other: a scowl.
    Slanted: 1,
    // An "X" each.
    Crossed: 2,
    // Squeezed shut in an arch, as in a laugh.
    Arched: 3,
    Heart: 4,
    Star: 5,
    // Cut aslant from above, each higher toward the other: a worry.
    Worried: 6,
}
