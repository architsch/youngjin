import BufferState from "../../networking/types/bufferState";
import EncodableData from "../../networking/types/encodableData";
import EncodableRaw4ByteNumber from "../../networking/types/encodableRaw4ByteNumber";

// That coming back has earned the user this many dollars, or, welcome, a new guest's first entering a multiplayer room
// has; what they were last told they hold includes them.
export default class LoginRewardSignal extends EncodableData
{
    dollars: number;
    welcome: boolean;

    constructor(dollars: number, welcome: boolean)
    {
        super();
        this.dollars = dollars;
        this.welcome = welcome;
    }

    encode(bufferState: BufferState)
    {
        new EncodableRaw4ByteNumber(this.dollars).encode(bufferState);
        bufferState.view[bufferState.byteIndex++] = this.welcome ? 1 : 0;
    }

    static decode(bufferState: BufferState): EncodableData
    {
        const dollars = (EncodableRaw4ByteNumber.decode(bufferState) as EncodableRaw4ByteNumber).n;
        const welcome = (bufferState.view[bufferState.byteIndex++] === 1);
        return new LoginRewardSignal(dollars, welcome);
    }
}
