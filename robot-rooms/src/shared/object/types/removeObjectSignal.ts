import BufferState from "../../networking/types/bufferState";
import EncodableData from "../../networking/types/encodableData";
import EncodableByteString from "../../networking/types/encodableByteString";

export default class RemoveObjectSignal extends EncodableData
{
    roomID: string;
    objectId: string;
    // The door a player leaves the room by, which the others see them walk into; empty for anything else. Only the
    // server names one (see ServerUserManager.removeUserFromRoom).
    exitDoorId: string;

    constructor(roomID: string, objectId: string, exitDoorId: string = "")
    {
        super();
        this.roomID = roomID;
        this.objectId = objectId;
        this.exitDoorId = exitDoorId;
    }

    encode(bufferState: BufferState)
    {
        new EncodableByteString(this.roomID).encode(bufferState);
        new EncodableByteString(this.objectId).encode(bufferState);
        new EncodableByteString(this.exitDoorId).encode(bufferState);
    }

    static decode(bufferState: BufferState): EncodableData
    {
        const roomID = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
        const objectId = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
        const exitDoorId = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
        return new RemoveObjectSignal(roomID, objectId, exitDoorId);
    }
}
