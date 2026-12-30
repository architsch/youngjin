import ChatSceneSubject from "../../../shared/object/types/chatSceneSubject";
import ChatAsker from "./chatAsker";
import { ChatRoomKind } from "./chatRoomKind";

// Where a helper or a pet is as it answers (see ChatSceneWordsUtil): the kind of room, how an admin describes it ("" for
// nothing), whether it stands on the room's second floor, or on its roof, what is around it (see ChatSceneUtil), whether
// it keeps to its post, whether it goes from floor to floor, whether it never leaves the room (a helper, or a pet the
// room keeps; a user's pet goes with its human), and whether it goes with someone other than whoever asks (a user's pet,
// asked by anyone but its human); and who asks.
type ChatSceneSetting = {room: ChatRoomKind, roomDesc: string, onSecondFloor: boolean, onRoof?: boolean,
    around: ChatSceneSubject[], keepsPost: boolean, climbs: boolean, staysInRoom: boolean, goesWithAnother: boolean,
    asker: ChatAsker};

export default ChatSceneSetting;
