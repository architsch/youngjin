import ActivityLog from "./activityLog";
import SaidLine from "./saidLine";

// One thing among what a user said and did lately (see RecentHistoryUtil): a line of their talk, or something they did.
type RecentHistoryEntry = SaidLine | ActivityLog;

export default RecentHistoryEntry;
