import MonitoredUser from "./monitoredUser";

// Who is in the game, or was of late, for an admin's page to list (see UserMonitorUtil): each room's list with the latest
// to come into a room first.
export default interface UserMonitorState
{
    // The room the admin is in, the admin included.
    thisRoom: MonitoredUser[];
    otherRooms: MonitoredUser[];
    // Of all of those, and whoever has left the game of late or since the page was opened, those who did something last, the
    // latest first.
    recentVisitors: MonitoredUser[];
}
