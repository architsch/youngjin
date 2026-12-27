import BufferState from "../../networking/types/bufferState";
import EncodableData from "../../networking/types/encodableData";
import EncodableRawByteNumber from "../../networking/types/encodableRawByteNumber";

// The step of the tutorial its user has come to, by its place in TUTORIAL_STEPS.
export default class TutorialStepSignal extends EncodableData
{
    step: number;

    constructor(step: number)
    {
        super();
        this.step = step;
    }

    encode(bufferState: BufferState)
    {
        new EncodableRawByteNumber(this.step).encode(bufferState);
    }

    static decode(bufferState: BufferState): EncodableData
    {
        return new TutorialStepSignal((EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n);
    }
}
