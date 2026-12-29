import { InventoryItemTypeEnumMap } from "../../../shared/inventory/types/inventoryItemType";
import { UserTypeEnumMap } from "../../../shared/user/types/userType";
import App from "../../app";
import { ftueHintObservable, inventoryGainObservable, loginRewardStageObservable,
    screenCoachMarksObservable } from "../../system/clientObservables";
import CoachMark from "../types/coachMark";
import PopupUtil from "./popupUtil";

const LISTENER_KEY = "signInPromptUtil";
// How long the mark stays after the last dollar it follows, unless closed.
export const COACH_MARK_DURATION_MS = 10_000;

const coachMark: CoachMark = {
    targetElementId: "dollarCounter",
    text: "to save progress",
    green: true,
    button: {label: "Sign In", onClick: () => PopupUtil.openPopup({popupType: "authPrompt"})},
    onDismiss: () => hide(),
};

// A dollar gained that the mark is still to follow, once neither a reward's mark nor a first-time hint is up.
let pending = false;
let hideTimeout: ReturnType<typeof setTimeout> | undefined = undefined;

// Asks a guest to sign in, now that they have something to lose, each time a dollar reaches them, by a bill or a reward,
// as soon as the reward's own mark has gone: beneath the count, for a while after the last, or until closed.
function onDollarGained(): void
{
    if (App.getUser().userType != UserTypeEnumMap.Guest)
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

// Registered on import (see app.ts).
inventoryGainObservable.addListener(LISTENER_KEY, itemType => {
    if (itemType == InventoryItemTypeEnumMap.Dollar)
        onDollarGained();
});
// A reward's mark takes the place beneath the count, and this one follows it, the reward being a gain too.
loginRewardStageObservable.addListener(LISTENER_KEY, stage => {
    if (stage == "none")
    {
        tryShow();
        return;
    }
    hide();
    if (stage == "shown")
        onDollarGained();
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
