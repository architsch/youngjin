import BufferState from "../../networking/types/bufferState";
import EncodableArray from "../../networking/types/encodableArray";
import EncodableData from "../../networking/types/encodableData";
import EncodableRaw4ByteNumber from "../../networking/types/encodableRaw4ByteNumber";

// The faces a browser proposes for its user's editing lesson, the best first, for the server to keep the spot of the
// first it can (see EditLessonSpotServerUtil). None gives up the spot the user has.
export default class EditLessonSpotSignal extends EncodableData
{
    static readonly MAX_QUADS = 8;

    quadIndices: number[];

    constructor(quadIndices: number[])
    {
        super();
        this.quadIndices = quadIndices;
    }

    encode(bufferState: BufferState)
    {
        new EncodableArray(this.quadIndices.map(quadIndex => new EncodableRaw4ByteNumber(quadIndex)),
            EditLessonSpotSignal.MAX_QUADS).encode(bufferState);
    }

    static decode(bufferState: BufferState): EncodableData
    {
        const quadIndices = (EncodableArray.decodeWithParams(bufferState, EncodableRaw4ByteNumber.decode,
            EditLessonSpotSignal.MAX_QUADS) as EncodableArray).arr;
        return new EditLessonSpotSignal(quadIndices.map(quadIndex => (quadIndex as EncodableRaw4ByteNumber).n));
    }
}
