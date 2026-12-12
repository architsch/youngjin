/** E2E: in another site's frame, where the browser withholds the session, the game's address shows a cover (see
 *  FramedCoverUtil), whose button opens the game in a tab of its own, as the player the browser already is. */
import { Page } from "@playwright/test";
import { test, expect, disconnectSocket } from "../fixtures/auth.fixture";

const PORTAL_URL = "https://portal.example/";

async function getPlayerID(page: Page): Promise<string>
{
    const env = await page.waitForFunction(() => (window as any).thingspool_env);
    return (await env.jsonValue()).userString.split(" ")[0];
}

test.describe("Another site's frame", () => {
    test("shows a cover that opens the game in a tab of its own", async ({ page, context, baseURL }) => {
        await page.goto("/", { waitUntil: "domcontentloaded" });
        const playerID = await getPlayerID(page);

        // Chrome asks before a site may frame a game that runs on this machine.
        await context.grantPermissions(["local-network-access"], { origin: PORTAL_URL });
        await page.route(PORTAL_URL, (route) => route.fulfill({ contentType: "text/html",
            body: `<iframe src="${baseURL}" width="640" height="360"></iframe>` }));
        await page.goto(PORTAL_URL);
        const playLink = page.frameLocator("iframe").getByRole("link", { name: "Play" });
        await expect(playLink).toBeVisible();

        const opening = context.waitForEvent("page");
        await playLink.click();
        const game = await opening;
        expect(await getPlayerID(game)).toBe(playerID);
        await disconnectSocket(game);
    });
});
