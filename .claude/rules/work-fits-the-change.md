# The Work Fits the Change

The rule in one line, as [`../../CLAUDE.md`](../../CLAUDE.md) states it: **a change is read for, tested, checked
and documented by what it touches, and no further: lookups go together in one step, each check on its list runs
once, and what lies beyond the list is run, built or mended only when asked.** This page is why, what a
change gets, and where the line falls.

## Why

The maker, on 2026-12-22: "you tend to spend too much time testing/verification ... testing out a vast range
of cases, many of which are pretty trivial and/or aren't related to the feature you happen to touch." The
sessions' own records bore him out (144 requests that changed source code, from 2026-11-15 to that day):

- **Small changes paid the most.** One of up to five edits took 36 steps at the median, and 44% of its cost
  came after the last edit.
- **What ran beyond the rules found little the change had caused**: wider tweak checks, code broken on
  purpose, second runs of the suite, failures elsewhere followed to their cause.
- **Reading cost more than checking.** 59% of the cost went to steps that only read, 85 in 100 of them
  holding a single lookup. A step takes in the whole conversation again, so it costs about the same with one
  lookup in it or with six.

"In proportion" had been the guidance for months and changed nothing, so this page gives lists.

## Reading for it

- **Lookups that do not wait on one another go in one step**: the searches and reads a change opens with,
  and each batch after. A step that holds one grep is the thing to avoid.
- **A file that will be edited is read whole, once**, or its part with room around it where the file is
  long. A search gives the lines around what it finds (`grep -n -B2 -A12`) where they will be wanted.
- **Read what the change touches**: the code it changes, what calls that and what it calls. Code that only
  resembles it is left alone.
- **The keep-up sweep is one command**, for the agents' side and the helpers' together (see
  [`agents-keep-up.md`](agents-keep-up.md) and [`helpers-keep-up.md`](helpers-keep-up.md)), run in
  `robot-rooms/` with the feature's words, new and old:
  `grep -rn -i -E "<words>" src/server/agent src/shared/object/maps/npcPersonalityMap.ts src/shared/object/util/helperBehaviorUtil.ts server.json README.md docs/networking/agents.md dev/clawhub dev/plugin ../public/RobotRooms/skill.md | cut -c1-220`
- **Nothing is read twice**: not a file just edited, and not the diff, which is read once, whole, before the
  hand-over.
- **Output is cut where it is made** (`| tail`, a count in place of a list), and a picture is opened only
  when the look itself is the question: each stays in the conversation for every step after it.

## The checks a change gets

Each once, when the change is whole. While it is being written, only the test file in hand is run.

| What the change touches | Its checks |
|---|---|
| Code under `robot-rooms/src/` | `npm run test:change` in `robot-rooms/`: the type-checks of the client, the server and the tests, then the whole integration suite, in one short report |
| A test it added or rewrote | `npm run test:change -- <its file>` where no source changed; and the tweak check and the repeat check of those tests, by name (see [`tests-and-constants.md`](tests-and-constants.md) and [`tests-and-luck.md`](tests-and-luck.md)) |
| What a person sees and no test can tell (a layout, a look, a motion) | also one look at it in the running game, in the states the change touches |
| What a helper or a pet is told through the model | also their sampler, on the questions the change is about |
| The game's sounds | also the listing of obsolete audio files (see [`audio-files.md`](audio-files.md)) |
| The site's generator or its templates (`ssg/`) | `npm run typecheck && npm test && npm run build` there |
| Docs, rules, skills and comments alone | none |

- **A check that fails is run again once its cause is mended**, and the others only where the mending
  reached what they check.
- **A check that takes minutes runs in the background** while the docs are written, and is waited for, never
  polled. With nothing left to do meanwhile, it runs in the foreground.
- **A feature built in several steps** gets `test:change` at each step that leaves it whole, and the rest
  once, at the end.

## What is done only when asked

