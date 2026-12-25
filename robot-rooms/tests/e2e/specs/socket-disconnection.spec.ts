/** E2E: what the page does once its connection ends: by the server's doing, for a moment, and for long. Staging can't be
 *  restarted, so the server's disconnect goes through Socket.IO's own listeners, and the network drops over CDP. */
import { test, expect, CDPSession, Page } from "@playwright/test";
import { disconnectSocket } from "../fixtures/auth.fixture";

// Longer than elsewhere, since the server may still be cleaning up the previous test's context.
const TIMEOUT = 30_000;

let cdp: CDPSession | undefined;

async function setOffline(page: Page, offline: boolean): Promise<void>
{
    cdp ??= await page.context().newCDPSession(page);
    const throughput = offline ? 0 : -1;
    await cdp.send("Network.emulateNetworkConditions",
        { offline, latency: 0, downloadThroughput: throughput, uploadThroughput: throughput });
}

/** Of the page shown now: one that reloaded never connects its old self again. */
async function waitUntilConnected(page: Page, connected: boolean): Promise<void>
{
    await page.waitForFunction((expected) => (window as any).__socket_io_instance?.connected === expected, connected,
        { timeout: TIMEOUT });
}

/** Resolves once the page requests itself again. Its load event can come much later: the browser first finishes
 * what the old page had left to draw, which takes many seconds for a room drawn without a GPU. */
async function waitForReload(page: Page): Promise<void>
{
    await page.waitForRequest((request) => request.isNavigationRequest() && request.frame() === page.mainFrame());
}

test.describe("Socket Disconnection Handling", () => {
    test.beforeEach(async ({ page }) => {
        await page.goto("/", { waitUntil: "networkidle" });
        await waitUntilConnected(page, true);
    });

    test.afterEach(async ({ page }) => {
        if (cdp)
            await setOffline(page, false).catch(() => {});
        await cdp?.detach().catch(() => {});
        cdp = undefined;
        // Without a connection the disconnect is skipped, and a stale session remains.
        await waitUntilConnected(page, true).catch(() => {});
        await disconnectSocket(page);
    });

    test("a page the server disconnected reloads once the server is healthy again", async ({ page }) => {
        // As a deploy looks from here: a gateway's error, then nobody listening, then the server.
        let polls = 0;
        await page.route("**/health", (route) => {
            polls++;
            if (polls === 1)
                return route.fulfill({ status: 502, contentType: "text/html", body: "<h1>502 Bad Gateway</h1>" });
            return polls === 2 ? route.abort("connectionrefused") : route.continue();
        });

        const reload = waitForReload(page);
        await page.evaluate(() => {
            const socket = (window as any).__socket_io_instance;
            socket.connected = false;
            socket.disconnected = true;
            // component-emitter stores listeners under "$"-prefixed keys.
            for (const listener of [...socket._callbacks["$disconnect"]])
                listener.call(socket, "io server disconnect");
        });
        await reload;
        expect(polls).toBeGreaterThanOrEqual(3);
    });

    test("a page whose network drops for a moment reconnects by itself", async ({ page }) => {
        await page.evaluate(() => { (window as any).__notReloaded = true; });
        await setOffline(page, true);
        await waitUntilConnected(page, false);

        await setOffline(page, false);
        await waitUntilConnected(page, true);
        expect(await page.evaluate(() => (window as any).__notReloaded)).toBe(true);
    });

    test("a page that has given up reconnecting reloads once the server answers again", async ({ page }) => {
        await page.evaluate(() => {
            const manager = (window as any).__socket_io_instance.io;
            manager._reconnectionAttempts = 2;
            manager._reconnectionDelay = 500;
            manager._reconnectionDelayMax = 500;
            manager._timeout = 2000;
        });
        const givenUp = page.waitForEvent("console",
            { predicate: (msg) => msg.text().includes("All reconnection attempts exhausted"), timeout: TIMEOUT });
        await setOffline(page, true);
        await givenUp;

        const reload = waitForReload(page);
        await setOffline(page, false);
        await reload;
    });
});
