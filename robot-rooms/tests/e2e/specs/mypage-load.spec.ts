/** E2E: the game's page: its settings, and its first room loaded, drawn and clicked without an error. */
import { test, expect } from "../fixtures/auth.fixture";
import { SELECTORS } from "../helpers/constants";
import { waitForRoomLoaded } from "../helpers/game";

// The canvas appears once the bundle has made its renderer, while the first room is on its way: allow extra time.
const GAME_INIT_TIMEOUT = 45_000;

test.describe("Main Page (/)", () => {
    test("loads its first room, draws it and takes the mouse without an error", async ({ page }) => {
        // Listens from before the page opens: meshes and shaders fail, if they do, while the room comes in.
        const errors: string[] = [];
        page.on("console", (msg) => {
            if (msg.type() === "error")
                errors.push(msg.text());
        });
        page.on("pageerror", (err) => errors.push(err.message));

        await page.goto("/", { waitUntil: "networkidle" });
        const canvas = page.locator(SELECTORS.THREE_CANVAS);
        await expect(canvas).toBeVisible({ timeout: GAME_INIT_TIMEOUT });
        await waitForRoomLoaded(page);
        await page.waitForTimeout(5000); // The room's objects go on loading their meshes.

        const box = (await canvas.boundingBox())!;
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.move(box.x + box.width / 2 + 50, box.y + box.height / 2 + 50);
        await page.waitForTimeout(1000);

        expect(errors.filter((e) => !e.includes("favicon") && !e.includes("404"))).toEqual([]);
    });

    test("thingspool_env is injected into window", async ({ authenticatedPage }, testInfo) => {
        const env = await authenticatedPage.evaluate(() => (window as any).thingspool_env);
        const isLocal = /localhost|127\.0\.0\.1/.test(testInfo.project.use.baseURL ?? "");
        expect(env.mode).toBeTruthy();
        expect(env.socket_server_url).toMatch(isLocal ? /localhost|127\.0\.0\.1/ : /staging\.thingspool\.net/);
        expect(env.serverType).toBe(isLocal ? "Live" : "Staging");
    });
});
