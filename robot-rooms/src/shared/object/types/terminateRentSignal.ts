import BufferState from "../../networking/types/bufferState";
import EncodableData from "../../networking/types/encodableData";
import EncodableByteString from "../../networking/types/encodableByteString";

// A user asking to end their rent of the home a kiosk in their room names, before its time, for what is left of it
// paid back (see HomeRentServerUtil). Answered as an asking to rent is (see RentHomeResultSignal).
export default class TerminateRentSignal extends EncodableData
{
    roomID: string;
    objectId: string;

    constructor(roomID: string, objectId: string)
    {
        super();
        this.roomID = roomID;
        this.objectId = objectId;
    }

    encode(bufferState: BufferState)
    {
        new EncodableByteString(this.roomID).encode(bufferState);
        new EncodableByteString(this.objectId).encode(bufferState);
    }

    static decode(bufferState: BufferState): EncodableData
    {
        const roomID = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
        const objectId = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
        return new TerminateRentSignal(roomID, objectId);
    }
}
