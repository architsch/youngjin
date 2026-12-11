import { NpcPersonality } from "../../../shared/object/types/npcPersonality";

// Who a helper is, for what it is asked to say (see HelperChatUtil): its key, its name ("" if it has none), where it
// stands, in words, what the game has of it besides (see HelperSelfWordsUtil; "" for nothing), and the character it
// is played as.
type HelperIdentity = {key: string, name: string, place: string, self: string, personality: NpcPersonality};

export default HelperIdentity;
