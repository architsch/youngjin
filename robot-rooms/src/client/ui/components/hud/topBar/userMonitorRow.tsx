import IconButton from "../../input/iconButton";
import MagnifierIcon from "../../../svg/icons/magnifierIcon";
import MouseCursorIcon from "../../../svg/icons/mouseCursorIcon";
import PopupUtil from "../../../util/popupUtil";
import UserMonitorSelectionUtil from "../../../../system/util/userMonitorSelectionUtil";
import UserMonitorTravelUtil from "../../../../system/util/userMonitorTravelUtil";
import UserMonitorUtil from "../../../../system/util/userMonitorUtil";
import UserMonitorEntry from "../../../../../shared/user/types/userMonitorEntry";

// One user in the user monitor, named as their speech bubble names them. A button selects their character, and is lit
// while it is selected, or asks to go to the room they are in; one who has left the game has none.
export default function UserMonitorRow({ sectionId, entry, inThisRoom, showsStay, selected, now }: Props)
{
    const {userID, userName, isAdmin, present, enteredAt} = entry;
    const newcomer = inThisRoom && UserMonitorUtil.isNewcomer(entry, now);

    // Its user is read off it by UserMonitorTooltip.
    return <div data-user-id={userID} className={`flex flex-row items-center gap-1.5 py-px text-xs ${newcomer ? "font-bold" : ""}`}>
        {showsStay && <span className="shrink-0 text-gray-400 whitespace-pre">
            {UserMonitorUtil.formatStay(now - enteredAt)}
        </span>}
        <span className={`truncate text-amber-300 ${isAdmin ? "opacity-50" : ""}`}>{userName}</span>
        <IconButton id={`${sectionId}.details.${userID}`} icon={<MagnifierIcon/>} size="xs"
            onClick={() => PopupUtil.openPopup({popupType: "userDetails", params: {userID}})}/>
        {present && <IconButton id={`${sectionId}.select.${userID}`} icon={<MouseCursorIcon/>} size="xs"
            highlight={selected}
            onClick={() => inThisRoom ? UserMonitorSelectionUtil.toggle(userID) : UserMonitorTravelUtil.ask(entry)}/>}
    </div>;
}

interface Props
{
    // The DOM id of the list it is in, since the same user may be in two.
    sectionId: string;
    entry: UserMonitorEntry;
    // Whether they are in the admin's own room.
    inThisRoom: boolean;
    showsStay: boolean;
    selected: boolean;
    // By the server's clock.
    now: number;
}
