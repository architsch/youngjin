// What a helper or a pet goes by in telling whoever it answers about a home of their own (see ChatSceneWordsUtil):
// whether they are a guest, who can't rent one, and the room of the one they rent already (see HomeRent), "" for none.
type ChatAsker = {isGuest: boolean, homeRoomID: string};

export default ChatAsker;