- **More of a check than its rule asks**: the tweak check at a wider change (`--factor 3`) or over tests the
  change neither added nor rewrote, the repeat check over a whole file, the suite a second time with nothing
  changed.
- **Proof that a test can fail**: code broken on purpose in a scratch copy. A flaky test that was mended is
  the one case the rules ask it for.
- **Measuring**: counts over thousands of runs, before against after, benchmarks, unless a rate, a speed or
  a chance is what the change is about.
- **More looks**: a second story, other screen sizes (a phone's, upright and sideways, only for a new popup
  or overlay), a rig built anew where one that exists would show it.
- **More replies from the model** than the few the change is about: each is paid for.
- **Agents or workflows** to check, review or verify a change.
- **Tests of what no rule of the game decides** (see the next section).

His word widens any of this ("thoroughly", "make sure that", a check a plan names). So does a change whose
mistake a later commit cannot take back: a stored format or its migration, a write to the live server or
its data, who may sign in or own what. There the checks reach as far as the mistake would, and the
hand-over says what was added.

## The tests a change gets

- **One for each thing the change makes the game do, or stop doing**, that a later change could break
  unnoticed. A fix gets the test that fails without it.
- **One a rule, not one an input**: the inputs go in a table or a property.
- **An older test of the changed behavior is rewritten or removed**, never kept beside a new one.
- **None** for a wording no code reads, a color, a size or an order on the screen (a look is checked by
  looking), for what the type-checker already holds, for what a test already covers, or for a setting's
  value.

## The docs a change gets

The docs pages grew the way the checks did, a line a feature: on 2026-12-22 three of them held more than a
third of all the docs' text, and seven in ten requests that changed source code edited docs, four times at
the mean.

- **A page changes where the change leaves a line of it untrue**, or adds something of the page's own level:
  a concept, an invariant, a flow, where the code lives. Then a line, in place (see
  [`documentation.md`](documentation.md)).
- **None** for a case, a setting, a refusal, a number or a variant of what the page already says: the code
  and its tests hold those.
- **A system's logic file** (`robot-rooms/src/logic`) is the one document that states numbers: it follows a
  change that leaves one of its statements untrue, a retuned number it states included, and takes on no
  detail it did not hold (see [`logic-files.md`](logic-files.md)).
- **`robot-rooms/docs/testing/integration/scenarios.md`** gets a row for a new suite, and a word in a row for
  a new subject of an old one, never a case: a suite's cases are its test names.

## What a check finds that the change did not cause

A test the change neither wrote nor touched fails over code it never reached, an older test turns out
flaky, a file another session is editing breaks, a weakness shows while reading.

- **Told, not mended.** Find out only whether the change caused it: run the test alone once, and see
  whether what it failed on is something the change edited. If not, the hand-over gives it a line (the
  test, what it said, how to see it again) and offers a session of its own for it.
- **Never passed over in silence**, and never run again until it passes (see
  [`tests-and-luck.md`](tests-and-luck.md)).

## The hand-over

In a few lines: what changed, the checks run and what each said, what was left unchecked and why, and what
was noticed and left. He can then ask for more where he wants it.

## A yardstick

Not a limit: what the same work took before (the medians of the 144) beside what to aim for.

| Edits to the source | Steps before | Steps to aim for |
|---|---|---|
| up to 5 | 36 | about 15 |
| 6 to 20 | 70 | about 35 |
| 21 to 60 | 133 | about 80 |

Past twice the aim, look at where the steps are going: if not into the change, stop them.

## Where the line falls

- **This page sizes the work; it loosens no other rule.** A test still reads its constants and holds its
  draws, agents and helpers still keep up, the license files still follow what ships.
- **A bug whose cause is unknown** is found by reading and trying, as far as it takes. The rule starts once
  the cause is known: the fix is a change like any other.
- **An audit, a playtest, a review or a measurement he asks for** is the work itself, not a check of it.
