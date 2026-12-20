import { MAX_FRAMES_PER_SECOND } from "../clientConstants";

// How far under the cap a rate still counts as the cap's: a screen's rate is seldom a whole number (59.94, 119.88),
// and is only measured.
export const FRAME_RATE_CAP_TOLERANCE = 0.02;
// The screen's frame is told from the gaps between this many frames, by the gap that this share of them are no longer
// than. A frame the page was too busy for makes a gap longer, never shorter, so the short ones are the screen's own.
export const SCREEN_FRAME_SAMPLE_COUNT = 30;
export const SCREEN_FRAME_SAMPLE_SHARE = 0.2;

// Holds a room's loop to the frame rate cap on a screen faster than it. The room is played and drawn at every Nth of
// the screen's frames, N the most that still gives the cap's rate, so that its frames stay evenly apart.
const FrameRateCapUtil =
{
    // As the loop starts: its first frame is played, whatever the cap.
    restart: (): void =>
    {
        lastPlayedAt = undefined;
    },
    // How many seconds to play the room on by at this frame of the screen's, given the frame's time (in seconds), or
    // undefined at a frame the cap skips.
    takeFrame: (at: number): number | undefined =>
    {
        if (lastFrameAt != undefined)
            sampleGap(at - lastFrameAt);
        lastFrameAt = at;

        if (lastPlayedAt == undefined)
        {
            lastPlayedAt = at;
            return 1 / MAX_FRAMES_PER_SECOND;
        }
        // Counted in the screen's frames, so that one the page was too busy for is not waited out again.
        const elapsed = at - lastPlayedAt;
        if (screenFramesPerPlayed > 1 && Math.round(elapsed / screenFrameSeconds) < screenFramesPerPlayed)
            return undefined;
        lastPlayedAt = at;
        return elapsed;
    },
    // The screen's own rate, as measured; 0 until it has been.
    getScreenFramesPerSecond: (): number =>
    {
        return (screenFrameSeconds > 0) ? 1 / screenFrameSeconds : 0;
    },
}

const gaps: number[] = [];
// Kept from room to room: the screen is the same one.
let screenFrameSeconds = 0;
let screenFramesPerPlayed = 1;
let lastFrameAt: number | undefined = undefined;
let lastPlayedAt: number | undefined = undefined;

function sampleGap(seconds: number): void
{
    // A browser that coarsens its clock may give two frames one time.
    if (!(seconds > 0))
        return;
    gaps.push(seconds);
    if (gaps.length < SCREEN_FRAME_SAMPLE_COUNT)
        return;
    gaps.sort((a, b) => a - b);
    // Their mean, as frame times wobble and a coarse clock rounds them: of the gaps nearer one frame than two.
    const shortGap = gaps[Math.floor(gaps.length * SCREEN_FRAME_SAMPLE_SHARE)];
    const singleFrameGaps = gaps.filter(gap => gap > shortGap / 2 && gap < shortGap * 1.5);
    screenFrameSeconds = singleFrameGaps.reduce((sum, gap) => sum + gap, 0) / singleFrameGaps.length;
    gaps.length = 0;
    screenFramesPerPlayed = Math.max(1,
        Math.floor((1 + FRAME_RATE_CAP_TOLERANCE) / (MAX_FRAMES_PER_SECOND * screenFrameSeconds)));
}

export default FrameRateCapUtil;
