// One change a reply asks to make to what is remembered of whoever it answers (see ChatReplyUtil, which reads it, and
// ChatMemoryUtil, which makes it): to the lines every helper and pet remembers of them ("general"), or to those of the
// one that answers ("target"). line: the line's number as the reply was shown it, from 1, or undefined for a new line.
// text: the line's new words, or "" to remove it.
type ChatMemoryEdit = {scope: "general" | "target", line: number | undefined, text: string};

export default ChatMemoryEdit;
