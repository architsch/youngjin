import { test } from "@playwright/test";
import { TIMEOUTS } from "../helpers/constants";
import { captureConsole } from "../helpers/game";
import { disconnectSocket } from "../fixtures/auth.fixture";

// Uses `page` directly (with setup cookies), since console capture must start before navigation.

test.afterEach(async ({ page }) => {
    await disconnectSocket(page);
});

test("the client connects to the socket server over a websocket", async ({ page }) => {
    const console = captureConsole(page);
    await page.goto("/", { waitUntil: "networkidle" });
    await console.waitFor("transport: websocket", TIMEOUTS.SOCKET_CONNECT);
});
