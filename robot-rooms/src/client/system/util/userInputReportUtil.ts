import App from "../../app";
import SocketsClient from "../../networking/client/socketsClient";
import UserInputSignal from "../../../shared/user/types/userInputSignal";
import { USER_INPUT_REPORT_INTERVAL_MS } from "../clientConstants";

// What a person gives the page only by doing something: a key, a press of the pointer (a click or a tap) or the wheel.
// Not a move of the pointer, which a hand passing over the page makes, nor a move of the player, which a push makes.
const INPUT_EVENT_TYPES = ["keydown", "pointerdown", "wheel"];

// Tells the server, now and then, that the user gave the page input, so that someone playing is never sent out for
// doing nothing (see IdleDepartureUtil). Heard at the window as it sets out, so that no control keeping it to itself
// hides it. A camera page has no user of its own.
const UserInputReportUtil =
{
    install: (): void =>
    {
        if (App.getWatchedUserID().length > 0)
            return;
        for (const type of INPUT_EVENT_TYPES)
            window.addEventListener(type, onInput, {capture: true, passive: true});
    },
}

let lastReportedAt = Number.NEGATIVE_INFINITY;

function onInput(): void
{
    const now = performance.now();
    if (now - lastReportedAt < USER_INPUT_REPORT_INTERVAL_MS)
        return;
    lastReportedAt = now;
    SocketsClient.emitUserInputSignal(new UserInputSignal());
}

export default UserInputReportUtil;
