/**
 * E2E: room lighting end to end. Guards the wire format: prefs are encoded before voxels and objects,
 * so a misplaced field corrupts everything after it. Only a real socket round trip and render catch this.
 */
import { test, expect } from "../fixtures/auth.fixture";
import { TIMEOUTS } from "../helpers/constants";
import { waitForGameReady, waitForRoomLoaded } from "../helpers/game";
import { MAX_ROOM_PREFS_STEP } from "../../../src/shared/room/util/roomPrefsUtil";

interface RoomLighting
{
    ambientColorIndex: number;
    headLightColorIndex: number;
    headLightPowerStep: number;
    fogColorIndex: number;
    fogNearStep: number;
    fogFarStep: number;
}

async function readLighting(page: any): Promise<RoomLighting>
{
    await page.waitForFunction(
        () => (window as any).__thingspool_automation?.context()?.room != null,
        { timeout: TIMEOUTS.ROOM_LOAD });
    return await page.evaluate(
        () => (window as any).__thingspool_automation.context().room.lighting);
}

test.describe("Room Lighting", () => {
    test("a room arrives carrying lighting the client can read, and its contents past it", async ({ authenticatedPage }) => {
        await waitForGameReady(authenticatedPage);
        await waitForRoomLoaded(authenticatedPage);

        const lighting = await readLighting(authenticatedPage);

        // Undefined or NaN fields mean the wire format is out of step.
        for (const [name, value] of Object.entries(lighting))
        {
            expect(Number.isInteger(value), `${name} is not a whole number`).toBe(true);
            expect(value, `${name} is below its range`).toBeGreaterThanOrEqual(0);
            expect(value, `${name} is above its range`).toBeLessThanOrEqual(MAX_ROOM_PREFS_STEP);
        }

        // Every room has a door: contents arriving prove the prefs before them were read at the right width.
        const ready = await authenticatedPage.evaluate(
            () => (window as any).__thingspool_automation.ready());
        expect(ready.objectCount).toBeGreaterThan(0);
    });
});
