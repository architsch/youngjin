import Vec3 from "../../math/types/vec3";

// A type whose objects are attached to a voxel face (see ObjectAttachmentUtil).
export type ObjectAttachmentConfig = {
    // Facings the object may take, each the normal of the face it rests on: +y stands on a floor or on the
    // room's roof, -y hangs from a ceiling, and the horizontal axes hang on walls.
    allowedDirections: Vec3[],
    // Whether a move turns the object a quarter where it fits under the pointer no other way (see
    // ObjectAttachmentEditGizmos): for a type that can't be resized to fit instead. Absent, it never does.
    turnsToFit?: boolean,
    // Whether the object stands out from its face, its whole depth in front of it (a figure on a floor), and
    // needs that much open room there. Absent, it lies flat on the face.
    standsOut?: boolean,
    // Whether the object, standing out from its face, may stand on others that lie flat there, whichever of them came
    // first. Absent, it overlaps no other.
    standsOnFlat?: boolean,
    // Whether the object, standing on a floor whose block is removed, steps to a floor nearby instead of going with it
    // (see ObjectAttachmentUtil.findSpotSteppingAside). Absent, it goes with the block.
    stepsAside?: boolean,
};
