import RecentHistoryEntry from "./recentHistoryEntry";

// One thing among what a helper or a pet heard, said and did lately (see OwnHistoryUtil): the entry itself, as the user it
// is of has it among what they said and did, and who that is: who said it to it, whom it answered, or at whose asking or
// by whom it was done.
type OwnHistoryEntry = {
    entry: RecentHistoryEntry,
    of: {userID: string, name: string},
};

export default OwnHistoryEntry;
