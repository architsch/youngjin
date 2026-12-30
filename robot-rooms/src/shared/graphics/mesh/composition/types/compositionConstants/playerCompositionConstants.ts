// Grid square size; parts are authored in whole grid units (see PlayerCompositionBuilder).
export const UNIT_PLAYER_PART_LENGTH = 0.125;

// Cylinder diameter whose cross-section passes through the corners of the equivalent box (so round and
// square parts are interchangeable), and how far it extends past the box's side (see PlayerHead's eye holder).
export const SAFE_PLAYER_PART_CIRCLE_DIAMETER_IN_UNITS = 2 * Math.sqrt(5);
export const SAFE_PLAYER_PART_CIRCLE_STICK_OUT_LENGTH_IN_UNITS = Math.sqrt(5) - 2;

// The middle of the head's underside, which it tilts about, in units over the body's middle: about any lower point it
// would sink deeper into the torso.
export const PLAYER_HEAD_PIVOT_IN_UNITS = 4;
// How far up or down the head tilts, in radians: to about where its chin meets the torso.
export const PLAYER_HEAD_MAX_TILT = 0.5;
// How far the neck goes on up into the head, in units, so that no gap opens between them where a tilt lifts the head.
export const PLAYER_NECK_RISE_IN_UNITS = 1;

// How many of each part's shapes, the first ones, are anyone's; the rest have to be bought (see PlayerShapeItemUtil).
export const NUM_FREE_PLAYER_PART_TYPES = 3;

const PlayerCompositionConstants: PlayerCompositionConstantsType = {
    numTypes: {
        "head": 6,
        "ear": 6,
        "hat": 6,
        "torso": 6,
        "arm": 6,
        "bottom": 6,
    },
}

interface PlayerCompositionConstantsType
{
    numTypes: {[partTypeName: string]: number};
}

export default PlayerCompositionConstants;