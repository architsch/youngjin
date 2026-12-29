import UserCommandSignal from "../../../shared/user/types/userCommandSignal";
import { FTUEElementCode } from "../../../shared/user/types/ftueElementCode";
import FTUEElementUtil from "../../../shared/user/util/ftueElementUtil";
import App from "../../app";
import SocketsClient from "../../networking/client/socketsClient";
import { screenCoachMarksObservable } from "../../system/clientObservables";
import ChatFocusUtil from "./chatFocusUtil";

const FTUEUtil =
{
    tryAddFTUEElement: (ftueElementCode: FTUEElementCode) =>
    {
        const ftue = App.getUser().ftue;
        if (FTUEElementUtil.has(ftue, ftueElementCode))
            return;
        const element = FTUEElementUtil.toChar(ftueElementCode);
        SocketsClient.emitUserCommandSignal(new UserCommandSignal(`addFTUEElement ${element}`));
        App.getUser().ftue = `${ftue}${element}`;
        // Using the feature removes its coach mark immediately.
        FTUEUtil.hideCoachMark(ftueElementCode);
    },
    hasFTUEElement: (ftueElementCode: FTUEElementCode) =>
    {
        return FTUEElementUtil.has(App.getUser().ftue, ftueElementCode);
    },
    // Shows a coach mark unless the element was experienced meanwhile (marks are scheduled in advance).
    tryShowCoachMark: (ftueElementCode: FTUEElementCode, targetElementId: string, text: string) =>
    {
        if (FTUEUtil.hasFTUEElement(ftueElementCode))
            return;
        // Marks accumulate rather than replace; one mark per element.
        screenCoachMarksObservable.change(coachMarks =>
            coachMarks.some(mark => mark.ftueElementCode == ftueElementCode)
                ? coachMarks
                : [...coachMarks, {ftueElementCode, targetElementId, text}]);
    },
    // Removes a mark, once its feature is used or when the owning UI's control is gone or disabled.
    hideCoachMark: (ftueElementCode: FTUEElementCode) =>
    {
        screenCoachMarksObservable.change(coachMarks =>
            coachMarks.filter(mark => mark.ftueElementCode != ftueElementCode));
    },
    // How to move, as the tutorial's first step and the first hint tell it: with the keys where the main pointer is a mouse
    // or trackpad, which a keyboard probably comes with.
    getMoveCaption: (): string =>
    {
        return ChatFocusUtil.keepsFocus() ? "Drag to move,<br>or use the arrow keys" : "Drag to move";
    },
}

export default FTUEUtil;
