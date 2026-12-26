import RoomAPIClient from "../../networking/client/roomAPIClient";
import StringUtil from "../../../shared/math/util/stringUtil";
import ObjectMetadataEntryMap from "../../../shared/object/maps/objectMetadataEntryMap";
import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import RoomListEntry from "../../../shared/room/types/roomListEntry";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import RoomDescUtil from "../../../shared/room/util/roomDescUtil";
import { roomListDebugEnabledObservable } from "../../../shared/system/sharedObservables";

// How much of a description is shown, enough to know the room by.
const SHOWN_DESC_LENGTH = 20;

// The rooms the destination chooser lists, how it names them, and what it makes of what an admin types as the web page
// a door leads to.
const DoorDestinationUtil =
{
    // The hubs, newest first, whose description holds the phrase, or all of them for "". Undefined if they can't be had.
    loadHubs: async (descPhrase: string): Promise<RoomListEntry[] | undefined> =>
    {
        // Debug mode: dummy entries for testing list scrolling.
        if (roomListDebugEnabledObservable.peek())
            return makeDummyHubRooms().filter(({roomDesc}) => RoomDescUtil.includesPhrase(roomDesc, descPhrase));

        const response = await RoomAPIClient.getHubRoomListEntries(descPhrase);
        if (response.status < 200 || response.status >= 300 || !Array.isArray(response.data?.rooms))
            return undefined;
        return response.data.rooms;
    },
    shortenDesc: (roomDesc: string): string =>
    {
        if (roomDesc.length == 0)
            return "None";
        const start = StringUtil.truncateByCodePoints(roomDesc, SHOWN_DESC_LENGTH);
        return (start.length < roomDesc.length) ? `${start.trimEnd()}...` : roomDesc;
    },
    // A room in a line. roomID: "" for none. roomDesc: undefined where it isn't known.
    describeRoom: (roomID: string, roomDesc: string | undefined): string =>
    {
        if (roomID.length == 0)
            return "None";
        return (roomDesc == undefined) ? roomID : `${roomID} (Desc: ${DoorDestinationUtil.shortenDesc(roomDesc)})`;
    },
    // The address as the door would keep it; "" for nothing typed, which gives the door back to its room; undefined
    // for anything else that is no web page's address.
    readUrl: (typed: string): string | undefined =>
    {
        if (typed.trim().length == 0)
            return "";
        const url = ObjectMetadataEntryMap.preprocess(ObjectMetadataKeyEnumMap.DestinationUrl, typed);
        return (url.length > 0) ? url : undefined;
    },
}

// Debug-only dummy data, long enough that the list has to scroll.
const DEBUG_DUMMY_ROOM_TOTAL = 200;

function makeDummyHubRooms(): RoomListEntry[]
{
    const rooms: RoomListEntry[] = [];
    for (let i = 0; i < DEBUG_DUMMY_ROOM_TOTAL; ++i)
    {
        rooms.push({
            id: `dummy-room-${i}`,
            roomType: RoomTypeEnumMap.Hub,
            ownerUserID: "",
            ownerUserName: "",
            // One in three without a description, as a new hub is.
            roomDesc: (i % 3 == 0) ? "" : `Dummy room ${i}, made to test the list`,
        });
    }
    return rooms;
}

export default DoorDestinationUtil;
