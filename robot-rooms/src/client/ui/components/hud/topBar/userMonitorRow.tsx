import IconButton from "../../input/iconButton";
import MagnifierIcon from "../../../svg/icons/magnifierIcon";
import MouseCursorIcon from "../../../svg/icons/mouseCursorIcon";
import PopupUtil from "../../../util/popupUtil";
import UserMonitorSelectionUtil from "../../../../system/util/userMonitorSelectionUtil";
import UserMonitorUtil from "../../../../system/util/userMonitorUtil";
import UserMonitorEntry from "../../../../../shared/user/types/userMonitorEntry";

// One user in the user monitor, named as their speech bubble names them. Only one in the admin's own room has a
// character there to select, whose button is lit while it is.
export default function UserMonitorRow({ entry, inThisRoom, selected, now }: Props)
{
    const {userID, userName, isAdmin, enteredAt} = entry;
    const newcomer = inThisRoom && UserMonitorUtil.isNewcomer(entry, now);

    // Its user is read off it by UserMonitorTooltip.
    return <div data-user-id={userID} className={`flex flex-row items-center gap-1.5 py-px text-xs ${newcomer ? "font-bold" : ""}`}>
        {inThisRoom && <span className="shrink-0 text-gray-400 whitespace-pre">
            {UserMonitorUtil.formatStay(now - enteredAt)}
        </span>}
        <span className={`truncate text-amber-300 ${isAdmin ? "opacity-50" : ""}`}>{userName}</span>
        <IconButton id={`userMonitorDetails.${userID}`} icon={<MagnifierIcon/>} size="xs"
            onClick={() => PopupUtil.openPopup({popupType: "userDetails", params: {userID}})}/>
        {inThisRoom && <IconButton id={`userMonitorSelect.${userID}`} icon={<MouseCursorIcon/>} size="xs"
            highlight={selected} onClick={() => UserMonitorSelectionUtil.toggle(userID)}/>}
    </div>;
}

interface Props
{
    entry: UserMonitorEntry;
    // Whether they are in the admin's own room.
    inThisRoom: boolean;
    selected: boolean;
    // By the server's clock.
    now: number;
}
