import UserMonitorEntry from "../../../shared/user/types/userMonitorEntry";

// Who is in the game, for an admin's page to list (see UserMonitorUtil): each list with the latest to come in first.
export default interface UserMonitorState
{
    // The room the admin is in, the admin included.
    thisRoom: UserMonitorEntry[];
    otherRooms: UserMonitorEntry[];
}
