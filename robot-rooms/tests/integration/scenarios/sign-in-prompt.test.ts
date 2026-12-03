/**
 * Integration tests: asking a guest to sign in each time a dollar reaches them (see SignInPromptUtil): by a bill, or a
 * welcome or a day's reward, as soon as the reward's own mark has gone; beneath the count, green, with a button to sign in
 * and an x; for a while after the last dollar, or until closed; never asked of anyone signed in. Each test is a page of its
 * own, the util keeping what it has done for as long as the page lasts.
 */
import { describe, it, expect, beforeEach, afterEach, vi, Mock } from "vitest";

vi.mock("../../../src/client/app", () => ({ default: { getUser: vi.fn() } }));

import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import { COACH_MARK_DURATION_MS } from "../../../src/client/ui/util/signInPromptUtil";

describe("asking a guest to sign in", () => {
    let observables: typeof import("../../../src/client/system/clientObservables");
    let popups: string[];

    const marks = () => observables.screenCoachMarksObservable.peek();
    const texts = () => marks().map(mark => mark.text);
    const gainDollar = () => observables.inventoryGainObservable.set(InventoryItemTypeEnumMap.Dollar);
    // A reward told, then shown under the count, then gone, as LoginRewardUtil steps through them.
    const reward = () => ["waiting", "shown", "none"].forEach(stage => observables.loginRewardStageObservable.set(stage as any));

    async function openPage(userType: number): Promise<void>
    {
        vi.resetModules();
        const {default: App} = await import("../../../src/client/app");
        (App.getUser as Mock).mockReturnValue({userType});
        observables = await import("../../../src/client/system/clientObservables");
        await import("../../../src/client/ui/util/signInPromptUtil");
        popups = [];
        observables.popupStateObservable.addListener("test", state => { popups.push(state.popupType); });
    }

    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("comes under the count as soon as a bill's dollar reaches it, green, with a button to sign in and an x", async () => {
        await openPage(UserTypeEnumMap.Guest);
        expect(marks()).toEqual([]);

        gainDollar();
        expect(marks()).toEqual([expect.objectContaining({targetElementId: "dollarCounter", text: "to save progress",
            green: true, button: expect.objectContaining({label: "Sign In"}), onDismiss: expect.any(Function)})]);
        expect(marks()[0].reward).toBeUndefined();
    });

    it(`goes ${COACH_MARK_DURATION_MS / 1000} seconds after the last dollar, unless closed`, async () => {
        await openPage(UserTypeEnumMap.Guest);
        gainDollar();
        vi.advanceTimersByTime(COACH_MARK_DURATION_MS - 1);
        gainDollar();
        vi.advanceTimersByTime(COACH_MARK_DURATION_MS - 1);
        expect(texts()).toEqual(["to save progress"]);

        vi.advanceTimersByTime(1);
        expect(marks()).toEqual([]);
    });

    it("gives way to a reward's mark, from the moment the reward is told, and comes back as soon as it has gone", async () => {
        await openPage(UserTypeEnumMap.Guest);
        gainDollar();
        const stage = observables.loginRewardStageObservable;

        stage.set("waiting");
        expect(marks()).toEqual([]);
        gainDollar();
        vi.advanceTimersByTime(60_000);
        expect(marks()).toEqual([]);

        stage.set("shown");
        vi.advanceTimersByTime(60_000);
        expect(marks()).toEqual([]);

        stage.set("none");
        expect(texts()).toEqual(["to save progress"]);
        vi.advanceTimersByTime(COACH_MARK_DURATION_MS - 1);
        expect(texts()).toEqual(["to save progress"]);
        vi.advanceTimersByTime(1);
        expect(marks()).toEqual([]);
    });

    it("follows a reward, a welcome or a day's, as a dollar gained", async () => {
        await openPage(UserTypeEnumMap.Guest);
        reward();
        expect(texts()).toEqual(["to save progress"]);
    });

    it("isn't asked of a reward not yet shown, nor of anything that isn't a dollar", async () => {
        await openPage(UserTypeEnumMap.Guest);
        observables.loginRewardStageObservable.set("waiting");
        observables.loginRewardStageObservable.set("none");
        observables.inventoryGainObservable.set("somethingElse");
        vi.advanceTimersByTime(60_000);
        expect(marks()).toEqual([]);
    });

    it("comes again with each dollar after it has gone or been closed", async () => {
        await openPage(UserTypeEnumMap.Guest);
        gainDollar();
        vi.advanceTimersByTime(COACH_MARK_DURATION_MS);
        expect(marks()).toEqual([]);

        gainDollar();
        expect(marks()).toHaveLength(1);
        marks()[0].onDismiss!();
        expect(marks()).toEqual([]);

        gainDollar();
        expect(marks()).toHaveLength(1);
        marks()[0].onDismiss!();
        reward();
        expect(marks()).toHaveLength(1);
    });

    it(`stays its full ${COACH_MARK_DURATION_MS / 1000} seconds when it comes back soon after being closed`, async () => {
        await openPage(UserTypeEnumMap.Guest);
        gainDollar();
        vi.advanceTimersByTime(COACH_MARK_DURATION_MS / 2);
        marks()[0].onDismiss!();
        gainDollar();
        vi.advanceTimersByTime(COACH_MARK_DURATION_MS - 1);
        expect(marks()).toHaveLength(1);
    });

    it("opens signing in however many times its button is pressed, staying up meanwhile", async () => {
        await openPage(UserTypeEnumMap.Guest);
        gainDollar();
        marks()[0].button!.onClick();
        marks()[0].button!.onClick();
        expect(popups).toEqual(["authPrompt", "authPrompt"]);
        expect(marks()).toHaveLength(1);
    });

    it("closes and goes alone, leaving any other mark", async () => {
        await openPage(UserTypeEnumMap.Guest);
        const other = {targetElementId: "gameModeToggleSwitch", text: "Try Editing"};
        observables.screenCoachMarksObservable.set([other]);
        gainDollar();
        gainDollar();
        expect(marks()).toHaveLength(2);

        marks()[1].onDismiss!();
        expect(marks()).toEqual([other]);

        gainDollar();
        vi.advanceTimersByTime(COACH_MARK_DURATION_MS);
        expect(marks()).toEqual([other]);
    });

    it("is never asked of anyone signed in", async () => {
        for (const userType of [UserTypeEnumMap.Member, UserTypeEnumMap.Admin])
        {
            await openPage(userType);
            gainDollar();
            reward();
            vi.advanceTimersByTime(60_000);
            expect(marks()).toEqual([]);
        }
    });
});
