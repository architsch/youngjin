// What a helper or a pet goes by in telling whoever it answers about a home of their own (see ChatSceneWordsUtil):
// whether they are a guest or an AI agent, neither of whom can rent one, how many they rent already (see HomeRent), and
// the rooms those are in, but for the one they ask in.
type ChatAsker = {isGuest: boolean, isAgent: boolean, numHomes: number, otherHomeRoomIDs: string[]};

export default ChatAsker;
