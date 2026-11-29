import HelperChatTurn from "./helperChatTurn";

// What one pet remembers of its talk with one person or agent (see PetChatUtil), when they last spoke, and who it was
// then (its PetIdentity): a talk is not carried on once an admin has changed that.
type PetConversation = {turns: HelperChatTurn[], lastAt: number, identity: string};

export default PetConversation;
