import { popupStateObservable } from "../../system/clientObservables";
import PopupState from "../types/popupState";

const PopupUtil =
{
    openPopup: (state: PopupState) =>
    {
        popupStateObservable.set(state);
    },
    closePopup: () =>
    {
        popupStateObservable.set({popupType: "none"});
    },
    // Opens one in place of the topmost.
    replacePopup: (state: PopupState) =>
    {
        PopupUtil.closePopup();
        PopupUtil.openPopup(state);
    },
}

export default PopupUtil;