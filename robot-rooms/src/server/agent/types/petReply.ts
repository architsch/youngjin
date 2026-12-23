import PetLine from "../../../shared/object/types/petLine";
import ChatReplyAction from "../../../shared/object/types/chatReplyAction";
import { PetEmotionShift } from "../../../shared/object/types/petEmotionShift";
import ChatMemoryEdit from "./chatMemoryEdit";

// What the model wrote for a pet (see PetChatUtil.reply): the line it says, how the talk changed what it feels, what it
// does after it, if anything, and the changes to what is remembered of whoever it answers.
type PetReply = PetLine & {feels: PetEmotionShift[], action: ChatReplyAction | undefined, edits: ChatMemoryEdit[]};

export default PetReply;
