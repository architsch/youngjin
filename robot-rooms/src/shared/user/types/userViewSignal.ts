import BufferState from "../../networking/types/bufferState";
import EncodableData from "../../networking/types/encodableData";
import EncodableRawByteNumber from "../../networking/types/encodableRawByteNumber";

// How far to each side of the way they face the user's page shows someone, in whole degrees (see UserViewReportUtil).
export default class UserViewSignal extends EncodableData
{
    degrees: number;

    constructor(degrees: number)
    {
        super();
        this.degrees = degrees;
    }

    encode(bufferState: BufferState)
    {
        new EncodableRawByteNumber(this.degrees).encode(bufferState);
    }

    static decode(bufferState: BufferState): EncodableData
    {
        return new UserViewSignal((EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n);
    }
}
