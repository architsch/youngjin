export type FaceExpression = number;

// The face a pet's screen shows (see FaceGlyphUtil), as whoever plays it shows the room. Told to browsers that may hold
// an older table, so never renumbered.
export const FaceExpressionEnumMap: Record<string, FaceExpression> =
{
    // Eyes open, mouth level.
    Neutral: 0,
    // Mouth curved up, and down.
    Happy: 1,
    Sad: 2,
    // Eyes wide, mouth an "O".
    Surprised: 3,
    // Eyes shut, mouth level.
    Asleep: 4,
    // Eyes slanted in toward each other, mouth curved down.
    Angry: 5,
    // Eyes an "X" each, mouth an "O".
    Panicked: 6,
    // Nothing: a dark screen.
    Off: 7,
    // Eyes squeezed shut, mouth open wide.
    Laughing: 8,
    // Eyes hearts, mouth curved up.
    Loving: 9,
    // Eyes worried, tears running, mouth curved down.
    Crying: 10,
    // Eyes wide and worried, mouth wavering.
    Scared: 11,
    // One eye larger than the other, mouth wavering.
    Confused: 12,
    // Eyes squeezed shut over blushing cheeks, a small smile.
    Shy: 13,
    // One eye shut, mouth curved up.
    Winking: 14,
    // Eyes stars, mouth open wide.
    Excited: 15,
    // Eyes turned up to one side, mouth drawn aside.
    Thinking: 16,
    // Eyes half shut, mouth level.
    Bored: 17,
}
