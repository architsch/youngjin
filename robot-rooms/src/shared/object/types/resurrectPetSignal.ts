import BufferState from "../../networking/types/bufferState";
import EncodableData from "../../networking/types/encodableData";
import EncodableByteString from "../../networking/types/encodableByteString";

// A user's asking, at the scrap a pet of theirs left, for the pet back, for the price of a new one (see PetScrapUtil).
export default class ResurrectPetSignal extends EncodableData
{
    roomID: string;
    // The scrap's.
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
        return new ResurrectPetSignal(roomID, objectId);
    }
}
