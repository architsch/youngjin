import UserMonitorEntry from "../../../shared/user/types/userMonitorEntry";

// Someone in the lists of an admin's page (see UserMonitorUtil).
export default interface MonitoredUser extends UserMonitorEntry
{
    // How long the server said they had been in the game, in milliseconds, before it forgot them, still listed here. What
    // it counts anew once they come back is added to it.
    forgottenMs: number;
}
