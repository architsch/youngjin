import Vec3 from "../../../../../math/types/vec3";

// The model every helper is, printed on its torso so that people see it is an AI.
export const HELPER_MODEL_NAME = "AI-Helper";

// Where a helper's body differs from a player's (see NpcCompositionCodec), in a player's part units (see
// UNIT_PLAYER_PART_LENGTH) about the body's middle, -z the way it looks. Its head is a box with a screen on its front
// for a face; its torso a short box, its top where a player's is, on a waist reaching down to where a player's bottom
// begins, and printed on its front and back, near its top (see HelperPrint).
const NpcCompositionConstants =
{
    headSize: {x: 4, y: 4, z: 4} as Vec3,
    screenSize: {x: 3.4, y: 3, z: 1} as Vec3,
    torsoSize: {x: 4, y: 5.75, z: 4} as Vec3,
    torsoTop: 3,
    waistWidth: 1.8,
    waistBottom: -6,
    waistColor: {x: 127, y: 127, z: 127} as Vec3,
    printSize: {x: 3.6, y: 2.25, z: 1} as Vec3,
    // How far below the torso's top the print begins.
    printTopMargin: 0.625,
    // How far the screen and the print stand off the faces they lie on.
    relief: 0.01,
};

export default NpcCompositionConstants;
