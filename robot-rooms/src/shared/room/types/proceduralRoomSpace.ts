import RoomPalette from "./roomPalette";
import RoomVolume from "./roomVolume";

// One volume of a procedural room's plan, with the textures it is finished in (see ProceduralRoomPlan).
export default interface ProceduralRoomSpace
{
    volume: RoomVolume;
    palette: RoomPalette;
}
