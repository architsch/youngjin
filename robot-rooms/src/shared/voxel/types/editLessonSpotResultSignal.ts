import BufferState from "../../networking/types/bufferState";
import EncodableData from "../../networking/types/encodableData";
import EncodableRaw4ByteNumber from "../../networking/types/encodableRaw4ByteNumber";

// Which of the faces a browser proposed for its user's editing lesson the server keeps the spot of: -1 for none.
export default class EditLessonSpotResultSignal extends EncodableData
{
    quadIndex: number;

    constructor(quadIndex: number)
    {
        super();
        this.quadIndex = quadIndex;
    }

    // One more than the face, since the field holds no number below zero.
    encode(bufferState: BufferState)
    {
        new EncodableRaw4ByteNumber(this.quadIndex + 1).encode(bufferState);
    }

    static decode(bufferState: BufferState): EncodableData
    {
        return new EditLessonSpotResultSignal((EncodableRaw4ByteNumber.decode(bufferState) as EncodableRaw4ByteNumber).n - 1);
    }
}
