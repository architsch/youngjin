import ChatSceneSubject from "../../../shared/object/types/chatSceneSubject";
import { ChatRoomKind } from "./chatRoomKind";

// Where a helper or a pet is as it answers (see ChatSceneWordsUtil): the kind of room, how an admin describes it ("" for
// nothing), whether it stands on the room's second floor, what is around it (see ChatSceneUtil), and whether it keeps to
// its post.
type ChatSceneSetting = {room: ChatRoomKind, roomDesc: string, onSecondFloor: boolean, around: ChatSceneSubject[],
    keepsPost: boolean};

export default ChatSceneSetting;
