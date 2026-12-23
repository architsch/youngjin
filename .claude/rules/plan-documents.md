# Plan Documents Are Historical Records

The rule in one line, as [`../../robot-rooms/CLAUDE.md`](../../robot-rooms/CLAUDE.md) states it: **a file under `/robot-rooms/docs/plans`
is edited only with the user's approval, whatever its date.**

## Why

Each plan is dated, and records what was known, intended and uncertain on that day, in the author's own
wording. That snapshot is its whole value: a plan reconciled with what was built records nothing the
repository doesn't already hold. So the documentation guidelines ([`documentation.md`](documentation.md))
leave plans out: their internal names, exact numbers, speculation, abandoned ideas and things that turned out
wrong are the record, not defects. No test fails when one is changed, and what is lost can't be rebuilt from
the code.

## How the rule gets broken

Always by a sweep that was right everywhere else and did not stop at the folder:

- **A rename** in `robot-rooms/src/`, followed into a plan by a find-and-replace: the plan now reasons about
  a name that did not exist on its day.
- **A docs-sync pass** correcting every page that describes a changed behavior, the plan that proposed it
  included.
- **A tidy-up**: a stale link or path, a number, the formatting.
- **An annotation**: an outcome, a status, a correction, a "this was later revised" note. It feels additive,
  and the file stops being a snapshot the moment it holds something from after its date.

## What to do instead

- **A mechanical edit that matches a file under `/robot-rooms/docs/plans` skips it**, and is not applied "for
  consistency": disagreeing with today's code is the right state for a dated record.
- **A plan that is misleading someone**: offer the user a new dated plan that supersedes it, or an edit of the
  old one. Until the user approves an edit, the old one gets no revision and no pointer to the new one.
- **No plan goes in the documentation index** in `robot-rooms/README.md`, which lists the pages that describe
  the present.
- **No plan is cited as evidence of how the system works now.** It is evidence of what was intended on one
  date; the other `/robot-rooms/docs` pages and the source are the present tense.

## When an edit is legitimate

Only with the user's approval, on any date:

1. Writing a **new** dated plan, when the user asks for one.
2. Editing an **existing** plan, when the user asks for that edit or says yes to it once proposed.

To propose an edit, name the plan and say what would change. The approval covers that edit alone, not plans
in general. A correction the user would probably agree with is still theirs to authorise.
