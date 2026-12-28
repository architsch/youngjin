// A line of a user's talk lately (see RecentHistoryUtil): its words, when and where (a room's id, or a single-player
// mode), the helpers and pets that heard it, each by the key of its memory (see ChatMemoryUtil), and the name of the
// player its speaker had in front of them as they said it, whom it may have been for (see FacedPlayerUtil), "" for none.
// A browser keeps these too, so a change here raises the FORMAT of RecentHistoryCookieUtil.
type SaidLine = {
    text: string,
    at: number,
    roomID: string,
    heardBy: {key: string, name: string, isPet: boolean}[],
    facedPlayerName: string,
    // Who said it, where the user did not: a helper or a pet answering them, by the key of its memory, or a player they
    // were talking with, who has none (""); and whether it was said to the user.
    speaker?: {key: string, name: string, kind: "guide" | "pet" | "player"},
    toUser?: boolean,
};

export default SaidLine;
