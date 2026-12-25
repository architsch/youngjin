# Integration Test Workflow

`npm run test:integration` runs in Husky's `pre-commit` hook, last: after the hook's checks of the site's pages (the repository's `ssg/`, see the root `CLAUDE.md`) and of the bundles, and `npm run test:types`, which type-checks the tests (Vitest itself never does) with whatever they import.

| Command | Purpose |
|---|---|
| `test:change` | what a finished change is checked with: the type-checks of the client, the server and the tests side by side, then `test:integration`, in a few lines |
| `test:integration` | all suites, starting a Firestore emulator if none is running |
| `test:integration:nodb` | all suites without starting an emulator (the DB suite skips itself if none is up) |
| `test:integration:watch` | watch mode |
| `test:integration:ui` | Vitest UI |
| `test:integration:db` | DB suite only, with an emulator |
| `test:tweaks` | the tweak check: each test file run with the constants it loads at other values |
| `test:repeat` | the repeat check: tests run many times over, as they are |

- Arguments after `--` go to vitest (`npm run test:integration -- <file> -t "<name>"`), and `test:change` takes the same: it then runs the type-checks and those tests only. `npm run test:change -- --types` runs the type-checks alone.
- `test:change` prints a line for the type-checks and one for the tests, then each failure with its message. A name that matches no test fails it. Each one's whole output stays under `temp/check-change/`.
- How much a change is checked, and what is run only when asked: `.claude/rules/work-fits-the-change.md`. Which tests it adds: `.claude/rules/tests-stay-small.md`.

## The Tweak Check
No test may fail only because a constant under `src/` took another value (the rule, and how a test is written to keep it: `.claude/rules/tests-and-constants.md`). `dev/scripts/tweakCheck/tweakCheck.js` checks it:
- it runs the tests untweaked, to learn which `src/` files each test file loads and which tests fail anyway;
- it gives every constant a test file loads another value **in memory** (a vitest plugin rewrites the number as the file is loaded; nothing on disk changes), all of them up, then all down, then each its own way, and runs the file;
- where a test fails, it halves the constants, running only the failed tests, down to each constant that fails one **alone**, which it reports with the tests and their messages. A set that fails only together is counted apart.

| Command | Purpose |
|---|---|
| `npm run test:tweaks -- --tests pet -t "leash"` | only the tests of those files whose names match: what a new or changed test that goes by a constant is run through |
| `npm run test:tweaks -- --tests lamp,fan` | only these test files |
| `npm run test:tweaks -- --src lampLightUtil --name MAX_LAMP_RANGE` | only these `src/` files' constants, or only the named ones |
| `npm run test:tweaks` | every test file: minutes while nothing fails, far longer while much does |
| `npm run test:tweaks -- --limits` | re-runs the listed limits, to find those no test fails for any more |
| `npm run test:tweaks -- --debts` | re-runs the tests still owed a rewrite with nothing excused, and takes off the list each that no longer fails or is gone |

- `--factor` (1.5 by default) is how far a value goes, up and down; whole numbers stay whole, and zero stays zero.
- `--mixed` (2) is the number of rounds in which each constant goes its own way: two settings a test compares pass while both grow, and fail once one shrinks. `--each` tries every constant alone against the whole file instead (thorough, very slow), and `--coarse` stops at the constant, with no second run to confirm a failure and no try of its numbers one by one (a first look at a file where much fails).
- A constant is a top-level `const` holding numbers outside any function: a number, a list or an object of them. Only numbers change, never texts or how many entries a list holds.
- `exempt.json` beside the script lists what is never tweaked, each with its reason: definitions (units, codes, formats), limits (values the game itself cannot take) and tests of committed copies. It exits non-zero when anything else fails.
- `tests/integration/tweakDebts.json` lists the tests still laid out around a constant's value, by constant, with the value recorded for each. The suite's setup (`helpers/tweakDebts.ts`) reports such a test as skipped, not failed, when it fails after its constant has changed on disk, or while the check is tweaking it; so the check passes them, and says how many are owed. It holds two lists: `debts`, the tests that fail at the usual factor and are owed a rewrite, and `wide`, those that fail only at a wider one (`--factor 3`), which are excused alike. `--record-debts` adds what a run found to the list its factor belongs to, which is for a first inventory only: the lists only shrink.
- Results stay under `temp/tweak-check/`, in a folder named after the test files chosen (`findings.json`, and every run in `results.jsonl`, which `--resume` goes on from), so runs on different files can go side by side.
- The DB suite needs the emulator: one already up is used, otherwise it starts one of its own on spare ports, so a long run does not take the ports of `npm run dev`.

## The Repeat Check
No test may pass in one run and fail in the next with nothing changed (the rule, and how a test is written to keep it: `.claude/rules/tests-and-luck.md`). The same script with `--repeat` runs tests many times over and names each that fails in some of the runs, with how often and its messages.

| Command | Purpose |
|---|---|
| `npm run test:repeat -- --tests pet -t "leash"` | the tests of those files whose names match: what a new or changed test that draws at random, waits, or has things under way at once is run through |
| `npm run test:repeat -- --tests lamp` | a whole file, where it is quick |

- `--times` (1000 by default) is how many runs, shared among as many processes as run at once, each repeating the test with its hooks around every run. A test that fails 1 run in a third of that many is caught 19 times out of 20, a rarer one less often.
- It then lists the numbers compared that changed from run to run, the nearest to failing first, by how many standard deviations each is from failing on average: what fails too rarely for the runs to show. One too far off to matter is left out, and so is whatever a fast-check property compares, since its inputs are meant to vary.
- A seeded test (`seedRandom`) is at another seed in each run.
- The suite's own time limit holds, so a test that comes near it on a busy machine fails here too.
- One that fails as often in every process is not left to luck, and the check says so: it meets what it, or a test before it, left behind in the process. `--fresh` gives each run a process of its own (100 runs by default).

## The DB Suite and the Firestore Emulator
`db.test.ts` runs against a real Firestore emulator on `FIRESTORE_EMULATOR_HOST` (default `127.0.0.1:8080`). `dev/scripts/runIntegrationTests.js` makes sure one is available:
- it **reuses** a running emulator (e.g. from `npm run dev`);
- otherwise it **starts** a throwaway emulator for the run;
- if none can start, the run **fails** rather than silently skipping DB coverage. The usual cause is `firebase-tools` missing after a Node.js switch (`npm install -g firebase-tools`).

Safety: Vitest sets `DB_PREFIX=dbtest_`, and the suite refuses to run without `FIRESTORE_EMULATOR_HOST`.
