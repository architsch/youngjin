// What one helper or pet remembers of a user (see ChatMemoryUtil): the days they first and last talked (each a day's
// number, in UTC), on how many days they have, and its own lines about them. revision: how many times those lines have
// changed since they were read.
type ChatTargetMemory = {firstDay: number, lastDay: number, days: number, lines: string[], revision: number};

export default ChatTargetMemory;
