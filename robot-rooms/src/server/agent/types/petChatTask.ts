import { ChatTaskKind } from "../../../shared/object/types/chatTaskKind";
import TaskLog from "./taskLog";

// What an answer last set a pet about (see PetChatUtil): the kind, whose line it was and when; whom it went up to and
// with what word, what that one says back, where its answer wrote that ("" for fixed words), and whether whoever it
// went up to has been told of that word. And how it is noted among what was done (see ActivityLogUtil.noteTask): as
// what, where its kind is noted; the note itself, once the pet has been seen at it; and since when the pet has shown
// itself at it no longer with nothing come of it yet.
type PetChatTask = {
    kind: ChatTaskKind,
    userID: string,
    at: number,
    targetId: string,
    remark: string,
    answer: string,
    visited: boolean,
    noted: {asker: TaskLog["asker"], by: TaskLog["by"], to: TaskLog["to"]} | undefined,
    log: TaskLog | undefined,
    offSince: number | undefined,
};

export default PetChatTask;
