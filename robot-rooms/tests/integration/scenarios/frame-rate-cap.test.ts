/**
 * Scenario tests: the frame rate cap (see FrameRateCapUtil): on a screen faster than the cap a room is played at every
 * Nth of the screen's frames, N the most that still gives the cap's rate, and so evenly; at every frame of a screen
 * under twice the cap, of a page too slow for its screen, and until the screen's rate has been measured. The measure
 * holds with a coarse clock and with a page that overruns most of its frames, and follows the screen to another rate.
 * A frame the page was too busy for is not waited out again, and a loop's first frame is always played. That the app's
 * loop draws only the frames it lets through is room-load.test.ts's.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import fc from "fast-check";
import { MAX_FRAMES_PER_SECOND } from "../../../src/client/system/clientConstants";
import { FRAME_RATE_CAP_TOLERANCE, SCREEN_FRAME_SAMPLE_COUNT, SCREEN_FRAME_SAMPLE_SHARE }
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

/** Every frame of a screen as showSteadily shows it, and on until one is played. Returns that frame's number. */
function showUpToPlayedFrame(frameSeconds: number): number
{
    showSteadily(frameSeconds);
    let frame = MEASURING_FRAMES + JUDGED_FRAMES;
    while (show([frame], frameSeconds).length == 0)
        ++frame;
    return frame;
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

    it("plays a screen of any rate evenly, at the cap's rate or over, skipping all the frames that allows", async () => {
        // In thousandths of the cap's rate: fc.double would draw mostly from near its ends.
        await fc.assert(fc.asyncProperty(fc.integer({min: 1000, max: 8000}), async (thousandthsOfTheCap) => {
            const timesTheCap = thousandthsOfTheCap / 1000;
            // A rate that only rounding puts on one side of a whole number of frames says nothing either way.
            const framesTheCapAllows = timesTheCap * (1 + FRAME_RATE_CAP_TOLERANCE);
            fc.pre(Math.abs(framesTheCapAllows - Math.round(framesTheCapAllows)) > 1e-6);

            await openPage();
            const apart = new Set(framesApart(showSteadily(frameSecondsOf(timesTheCap))));
            expect(apart.size).toBe(1);
            const [skipping] = apart;
            const lowestRate = MAX_FRAMES_PER_SECOND / (1 + FRAME_RATE_CAP_TOLERANCE);
            const screenRate = MAX_FRAMES_PER_SECOND * timesTheCap;
            expect(screenRate / skipping).toBeGreaterThanOrEqual(lowestRate);
            expect(screenRate / (skipping + 1)).toBeLessThan(lowestRate);
        }));
    });

    it("counts a screen a little slower than a whole multiple of the cap as that multiple", () => {
        const timesTheCap = 2 * (1 - FRAME_RATE_CAP_TOLERANCE / 2);
        expect(new Set(framesApart(showSteadily(frameSecondsOf(timesTheCap))))).toEqual(new Set([2]));
    });

    it("plays every frame until it has measured the screen", () => {
        const played = show(range(0, SCREEN_FRAME_SAMPLE_COUNT), frameSecondsOf(4));
        expect(played.map(one => one.frame)).toEqual(range(0, SCREEN_FRAME_SAMPLE_COUNT));
        expect(FrameRateCapUtil.getScreenFramesPerSecond()).toBe(0);
    });

    it("tells the screen's rate once measured", () => {
        showSteadily(frameSecondsOf(2));
        expect(FrameRateCapUtil.getScreenFramesPerSecond()).toBeCloseTo(2 * MAX_FRAMES_PER_SECOND, 6);
    });

    it("measures the screen by a clock that tells time only to a part of a frame", () => {
        // About a third of a frame, off the screen's beat, as a browser's coarsened clock is on a fast screen.
        const frameSeconds = frameSecondsOf(2);
        const tick = 0.3 * frameSeconds;
        const played = showSteadily(frameSeconds, seconds => Math.floor(seconds / tick) * tick);
        expect(new Set(framesApart(played))).toEqual(new Set([2]));
        // The frames it is measured by span their true time give or take one tick of the clock.
        const told = FrameRateCapUtil.getScreenFramesPerSecond() * frameSeconds;
        expect(Math.abs(told - 1)).toBeLessThan(2 * 0.3 / SCREEN_FRAME_SAMPLE_COUNT);
    });

    it("measures the screen by frame times that wobble", () => {
        // Each early or late by up to a part of a frame, in no order: more than a screen's are.
        const frameSeconds = frameSecondsOf(2);
        const wobble = 0.08;
        const played = showSteadily(frameSeconds,
            seconds => seconds + wobble * frameSeconds * Math.sin(1e6 * seconds / frameSeconds));
        expect(new Set(framesApart(played))).toEqual(new Set([2]));
        // The frames it is measured by span their true time give or take the first one's wobble and the last one's.
        const told = FrameRateCapUtil.getScreenFramesPerSecond() * frameSeconds;
        expect(Math.abs(told - 1)).toBeLessThan(2 * 2 * wobble / SCREEN_FRAME_SAMPLE_COUNT);
    });

    it("measures the screen by its whole frames, though some come so late as to be timed nearly at the next", () => {
        // The gap before such a frame is nearly two frames, and the one after it nearly none. One frame in so many
        // that the gaps of nearly none stay half as many as the share of the gaps the screen is told from.
        const frameSeconds = frameSecondsOf(2);
        const lateOneIn = Math.ceil(2 / SCREEN_FRAME_SAMPLE_SHARE);
        showSteadily(frameSeconds, seconds => {
            const frame = Math.round(seconds / frameSeconds);
            return (frame % lateOneIn == lateOneIn - 1) ? (frame + 0.95) * frameSeconds : seconds;
        });
        expect(FrameRateCapUtil.getScreenFramesPerSecond() * frameSeconds).toBeCloseTo(1, 6);
    });

    // A clock that moves once in two frames, and so gives each pair of them one time.
    const pairedClock = (frameSeconds: number) =>
        (seconds: number) => Math.floor(seconds / (2 * frameSeconds) + 0.25) * 2 * frameSeconds;

    it("plays every frame where the clock cannot tell apart the frames of a screen twice the cap's rate", () => {
        const frameSeconds = frameSecondsOf(2);
        const played = showSteadily(frameSeconds, pairedClock(frameSeconds));
        expect(played.map(one => one.frame)).toEqual(range(MEASURING_FRAMES, JUDGED_FRAMES));
        for (const {step} of played)
            expect(step == 0 || Math.abs(step - 2 * frameSeconds) < 1e-9, `a step of ${step}`).toBe(true);
    });

    it("holds a faster screen to the cap by such a clock too, measuring it by the frames told apart", () => {
        const frameSeconds = frameSecondsOf(4);
        const clock = pairedClock(frameSeconds);
        // Longer to measure: only every second frame comes at a time of its own.
        show(range(0, 3 * MEASURING_FRAMES), frameSeconds, clock);
        const played = show(range(3 * MEASURING_FRAMES, JUDGED_FRAMES), frameSeconds, clock);
        expect(new Set(framesApart(played))).toEqual(new Set([4]));
    });

    it("plays the frame after one the page was too busy for, without waiting the skipped frames out again", () => {
        const timesTheCap = 4;
        const frameSeconds = frameSecondsOf(timesTheCap);
        const lastPlayed = showUpToPlayedFrame(frameSeconds);
        // The frame after it never comes; the rest do, through the second to be played.
        const played = show(range(lastPlayed + 2, 2 * timesTheCap - 1), frameSeconds);
        expect(played.map(one => one.frame)).toEqual([lastPlayed + timesTheCap, lastPlayed + 2 * timesTheCap]);
    });

    it("plays every frame a page too slow for its screen comes to, once it has measured the screen as faster", () => {
        const frameSeconds = frameSecondsOf(2);
        showSteadily(frameSeconds);
        // Each frame now takes the page past the next two of the screen's.
        const slowFrames = range(0, SCREEN_FRAME_SAMPLE_COUNT).map(i => MEASURING_FRAMES + JUDGED_FRAMES + 3 * (i + 1));
        const played = show(slowFrames, frameSeconds);
        expect(played.map(one => one.frame)).toEqual(slowFrames);
        for (const {step} of played.slice(1))
            expect(step).toBeCloseTo(3 * frameSeconds, 9);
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

    it("follows the screen to another rate: within its measure to a faster one, at once to a slower", () => {
        // Numbered in the frames of the fast screen, of which the slow one shows every second.
        const fast = frameSecondsOf(2);
        // Long enough on the slow one that the fast one's frames would stay too few to count among them all.
        const slowFrameCount = Math.ceil(2 * MEASURING_FRAMES / SCREEN_FRAME_SAMPLE_SHARE);
        show(range(0, slowFrameCount).map(i => 2 * i), fast);

        const toFast = 2 * slowFrameCount;
        show(range(toFast, 2 * MEASURING_FRAMES), fast);
        const played = show(range(toFast + 2 * MEASURING_FRAMES, JUDGED_FRAMES), fast);
        expect(new Set(framesApart(played))).toEqual(new Set([2]));

        const toSlow = toFast + 2 * MEASURING_FRAMES + JUDGED_FRAMES;
        const slowFrames = range(0, JUDGED_FRAMES).map(i => toSlow + 2 * (i + 1));
        expect(show(slowFrames, fast).map(one => one.frame)).toEqual(slowFrames);
    });

    it("plays the first frame of a loop that starts again, however soon after the last, and knows the screen still", () => {
        const frameSeconds = frameSecondsOf(2);
        const lastPlayed = showUpToPlayedFrame(frameSeconds);
        FrameRateCapUtil.restart();
        const played = show(range(lastPlayed + 1, JUDGED_FRAMES), frameSeconds);
        expect(played[0].frame).toBe(lastPlayed + 1);
        expect(played[0].step).toBeGreaterThan(0);
        expect(new Set(framesApart(played))).toEqual(new Set([2]));
    });
});
