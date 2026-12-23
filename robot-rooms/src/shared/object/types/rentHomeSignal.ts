import BufferState from "../../networking/types/bufferState";
import EncodableData from "../../networking/types/encodableData";
import EncodableByteString from "../../networking/types/encodableByteString";
import EncodableRaw4ByteNumber from "../../networking/types/encodableRaw4ByteNumber";

// A user asking to rent the home a kiosk in their room names, or, if it is theirs, to extend their rent of it (see
// HomeRentServerUtil).
export default class RentHomeSignal extends EncodableData
{
    roomID: string;
    objectId: string;
    // What they were shown it costs (nothing, to extend a rent), and the most they are charged.
    dollars: number;

    constructor(roomID: string, objectId: string, dollars: number)
    {
        super();
        this.roomID = roomID;
        this.objectId = objectId;
        this.dollars = dollars;
    }

    encode(bufferState: BufferState)
    {
        new EncodableByteString(this.roomID).encode(bufferState);
        new EncodableByteString(this.objectId).encode(bufferState);
        new EncodableRaw4ByteNumber(this.dollars).encode(bufferState);
    }

    static decode(bufferState: BufferState): EncodableData
    {
        const roomID = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
        const objectId = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
        const dollars = (EncodableRaw4ByteNumber.decode(bufferState) as EncodableRaw4ByteNumber).n;
        return new RentHomeSignal(roomID, objectId, dollars);
    }
}
