/**
 * Scenario tests: the look of the game's tin worked out without the GPU (see TinLookUtil), which a pet's picture in the
 * form that generates or changes one is painted by (see PetPreviewUtil): new tin shows nothing but its paint, aged and
 * mottled, the lighter the paint the lighter; and the more steps of rust a pet shows, the more of its body shows rust
 * or bare tin, to a good share of it at the last.
 */
import { describe, it, expect } from "vitest";
import TinLookUtil from "../../../src/client/graphics/util/tinLookUtil";
import PetCompositionConstants from "../../../src/shared/graphics/mesh/composition/types/compositionConstants/petCompositionConstants";
import PetCompositionUtil from "../../../src/shared/graphics/mesh/composition/util/petCompositionUtil";
import Vec3 from "../../../src/shared/math/types/vec3";
import { PetExpressionEnumMap } from "../../../src/shared/object/types/petExpression";
import { PET_BATTERY_LEVELS, PET_RUST_LEVELS } from "../../../src/shared/object/util/petShownStateUtil";

const C = PetCompositionConstants;
const WHITE: Vec3 = {x: 255, y: 255, z: 255};
const NEW_TIN_AGE = -1;
// Points across the front of a part's unit shape, a little in from its edges.
const POINTS: Vec3[] = [];
for (let i = 0; i < 24; ++i)
{
    for (let j = 0; j < 24; ++j)
        POINTS.push({x: (i + 0.5) / 24 - 0.5, y: (j + 0.5) / 24 - 0.5, z: 0.5});
}

// The age a pet's body is drawn at, at a step of rust (see PetCompositionUtil.pose).
function getBodyAge(rust: number): number
{
    const parts = PetCompositionUtil.buildParts();
    PetCompositionUtil.pose(parts, rust, PET_RUST_LEVELS, PET_BATTERY_LEVELS, PetExpressionEnumMap.Neutral, false, false);
    return parts[C.baseIndex].rust!;
}

// The share of a body's front that no longer shows its paint as new tin does.
function getChangedShare(age: number): number
{
    const {scale} = PetCompositionUtil.buildParts()[C.baseIndex];
    const changed = POINTS.filter(point => {
        const fresh = TinLookUtil.getColor(WHITE, point, scale, NEW_TIN_AGE);
        const aged = TinLookUtil.getColor(WHITE, point, scale, age);
        return Math.max(Math.abs(aged.x - fresh.x), Math.abs(aged.y - fresh.y), Math.abs(aged.z - fresh.z)) > 30;
    });
    return changed.length / POINTS.length;
}

describe("the tin's look, worked out without the GPU", () => {
    it("shows new tin in its paint alone, warmed and mottled, the lighter the paint the lighter", () => {
        const {scale} = PetCompositionUtil.buildParts()[C.baseIndex];
        const colors = POINTS.map(point => TinLookUtil.getColor(WHITE, point, scale, NEW_TIN_AGE));
        for (const color of colors)
        {
            // Light, a little yellowed, and nowhere the brown of rust.
            expect(color.x).toBeGreaterThan(150);
            expect(color.x).toBeGreaterThanOrEqual(color.y);
            expect(color.y).toBeGreaterThan(color.z);
            expect(color.x - color.z).toBeLessThan(60);
        }
        expect(new Set(colors.map(color => Math.round(color.x))).size).toBeGreaterThan(5);
        const dark = POINTS.map(point => TinLookUtil.getColor({x: 42, y: 42, z: 42}, point, scale, NEW_TIN_AGE));
        dark.forEach((color, i) => expect(color.x).toBeLessThan(colors[i].x));
        // The same wherever it is asked again.
        expect(TinLookUtil.getColor(WHITE, POINTS[7], scale, 0.2)).toEqual(TinLookUtil.getColor(WHITE, POINTS[7], scale, 0.2));
    });

    it("shows rust and bare tin on more of a pet's body at each step of rust, from none to a good share of it", () => {
        const shares = Array.from({length: PET_RUST_LEVELS}, (_, rust) => getChangedShare(getBodyAge(rust)));
        expect(shares[0]).toBe(0);
        shares.slice(1).forEach((share, i) => expect(share).toBeGreaterThan(shares[i]));
        expect(shares[shares.length - 1]).toBeGreaterThan(0.3);
        expect(shares[shares.length - 1]).toBeLessThan(1);
    });
});
