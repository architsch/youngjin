import SocketsClient from "../../networking/client/socketsClient";
import RoomEditorUtil from "../../singlePlayer/util/roomEditorUtil";
import PopupUtil from "../../ui/util/popupUtil";
import RequestRoomChangeSignal from "../../../shared/room/types/requestRoomChangeSignal";
import UserMonitorEntry from "../../../shared/user/types/userMonitorEntry";
import { notificationMessageObservable, roomTravelObservable, userMonitorObservable } from "../clientObservables";
import UserMonitorSelectionUtil from "./userMonitorSelectionUtil";
import UserMonitorUtil from "./userMonitorUtil";

// Whom the admin is on the way to, and in which room.
let destination: UserMonitorEntry | undefined;

// The user monitor's way to someone in another room, whose character is selected as the admin arrives there.
const UserMonitorTravelUtil =
{
    // Asks whether to go, or says why the admin can't.
    ask: (entry: UserMonitorEntry): void =>
    {
        const {userID, roomID, roomDesc} = entry;
        if (!canBeReached(entry))
            return;
        PopupUtil.openPopup({popupType: "confirm", params: {
            message: `Want to go to room ${roomID} (${roomDesc ? `Description: ${roomDesc}` : "No description"})?`,
            onConfirm: () => {
                PopupUtil.closePopup();
                goTo(userID);
            },
            onCancel: PopupUtil.closePopup,
        }});
    },
}

// To wherever they are by now.
function goTo(userID: string): void
{
    const {thisRoom, otherRooms, recentVisitors} = userMonitorObservable.peek();
    const entry = [...thisRoom, ...otherRooms, ...recentVisitors].find(visitor => visitor.userID == userID);
    if (entry == undefined || !canBeReached(entry))
        return;
    if (thisRoom.includes(entry))
        select(entry);
    else
    {
        RoomEditorUtil.askBeforeLeaving(() => {
            if (SocketsClient.requestRoomChange(new RequestRoomChangeSignal(entry.roomID, false)))
                destination = entry;
        });
    }
}

// Whether the admin can go to where someone is, who is told why if not.
function canBeReached({userName, present, roomID}: UserMonitorEntry): boolean
{
    const problem = !present ? `${userName} has left the game.`
        : (roomID == "") ? `${userName} is on the way to another room. Please try again in a moment.`
        : !UserMonitorUtil.isShared(roomID) ? `${userName} is alone in a single-player room (${roomID}), which nobody else can enter.`
        : undefined;
    if (problem != undefined)
        PopupUtil.openPopup({popupType: "notice", params: {message: problem}});
    return problem == undefined;
}

function select({userID, userName}: UserMonitorEntry): void
{
    if (!UserMonitorSelectionUtil.select(userID))
        notificationMessageObservable.set(`${userName} has left this room.`);
}

roomTravelObservable.addListener("userMonitorTravelUtil", ({kind, roomID}) => {
    if (kind == "leave" || destination == undefined)
        return;
    const sought = destination;
    destination = undefined;
    if (kind == "arrive" && roomID == sought.roomID)
        select(sought);
});

export default UserMonitorTravelUtil;
