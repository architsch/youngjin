import BufferState from "../../networking/types/bufferState";
import EncodableData from "../../networking/types/encodableData";
import EncodableByteString from "../../networking/types/encodableByteString";

// How a user's asking for a pet back ended (see ResurrectPetSignal): whether it is theirs again, and paid for, by what
// they were last told they hold.
export default class ResurrectPetResultSignal extends EncodableData
{
    // The scrap's.
    objectId: string;
    resurrected: boolean;

    constructor(objectId: string, resurrected: boolean)
    {
        super();
        this.objectId = objectId;
        this.resurrected = resurrected;
    }

    encode(bufferState: BufferState)
    {
        new EncodableByteString(this.objectId).encode(bufferState);
        bufferState.view[bufferState.byteIndex++] = this.resurrected ? 1 : 0;
    }

    static decode(bufferState: BufferState): EncodableData
    {
        const objectId = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
        return new ResurrectPetResultSignal(objectId, bufferState.view[bufferState.byteIndex++] === 1);
    }
}
