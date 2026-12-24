/**
 * Scenario tests: a page tells the server how wide a view its window gives its user (see UserViewReportUtil), out of which
 * nobody hears them: with each room, and as the window changes shape, but not again for a resize that leaves it as wide,
 * nor from a camera page. That the server goes by it is helper.test.ts's.
 */
import { describe, it, expect, vi } from "vitest";
import type RoomRuntimeMemory from "../../../src/shared/room/types/roomRuntimeMemory";

// Whose view the page shows: a camera page shows an agent's.
const page = vi.hoisted(() => ({watchedUserID: ""}));

vi.mock("../../../src/client/networking/client/socketsClient", () => ({
    default: { emitUserViewSignal: vi.fn() },
}));

vi.mock("../../../src/client/app", () => ({
    default: { getWatchedUserID: () => page.watchedUserID },
}));

let observables: typeof import("../../../src/client/system/clientObservables");
let SocketsClient: { emitUserViewSignal: ReturnType<typeof vi.fn> };

/** Brings the page up as the client does, its window this wide, with a fresh UserViewReportUtil. */
async function load(degrees: number, watchedUserID: string = ""): Promise<void>
{
    page.watchedUserID = watchedUserID;
    vi.resetModules();
    // The mocked module outlives vi.resetModules, calls and all.
    vi.clearAllMocks();
    observables = await import("../../../src/client/system/clientObservables");
    SocketsClient = (await import("../../../src/client/networking/client/socketsClient")).default as any;
    (await import("../../../src/client/system/util/userViewReportUtil")).default.install();
    observables.viewDegreesObservable.set(degrees);
}

/** The views told since the last look, in turn. */
function told(): number[]
{
    const degrees = SocketsClient.emitUserViewSignal.mock.calls.map(([signal]) => signal.degrees);
    SocketsClient.emitUserViewSignal.mockClear();
    return degrees;
}

describe("a page's view of its room", () => {
    it("is told with each room, one taken up again after a dropped connection included, and as it changes, and never twice "
        + "for a window as wide", async () => {
        await load(50);
        told();

        observables.roomChangedObservable.set({} as RoomRuntimeMemory);
        expect(told()).toEqual([50]);
        observables.viewDegreesObservable.set(50);
        expect(told()).toEqual([]);
        // A phone turned upright.
        observables.viewDegreesObservable.set(24);
        expect(told()).toEqual([24]);
        // The server may be a new one, which was never told.
        observables.roomResumedObservable.set("a-room");
        expect(told()).toEqual([24]);
    });

    it("is never told by a camera page, which has no user of its own", async () => {
        await load(50, "someAgentID");
        observables.roomChangedObservable.set({} as RoomRuntimeMemory);
        observables.viewDegreesObservable.set(24);
        expect(told()).toEqual([]);
    });
});
