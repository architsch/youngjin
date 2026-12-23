import ChatMemoryEdit from "./chatMemoryEdit";
import ChatReplyAction from "../../../shared/object/types/chatReplyAction";
import { FaceExpression } from "../../../shared/object/types/faceExpression";
import { PetEmotionShift } from "../../../shared/object/types/petEmotionShift";

// What the model wrote for a helper or a pet, in its parts (see ChatReplyUtil): the words for its speech bubble, as
// written; the face a pet says them with, and how what was said to it changed what it feels (none, for a helper); what
// either does after them, if anything; and the changes to what is remembered of whoever it answers.
type ChatReply = {speech: string, face: FaceExpression | undefined, feels: PetEmotionShift[],
    action: ChatReplyAction | undefined, edits: ChatMemoryEdit[]};

export default ChatReply;
