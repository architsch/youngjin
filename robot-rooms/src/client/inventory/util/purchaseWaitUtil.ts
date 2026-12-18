import { connectionStateObservable, pendingPurchaseElementObservable } from "../../system/clientObservables";
import ScreenInputBlockUtil from "../../ui/util/screenInputBlockUtil";

// Past this an answer isn't coming, the connection having gone.
export const ANSWER_TIMEOUT_MS = 5000;
const CONNECTION_LISTENER_KEY = "purchaseWaitUtil";

let waiting: {purchase: string, since: number, endHold: () => void, timeout: ReturnType<typeof setTimeout>} | undefined
    = undefined;

// The wait for the server's answer to a purchase, one at a time: until it comes, or can't, what was clicked shows the wait
// and the screen takes no input, so that nothing the answer is for can change meanwhile.
const PurchaseWaitUtil =
{
    isWaiting: (): boolean =>
    {
        // Its timer may come late, held back with the page out of sight.
        if (waiting != undefined && Date.now() - waiting.since >= ANSWER_TIMEOUT_MS)
            PurchaseWaitUtil.stop();
        return waiting != undefined;
    },
    // Until the answer (see stop), the timeout or a change of connection, which takes its answers with it. purchase: what
    // names it; elementId: what was clicked.
    start: (purchase: string, elementId: string): void =>
    {
        PurchaseWaitUtil.stop();
        waiting = {purchase, since: Date.now(), endHold: ScreenInputBlockUtil.hold(),
            timeout: setTimeout(() => PurchaseWaitUtil.stop(purchase), ANSWER_TIMEOUT_MS)};
        pendingPurchaseElementObservable.set(elementId);
        connectionStateObservable.addListener(CONNECTION_LISTENER_KEY, () => PurchaseWaitUtil.stop());
    },
    // Ends the wait on that purchase, or on whichever it is.
    stop: (purchase?: string): void =>
    {
        if (waiting == undefined || (purchase != undefined && waiting.purchase != purchase))
            return;
        clearTimeout(waiting.timeout);
        waiting.endHold();
        waiting = undefined;
        pendingPurchaseElementObservable.set(null);
        connectionStateObservable.removeListener(CONNECTION_LISTENER_KEY);
    },
}

export default PurchaseWaitUtil;
