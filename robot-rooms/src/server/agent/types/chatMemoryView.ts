// What is remembered of a user as one reply to them is asked for (see ChatMemoryUtil): whose, and of which helper or
// pet (by its key); the text the reply is told, its lines numbered; and how many times each of the two memories had
// been changed by then, so that a change to a numbered line is made only to the lines the reply was shown. loaded:
// false where the user's row couldn't be read, when nothing is told and nothing may be written.
type ChatMemoryView = {userID: string, targetKey: string, text: string, loaded: boolean, generalRevision: number,
    targetRevision: number};

export default ChatMemoryView;
