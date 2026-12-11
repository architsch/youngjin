import ChatMemoryEdit from "./chatMemoryEdit";
import ChatReplyAction from "../../../shared/object/types/chatReplyAction";
import { FaceExpression } from "../../../shared/object/types/faceExpression";

// What the model wrote for a helper or a pet, in its parts (see ChatReplyUtil): the words for its speech bubble, as
// written; the face it says them with, and what it does after them, if anything; and the changes to what is
// remembered of whoever it answers.
type ChatReply = {speech: string, face: FaceExpression | undefined, action: ChatReplyAction | undefined,
    edits: ChatMemoryEdit[]};

export default ChatReply;
