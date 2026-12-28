import { ChatTaskKind } from "../../../shared/object/types/chatTaskKind";

// What an answer of its own has a helper or a pet doing as it answers again, as it is told (see
// ChatSceneWordsUtil.compose): the kind of task, and whether it names someone or something of the room (a hug that
// does is for that one, not for whoever asked).
type ChatDoing = {
    kind: ChatTaskKind,
    hasTarget: boolean,
    // Who asked for it, where that is not whoever it now answers: another player, by name ("" for one who has none, or
    // is gone).
    otherAsker?: string,
};

export default ChatDoing;
