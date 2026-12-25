# No Test Is Left to Luck

The rule in one line, as [`../../robot-rooms/CLAUDE.md`](../../robot-rooms/CLAUDE.md) states it: **no test passes in
one run and fails in the next with nothing changed.** This page is why, what that asks of a test, and the check that
looks for it.

## Why

The pre-commit hook runs the whole integration suite, so one test in thousands that fails now and then stops a commit
that broke nothing, and looks like a bug in whatever was being committed. Run again, it passes, so it is let go, and it
comes back. The test that brought this rule (2026-12-14) judged a chance by what 400 pets happened to draw: it failed
1 run in 50, and had been seen failing on two earlier days and left as it was.

Such a test passes on the day it is written, and nearly every day after.

## What a test never does

- **Judge a random sample.** A share within so much of the chance behind it, one share above another, "at least one of
  so many": each is wrong now and then. More samples or a wider margin only make that rarer, and the test slower or
  blinder.
- **Wait on the real clock, or judge by it.** A pause "long enough" for something to have happened, a limit on how long
  something took, work that comes near the test's own time limit: all give way on a busy machine.
- **Count on what it did not set up.** What an earlier test left behind, the order in which things under way at once
  finish, today's date, a port being free, the network.

## What it does instead

- **Holds the draw.** A chance is told exactly by a draw just under it and one right at it: `drawsAbout(chance)`, each
  given to `holdDraw` (`tests/integration/helpers/randomDraws.ts`). Where a pick is weighted, or places are drawn at
  random, `evenDraws(count)` spreads the draws evenly, and the shares come out exact.
- **Seeds a long scene** (`seedRandom`), and expects of it only what holds at any seed. One that holds at its own alone
  fails at the next change to the code that draws one number more.
- **Tries for a rare thing until it comes**, where no draw can be held for it, and gives up only after so many tries
  that its never coming is out of the question (see *Where the line falls*).
- **Moves its own clock** (`vi.setSystemTime`, or the seconds it steps the code by), and waits for the thing itself
  (`vi.waitFor`), never for a time.
- **Sets up all it counts on**, and puts back what it changed.
- **Leaves a property's inputs free.** fast-check is there to try new ones: what it fails on is a finding, kept as an
  example of the test once mended.

## The check

`npm run test:repeat -- --tests <file> -t "<name>"` (in `robot-rooms/`, see
[`workflow.md`](../../robot-rooms/docs/testing/integration/workflow.md)) runs tests a thousand times over, the seeded
ones at other seeds, and names each that fails in some of the runs.

- **A new or changed test that draws at random, waits, or has things under way at once** is run through it once before
  the hand-over, by its name. `--times` asks less of a slow one. Any other is only read for the three things above.
- **It also lists the numbers compared that changed from run to run**, the nearest to failing first, where luck too rare
  to fail a test in those runs shows. For each that a new or changed test compares, either the code itself keeps it
  from failing, however near it comes, or its odds are worked out (see *Where the line falls*). Those of older tests
  run along with it are not that change's to settle.
- It cannot see everything: a test that only a busier machine or another day brings down passes it, and so, mostly, does
  one that fails 1 run in 5,000 over anything but a number. So the test is read as well as run, for the three things
  above.

## One seen to fail

A test that failed and passes when run again has been caught, not cleared.

- It is mended in the session that saw it where that session's change wrote or touched it. Otherwise it is told to the
  maker with what was seen, for a session of its own (see [`work-fits-the-change.md`](work-fits-the-change.md)). It is
  never just run again, and never given a retry, a skip, more samples or a wider margin.
- First find what is left to luck: the test, or the game. A race the test is right about is a bug to fix in `src/`.
- A test of something that needs none (see [`tests-stay-small.md`](tests-stay-small.md)) is removed, not mended.
- The check shows how often it fails, and that the mended one no longer does.
- The mended test still has to notice what it is there for: break the code it covers, in a scratch copy, and see it
  fail. A draw held in the wrong place, or one lucky seed, lets anything pass.

## Where the line falls

- A chance of failing that was worked out, not guessed, to be under one in a million is none.
- The e2e specs follow the same rule, by reading alone: they run against a real server over a real network, which is
  what their one retry is for.
