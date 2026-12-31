import User from "../../../shared/user/types/user";
import VisitedRoom from "../../../shared/user/types/visitedRoom";
import VisitorLogEntry from "../../../shared/user/types/visitorLogEntry";
import SaidLine from "../../agent/types/saidLine";

// Someone in the game, or gone from it of late, and what they did there (see VisitorLogUtil).
export default interface VisitorRecord
{
    user: User;
    // The room they are in, null for none.
    room: VisitedRoom | null;
    // When they last came into a room, or into the game if into no room since.
    enteredAt: number;
    // When they left the game, undefined while they are in it.
    exitedAt: number | undefined;
    // In the order it happened. A line is the very one their talk has (see RecentHistoryUtil), since a helper may hear it
    // only later (see HelperAgentUtil).
    log: (VisitorLogEntry | SaidLine)[];
}
