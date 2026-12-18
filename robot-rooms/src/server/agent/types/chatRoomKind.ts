// The kinds of room a helper or a pet answers in, as its reply is told where it is (see ChatSceneWordsUtil): the Main
// Hub, a guest room and an apartment room, each known by its description (see RoomDescUtil), another hub, a room a player
// made, and a single-player room.
export const CHAT_ROOM_KINDS = ["mainHub", "guestRoom", "apartmentRoom", "hub", "players", "singlePlayer"] as const;
export type ChatRoomKind = typeof CHAT_ROOM_KINDS[number];
