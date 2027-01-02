import { InventoryItemTypeEnumMap } from "../../../shared/inventory/types/inventoryItemType";
import { UserTypeEnumMap } from "../../../shared/user/types/userType";
import App from "../../app";
import { ftueHintObservable, inventoryGainObservable, loginRewardStageObservable,
    screenCoachMarksObservable } from "../../system/clientObservables";
import ClientInventoryManager from "../../inventory/clientInventoryManager";
import CoachMark from "../types/coachMark";
import PopupUtil from "./popupUtil";

const LISTENER_KEY = "signInPromptUtil";
// How long the mark stays after the last bill it follows, unless closed.
export const COACH_MARK_DURATION_MS = 10_000;
// How many dollars a guest's count has to show before they are asked.
export const SIGN_IN_PROMPT_MIN_DOLLARS = 10;

const coachMark: CoachMark = {
    targetElementId: "dollarCounter",
    text: "to Keep Your Money",
    green: true,
    button: {label: "Sign In", onClick: () => PopupUtil.openPopup({popupType: "authPrompt"})},
    onDismiss: () => hide(),
};

// A bill collected that the mark is still to follow, once neither a reward's mark nor a first-time hint is up.
let pending = false;
let hideTimeout: ReturnType<typeof setTimeout> | undefined = undefined;

// Asks a guest to sign in, now that they have enough to lose, each time a bill they collected brings their count to
// that much or more: beneath the count, for a while after the last, or until closed. A reward alone never asks.
function onBillCollected(): void
{
    if (App.getUser().userType != UserTypeEnumMap.Guest
        || ClientInventoryManager.getDollarsShown() < SIGN_IN_PROMPT_MIN_DOLLARS)
        return;
    pending = true;
    tryShow();
}

function tryShow(): void
{
    if (!pending || loginRewardStageObservable.peek() != "none" || ftueHintObservable.peek() != null)
        return;
    pending = false;
    if (!screenCoachMarksObservable.peek().includes(coachMark))
        screenCoachMarksObservable.change(coachMarks => [...coachMarks, coachMark]);
    clearTimeout(hideTimeout);
    hideTimeout = setTimeout(hide, COACH_MARK_DURATION_MS);
}

function hide(): void
{
    clearTimeout(hideTimeout);
    hideTimeout = undefined;
    screenCoachMarksObservable.change(coachMarks => coachMarks.filter(mark => mark != coachMark));
}

// Registered on import (see app.ts). (A bill's dollar is in the count by now; see ClientInventoryManager.)
inventoryGainObservable.addListener(LISTENER_KEY, itemType => {
    if (itemType == InventoryItemTypeEnumMap.Dollar)
        onBillCollected();
});
// A reward's mark takes the place beneath the count, and this one waits for it to go.
loginRewardStageObservable.addListener(LISTENER_KEY, stage => {
    if (stage == "none")
        tryShow();
    else if (screenCoachMarksObservable.peek().includes(coachMark))
    {
        hide();
        pending = true;
    }
});
// Someone being shown how to do something is asked once they have been (see FTUEHintUtil).
ftueHintObservable.addListener(LISTENER_KEY, hint => {
    if (hint == null)
        tryShow();
    else if (screenCoachMarksObservable.peek().includes(coachMark))
    {
        hide();
        pending = true;
    }
});
