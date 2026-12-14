// How near each comparison of two numbers came to failing in the runs of a repeated test, left in the test's meta for
// the reporter (see the repeat check in ../tweakCheck.js): one that judges something random may hold in every run and
// still be left to luck.
import { afterEach, beforeEach, chai } from "vitest";

const TESTS_PATH = "/tests/integration/";
const FRAMES_LOOKED_AT = 15;
// How far a comparison that holds is from failing.
const MARGINS = {
    toBeGreaterThan: (value, bound) => value - bound,
    toBeGreaterThanOrEqual: (value, bound) => value - bound,
    toBeLessThan: (value, bound) => bound - value,
    toBeLessThanOrEqual: (value, bound) => bound - value,
    toBeCloseTo: (value, bound, digits = 2) => Math.pow(10, -digits) / 2 - Math.abs(value - bound),
};
const places = new Map();
// The least margin of each comparison in the run under way, by where it is made.
let nearest = new Map();

// The test file's line the comparison is made on, or undefined inside a fast-check property, whose inputs are meant to
// vary. (The raw frames are cheap to take and tell one place from another; the source's line takes a whole stack, once
// for each place.)
function getPlace()
{
    const {prepareStackTrace, stackTraceLimit} = Error;
    Error.stackTraceLimit = FRAMES_LOOKED_AT;
    Error.prepareStackTrace = (_, frames) => frames;
    const frames = new Error().stack;
    Error.prepareStackTrace = prepareStackTrace;
    const frame = frames.find(frame => frame.getFileName()?.includes(TESTS_PATH));
    const key = frame ? `${frame.getFileName()}:${frame.getLineNumber()}:${frame.getColumnNumber()}` : "";
    if (!places.has(key))
    {
        const line = new Error().stack.split("\n").find(text => text.includes(TESTS_PATH));
        places.set(key, line?.match(/([^/]+:\d+):\d+\)?$/)?.[1] ?? "elsewhere");
    }
    Error.stackTraceLimit = stackTraceLimit;
    return frames.some(frame => frame.getFileName()?.includes("/fast-check/")) ? undefined : places.get(key);
}

for (const [name, getMargin] of Object.entries(MARGINS))
{
    chai.util.overwriteMethod(chai.Assertion.prototype, name, original => function (bound, ...rest) {
        original.call(this, bound, ...rest);
        const value = this._obj;
        if (typeof value != "number" || typeof bound != "number" || chai.util.flag(this, "negate"))
            return;
        const margin = getMargin(value, bound, ...rest);
        const place = Number.isFinite(margin) ? getPlace() : undefined;
        if (!place)
            return;
        const key = `${place} ${name}`;
        if (!(nearest.get(key)?.margin <= margin))
            nearest.set(key, {margin, value, bound});
    });
}

beforeEach(() => {
    nearest = new Map();
});

afterEach(({task}) => {
    task.meta.comparisons ??= {};
    for (const [key, seen] of nearest)
    {
        const known = task.meta.comparisons[key] ??= {times: 0, sum: 0, squares: 0, least: seen, most: seen};
        known.times++;
        known.sum += seen.margin;
        known.squares += seen.margin * seen.margin;
        known.least = (seen.margin < known.least.margin) ? seen : known.least;
        known.most = (seen.margin > known.most.margin) ? seen : known.most;
    }
});
