// Has every test of a file run TWEAK_REPEATS times over in the one process, its beforeEach and afterEach around each run
// (see the repeat check in ../tweakCheck.js).
import { beforeAll, beforeEach } from "vitest";

const SEED_SHIFTS = 1e9;

function repeat(tasks)
{
    for (const task of tasks)
    {
        if (task.type == "suite")
            repeat(task.tasks);
        else
            task.repeats = parseInt(process.env.TWEAK_REPEATS) - 1;
    }
}

beforeAll(file => repeat(file.tasks));

// Each run of a seeded test is at another seed (see tests/integration/helpers/randomDraws.ts).
beforeEach(() => {
    process.env.TWEAK_SEED_SHIFT = String(Math.floor(SEED_SHIFTS * Math.random()));
});
