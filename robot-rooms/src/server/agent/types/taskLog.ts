import ActivityLog from "./activityLog";

// What a helper or a pet did at someone's asking, as it is noted (see ActivityLogUtil.noteTask).
type TaskLog = Extract<ActivityLog, {kind: "task"}>;

export default TaskLog;
