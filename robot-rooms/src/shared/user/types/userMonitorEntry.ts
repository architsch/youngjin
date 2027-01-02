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
    // When they last came into a room, by the server's clock, or 0 once they are gone.
    enteredAt: number;
    // When something was last added to what admins read of what they did (see VisitorLogUtil), by the same clock.
    lastActivityAt: number;
    // How long they had been in the game by then, in milliseconds, over all their visits since admins were first told
    // of them. Someone present has been in it from then on too.
    spentMs: number;
}
