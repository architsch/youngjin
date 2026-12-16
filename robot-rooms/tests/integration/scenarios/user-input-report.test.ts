/**
 * Scenario tests: a page tells the server, now and then, that its user gave it input (see UserInputReportUtil), so that
 * someone playing is never sent out for doing nothing: a key, a press of the pointer or the wheel, heard at the window
 * as it sets out; the first at once, then none again until the interval is up, whatever the input. A move of the
 * pointer is no input, and a camera page tells of none. That the server counts it is idle-departure.test.ts's.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { USER_INPUT_REPORT_INTERVAL_MS } from "../../../src/client/system/clientConstants";

// The window's listeners, and whose view the page shows: a camera page shows an agent's.
const page = vi.hoisted(() => ({
    watchedUserID: "",
    listeners: [] as {type: string, listener: () => void, options?: boolean | AddEventListenerOptions}[],
}));

vi.mock("../../../src/client/networking/client/socketsClient", () => ({
    default: { emitUserInputSignal: vi.fn() },
}));

vi.mock("../../../src/client/app", () => ({
    default: { getWatchedUserID: () => page.watchedUserID },
}));

let SocketsClient: { emitUserInputSignal: ReturnType<typeof vi.fn> };

/** Brings the page up as the client does, with a fresh UserInputReportUtil. */
async function load(watchedUserID: string = ""): Promise<void>
{
    page.watchedUserID = watchedUserID;
    page.listeners = [];
    vi.resetModules();
    // The mocked module outlives vi.resetModules, calls and all.
    vi.clearAllMocks();
    SocketsClient = (await import("../../../src/client/networking/client/socketsClient")).default as any;
    (await import("../../../src/client/system/util/userInputReportUtil")).default.install();
}

/** An event of this type setting out from the window. */
function give(type: string): void
{
    for (const {listener} of page.listeners.filter(entry => entry.type == type))
        listener();
}

const reports = (): number => SocketsClient.emitUserInputSignal.mock.calls.length;

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", {
        addEventListener: (type: string, listener: () => void, options?: boolean | AddEventListenerOptions) => {
            page.listeners.push({type, listener, options});
        },
        removeEventListener: () => {},
    });
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe("a page's user giving it input", () => {
    it("is told at once, then not again until the interval since is up, whatever the input", async () => {
        await load();
        vi.advanceTimersByTime(3 * USER_INPUT_REPORT_INTERVAL_MS);
        expect(reports()).toBe(0);

        give("keydown");
        expect(reports()).toBe(1);
        vi.advanceTimersByTime(USER_INPUT_REPORT_INTERVAL_MS - 1);
        for (const type of ["keydown", "pointerdown", "wheel"])
            give(type);
        expect(reports()).toBe(1);
        vi.advanceTimersByTime(1);
        give("wheel");
        expect(reports()).toBe(2);

        // From the last one told, not from the last input.
        vi.advanceTimersByTime(USER_INPUT_REPORT_INTERVAL_MS - 1);
        give("pointerdown");
        expect(reports()).toBe(2);
        vi.advanceTimersByTime(1);
        give("pointerdown");
        expect(reports()).toBe(3);
    });

    it("is a key, a press of the pointer or the wheel, each heard as it sets out from the window", async () => {
        for (const type of ["keydown", "pointerdown", "wheel"])
        {
            await load();
            give(type);
            expect(reports(), type).toBe(1);
            // Before any control on the page could keep it to itself.
            expect(page.listeners.find(entry => entry.type == type)!.options, type)
                .toEqual(expect.objectContaining({capture: true}));
        }
    });

    it("is not a move of the pointer, which a hand passing over the page makes", async () => {
        await load();
        for (const type of ["pointermove", "mousemove", "pointerover", "pointerenter"])
            give(type);
        expect(reports()).toBe(0);
    });

    it("is never told by a camera page, which has no user of its own", async () => {
        await load("someAgentID");
        for (const type of ["keydown", "pointerdown", "wheel"])
            give(type);
        expect(reports()).toBe(0);
    });
});
