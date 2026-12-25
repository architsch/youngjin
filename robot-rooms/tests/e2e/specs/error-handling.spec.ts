/** E2E: rate-limit headers, status codes for invalid routes, and auth rejection on API endpoints. */
import { test, expect } from "@playwright/test";

test.describe("Error Handling", () => {
    test("API endpoints reject unauthenticated requests", async ({ request }) => {
        const response = await request.post("/api/room/change_room_texture", {
            data: { texturePackPath: "default" },
            headers: { "Cookie": "" },
        });
        expect([401, 403]).toContain(response.status());
    });

    test("paths that are not room addresses return 404", async ({ request }) => {
        // They must 404 before identification (otherwise each scanner probe costs a guest account). Avoids
        // static-file extensions, which local dev serves from public/.
        for (const path of ["/wp-login.php", "/.env", "/this-is-not-a-room-id", "/this/page/does/not/exist"])
            expect((await request.get(path)).status(), `Expected 404 for ${path}`).toBe(404);
    });

    test("rate limit headers are present on page responses", async ({ request }) => {
        const headers = (await request.get("/")).headers();
        expect(headers["ratelimit-limit"] || headers["x-ratelimit-limit"] || headers["retry-after"]).toBeTruthy();
    });
});
