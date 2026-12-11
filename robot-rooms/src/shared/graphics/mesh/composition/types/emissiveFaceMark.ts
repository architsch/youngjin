export type EmissiveFaceMark = number;

// What a face shows besides its eyes and mouth (see EmissiveGlyph), each a bit of its marks, as the shader reads them, so
// never renumbered.
export const EmissiveFaceMarkEnumMap: Record<string, EmissiveFaceMark> =
{
    // Running down from under each eye.
    Tears: 1,
    // A glow on each cheek.
    Blush: 2,
    // One eye shut in an arch.
    Wink: 4,
    // One eye larger than the other, and the mouth aslant.
    Askew: 8,
    // Its eyes turned up to one side, and its mouth drawn aside.
    Glance: 16,
}
