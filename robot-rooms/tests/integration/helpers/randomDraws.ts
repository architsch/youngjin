/**
 * Stand-ins for Math.random, so that nothing a test expects is left to luck (see .claude/rules/tests-and-luck.md).
 */
import { onTestFinished } from "vitest";

/** Draws that tell a chance from any other: just under it and right at it, and near either end. */
export function drawsAbout(chance: number): number[]
{
    return [0, 0.999 * chance, chance, 0.999].filter(draw => draw < 1);
}

/** Draws spread evenly, so that a thing picked by weight comes up as often as its share of them, every time. */
export function evenDraws(count: number): number[]
{
    return Array.from({length: count}, (_, i) => (i + 0.5) / count);
}

/** Does something with every random draw it makes held at one number. (What it does after an await is not held.) */
export function holdDraw<T>(draw: number, act: () => T): T
{
    const random = Math.random;
    Math.random = () => draw;
    try
    {
        return act();
    }
    finally
    {
        Math.random = random;
    }
}

/**
 * The same random sequence every run, until the test ends: for a scene too long to hold each draw of. What the test
 * expects must hold at any seed, or a change to the code that draws one number more fails it: the repeat check
 * (npm run test:repeat) runs it at others.
 */
export function seedRandom(seed: number): void
{
    const random = Math.random;
    let state = seed + parseInt(process.env.TWEAK_SEED_SHIFT ?? "0");
    Math.random = () => {
        state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
        return state / 2147483648;
    };
    onTestFinished(() => {
        Math.random = random;
    });
}
