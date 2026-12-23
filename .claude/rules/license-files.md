# The License Files Must Describe What Actually Ships

The rule in one line, as [`../../CLAUDE.md`](../../CLAUDE.md) states it: **when the set of things that
ship changes, the license files change in the same commit.**

## Why

The code is open source under Apache-2.0, while the written and illustrated works under `public/` are all
rights reserved (but for the agents' manual, `public/RobotRooms/skill.md`, which is Apache-2.0, and its MIT-0
copy for ClawHub in `robot-rooms/dev/clawhub/`), and some bundled assets belong to third parties under their
own terms. That boundary exists only in [`../../LICENSE-CONTENT.md`](../../LICENSE-CONTENT.md) and
[`../../THIRD-PARTY-NOTICES.md`](../../THIRD-PARTY-NOTICES.md), and no test fails when it drifts.

- **Too wide**, and the repository appears to give away writing and artwork that were never meant to be
  licensed. A permissive grant, once published, is not reliably retractable.
- **Too narrow**, and the project claims rights over somebody else's asset, or ships one whose terms it never
  checked.

## The checklist

1. **A new dependency**: check its license before adding it. MIT, Apache-2.0, BSD and ISC are fine. A
   copyleft or source-available one (GPL, AGPL, LGPL, MPL, SSPL, BUSL, PolyForm, "non-commercial") is a
   **decision for the user, not a default to accept**: it can force this project's own terms to change.
   Report it and stop. A substantive dependency gets a row in the table in `THIRD-PARTY-NOTICES.md`.
2. **A new external asset** (a texture pack, image, model, sound, icon or font): keep the license file it
   came with beside it, and add a row to `THIRD-PARTY-NOTICES.md` naming the author and the license. **Never
   add an asset whose terms are unknown**: "found on the internet" is not a license.
3. **A new `public/` directory** (a library section, a dev-log year, an arcade entry) is content, all rights
   reserved: it goes in the illustrative list in `LICENSE-CONTENT.md`.
4. **A new code directory**, at the repository's root (a project beside `robot-rooms/`) or at the top of
   `robot-rooms/`, goes in the "What Apache-2.0 covers" table in `LICENSE-CONTENT.md`.
5. **`LICENSE` is verbatim Apache-2.0 and is never edited.** Scope statements, exclusions and attributions go
   in the other three files.
6. **Fonts**: `THIRD-PARTY-NOTICES.md` states that the label font (Tinos) is the only font bundled and that
   no web font is fetched. Adding a font, or fetching one from a provider, makes that untrue, and it must be
   updated.

The `docs-and-tests-sync` skill runs this checklist against a batch of changes, with the commands that report
any non-permissive license among the dependencies and what they bring with them.
