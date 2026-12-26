import RoomVolume from "../../../shared/room/types/roomVolume";

// A zone on a plan of a room (see ZoneGrid), whatever it is a zone of.
export default interface ZoneGridItem
{
    id: string;
    blocks: RoomVolume;
    name: string; // written across it; "" for a zone that has none
    color: "red" | "green" | "gray";
}
