import SocketUserContext from "../../sockets/types/socketUserContext";
import { SpeakerActivity } from "../../../shared/object/types/speakerActivity";

// A player kept in its room after its connection dropped unasked (see SeatHoldUtil).
type SeatHold = {
    ctx: SocketUserContext,
    since: number,
    // Socket.IO's word for how the connection ended.
    reason: string,
    // What the player was busy with as its connection dropped.
    activity: SpeakerActivity,
};

export default SeatHold;
