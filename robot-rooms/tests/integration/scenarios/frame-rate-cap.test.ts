/**
 * The frame rate cap (see FrameRateCapUtil). That the app's loop draws only the frames it lets through is
 * room-load.test.ts's.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { MAX_FRAMES_PER_SECOND } from "../../../src/client/system/clientConstants";
import { SCREEN_FRAME_SAMPLE_COUNT, SCREEN_FRAME_SAMPLE_SHARE }
    from "../../../src/client/system/util/frameRateCapUtil";

type Util = typeof import("../../../src/client/system/util/frameRateCapUtil").default;

let FrameRateCapUtil: Util;

// What it knows of the screen outlives a room, so each test has a page of its own.
async function openPage(): Promise<void>
{
    vi.resetModules();
    FrameRateCapUtil = (await import("../../../src/client/system/util/frameRateCapUtil")).default;
}

// How far apart the frames are of a screen that shows this many for each one the cap allows.
const frameSecondsOf = (timesTheCap: number) => 1 / (MAX_FRAMES_PER_SECOND * timesTheCap);

// Frames enough for the screen's rate to have been measured, and for a stretch of frames to judge it by.
const MEASURING_FRAMES = SCREEN_FRAME_SAMPLE_COUNT + 1;
const JUDGED_FRAMES = 4 * SCREEN_FRAME_SAMPLE_COUNT;

type Played = {frame: number, step: number};

/** Shows the page the screen's frames of these numbers, `frameSeconds` apart, each at the time `clock` tells of it.
 * Returns those it played, with the seconds each was played on by. */
function show(frameNumbers: number[], frameSeconds: number, clock: (seconds: number) => number = seconds => seconds): Played[]
{
    const played: Played[] = [];
    for (const frame of frameNumbers)
    {
        const step = FrameRateCapUtil.takeFrame(clock(frame * frameSeconds));
        if (step != undefined)
            played.push({frame, step});
    }
    return played;
}

const range = (from: number, count: number): number[] => Array.from({length: count}, (_, i) => from + i);

/** Every frame of a screen, long enough to be measured and then judged. Returns what was played of the frames judged. */
function showSteadily(frameSeconds: number, clock?: (seconds: number) => number): Played[]
{
    show(range(0, MEASURING_FRAMES), frameSeconds, clock);
    return show(range(MEASURING_FRAMES, JUDGED_FRAMES), frameSeconds, clock);
}

// How many of the screen's frames lie between each played frame and the one played before it.
const framesApart = (played: Played[]): number[] => played.slice(1).map((one, i) => one.frame - played[i].frame);

beforeEach(openPage);

describe("the frame rate cap", () => {
    it.each([1, 0.5])("plays every frame of a screen at %s times the cap's rate, by the time since the one before", (timesTheCap) => {
        const frameSeconds = frameSecondsOf(timesTheCap);
        const played = showSteadily(frameSeconds);
        expect(played.map(one => one.frame)).toEqual(range(MEASURING_FRAMES, JUDGED_FRAMES));
        for (const {step} of played)
            expect(step).toBeCloseTo(frameSeconds, 9);
    });

    it("plays every frame of a screen under twice the cap's rate: half of them would be under the cap", () => {
        const played = showSteadily(frameSecondsOf(1.5));
        expect(played.map(one => one.frame)).toEqual(range(MEASURING_FRAMES, JUDGED_FRAMES));
    });

    it.each([2, 3, 4])("plays one frame in %s of a screen that many times the cap's rate, by the time of them all", (timesTheCap) => {
        const frameSeconds = frameSecondsOf(timesTheCap);
        const played = showSteadily(frameSeconds);
        expect(new Set(framesApart(played))).toEqual(new Set([timesTheCap]));
        for (const {step} of played.slice(1))
            expect(step).toBeCloseTo(timesTheCap * frameSeconds, 9);
    });

    // How many frames in a row the page overruns between two it finishes in time: as many as leave the screen's own
    // gap to well over the share of the gaps it is told from, though to fewer than half of them.
    const OVERRUNS_IN_A_ROW = Math.floor(1 / (1.5 * SCREEN_FRAME_SAMPLE_SHARE)) - 1;

    it.skipIf(OVERRUNS_IN_A_ROW < 1)("holds a page that overruns most of its frames to even ones, at the cap's rate", () => {
        // On a screen twice the cap's rate, the browser's next frame after one played comes one of the screen's later
        // where the page finished in time, and two later where it overran.
        const frameSeconds = frameSecondsOf(2);
        const played: number[] = [];
        let frame = 0;
        for (let shown = 0; shown < 3 * JUDGED_FRAMES; ++shown)
        {
            const wasPlayed = FrameRateCapUtil.takeFrame(frame * frameSeconds) != undefined;
            if (wasPlayed)
                played.push(frame);
            const overran = wasPlayed && played.length % (OVERRUNS_IN_A_ROW + 1) != 0;
            frame += overran ? 2 : 1;
        }
        const judged = played.slice(Math.floor(played.length / 2));
        expect(new Set(judged.slice(1).map((one, i) => one - judged[i]))).toEqual(new Set([2]));
    });
});
