/**
 * Scenario tests: a page tells the server when its frame rate stays too low (see FrameRateReportUtil): under the line
 * through a whole window, at most once an interval while it does, with what may tell why. Never for the frames a room
 * takes to appear and settle, nor across a pause in frames, nor from a camera page. That the server logs it is
 * frame-rate-log.test.ts's.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { LOW_FRAME_RATE_FPS, LOW_FRAME_RATE_GRACE_MS, LOW_FRAME_RATE_WINDOW_MS }
    from "../../../src/client/system/clientConstants";
import { LOW_FRAME_RATE_REPORT_INTERVAL_MS } from "../../../src/shared/system/sharedConstants";
import FrameRateReportSignal from "../../../src/shared/user/types/frameRateReportSignal";
import Observable from "../../../src/shared/system/types/observable";

// The page as the util sees it: whose view it shows, what it draws, the GPU's name as WebGL gives it and as the extension
// that unmasks it does ("" where there is none), the document's listeners, and the two observables it follows.
const page = vi.hoisted(() => ({
    watchedUserID: "",
    resolutionScale: 1,
    drawn: {calls: 0, triangles: 0},
    rendererName: "",
    unmaskedRendererName: "",
    unmaskingAsked: false,
    documentListeners: [] as {type: string, listener: () => void}[],
    gameMode: undefined as unknown as Observable<string>,
    contextRestorations: undefined as unknown as Observable<number>,
}));

vi.mock("../../../src/client/networking/client/socketsClient", () => ({
    default: { emitFrameRateReportSignal: vi.fn() },
}));

vi.mock("../../../src/client/app", () => ({
    default: { getWatchedUserID: () => page.watchedUserID },
}));

vi.mock("../../../src/client/graphics/graphicsManager", () => {
    const RENDERER = 0x1F01;
    const UNMASKED_RENDERER_WEBGL = 0x9246;
    const gl = {
        RENDERER,
        getParameter: (name: number) => (name == RENDERER) ? page.rendererName :
            (name == UNMASKED_RENDERER_WEBGL) ? page.unmaskedRendererName : null,
        getExtension: (name: string) => {
            page.unmaskingAsked = true;
            return (name == "WEBGL_debug_renderer_info" && page.unmaskedRendererName.length > 0) ?
                {UNMASKED_RENDERER_WEBGL} : null;
        },
    };
    return { default: {
        getResolutionScale: () => page.resolutionScale,
        getGameRenderer: () => ({info: {render: page.drawn}, getContext: () => gl}),
    } };
});

// Only the two it follows, which the whole client's would bring in with it; a page's own, as the mocked module outlives
// vi.resetModules.
vi.mock("../../../src/client/system/clientObservables", () => ({
    get gameModeObservable() { return page.gameMode; },
    get graphicsContextRestoredObservable() { return page.contextRestorations; },
}));

type Util = typeof import("../../../src/client/system/util/frameRateReportUtil").default;

let FrameRateReportUtil: Util;
let SocketsClient: { emitFrameRateReportSignal: ReturnType<typeof vi.fn> };

// Frames a millisecond or less slower than the line, and twice as fast as it.
const SLOW_FRAME_MS = Math.floor(1000 / LOW_FRAME_RATE_FPS) + 1;
const FAST_FRAME_MS = 1000 / (2 * LOW_FRAME_RATE_FPS);
// With slow frames from when a room appears: none is told of before the grace and a window have gone by, less the one
// frame that may straddle them, and one is by then, give or take that frame.
const firstReportNotBefore = (appearedAt: number) =>
    appearedAt + LOW_FRAME_RATE_GRACE_MS + LOW_FRAME_RATE_WINDOW_MS - SLOW_FRAME_MS;
const firstReportBy = (appearedAt: number) =>
    appearedAt + LOW_FRAME_RATE_GRACE_MS + LOW_FRAME_RATE_WINDOW_MS + SLOW_FRAME_MS;

/** Brings the page up as the client does, with a fresh FrameRateReportUtil, in a browser that tells these. */
async function load(browser: {watchedUserID?: string, webdriver?: boolean,
    battery?: {level: number, charging: boolean}} = {}): Promise<void>
{
    page.watchedUserID = browser.watchedUserID ?? "";
    page.gameMode = new Observable<string>("play");
    page.contextRestorations = new Observable<number>(0);
    vi.stubGlobal("navigator", {webdriver: browser.webdriver ?? false,
        getBattery: (browser.battery != undefined) ? () => Promise.resolve(browser.battery) : undefined});
    vi.resetModules();
    // The mocked module outlives vi.resetModules, calls and all.
    vi.clearAllMocks();
    SocketsClient = (await import("../../../src/client/networking/client/socketsClient")).default as any;
    FrameRateReportUtil = (await import("../../../src/client/system/util/frameRateReportUtil")).default;
    FrameRateReportUtil.install();
    // Where the browser tells of its battery, it does so a moment later.
    await Promise.resolve();
}

