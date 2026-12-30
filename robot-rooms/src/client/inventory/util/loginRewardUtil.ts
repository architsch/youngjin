import LoginRewardSignal from "../../../shared/inventory/types/loginRewardSignal";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import App from "../../app";
import { ftueHintObservable, loginRewardStageObservable, numOpenPopupsObservable, ongoingClientProcessesObservable,
    roomChangedObservable, screenCoachMarksObservable } from "../../system/clientObservables";
import { ongoingClientProcessExists } from "../../system/types/clientProcess";
import ClientInventoryManager from "../clientInventoryManager";

const LISTENER_KEY = "loginRewardUtil";
// Once it can be seen, a moment for the eye to settle on the room.
export const SHOW_DELAY_MS = 500;
export const COACH_MARK_DURATION_MS = 6000;

let dailyDollarsToShow = 0;
let welcomeDollarsToShow = 0;

// Shows what coming back, or a new guest's first multiplayer room, has earned the user, which the server has given them
// already (see ServerInventoryManager): the count rises with a coach mark beneath it, both bouncing. It waits until that
// can be seen, the count being only on a multiplayer room's screen, and nothing being seen behind the loading screen, under
// a popup or on a hidden page, and until the user has been shown how to move (see FTUEHintUtil). Until then the count
// doesn't show the dollars.
const LoginRewardUtil =
{
    onLoginRewardSignalReceived: (signal: LoginRewardSignal): void =>
    {
        ClientInventoryManager.holdBackDollars(signal.dollars);
        if (dailyDollarsToShow + welcomeDollarsToShow == 0)
        {
            ongoingClientProcessesObservable.addListener(LISTENER_KEY, tryShow);
            roomChangedObservable.addListener(LISTENER_KEY, tryShow);
            ftueHintObservable.addListener(LISTENER_KEY, tryShow);
            numOpenPopupsObservable.addListener(LISTENER_KEY, tryShow);
            document.addEventListener("visibilitychange", tryShow);
        }
        if (signal.welcome)
            welcomeDollarsToShow += signal.dollars;
        else
            dailyDollarsToShow += signal.dollars;
        loginRewardStageObservable.set("waiting");
        tryShow();
    },
}

function tryShow(): void
{
    const room = App.getCurrentRoom();
    if (dailyDollarsToShow + welcomeDollarsToShow == 0 || room == undefined || room.roomType == RoomTypeEnumMap.SinglePlayer
        || ongoingClientProcessExists() || document.hidden || ftueHintObservable.peek() != null
        || numOpenPopupsObservable.peek() > 0)
        return;

    ongoingClientProcessesObservable.removeListener(LISTENER_KEY);
    roomChangedObservable.removeListener(LISTENER_KEY);
    ftueHintObservable.removeListener(LISTENER_KEY);
    numOpenPopupsObservable.removeListener(LISTENER_KEY);
    document.removeEventListener("visibilitychange", tryShow);
    const daily = dailyDollarsToShow;
    const welcome = welcomeDollarsToShow;
    dailyDollarsToShow = 0;
    welcomeDollarsToShow = 0;
    setTimeout(() => show(daily, welcome), SHOW_DELAY_MS);
}

function show(daily: number, welcome: number): void
{
    ClientInventoryManager.releaseDollars(daily + welcome);
    screenCoachMarksObservable.change(coachMarks => [...coachMarks, {targetElementId: "dollarCounter", reward: true,
        text: getText(daily, welcome)}]);
    loginRewardStageObservable.set("shown");
    setTimeout(() => {
        screenCoachMarksObservable.change(coachMarks => coachMarks.filter(mark => !mark.reward));
        loginRewardStageObservable.set("none");
    }, COACH_MARK_DURATION_MS);
}

// Both at once only for a guest who came back to the tutorial a day after starting it.
function getText(daily: number, welcome: number): string
{
    if (welcome == 0)
        return `Welcome back!\nHere's your $${daily}\ndaily reward.`;
    if (daily == 0)
        return `Here's your $${welcome}\nwelcome reward.`;
    return `Here's your $${welcome}\nwelcome reward\nand $${daily} daily reward.`;
}

export default LoginRewardUtil;
