import StringUtil from "../../math/util/stringUtil";
import { ROOM_DESC_MAX_LENGTH } from "../../system/sharedConstants";
import { RoomMark } from "../types/roomMark";

// The words that mark a room wherever its description holds them, letter case aside.
export const ROOM_MARK_WORDS: {[mark in RoomMark]: string} = {mainHub: "main hub", guestRoom: "guest room",
    apartmentRoom: "apartment room"};
// Likewise on the plate of a door that leads to it ("Apartment 1").
const PLATE_MARK_WORDS: typeof ROOM_MARK_WORDS = {...ROOM_MARK_WORDS, apartmentRoom: "apartment"};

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
    getMark: (roomDesc: string): RoomMark | undefined => findMark(roomDesc, ROOM_MARK_WORDS),
    // What the words on a door's plate mark the room behind it as.
    getPlateMark: (plate: string): RoomMark | undefined => findMark(plate, PLATE_MARK_WORDS),
    // Whether it holds what someone searches for, letter case and the spaces around the phrase aside. Any holds "".
    includesPhrase: (roomDesc: string, phrase: string): boolean =>
    {
        return roomDesc.toLowerCase().includes(phrase.trim().toLowerCase());
    },
}

function findMark(text: string, words: typeof ROOM_MARK_WORDS): RoomMark | undefined
{
    const line = RoomDescUtil.canonicalize(text).toLowerCase();
    return (Object.keys(words) as RoomMark[])
        .map(mark => ({mark, at: line.indexOf(words[mark])}))
        .filter(({at}) => at >= 0)
        .sort((a, b) => a.at - b.at)[0]?.mark;
}

export default RoomDescUtil;
