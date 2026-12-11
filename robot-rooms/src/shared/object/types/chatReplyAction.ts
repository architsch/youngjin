import { ChatTaskKind } from "./chatTaskKind";

// What a reply has its speaker do after it, as the server reads it (see ChatReplyUtil) and tells a browser that plays
// the speaker (see ChatSceneUtil.toTask, which makes a ChatTask of it): the kind, the thing around it that it is about,
// by its number in the scene the reply was asked with (from 1), if any, and what it says there, or as it stops, "" for
// nothing.
type ChatReplyAction = {kind: ChatTaskKind, index: number | undefined, remark: string};

export default ChatReplyAction;