/** Frames this far apart from `from` until `until` (not included), each taking the page `busyMs` of its own work, as
 * App plays them. Returns when the next would come. */
function play(from: number, until: number, frameMs: number, busyMs: number = 0): number
{
    let at = from;
    for (; at < until; at += frameMs)
        FrameRateReportUtil.noteFrame(at, at + busyMs);
    return at;
}

/** Slow frames from `from` until the page tells of them. Returns when the frame that did came. */
function playUntilReported(from: number): number
{
    const reportsBefore = reports().length;
    let at = from;
    while (reports().length == reportsBefore)
    {
        FrameRateReportUtil.noteFrame(at, at);
        at += SLOW_FRAME_MS;
    }
    return at - SLOW_FRAME_MS;
}

const reports = (): FrameRateReportSignal[] => SocketsClient.emitFrameRateReportSignal.mock.calls.map(([report]) => report);

beforeEach(() => {
    Object.assign(page, {resolutionScale: 1, drawn: {calls: 0, triangles: 0}, rendererName: "WebKit WebGL",
        unmaskedRendererName: "", unmaskingAsked: false, documentListeners: []});
    vi.stubGlobal("document", {
        visibilityState: "visible",
        addEventListener: (type: string, listener: () => void) => { page.documentListeners.push({type, listener}); },
    });
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe.skipIf(SLOW_FRAME_MS >= LOW_FRAME_RATE_WINDOW_MS)("a page's frame rate", () => {
    it("is told of once the room has been played too slowly through a whole window, past the grace after it appeared",
        async () => {
        await load();
        FrameRateReportUtil.restart(0);
        const next = play(0, firstReportNotBefore(0), SLOW_FRAME_MS);
        expect(reports()).toEqual([]);

        play(next, firstReportBy(0) + 1, SLOW_FRAME_MS);
        expect(reports()).toHaveLength(1);
        expect(reports()[0].fps).toBeCloseTo(1000 / SLOW_FRAME_MS);
        expect(reports()[0].slowSeconds * 1000).toBeGreaterThanOrEqual(LOW_FRAME_RATE_WINDOW_MS);
        expect(reports()[0].slowSeconds * 1000).toBeLessThan(LOW_FRAME_RATE_WINDOW_MS + SLOW_FRAME_MS);
    });

    it("is never told of while frames come faster than the line", async () => {
        await load();
        FrameRateReportUtil.restart(0);
        play(0, LOW_FRAME_RATE_GRACE_MS + 5 * LOW_FRAME_RATE_WINDOW_MS, FAST_FRAME_MS);
        expect(reports()).toEqual([]);
    });

    it("counts no frame before the first room appears, which may be loading for as long as it takes", async () => {
        await load();
        play(0, firstReportBy(0) + 5 * LOW_FRAME_RATE_WINDOW_MS, SLOW_FRAME_MS);
        expect(reports()).toEqual([]);
    });

    it("is told of at most once an interval while frames stay slow, with how long they have been", async () => {
        await load();
        FrameRateReportUtil.restart(0);
        const firstAt = playUntilReported(0);

        const next = play(firstAt + SLOW_FRAME_MS, firstAt + LOW_FRAME_RATE_REPORT_INTERVAL_MS, SLOW_FRAME_MS);
        expect(reports()).toHaveLength(1);
        play(next, firstAt + LOW_FRAME_RATE_REPORT_INTERVAL_MS + LOW_FRAME_RATE_WINDOW_MS + SLOW_FRAME_MS + 1,
            SLOW_FRAME_MS);
        expect(reports()).toHaveLength(2);
        expect(reports()[1].slowSeconds * 1000)
            .toBeGreaterThanOrEqual(LOW_FRAME_RATE_REPORT_INTERVAL_MS + LOW_FRAME_RATE_WINDOW_MS);
    });

    it("starts over after a pause in frames (a hidden page, a sleeping computer), as after a room appears", async () => {
        await load();
        FrameRateReportUtil.restart(0);
        const pausedAt = play(0, firstReportNotBefore(0), SLOW_FRAME_MS);
        const resumedAt = pausedAt + LOW_FRAME_RATE_WINDOW_MS;

        const next = play(resumedAt, firstReportNotBefore(resumedAt), SLOW_FRAME_MS);
        expect(reports()).toEqual([]);
        play(next, firstReportBy(resumedAt) + 1, SLOW_FRAME_MS);
        expect(reports()).toHaveLength(1);
    });

    it("starts over as the page comes back into view, and as its drawing does after the GPU let go of it", async () => {
        const comeBack = {
            intoView: () => {
                for (const {listener} of page.documentListeners.filter(entry => entry.type == "visibilitychange"))
                    listener();
            },
            drawing: () => page.contextRestorations.change(count => count + 1),
        };
        for (const [what, happen] of Object.entries(comeBack))
        {
            await load();
            FrameRateReportUtil.restart(0);
            const backAt = play(0, firstReportNotBefore(0), SLOW_FRAME_MS);
            vi.spyOn(performance, "now").mockReturnValue(backAt);
            happen();

            const next = play(backAt, firstReportNotBefore(backAt), SLOW_FRAME_MS);
            expect(reports(), what).toEqual([]);
            play(next, firstReportBy(backAt) + 1, SLOW_FRAME_MS);
            expect(reports(), what).toHaveLength(1);
            vi.restoreAllMocks();
        }
    });

    it("tells how slow, and what may tell why: the page's own work, the resolution, what is drawn, edit mode, a script " +
        "driving the browser, the battery and the GPU", async () => {
        await load({webdriver: true, battery: {level: 0.2, charging: false}});
        Object.assign(page, {resolutionScale: 0.5, drawn: {calls: 321, triangles: 45678}, rendererName: "WebKit WebGL",
            unmaskedRendererName: "ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)"});
        page.gameMode.set("edit");
        const busyMs = Math.floor(SLOW_FRAME_MS / 2);

        FrameRateReportUtil.restart(0);
        play(0, firstReportBy(0) + 1, SLOW_FRAME_MS, busyMs);
        expect(reports()).toEqual([expect.objectContaining({longestFrameMs: SLOW_FRAME_MS, busyMs, resolutionPercent: 50,
            drawCalls: 321, triangles: 45678, editing: true, automated: true, charging: false,
            renderer: page.unmaskedRendererName})]);
        expect(reports()[0].fps).toBeCloseTo(1000 / SLOW_FRAME_MS);
        expect(reports()[0].batteryPercent).toBeCloseTo(20);
    });

    it("tells what the browser tells where it tells less: no battery, and the GPU named outright", async () => {
        await load();
        page.rendererName = "Mesa Intel(R) UHD Graphics 620 (KBL GT2)";

        FrameRateReportUtil.restart(0);
        play(0, firstReportBy(0) + 1, SLOW_FRAME_MS);
        expect(reports()).toEqual([expect.objectContaining({editing: false, automated: false, batteryPercent: undefined,
            charging: undefined, renderer: page.rendererName})]);
        // Which Firefox warns of using.
        expect(page.unmaskingAsked).toBe(false);
    });

    it("is never told of by a camera page, which has no user of its own", async () => {
        await load({watchedUserID: "someAgentID"});
        FrameRateReportUtil.restart(0);
        play(0, firstReportBy(0) + 5 * LOW_FRAME_RATE_WINDOW_MS, SLOW_FRAME_MS);
        expect(reports()).toEqual([]);
    });
});
