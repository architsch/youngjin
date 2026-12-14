import { DBRow } from "./dbRow";
import { RoomType } from "../../../../shared/room/types/roomType";

export default interface DBRoom extends DBRow
{
    id?: string;
    version: number;
    roomName: string; // (roomName == singlePlayerMode) if the room is a singleplayer room.
    roomType: RoomType;
    ownerUserID: string;
    ownerUserName: string;
    texturePackPath: string;
    prefs: string; // The room's atmosphere, as a handful of characters (see RoomPrefsUtil).
    roomDesc: string; // What the room is, in an admin's words (see RoomDescUtil).
}
