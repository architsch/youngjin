// A line someone said lately (see SaidLinesUtil): its words, when and where (a room's id, or a single-player mode), the
// helpers and pets that heard it, each by the key of its memory (see ChatMemoryUtil), and the name of the player they had
// in front of them as they said it, whom it may have been for (see FacedPlayerUtil), "" for none. A browser keeps these
// too, so a change here raises the FORMAT of SaidLinesCookieUtil.
type SaidLine = {
    text: string,
    at: number,
    roomID: string,
    heardBy: {key: string, name: string, isPet: boolean}[],
    facedPlayerName: string,
};

export default SaidLine;
