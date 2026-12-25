// Whom someone is talking with (see ChatTalkUtil): the helper and the pet their last line was for, or the one of them that
// heard it, by their objects' ids, and when a line, an answer or their typing last kept the talk going.
type ChatTalk = {objectIds: string[], at: number};

export default ChatTalk;
