// Someone in the game, or gone from it of late, as admins are told of them (see UserMonitorSignal).
export default interface UserMonitorEntry
{
    userID: string;
    userName: string;
    isAdmin: boolean;
    // Whether they are in the game now.
    present: boolean;
    // The room they are in, a single-player one included (see SinglePlayerModeConfigMap), or "" on their way from one to
    // another, or gone.
    roomID: string;
    // What that room is (see RoomDescUtil), or "" if nobody has said.
    roomDesc: string;
    // When they last came into a room, by the server's clock.
    enteredAt: number;
}
