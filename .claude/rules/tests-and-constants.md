# A Tweaked Constant Fails No Test

The rule in one line, as [`../../robot-rooms/CLAUDE.md`](../../robot-rooms/CLAUDE.md) states it: **no test fails only
because a constant under `src/` took another value.** This page is why, what that asks of a test, and the
check that holds the suite to it.

## Why

The game is tuned by hand: a price, a reach, a cap or a threshold is changed in its one line, looked at in the
running game, and changed again. The pre-commit hook runs the whole integration suite, so a test that fails
on such a change stops the commit, though it found no bug: it had only written the old number down, or an
opinion of what the number should be. The maker asked for the end of that twice (2026-11-03, when a reward
changed, and 2026-12-08, when a lamp's cap and two thresholds did): "Test cases are never supposed to fail
just because I tweaked the literal values of the constants."

Nothing fails while the value stays, so such a test looks fine on the day it is written. It fails weeks
later, in front of the person tuning, far from the session that wrote it.

## What a test never does

- **Restate a value.** An expected result, a wait, a count, a position "just inside" or "just past"
  something, a number inside expected text or in the test's own name, equal to a constant or worked out
  from one by hand.
- **Hold a setting to a value, a range or another setting.** `expect(MAX_X).toBeGreaterThan(DEFAULT_X)`,
  "the cap is at least three times the default", "the minimum is above zero", "a pet sells for less than
  it costs", "this sound carries farther than that one": each is an opinion about tuning, and tuning is
  the maker's. A test's subject is what the code does with the settings, never the settings.
- **Build its scene around a value.** Someone placed 5 blocks off because the hearing distance is 6, a room
  laid out so that one size just fits, a fixed number of steps because a wait is that long.

## What it does instead

- **Reads the constant** from where `src/` defines it, and derives the rest from it the way the code
  does: `REACH - 1` for just inside, a loop up to the cap, text built from the number. A module-private
  constant is exported in place (`export const`); a test never keeps a copy.
- **Says what its scene needs, and is skipped without it.** Where a scene only makes sense for some values
  (a row of at least two shots, a room wider than what it holds), that is a condition on the constants
  given to `it.skipIf` or `describe.skipIf`, never an assertion: at another value the test is reported
  skipped and fails nothing. The condition is the widest the scene allows, never today's value.
- **Drops an assertion that only holds a setting**, and a test that holds nothing else.

Each test stays as strong as it was in what it says of the code: derive exactly, keep tolerances, and
never loosen a comparison to make it pass.

## What may still fail

Only what [`exempt.json`](../../robot-rooms/dev/scripts/tweakCheck/exempt.json) lists, each with its reason:

- **Definitions**: units, codes and stored formats, the grid a room is built on, atlas and GPU layouts, an
  object's shape (its sizes, its collision box, its model's parts), and what a stored room-prefs step means.
  Another value is another format, and stored rooms, shipped files and recorded fixtures hold this one.
- **Limits**: a value the game itself cannot take, one way or both: its own check throws as it loads, a
  stored field can't hold it, the thing it sizes stops working. The entry says what breaks.
- **Committed copies**: a test that compares a generated file (a capacity table, an atlas) with what the
  constants give now. It fails until `npm run beforeCommit` writes the file again, which every commit does.

A new entry is an exception to argue, not a way to pass: "the scene needs it" is `skipIf`, and "it should
be so" is nothing.

## Tests still owed a rewrite

Tests written before this rule, whose scenes are laid out around a value, are listed by constant in
[`tweakDebts.json`](../../robot-rooms/tests/integration/tweakDebts.json), each constant with the value those
scenes were laid out for. The suite's setup excuses them: a listed test that fails once its constant is no
longer at that value is reported **skipped**, with the reason, and never failed, so tuning the value stops no
commit. At the recorded value it runs and fails like any other.

- **Two lists in that file.** `debts` are the tests that fail at the change the check tries (half as much
  again, either way): these are owed. `wide` are tests that hold at that change and fail only at a threefold
  one: excused alike, since the maker's changes are sometimes that large, and owed nothing yet.
- **The lists only shrink.** No new test goes on either, and none is put back.
- **A debt is paid by rewriting the test** to follow the constant, as above, or by removing it where it holds what
  [`tests-stay-small.md`](tests-stay-small.md) gives no test. `npm run test:tweaks -- --debts` then tries every listed
  test with nothing excused, and takes off each that no longer fails or is gone.
- **A constant changed since** leaves its tests skipped where they fail at the new value. The same command
  records the new value for a constant whose tests all hold at it, so that they guard it again.
- A session that rewrites a listed test pays its debt in the same change, and says so in the hand-over. A debt
  the change does not rewrite waits for a session of its own (see
  [`work-fits-the-change.md`](work-fits-the-change.md)).

## The check

`npm run test:tweaks` (in `robot-rooms/`, see
[`workflow.md`](../../robot-rooms/docs/testing/integration/workflow.md)) gives the constants a test file loads
other values in memory, runs the file, and names each constant that fails a test alone, with the tests.

- **A new or changed test that goes by a number from `src/`** (in its scene, its waits or what it expects) is run
  through it once before the hand-over, by its name: `npm run test:tweaks -- --tests <file> -t "<name>"`. Any other is
  only read for the rule.
- A change that adds constants to `src/` runs it for those constants alone (`--name <constant>`), on the test
  files that load them.
- **At the usual change only.** A wider one (`--factor 3`) is run at the maker's word: what it finds is owed
  nothing yet (the `wide` list above).
- A failure is fixed in the test, as above, where the change wrote the test or caused the failure; any other is
  told in the hand-over (see [`work-fits-the-change.md`](work-fits-the-change.md)). It is never answered by
  putting the constant back.

It cannot see everything. Two settings that a test compares pass while the change keeps their order, it
changes numbers only (not texts, not how many entries a list has), and it runs only the integration suite.
So the rule is read as well as run: no `expect` whose subject is built from constants alone, and no literal
count of what a list in `src/` holds.

## Where the line falls

- The e2e specs follow the same rule, by reading alone.
- A value a test makes up for itself (an argument it hands a util, a room it builds, a name it gives
  someone) restates nothing, unless the scene only works because of what a constant happens to be.
- A test of a stored format, a migration or a shipped file compares with recorded bytes, which is a
  definition's business.
- The agents' manual and the helpers' texts name no number a constant holds, but for one the helpers' guide
  builds in from its constant (see [`agents-keep-up.md`](agents-keep-up.md) and
  [`helpers-keep-up.md`](helpers-keep-up.md)), so a test of their wording reads the constant too.
