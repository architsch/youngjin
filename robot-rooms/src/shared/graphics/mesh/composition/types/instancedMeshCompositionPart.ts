import Vec3 from "../../../../math/types/vec3";

export default interface InstancedMeshCompositionPart
{
    geometryId: string,
    materialId: string,
    dir: Vec3,
    offset: Vec3,
    scale: Vec3,
    up?: Vec3, // What is up for it, in the frame its dir is in: its object's up unless it says (see InstancedPartUtil).
    [key: string]: any, // arbitrary optional properties
}
