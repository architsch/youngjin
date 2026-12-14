import App from "../../app";
import RoomAPIClient from "../../networking/client/roomAPIClient";
import { notificationMessageObservable } from "../../system/clientObservables";
import RoomDescUtil from "../../../shared/room/util/roomDescUtil";
import createDeferredSave from "./deferredSave";

// What an admin says the current room is (see RoomDescPanel): changed at once in this browser's copy of the room, which
// a file saved of it is written from, and on the server after a delay.
const RoomDescEditUtil =
{
    getRoomDesc: (): string =>
    {
        return App.getCurrentRoom()?.roomDesc ?? "";
    },
    setRoomDesc: (roomDesc: string) =>
    {
        const room = App.getCurrentRoom();
        if (!room)
            return;
        room.roomDesc = RoomDescUtil.canonicalize(roomDesc);
        trySave(room.roomDesc, room.id);
    },
}

const trySave = createDeferredSave((roomDesc: string, roomID: string) => {
    RoomAPIClient.changeRoomDesc(roomDesc, roomID).then(response => {
        if (response.status < 200 || response.status >= 300)
            notificationMessageObservable.set("Failed to update the room's description.");
    });
}, (_roomDesc, roomID) => roomID);

export default RoomDescEditUtil;
