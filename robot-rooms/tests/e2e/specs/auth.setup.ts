import { test as setup, expect } from "@playwright/test";
import path from "path";
import fs from "fs";
import { MAX_GUESTS_PER_CLIENT, WINDOW_MS } from "../../../src/server/user/util/guestCreationLimitUtil";
import { MINUTE_IN_MS } from "../../../src/shared/system/sharedConstants";
import { TIMEOUTS } from "../helpers/constants";

const AUTH_STATE_PATH = path.join(__dirname, "../.auth/guest.json");
const AUTH_STATE_MAX_AGE_MS = 30 * 60 * 1000; // 30 minutes

// Creates a guest (visiting / sets thingspool_token) and saves the storage state. Reuses a recent saved
// state (< 30 min) to stay under the staging guest creation limit.
setup("authenticate as guest", async ({ page }) => {
    const authDir = path.dirname(AUTH_STATE_PATH);
    if (!fs.existsSync(authDir)) {
        fs.mkdirSync(authDir, { recursive: true });
    }

    // Reuse only if recent and still accepted (a server restart invalidates sessions).
    if (fs.existsSync(AUTH_STATE_PATH)) {
        const age = Date.now() - fs.statSync(AUTH_STATE_PATH).mtimeMs;
        if (age < AUTH_STATE_MAX_AGE_MS) {
            // Load the saved cookies, then check the server still accepts them.
            await page.context().addCookies(
                JSON.parse(fs.readFileSync(AUTH_STATE_PATH, "utf-8")).cookies ?? [],
            );
            const checkResponse = await page.goto("/", { waitUntil: "domcontentloaded" });
            if (checkResponse && checkResponse.status() === 200) {
                // eslint-disable-next-line no-console
                console.log(`Reusing cached auth state (age: ${Math.round(age / 1000)}s)`);
                return;
            }
            // Token rejected: discard the cache and create a fresh guest.
            // eslint-disable-next-line no-console
            console.log("Cached auth state is stale (server rejected token). Creating new guest.");
            fs.unlinkSync(AUTH_STATE_PATH);
        }
    }

    // Create a new guest session
    const response = await page.goto("/", { waitUntil: "networkidle" });
    const status = response?.status() ?? 0;
    const body = await page.textContent("body");

    if (status === 401 || body?.includes("Failed to identify the user")) {
        throw new Error(
            "Guest creation was rate-limited by the staging server. " +
            `The server allows ${MAX_GUESTS_PER_CLIENT} guest accounts per User-Agent per ${WINDOW_MS / MINUTE_IN_MS} minutes. ` +
            `In CI, this resets on each staging deploy. Locally, wait up to ${WINDOW_MS / MINUTE_IN_MS} minutes.`
        );
    }

    // Verify the authenticated game page rendered
    await expect(page.locator("#gameCanvasRoot")).toBeAttached({ timeout: 30_000 });

    // Over a new guest's screen until accepted, which is kept for the tests (see HouseRulesUtil).
    const acceptHouseRules = page.locator("#houseRulesOkButton");
    await acceptHouseRules.click({ timeout: TIMEOUTS.ROOM_LOAD });
    await expect(acceptHouseRules).toBeHidden();

    // Save cookies for reuse by all authenticated test projects
    await page.context().storageState({ path: AUTH_STATE_PATH });

    // Disconnect so the server removes the player from the room.
    await page.evaluate(() => {
        return new Promise<void>((resolve) => {
            const io = (window as any).__socket_io_instance;
            if (!io || io.disconnected) { resolve(); return; }
            io.on("disconnect", () => resolve());
            io.disconnect();
            setTimeout(resolve, 3000);
        });
    }).catch(() => {});
});
