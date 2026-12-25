# Integration Tests Stay Few and Short

The rule in one line, as [`../../robot-rooms/CLAUDE.md`](../../robot-rooms/CLAUDE.md) states it: **a test holds only what
would do harm if it broke unnoticed, one test a rule, in a few lines, and one that takes tuning to pass is made plainer or
dropped.** This page is why, what gets a test, how much of one, and what to do when one fails.

## Why

The maker, on 2026-12-25, asked for tests that are "neither unnecessarily detailed nor overly comprehensive ... to prevent
you from wasting too much time and effort getting all the nitpicky test results precisely right every time you are making
a small change to the app."

Each change had added its tests, and hardly any took one away. Most came to hold distances, timings, rates, looks and rare
cases, which are his to tune, so a small change broke scenes that had nothing wrong to tell, and each was tuned until it
passed again. That day the suites went from 3,700 tests in 86,000 lines to 1,250 in 40,000. They are kept that way.

## What gets a test

Ask what happens if the thing breaks and nobody notices for a week. A test is for:

- **who may do what**: a permission, a limit, a refusal that guards something;
- **what people own**: money paid and given, things held, bought, lost or taken away;
- **what is stored**: a format and its migrations, what a save and a reload keep;
- **two sides that must agree**: the server and the browsers, people's way of doing a thing and the agents', a file and
  the copy a rule page says a test compares;
- **a crash, a hang, a leak**, or a hole in security or privacy;
- **a feature's main flow**: that it does what it is for, once, end to end.

## What gets none

- A look, a layout, a wording, an order on the screen, how something sounds.
- A distance, a timing, a rate, a chance, how a thing moves, turns, waits or picks: he tunes these by eye.
- An edge case, or another variant of a rule that has its test. One plain input stands for all of them.
- A step inside the code, where what it leads to has a test.
- A dev tool's details, a cheat code, a setting's value, what the type-checker holds.

## How many, and how long

| The change | The tests it adds |
|---|---|
| A tweak, a look, a wording, a refactor, a speed-up | none |
| A fix, or a change to how something behaves | none or one, and rather an old test changed than one added |
| A new feature | two to five: its main flow, and one for each of its rules of the kinds above |
| A new system (a stored format, a kind of user, a way to pay) | up to ten |

- **About 40 lines at most**, scene and all, built from the suite's own helpers. What needs a bigger scene is checked
  more plainly, or not at all.
- **The outcome is expected** (refused, paid, still there after a reload), never the numbers and steps on the way to it.
- **Its name is one short clause.** A name with two "and"s is three tests, of which one is wanted.
- **A suite does not grow with every change**: what is added takes the place of something, where it can.

## When a test fails on a change

Tell which it is before touching anything:

- **The game is wrong**: the game is mended.
- **The game does what the change asked**, and the test held the old rule: its expectation is changed, where that is a
  line or two.
- **The test holds a detail** (see *What gets none*): it is removed, or cut down to the rule it was there for. Its scene
  is never tuned to the new numbers.

A new test that fails over its own scene or numbers, and not over the game, gets two tries. Then something plainer is
checked, or nothing. Removing a test takes no asking: the hand-over names it.

## Where the line falls

- **This page says which tests there are**; [`tests-and-constants.md`](tests-and-constants.md) and
  [`tests-and-luck.md`](tests-and-luck.md) say how those few are written.
- **What can't be taken back** (a stored format, money, who may sign in or own what) has each of its rules tested, however
  many that is. So does anything he asks to have tested thoroughly.
- **A test a rule page counts on** stays: the agents' manual and its copies, what the helpers may be told, the procedural
  room's table.
- **An older test that is too fine** goes when a change meets it, by failing it or by having to edit it. None is hunted for.
- **The e2e specs** follow the same rule: one page load a flow, and none for what an integration test can hold.
