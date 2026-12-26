import { RoomType } from "./roomType";

// Room list/search entry, without voxel or object content.
export default interface RoomListEntry
{
    id: string;
    roomType: RoomType;
    ownerUserID: string;
    ownerUserName: string;
    roomDesc: string; // What the room is, in an admin's words (see RoomDescUtil), or "" if nobody has said.
}
