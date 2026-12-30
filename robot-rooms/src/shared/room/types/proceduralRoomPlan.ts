import ProceduralRoomSpace from "./proceduralRoomSpace";
import RoomVolume from "./roomVolume";

// A procedural room as planned, before any of it is carved (see ProceduralRoomLayoutUtil).
export default interface ProceduralRoomPlan
{
    // Every open space: the plaza, the hall the entrance opens into it by, the walks round it on each storey, and the
    // rooms behind those.
    areas: ProceduralRoomSpace[];
    // The plaza, as high as both storeys, and the hall's ground storey, which whoever comes in crosses.
    plaza?: RoomVolume;
    arrival?: RoomVolume;
    // The rooms, among them.
    rooms: ProceduralRoomSpace[];
    // The openings in the rooms' fronts, one each, in the order of the rooms.
    openings: ProceduralRoomSpace[];
    // The windows, through the room's boundary wall.
    windows: ProceduralRoomSpace[];
    // The steps of the flights up from the plaza, built once everything is carved.
    steps: ProceduralRoomSpace[];
    // The plaza's centrepiece, built as the steps are: a basin on its floor, the pool sunk into that, and the column
    // standing in the pool, bottom to top.
    basin?: ProceduralRoomSpace;
    pool?: ProceduralRoomSpace;
    column: ProceduralRoomSpace[];
    // The holes in the ceiling.
    skylights: ProceduralRoomSpace[];
    // The spot right under the middle of one of them, on the floor of a room upstairs, for a fan that blows whoever
    // steps on it up through the hole.
    updraft?: RoomVolume;
    // Kept clear of whatever would stand in the way: the hall's ground storey, and round each flight of steps and the
    // updraft.
    reserved: RoomVolume[];
}
