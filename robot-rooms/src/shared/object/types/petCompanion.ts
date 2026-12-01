import Vec3 from "../../math/types/vec3";

// Someone a pet may keep to (see PetBehaviorUtil): by their user's id ("" for someone building whose id it doesn't know)
// and their player's object id, if it sees one; and where it keeps to them: where they last built, while they are
// building, and else where they stand.
type PetCompanion = {
    userID: string,
    objectId: string,
    at: Vec3,
    building: boolean,
};

export default PetCompanion;
