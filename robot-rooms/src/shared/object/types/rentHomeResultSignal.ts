import BufferState from "../../networking/types/bufferState";
import EncodableData from "../../networking/types/encodableData";
import EncodableByteString from "../../networking/types/encodableByteString";
import EncodableRaw4ByteNumber from "../../networking/types/encodableRaw4ByteNumber";
import EncodableRawByteNumber from "../../networking/types/encodableRawByteNumber";
import { HomeRentOutcome } from "./homeRentOutcome";

// How a user's asking at a rent kiosk ended (see RentHomeSignal, TerminateRentSignal), sent after what the kiosk then
// says and what they hold.
export default class RentHomeResultSignal extends EncodableData
{
    objectId: string;
    outcome: HomeRentOutcome;
    // What they paid, or were paid back.
    dollars: number;

    constructor(objectId: string, outcome: HomeRentOutcome, dollars: number)
    {
        super();
        this.objectId = objectId;
        this.outcome = outcome;
        this.dollars = dollars;
    }

    encode(bufferState: BufferState)
    {
        new EncodableByteString(this.objectId).encode(bufferState);
        new EncodableRawByteNumber(this.outcome).encode(bufferState);
        new EncodableRaw4ByteNumber(this.dollars).encode(bufferState);
    }

    static decode(bufferState: BufferState): EncodableData
    {
        const objectId = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
        const outcome = (EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n;
        const dollars = (EncodableRaw4ByteNumber.decode(bufferState) as EncodableRaw4ByteNumber).n;
        return new RentHomeResultSignal(objectId, outcome, dollars);
    }
}
