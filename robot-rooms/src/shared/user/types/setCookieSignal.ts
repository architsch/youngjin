import BufferState from "../../networking/types/bufferState";
import EncodableData from "../../networking/types/encodableData";
import EncodableByteString from "../../networking/types/encodableByteString";

// A cookie for the user's page to write, whole: over a socket, the server has no response to set one with.
export default class SetCookieSignal extends EncodableData
{
    cookie: string;

    constructor(cookie: string)
    {
        super();
        this.cookie = cookie;
    }

    encode(bufferState: BufferState)
    {
        new EncodableByteString(this.cookie).encode(bufferState);
    }

    static decode(bufferState: BufferState): EncodableData
    {
        return new SetCookieSignal((EncodableByteString.decode(bufferState) as EncodableByteString).str);
    }
}
