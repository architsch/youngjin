import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import { FTUEElementCodeEnumMap } from "../../../shared/user/types/ftueElementCode";
import App from "../../app";
import ChatListenerUtil from "../../object/util/chatListenerUtil";
import { MOVE_LEARNED_TURN_DEG, MOVE_LEARNED_WALK_DISTANCE, ORBIT_LEARNED_TURN_DEG } from "../../system/clientConstants";
import { chatLineObservable, gameModeObservable, singlePlayerChatLineObservable, steeredObservable,
    voxelBlockEditObservable } from "../../system/clientObservables";
import { ongoingClientProcessExists } from "../../system/types/clientProcess";
import FTUEUtil from "./ftueUtil";

const LISTENER_KEY = "ftueActionUtil";

// How far the user has steered by hand on this page (see steeredObservable).
const steered = {walk: 0, turn: 0, orbit: 0};
let inEditMode = false;

// Records what the user does that FTUEHintUtil would show them how to do, in the tutorial as anywhere else, however they
// came to do it. Registered on import (see app.ts).
steeredObservable.addListener(LISTENER_KEY, ({by, amount}) => {
    steered[by] += amount;
    if (steered.walk >= MOVE_LEARNED_WALK_DISTANCE || steered.turn >= MOVE_LEARNED_TURN_DEG)
        FTUEUtil.tryAddFTUEElement(FTUEElementCodeEnumMap.Move);
    if (steered.orbit >= ORBIT_LEARNED_TURN_DEG)
        FTUEUtil.tryAddFTUEElement(FTUEElementCodeEnumMap.TurnEditCamera);
});
chatLineObservable.addListener(LISTENER_KEY, ({userID, text}) => {
    if (userID == App.getUser().id && ChatListenerUtil.find(text).length > 0)
        FTUEUtil.tryAddFTUEElement(FTUEElementCodeEnumMap.Talk);
});
// (The tutorial's line is asked for in front of its receptionist.)
singlePlayerChatLineObservable.addListener(LISTENER_KEY, text => {
    if (text.length > 0)
        FTUEUtil.tryAddFTUEElement(FTUEElementCodeEnumMap.Talk);
});
voxelBlockEditObservable.addListener(LISTENER_KEY, ({kind, own}) => {
    if (own && kind == "add")
        FTUEUtil.tryAddFTUEElement(FTUEElementCodeEnumMap.AddBlock);
    else if (own && kind == "remove")
        FTUEUtil.tryAddFTUEElement(FTUEElementCodeEnumMap.RemoveBlock);
});
gameModeObservable.addListener(LISTENER_KEY, mode => {
    // A room's arrival ends edit mode as well (see GameModeUtil), which is nobody's leaving it. Only in the tutorial:
    // a multiplayer room records it as its editing lesson ends, which is owed until then (see EditLessonUtil).
    if (inEditMode && mode == "play" && !ongoingClientProcessExists("roomChange")
        && App.getCurrentRoom()?.roomType == RoomTypeEnumMap.SinglePlayer)
    {
        FTUEUtil.tryAddFTUEElement(FTUEElementCodeEnumMap.ExitEditMode);
    }
    inEditMode = mode == "edit";
});
