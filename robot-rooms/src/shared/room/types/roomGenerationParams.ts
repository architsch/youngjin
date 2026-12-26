import RoomVolume from "./roomVolume";

// What a room is generated from (see RoomGenerationUtil, whose getDefaultParams makes the one every new room is): the
// blocks it has. Everywhere else it is open.
export default interface RoomGenerationParams
{
    // Filled with blocks throughout. The room's boundary walls are zones like any other.
    filledZones: RoomVolume[];
    // Whether a layer of blocks parts the two storeys, as the upper one's floor.
    hasStoreyFloor: boolean;
    // Whether the topmost layer is one of blocks. Without them, nothing is over the room but the sky.
    hasCeiling: boolean;
}
