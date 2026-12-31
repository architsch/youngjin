// A room someone was in, as admins read of it in what they did (see VisitorLogEntry).
export default interface VisitedRoom
{
    // A single-player room's is its mode (see SinglePlayerModeConfigMap).
    id: string;
    // What the room was said to be at the time (see RoomDescUtil), or "".
    desc: string;
}
