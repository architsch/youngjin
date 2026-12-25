/** E2E: a link to a room that is gone. */
import { test, expect } from "../fixtures/auth.fixture";
import { TIMEOUTS } from "../helpers/constants";
import { waitForRoomLoaded, captureConsole } from "../helpers/game";

test.describe("Room Navigation", () => {
    test("visiting /:roomID with a non-existent room ID falls back to a room that exists", async ({ page }) => {
        const console = captureConsole(page);

        // Well-formed but unclaimed (malformed ids 404 earlier), like a link to a deleted room.
        await page.goto("/nonexistentRoom00001", { waitUntil: "networkidle" });

        // Socket should eventually connect (server redirects to fallback room)
        await console.waitFor("Successfully connected to socket server", TIMEOUTS.ROOM_LOAD);

        // A URL room is server-routed, so an unusable one must fall back to a hub.
        await waitForRoomLoaded(page);

        console.stop();

        // Filter for critical errors (excluding favicon and 404 noise)
        const criticalErrors = console.errors.filter(
            (e) => !e.includes("favicon") && !e.includes("404"),
        );
        expect(criticalErrors).toHaveLength(0);
    });
});
