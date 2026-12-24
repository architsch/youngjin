import App from "../../app";
import ClientObjectManager from "../clientObjectManager";
import SpeechBubble from "../components/speechBubble";
import ChatListenerUtil from "./chatListenerUtil";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";

const PLAYER_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Player");

// A helper, or a pet, shown thinking before the server says so: in a multiplayer room, each the server will have hear a
// line the user has just said, as far as this browser can tell (see ChatListenerUtil), is shown thinking at once rather
// than a round trip later. A single-player room's helpers are the browser's own, and show it as they hear.
const HelperThinkingUtil =
{
    expectAnswerTo: (text: string): void =>
    {
        if (text.trim().length == 0 || App.getCurrentRoom()?.roomType == RoomTypeEnumMap.SinglePlayer)
            return;
        for (const objectId of ChatListenerUtil.find(text))
        {
            const listener = ClientObjectManager.getObjectById(objectId);
            if (listener != undefined && listener.params.objectTypeIndex != PLAYER_TYPE_INDEX)
                (listener.components.speechBubble as SpeechBubble | undefined)?.expectThinking();
        }
    },
}

export default HelperThinkingUtil;
