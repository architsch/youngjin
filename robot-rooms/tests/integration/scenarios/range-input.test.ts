/** Typed slider values (see RangeValueInput). */
import { describe, it, expect } from "vitest";
import RangeValueUtil from "../../../src/client/ui/util/rangeValueUtil";
import { MAX_LAMP_INTENSITY, MIN_LAMP_INTENSITY } from "../../../src/shared/graphics/light/util/lampLightUtil";

// A lamp's dials (see LampLightUtil).
const LAMP_INTENSITY = {min: MIN_LAMP_INTENSITY, max: MAX_LAMP_INTENSITY, step: 1};
// The camera's zoom, at the other extreme: a hundred steps of a hundredth each.
const ZOOM = {min: 0, max: 1, step: 0.01};

function parse(typed: string, slider: {min: number, max: number, step: number}): number | null
{
    return RangeValueUtil.parse(typed, slider.min, slider.max, slider.step);
}

describe("a slider value that was typed rather than dragged", () => {
    it("takes a value between two steps down to the step below it", () => {
        // Floor, not round, so typing never asks for more than was typed.
        const stepBelowTop = LAMP_INTENSITY.max - 1;
        expect(parse(`${stepBelowTop}.9`, LAMP_INTENSITY)).toBe(stepBelowTop);
        expect(parse(`${stepBelowTop}.1`, LAMP_INTENSITY)).toBe(stepBelowTop);
        expect(parse("0.549", ZOOM)).toBeCloseTo(0.54, 6);
    });

    it("holds a value outside the slider to the slider", () => {
        expect(parse("1000", LAMP_INTENSITY)).toBe(LAMP_INTENSITY.max);
        expect(parse("-5", LAMP_INTENSITY)).toBe(LAMP_INTENSITY.min);
        expect(parse("2", ZOOM)).toBe(ZOOM.max);
    });

    it("asks nothing at all of the slider when what was typed is not a number", () => {
        // Partial or empty input must not move the handle.
        for (const typed of ["", "   ", "-", ".", "abc", "3 blocks", "1,5", "NaN", "Infinity"])
            expect(parse(typed, LAMP_INTENSITY)).toBeNull();
    });
});
