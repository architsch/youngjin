// Someone in the game, as admins are told of them (see UserMonitorSignal).
export default interface UserMonitorEntry
{
    userID: string;
    userName: string;
    isAdmin: boolean;
    // The room they are in, a single-player one included (see SinglePlayerModeConfigMap), or "" on their way from one to
    // another.
    roomID: string;
    // What that room is (see RoomDescUtil), or "" if nobody has said.
    roomDesc: string;
    // When they came into it, by the server's clock.
    enteredAt: number;
}
