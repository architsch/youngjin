import Vec3 from "../../math/types/vec3";

// A force emitter's stream as it leaves its face (see PhysicsForceUtil): the middle of the face, the way it blows
// (along one of the world's axes), the face's two axes with its size along them, and the emitter's settings.
export type PhysicsForceStream = {
    face: Vec3,
    normal: Vec3,
    right: Vec3,
    up: Vec3,
    width: number,
    height: number,
    acceleration: number,
    range: number,
    // How far its middle line gets before a block stops it: its range at most.
    reach: number,
};
