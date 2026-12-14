import UserTaskQueue from "../types/userTaskQueue";

// Writes of one user's row that must land in the order they were made (their player's metadata as they leave a room,
// their pets as they buy or sell one; see ServerUserManager, PetServerUtil): requests sent to the database together
// may arrive in any order, and an older one arriving last would undo the newer. A read of the row that must miss none
// waits for the user's to settle, and what writes users' rows all at once (the shutdown's save) for all to drain.
const DBUserWriteQueueUtil = new UserTaskQueue();

export default DBUserWriteQueueUtil;
