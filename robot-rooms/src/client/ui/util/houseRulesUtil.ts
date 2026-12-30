import { FTUEElementCodeEnumMap } from "../../../shared/user/types/ftueElementCode";
import App from "../../app";
import FTUEUtil from "./ftueUtil";
import PopupUtil from "./popupUtil";

let shown = false;

// Every user is told once, in whichever room they first come to, that offensive behavior can get them removed, so that an
// admin may kick them out without another word (see KickOutUtil). Only the popup's OK closes it, and is what records it.
const HouseRulesUtil =
{
    // Called with each room. A room sent again finds the popup still up. A camera page has no user of its own.
    onRoomEntered: (): void =>
    {
        if (shown || App.getWatchedUserID().length > 0 || FTUEUtil.hasFTUEElement(FTUEElementCodeEnumMap.HouseRules))
            return;
        shown = true;
        PopupUtil.openPopup({popupType: "houseRules"});
    },
    accept: (): void =>
    {
        FTUEUtil.tryAddFTUEElement(FTUEElementCodeEnumMap.HouseRules);
        PopupUtil.closePopup();
    },
}

export default HouseRulesUtil;
