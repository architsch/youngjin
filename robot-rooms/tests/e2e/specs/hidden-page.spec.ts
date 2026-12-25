/** E2E: a page out of sight joins no room until it is shown (see AwayDisconnectUtil), since it runs no frames and a
 *  player arriving on it could not walk out of the door. Hidden is emulated as Chrome makes a page hidden: it reads
 *  "hidden", hears the event, and gets no animation frames until it is shown. */
import { test, expect } from "../fixtures/auth.fixture";
import { TIMEOUTS } from "../helpers/constants";
import { isSocketConnected, waitForRoomLoaded } from "../helpers/game";
import { SOCKET_RECONNECTION_DELAY_MAX_MS } from "../../../src/client/system/clientConstants";

// As long as Socket.IO ever waits to retry after a drop, so that a retry would have come by then.
const RETRY_WAIT_MS = SOCKET_RECONNECTION_DELAY_MAX_MS;

function emulateHiddenPage(): void
{
    const requestFrame = window.requestAnimationFrame.bind(window);
    const cancelFrame = window.cancelAnimationFrame.bind(window);
    let hidden = true;
    let nextHeldId = -1;
    const held = new Map<number, FrameRequestCallback>();
    window.requestAnimationFrame = (callback) => {
        if (!hidden)
            return requestFrame(callback);
        held.set(nextHeldId, callback);
        return nextHeldId--;
    };
    window.cancelAnimationFrame = (id) => { if (id < 0) held.delete(id); else cancelFrame(id); };
    Object.defineProperty(document, "visibilityState", { get: () => hidden ? "hidden" : "visible", configurable: true });
    Object.defineProperty(document, "hidden", { get: () => hidden, configurable: true });
    (window as any).__show = () => {
        hidden = false;
        document.dispatchEvent(new Event("visibilitychange"));
        const callbacks = [...held.values()];
        held.clear();
        callbacks.forEach(callback => requestFrame(callback));
    };
}

test.describe("Hidden page", () => {
    test("a page opened out of sight connects only once it is shown", async ({ page }) => {
        await page.addInitScript(emulateHiddenPage);
        await page.goto("/", { waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => (window as any).__socket_io_instance != null, null,
            { timeout: TIMEOUTS.BUNDLE_LOAD });

        await page.waitForTimeout(RETRY_WAIT_MS);
        expect(await isSocketConnected(page)).toBe(false);

        await page.evaluate(() => (window as any).__show());
        await expect.poll(() => isSocketConnected(page), { timeout: TIMEOUTS.SOCKET_CONNECT }).toBe(true);
        await waitForRoomLoaded(page);
    });
});
