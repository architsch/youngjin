/** The in-memory rooms the server harness's DB mocks read and write. */
import Room from "../../../src/shared/room/types/room";
import { RoomType, RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { createTestRoom } from "./roomContent";

// ─── In-memory stores ────────────────────────────────────────────────────────

interface StoredRoom
{
    id: string;
    roomType: RoomType;
    ownerUserID: string;
    ownerUserName: string;
    texturePackPath: string;
    prefs: string;
    roomDesc: string;
    room: Room; // Full Room object with voxelGrid
}

export const roomStore: {[roomID: string]: StoredRoom} = {};

export function resetStores(): void
{
    for (const k in roomStore) delete roomStore[k];
}

// ─── Helper: create a test room in the store ─────────────────────────────────

// Idempotent: returns an existing room rather than wiping mutations (call resetStores() for a fresh one).
export function seedRoom(
    roomID: string,
    roomType: RoomType = RoomTypeEnumMap.Hub,
): Room
{
    const existing = roomStore[roomID];
    if (existing) return existing.room;

    const roomName = roomType === RoomTypeEnumMap.SinglePlayer ? "tutorial" : "";
    const room = createTestRoom(roomID, roomName, roomType);
    roomStore[roomID] = {
        id: roomID,
        roomType,
        ownerUserID: "",
        ownerUserName: "",
        texturePackPath: room.texturePackPath,
        prefs: room.prefs,
        roomDesc: room.roomDesc,
        room,
    };
    return room;
}
