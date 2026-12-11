// The kinds of room a helper or a pet answers in, as its reply is told where it is (see ChatSceneWordsUtil): the Main
// Hub, a guest room (a hub with a door to the Main Hub), another hub, a room a player made, and a single-player room.
export const CHAT_ROOM_KINDS = ["mainHub", "guestRoom", "hub", "players", "singlePlayer"] as const;
export type ChatRoomKind = typeof CHAT_ROOM_KINDS[number];
