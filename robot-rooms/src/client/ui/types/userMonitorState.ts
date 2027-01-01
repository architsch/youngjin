import UserMonitorEntry from "../../../shared/user/types/userMonitorEntry";

// Who is in the game, or was of late, for an admin's page to list (see UserMonitorUtil): each list with the latest to come
// into a room first.
export default interface UserMonitorState
{
    // The room the admin is in, the admin included.
    thisRoom: UserMonitorEntry[];
    otherRooms: UserMonitorEntry[];
    // All of those, and whoever has left the game of late, or since the page was opened.
    recentVisitors: UserMonitorEntry[];
}
