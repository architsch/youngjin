import BufferState from "../../networking/types/bufferState";
import EncodableData from "../../networking/types/encodableData";

// That the user gave their page input lately; it says nothing more (see UserInputReportUtil).
export default class UserInputSignal extends EncodableData
{
    encode(_bufferState: BufferState)
    {
    }

    static decode(_bufferState: BufferState): EncodableData
    {
        return new UserInputSignal();
    }
}
