import User from "../../../shared/user/types/user";
import VisitedRoom from "../../../shared/user/types/visitedRoom";
import VisitorLogEntry from "../../../shared/user/types/visitorLogEntry";
import SaidLine from "../../agent/types/saidLine";

// Someone in the game, or gone from it of late, and what they did there (see VisitorLogUtil).
export default interface VisitorRecord
{
    user: User;
    // Whether they are in the game now.
    present: boolean;
    // The room they came into last since they joined the game, null for none yet.
    room: VisitedRoom | null;
    // When something was last added to their log.
    lastActivityAt: number;
    // How long they had been in the game by then, in milliseconds, over all their visits since they were first noted.
    // Undefined while nothing was added to their log yet, or since it was let go (see VisitorLogUtil).
    spentMs: number | undefined;
    // In the order it happened. A line of theirs is the very one their talk has (see RecentHistoryUtil), since a helper may
    // hear it only later (see HelperAgentUtil).
    log: (VisitorLogEntry | SaidLine)[];
}
