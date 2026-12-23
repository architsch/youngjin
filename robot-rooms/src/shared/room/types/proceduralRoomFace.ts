import Vec3 from "../../math/types/vec3";

// A side of a block that a procedural room may put something on (see ProceduralRoomPlacementUtil): its middle, the way
// it faces, and which of the grid's quads it is.
export default interface ProceduralRoomFace
{
    center: Vec3;
    dir: Vec3;
    quadIndex: number;
}
