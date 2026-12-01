import Vec3 from "../../math/types/vec3";

// A player as a pet sees them (see PetSurroundings): whose, by what name, their player's object, where their feet are,
// and whether they play in first person now: not in edit mode, nor with a page open over the game, nor away.
type PetPersonSighting = {
    userID: string,
    name: string,
    objectId: string,
    at: Vec3,
    playing: boolean,
};

export default PetPersonSighting;
