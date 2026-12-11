export type EmissiveMouthStyle = number;

// How a face's mouth is drawn (see EmissiveGlyph), as the shader reads it, so never renumbered.
export const EmissiveMouthStyleEnumMap: Record<string, EmissiveMouthStyle> =
{
    // A crescent as deep as its curve, or a level line.
    Curved: 0,
    // An "O".
    Round: 1,
    // Open wide, flat on top and round below.
    Grin: 2,
    // A wavering line.
    Wavy: 3,
}
