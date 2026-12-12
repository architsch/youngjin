import { HUB_ROOM_ID_KEYWORD } from "../../system/sharedConstants";

// Firestore document ids: exactly 20 letters and digits, as every stored room's id is, and no single-player mode's (see
// SinglePlayerModeConfigMap).
const ROOM_ID_PATTERN = /^[A-Za-z0-9]{20}$/;

const RoomIdUtil =
{
    isRoomID: (text: string): boolean =>
    {
        return ROOM_ID_PATTERN.test(text);
    },
    // Whether it is what the game's address may end with: a room's id, or the keyword for a hub.
    isRoomAddress: (text: unknown): text is string =>
    {
        return typeof text == "string" && (RoomIdUtil.isRoomID(text) || text == HUB_ROOM_ID_KEYWORD);
    },
}

export default RoomIdUtil;
