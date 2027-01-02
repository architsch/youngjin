import BufferState from "../../networking/types/bufferState";
import EncodableByteString from "../../networking/types/encodableByteString";
import EncodableData from "../../networking/types/encodableData";
import EncodableRaw2ByteNumber from "../../networking/types/encodableRaw2ByteNumber";
import EncodableRawByteNumber from "../../networking/types/encodableRawByteNumber";
import UserMonitorEntry from "./userMonitorEntry";

// Everyone in the game, and everyone gone from it of late, told to admins alone (see UserMonitorServerUtil).
export default class UserMonitorSignal extends EncodableData
{
    entries: UserMonitorEntry[];

    constructor(entries: UserMonitorEntry[])
    {
        super();
        this.entries = entries;
    }

    encode(bufferState: BufferState)
    {
        new EncodableRaw2ByteNumber(this.entries.length).encode(bufferState);
        for (const {userID, userName, isAdmin, present, roomID, roomDesc, enteredAt, lastActivityAt,
            spentMs} of this.entries)
        {
            new EncodableByteString(userID).encode(bufferState);
            new EncodableByteString(userName).encode(bufferState);
            new EncodableRawByteNumber(isAdmin ? 1 : 0).encode(bufferState);
            new EncodableRawByteNumber(present ? 1 : 0).encode(bufferState);
            new EncodableByteString(roomID).encode(bufferState);
            new EncodableByteString(roomDesc).encode(bufferState);
            new EncodableByteString(`${enteredAt}`).encode(bufferState);
            new EncodableByteString(`${lastActivityAt}`).encode(bufferState);
            new EncodableByteString(`${spentMs}`).encode(bufferState);
        }
    }

    static decode(bufferState: BufferState): EncodableData
    {
        const numEntries = (EncodableRaw2ByteNumber.decode(bufferState) as EncodableRaw2ByteNumber).n;
        const entries: UserMonitorEntry[] = [];
        for (let i = 0; i < numEntries; ++i)
        {
            const userID = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
            const userName = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
            const isAdmin = (EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n == 1;
            const present = (EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n == 1;
            const roomID = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
            const roomDesc = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
            const enteredAt = parseInt((EncodableByteString.decode(bufferState) as EncodableByteString).str);
            const lastActivityAt = parseInt((EncodableByteString.decode(bufferState) as EncodableByteString).str);
            const spentMs = parseInt((EncodableByteString.decode(bufferState) as EncodableByteString).str);
            entries.push({userID, userName, isAdmin, present, roomID, roomDesc, enteredAt, lastActivityAt, spentMs});
        }
        return new UserMonitorSignal(entries);
    }
}
