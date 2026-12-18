import StringUtil from "../../math/util/stringUtil";
import { ROOM_DESC_MAX_LENGTH } from "../../system/sharedConstants";
import { RoomMark } from "../types/roomMark";

// The words that mark a room wherever its description holds them, letter case aside.
export const ROOM_MARK_WORDS: {[mark in RoomMark]: string} = {mainHub: "main hub", guestRoom: "guest room",
    apartmentRoom: "apartment room"};

// A room's description (see DBRoom): what the room is in an admin's words, which its helpers and pets are told, and by
// which they know the Main Hub, a guest room and an apartment room (see ChatSceneWordsUtil).
const RoomDescUtil =
{
    // As a description is stored: one line, of at most ROOM_DESC_MAX_LENGTH.
    canonicalize: (roomDesc: string): string =>
    {
        return StringUtil.toOneLine(roomDesc, ROOM_DESC_MAX_LENGTH);
    },
    // One holding the words of several marks has the one it names first ("Main hub, with doors to the guest rooms").
    getMark: (roomDesc: string): RoomMark | undefined =>
    {
        const text = RoomDescUtil.canonicalize(roomDesc).toLowerCase();
        return (Object.keys(ROOM_MARK_WORDS) as RoomMark[])
            .map(mark => ({mark, at: text.indexOf(ROOM_MARK_WORDS[mark])}))
            .filter(({at}) => at >= 0)
            .sort((a, b) => a.at - b.at)[0]?.mark;
    },
}

export default RoomDescUtil;
