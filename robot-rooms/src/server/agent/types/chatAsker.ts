// What a helper or a pet goes by in telling whoever it answers about a home of their own (see ChatSceneWordsUtil):
// whether they are a guest, who can't rent one, how many they rent already (see HomeRent), and the rooms those are in,
// but for the one they ask in.
type ChatAsker = {isGuest: boolean, numHomes: number, otherHomeRoomIDs: string[]};

export default ChatAsker;
