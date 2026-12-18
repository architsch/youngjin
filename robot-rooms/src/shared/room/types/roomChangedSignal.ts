import BufferState from "../../networking/types/bufferState";
import EncodableData from "../../networking/types/encodableData";
import EncodableByteString from "../../networking/types/encodableByteString";
import EncodableRawByteNumber from "../../networking/types/encodableRawByteNumber";
import RoomRuntimeMemory from "./roomRuntimeMemory";

export default class RoomChangedSignal extends EncodableData
{
    roomRuntimeMemory: RoomRuntimeMemory;
    // The room the user's page was in all along, their player kept in it while the connection was down (see
    // SeatHoldUtil), sent by a server running this build.
    resumed: boolean;
    build: string;
    // The server's clock as it was sent, by which the page tells when what ends at a set time does (see ServerClockUtil).
    serverTime: number;

    constructor(roomRuntimeMemory: RoomRuntimeMemory, resumed: boolean = false, build: string = "",
        serverTime: number = Date.now())
    {
        super();
        this.roomRuntimeMemory = roomRuntimeMemory;
        this.resumed = resumed;
        this.build = build;
        this.serverTime = serverTime;
    }

    encode(bufferState: BufferState)
    {
        this.roomRuntimeMemory.encode(bufferState);
        new EncodableRawByteNumber(this.resumed ? 1 : 0).encode(bufferState);
        new EncodableByteString(this.build).encode(bufferState);
        new EncodableByteString(`${this.serverTime}`).encode(bufferState);
    }

    static decode(bufferState: BufferState): EncodableData
    {
        const roomRuntimeMemory = RoomRuntimeMemory.decode(bufferState) as RoomRuntimeMemory;
        const resumed = (EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n == 1;
        const build = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
        const serverTime = parseInt((EncodableByteString.decode(bufferState) as EncodableByteString).str);
        return new RoomChangedSignal(roomRuntimeMemory, resumed, build, serverTime);
    }
}
