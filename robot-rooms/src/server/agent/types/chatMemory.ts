import ChatTargetMemory from "./chatTargetMemory";

// What is remembered of a user, as the server holds it between replies (see ChatMemoryUtil): the lines every helper and
// pet shares, how many times they have changed since they were read, what each helper or pet they have talked with
// remembers of its own, by its key, the keys of those forgotten for good since, and when any of it was last asked for.
type ChatMemory = {general: string[], generalRevision: number, targets: Map<string, ChatTargetMemory>, gone: Set<string>,
    usedAt: number};

export default ChatMemory;
