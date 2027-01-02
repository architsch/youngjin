/** Asking a guest to sign in once the bills they collect add up to enough (see SignInPromptUtil). */
import { describe, it, expect, beforeEach, afterEach, vi, Mock } from "vitest";

vi.mock("../../../src/client/app", () => ({ default: { getUser: vi.fn() } }));

import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import { COACH_MARK_DURATION_MS, SIGN_IN_PROMPT_MIN_DOLLARS } from "../../../src/client/ui/util/signInPromptUtil";

describe("asking a guest to sign in", () => {
    const DOLLAR = InventoryItemTypeEnumMap.Dollar;
    let observables: typeof import("../../../src/client/system/clientObservables");

    const marks = () => observables.screenCoachMarksObservable.peek();
    // A bill reaching the count, which then shows so many dollars.
    const collectBill = (dollarsShown: number) => {
        observables.inventoryObservable.set({[DOLLAR]: dollarsShown});
        observables.inventoryGainObservable.set(DOLLAR);
    };
    // A reward told, then shown under the count, then gone, as LoginRewardUtil steps through them.
    const reward = () => ["waiting", "shown", "none"].forEach(stage => observables.loginRewardStageObservable.set(stage as any));

    async function openPage(userType: number): Promise<void>
    {
        vi.resetModules();
        const {default: App} = await import("../../../src/client/app");
        (App.getUser as Mock).mockReturnValue({userType});
        observables = await import("../../../src/client/system/clientObservables");
        await import("../../../src/client/ui/util/signInPromptUtil");
    }

    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("comes with the bill that brings the count to enough, never with less, nor for a reward", async () => {
        await openPage(UserTypeEnumMap.Guest);
        collectBill(SIGN_IN_PROMPT_MIN_DOLLARS - 1);
        observables.inventoryObservable.set({[DOLLAR]: SIGN_IN_PROMPT_MIN_DOLLARS});
        reward();
        expect(marks()).toEqual([]);

        collectBill(SIGN_IN_PROMPT_MIN_DOLLARS);
        expect(marks()).toEqual([expect.objectContaining({targetElementId: "dollarCounter",
            button: expect.objectContaining({label: "Sign In"}), onDismiss: expect.any(Function)})]);
    });

    it("gives way to a reward's mark, and comes back as soon as it has gone, for a while", async () => {
        await openPage(UserTypeEnumMap.Guest);
        collectBill(SIGN_IN_PROMPT_MIN_DOLLARS);
        const stage = observables.loginRewardStageObservable;

        stage.set("waiting");
        stage.set("shown");
        vi.advanceTimersByTime(60_000);
        expect(marks()).toEqual([]);

        stage.set("none");
        vi.advanceTimersByTime(COACH_MARK_DURATION_MS - 1);
        expect(marks()).toHaveLength(1);
        vi.advanceTimersByTime(1);
        expect(marks()).toEqual([]);
    });

    it("is never asked of anyone signed in", async () => {
        for (const userType of [UserTypeEnumMap.Member, UserTypeEnumMap.Admin])
        {
            await openPage(userType);
            collectBill(SIGN_IN_PROMPT_MIN_DOLLARS);
            vi.advanceTimersByTime(60_000);
            expect(marks()).toEqual([]);
        }
    });
});
