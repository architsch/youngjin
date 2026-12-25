---
name: docs-and-tests-sync
description: Bring the documentation, the license files and the test suites back in line with recent code changes — survey everything committed-but-unpushed plus everything uncommitted, work out which robot-rooms/docs pages, CLAUDE.md sections, README entries, LICENSE-CONTENT/THIRD-PARTY-NOTICES entries and integration/e2e tests the change has made wrong or incomplete, then fix them and verify the suites still pass. Use when asked whether the docs are up to date, when tests need to catch up with a feature, when a new dependency or external asset or public/ directory has been added, or to catch up a batch of work whose docs and tests were not kept in step as it was built.
---

# Docs and Tests Sync

Documentation and tests are the two things a codebase silently stops telling the truth about. This
closes that gap for one batch of changes: everything that is about to be pushed.

The job is **not** to review the code, propose refactors, or write documentation for its own sake.
It is narrower and more useful than that: find the places where the change that was just made has
left a doc describing behaviour that no longer exists, a test holding a rule the game no longer has,
or one of the few things that need a test (see Step 3) without one, and fix exactly those.

Paths and commands here are from `robot-rooms/`, the game's project folder (`cd robot-rooms` first),
so `/docs` is `robot-rooms/docs`, `/src` is `robot-rooms/src` and `CLAUDE.md` is the game's. Those of
`public/`, `.claude/`, `.github/`, the root `CLAUDE.md` and `README.md` and the license files are at the
repository's root, as is the site's generator with its templates, named here as the repository's `ssg/`
(the game has an `ssg` and a `views/` of its own).

## Step 1 — Establish the change set

Two sources, and both count:

```bash
git status --short
git diff origin/main...HEAD --stat     # committed here, not yet pushed
git diff HEAD --stat                   # uncommitted
git log origin/main..HEAD --oneline
```

Together these are "what this push will contain". Read the actual diffs of the source files, not
only the stat — a rename tells you nothing about whether the described behaviour moved.

**Ignore `dist/`.** The bundles are committed build output; they appear in every diff and say
nothing about intent.

Then write down, before touching anything, what *behaviour* changed — in the terms a reader of the
docs would use, not in terms of files. "Rooms now carry a fog setting" is a change to reason about;
"`roomConfig.ts` changed" is not. Everything downstream keys off this list.

## Step 2 — Map behaviour to documents

The documentation index in [robot-rooms/README.md](../../../robot-rooms/README.md) is the authoritative list of pages, and
each page owns a subject. For every behaviour change, ask which page's subject it falls under. A
change usually lands in one; occasionally it contradicts a sentence in a second page that mentions
the same mechanism in passing, and that second one is the one that gets missed — grep for the
concept across `/docs` rather than trusting the index alone.

**That grep will hit `/docs/plans`, and those hits are not findings.** Plan documents are dated
historical records of what was known and intended on one day, and they are **edited only with the
user's approval** — never on this pass's own initiative to follow a rename, fix a stale path, or note
what was eventually built. A plan that
disagrees with today's code is doing its job. Skip every match under `/docs/plans`, and do not add
plans to the README index either. The full rule is
[`../../rules/plan-documents.md`](../../rules/plan-documents.md); this pass is the one most likely to
break it, because sweeping `/docs` for stale descriptions is exactly what it does.

**Rewrite the passage that is now wrong; do not append the new behaviour beside it** — see
[The rules that govern /docs](#the-rules-that-govern-docs) below.

Four documents sit outside `/docs` and are checked separately:

- **CLAUDE.md** — its project structure section and its architecture notes. A new directory at the
  top of `robot-rooms/`, a new subsystem under `/src`, or a new architectural invariant belongs here.
  Not individual features, and no list of a folder's modules: a folder's line says what it holds, and
  the subsystem's page under `/docs` names what is in it.
- **The root `CLAUDE.md`** — the repository's folders and the website's: what `public/` and the
  repository's `ssg/` hold, and the site generator's commands. A new folder at the root
  belongs here, and the game's own matters do not.
- **robot-rooms/README.md** — its documentation index. **A new page under `/docs` that is not linked
  here does not exist**, so any page you add gets a line in the index in the same change.
  `/docs/plans` is the exception: the index lists the pages that describe the present, and plans are
  not among them.
- **README.md** at the repository's root — what ThingsPool is, and its table of the repository's
  layout. A new folder at the root gets a row there.
- **`.claude/skills/*/SKILL.md`** — out of scope here. The `skill-upkeep` skill owns those.

### The license files are documentation too

`LICENSE-CONTENT.md` and `THIRD-PARTY-NOTICES.md` describe *what ships and under whose terms*, and
they go stale exactly the way a `/docs` page does — except that nothing fails when they do, and the
consequence is legal rather than confusing. The root `CLAUDE.md`'s **"The License Files Must Describe
What Actually Ships"** rule, in full at [`../../rules/license-files.md`](../../rules/license-files.md), is
the rule; this is where the pass enforces it.

Four questions, answered from the Step 1 change set:

1. **Did a dependency arrive or leave?** Diff `package.json`. Check the license of anything new:

   ```bash
   node -e 'const fs=require("fs"),p=require("path"),k=require("./package.json");for(const d of Object.keys({...k.dependencies,...k.devDependencies,...k.optionalDependencies})){try{const j=JSON.parse(fs.readFileSync(p.join("node_modules",d,"package.json"),"utf8"));const l=typeof j.license==="string"?j.license:(j.license||{}).type||"UNKNOWN";if(!/^(MIT|ISC|Apache-2\.0|BSD-[23]-Clause|0BSD|Unlicense|CC0-1\.0)$/.test(l))console.log(d,"->",l)}catch(e){console.log(d,"-> NOT INSTALLED")}}'
   ```

   Silence means every direct dependency is permissive. (`NOT INSTALLED` lines are noise from an
   optional platform-specific package, not a licensing finding.) What the dependencies bring with
   them is in the lockfile, which this reads:

   ```bash
   node -e 'const fs=require("fs"),P=JSON.parse(fs.readFileSync("package-lock.json","utf8")).packages,ok=/^(MIT|ISC|Apache-2\.0|BSD-[23]-Clause|0BSD|Unlicense|CC0-1\.0|BlueOak-1\.0\.0|MIT-0|Python-2\.0)$/,out=new Set();for(const n in P){if(!n)continue;let l=P[n].license;if(typeof l!=="string"){try{const j=JSON.parse(fs.readFileSync(n+"/package.json","utf8"));l=typeof j.license==="string"?j.license:(j.license||{}).type||(j.licenses||[]).map(x=>x.type).join(" OR ")||"UNKNOWN"}catch(e){l="UNKNOWN"}}if(!ok.test(l))out.add(n.replace(/^.*node_modules\//,"").replace(/-(darwin|linux|linuxmusl|win32|android|freebsd)(-[a-z0-9]+)*$/,"-*")+" -> "+l)}console.log([...out].sort().join("\n"))'
   ```

   It prints every package in the tree that is not under a plain permissive license, the platform
   builds of one package as one line. The ones `THIRD-PARTY-NOTICES.md` already accounts for are
   expected: libvips beside sharp (`@img/sharp-*`), lightningcss, node-forge with its choice of
   licenses, and caniuse-lite. The site's generator has a `package.json` of its own, the
   repository's `ssg/package.json`: when that one changed, run both commands in that folder.

   Anything else either prints is a finding to **report, not to absorb**. A copyleft or source-available
   dependency (GPL, AGPL, LGPL, MPL, SSPL, BUSL, PolyForm, "non-commercial") can force this
   project's own terms to change, and that is the user's decision. A substantive new dependency also
   earns a row in `THIRD-PARTY-NOTICES.md`.

2. **Did an external asset arrive?** A texture pack, image, model, sound, icon or font came with
   terms. Confirm its license file sits beside it and that `THIRD-PARTY-NOTICES.md` names the author
   and the license. An asset with no discoverable terms is a finding, not something to document
   around.

3. **Is there a new directory under `public/`?** A library section, a dev-log year, an arcade entry —
   that is content, all rights reserved, and it belongs in the illustrative list in
   `LICENSE-CONTENT.md`.

4. **Is there a new code directory, at the repository's root or at the top of `robot-rooms/`?** It
   belongs in the "What Apache-2.0 covers" table in `LICENSE-CONTENT.md`, so the open-source half of
   the boundary stays complete.

**Never edit `LICENSE`.** It is verbatim Apache-2.0. Every scope statement, exclusion and
attribution goes in the other files.

### The rules that govern /docs

The **documentation guidelines** ([`../../rules/documentation.md`](../../rules/documentation.md)) are
the rules; read them before editing a page. What they mean for a sync pass:

- **A page is a short map, and a sync keeps it one.** Most behavior changes alter a bullet or a
  clause, not add a paragraph. If an edit makes a page longer, check whether what was added is
  something a developer needs in order to work on the subsystem or just a description of what it
  does — only the first belongs.
- **Replace what is wrong; never append.** No notes about what changed, no history, no future plans.
- **No numbers, no function or local names, no prose.** Module, class, type and exported names and
  `@src/...` references are the anchors. `/docs/testing` and `/docs/devOps` may carry commands and
  configuration, still tersely.
- **A small feature gets a short code comment, not a page** (and not a paragraph in an existing page
  unless it changes a concept that page describes).
- **`/docs/plans` is governed by none of this.** Dated records are not rewritten to match the code
  without the user's approval.

Code comments the batch touched are in scope too: a comment the change made wrong gets fixed or
deleted, and one written as an essay gets cut to the **code comment guidelines**
([`../../rules/code-comments.md`](../../rules/code-comments.md)).

### One architectural check worth making every time

CLAUDE.md's rule that **room generation defines what a room is** — in full at
[`../../rules/room-generation.md`](../../rules/room-generation.md) — is the invariant most easily
broken by a change that looks unrelated. If this change introduced a room-level parameter, verify that
`RoomGenerationUtil` and `ProceduralRoomUtil` decide it, that `RoomFile` carries it and every room file shipped under
`public/app/assets/rooms` holds the value meant for it, and that any curated data behind it covers
every option a room can be generated with. A parameter no generator sets is one that every room in the game silently
holds the default value of.

Contents are the narrower half of that rule, and reading it as "generation must place everything" is
the usual overcorrection. A new kind of *placeable object* owes generation nothing — a room is meant
to be furnished by the people who use it. A new kind of *voxel* content does, and so does anything
that has become structurally necessary in the way the room's own door is: a room with no door is a
room nobody can leave.

What a new or changed type of object does owe is its entry in the table of the rooms made at random
(`ProceduralRoomObjectMap`), and the function that places it: a rule of its own, in full at
[`../../rules/procedural-rooms.md`](../../rules/procedural-rooms.md), which `procedural-room.test.ts`
fails on for a type left out, though not for one still placed the old way.

This is a *report* if it is unfixable within the scope of a doc/test pass — say plainly that the
feature is incomplete rather than documenting it as though it works everywhere.

### And one more: agents and helpers keep up

The rules that **agents and helpers keep up with every feature**, in full at
[`../../rules/agents-keep-up.md`](../../rules/agents-keep-up.md) and
[`../../rules/helpers-keep-up.md`](../../rules/helpers-keep-up.md), are broken by every change that
remembers only the browser. For each behaviour change a player could notice, run both pages' lists: the
tools reach it, what agents see describes it, and the endpoint's instructions, the manual (with its
ClawHub copy), `server.json` and `docs/networking/agents.md` say it, with versions bumped as the
agents' page says. What the helpers are told and the fixed words they say only have to stay true to it,
in outline: the helpers' page keeps how a feature works out of their instructions, which are mostly
ThingsPool's maker and his writings, so most behaviour changes leave them untouched, and a pass never
adds a feature's mechanics there. As with room generation, a missing tool is a *report* if it is beyond
a doc/test pass; a stale sentence in what agents or helpers read is fixed here.

## Step 3 — Map behaviour to tests

| Suite | Where | What belongs in it |
|---|---|---|
| Integration (Vitest) | `tests/integration/scenarios/` | Server logic through the real routers and socket handlers against a mocked DB; the `db.test.ts` suite runs against the Firestore emulator |
| E2E (Playwright) | `tests/e2e/` | Whole flows through a real browser against a running server |
| The site generator's (`node --test`) | the repository's `ssg/tests/` | How a source's text becomes pages, what a build writes, and the preview; nothing of the game |

Read [docs/testing/](../../../robot-rooms/docs/testing/) before adding anything — the harness conventions
(`tests/integration/helpers/`) matter more than the assertions do, and a test that bypasses them is
a test that will break for reasons unrelated to what it covers.

The suites are kept few and short. The rule **integration tests stay few and short**, in full at
[`../../rules/tests-stay-small.md`](../../rules/tests-stay-small.md), says what gets a test, how many a
change adds and how long one is, and this pass is the one most likely to break it, because "is this
tested?" can be asked of anything. For each behaviour on the Step 1 list, look for three things:

- **A test whose premise is gone**, not just its assertions. One still passing against a flow that no
  longer exists is worse than no test, because it reports safety. It is changed in a line or two, or
  removed.
- **A test of a detail the change moved**: a look, a distance, a timing, a rate, a wording, a rare
  case. It is removed, or cut down to the rule it was there for, never tuned to the new numbers.
- **A rule with no test whose breaking unnoticed would do harm**: who may do what, money and
  ownership, what is stored, two sides that must agree, a crash, a new feature's main flow. It gets
  one short test. Nothing else does, so most batches add none, and a behaviour without a test is no
  finding by itself.

Prefer a new test in place of an old one, in an existing scenario file. New files are for genuinely
new subjects.

**What not to do:** do not add tests for behaviour the change did not touch, or one for each case of a
rule, do not convert existing tests to a different style, and do not add an e2e test for something an
integration test can assert. E2E runs are slow, share a real server, and are the suite that blocks a
deployment.

## Step 4 — Verify

How much checking a change gets, and what waits to be asked for, is the rule **the work fits the
change**, in full at [`../../rules/work-fits-the-change.md`](../../rules/work-fits-the-change.md): each
check below runs once, and none is widened unasked.

The integration suite is the gate that matters most, because the pre-commit hook runs it: a failure
here blocks the commit regardless of anything else. `test:change` runs it after the type-checks of the
client, the server and the tests, and reports all of it in a few lines:

```bash
npm run test:change
```

A test the pass added or changed that goes by a number from `src/` is then run through the tweak check,
by name, which runs it with the constants it loads at other values and names each one a test fails for.
A test that passes only at a constant's present value stops a later commit that changes nothing but that
value, which the rule **a tweaked constant fails no test**, in full at
[`../../rules/tests-and-constants.md`](../../rules/tests-and-constants.md), forbids:

```bash
npm run test:tweaks -- --tests <file> -t "<name>"
```

And one that draws at random, waits, or has things under way at once is run through the repeat check, which
runs it a thousand times over and names it if any run fails. A test that leaves something to chance, the
clock or the machine stops a later commit that broke nothing, which the rule **no test is left to luck**,
in full at [`../../rules/tests-and-luck.md`](../../rules/tests-and-luck.md), forbids:

```bash
npm run test:repeat -- --tests <file> -t "<name>"
```

Note that Vitest transpiles without type-checking, so a type error in a test file surfaces as a
runtime failure or not at all. The type gate for `src/` is the build, which is what CI runs; the
tests, with the dev tools they import, are type-checked by a config of their own, which the
pre-commit hook runs before the suite (it never emits, and a clean run prints nothing; `test:change`
has run it already), and the e2e specs by `tests/e2e/tsconfig.json`:

```bash
npm run build
```

A bare `npx tsc --noEmit` against a tsconfig in `dev/config/` is a quicker check of `src/` alone,
but it never stands in for the build. Never drop `--noEmit` there: those configs set an `outDir` for
the build, so a bare `tsc -p` writes a `.js` for every source into `public/` or `dist/`.

A change to the site's generator or its templates (the repository's `ssg/`) is verified in
that folder instead, and its pages are built again, since the pre-commit hook also refuses pages in
`public/` that a build would change:

```bash
cd ../ssg && npm run typecheck && npm test && npm run build
```

E2E only if the change plausibly affects a browser flow, and only against a local server:

```bash
npm run test:e2e:local
```

Local e2e runs need port 3000 clear first — a stale dev server left by an earlier run makes the
auth setup step time out in a way that looks like a test failure:

```bash
npm run stop || true
```

**Report failures as failures.** A suite that does not pass is the finding; do not weaken an
assertion to make it green, and do not describe a red run as "mostly working". A test that fails only
over a detail Step 3 gives no test is removed and named in the report, never quietly loosened.

## Step 5 — Report

- Behaviours identified, and for each: the doc that was updated (or why none needed to be), and the
  test that now holds it where it is one of the few that need one.
- Docs edited, tests added, changed and removed, with paths.
- **Licensing**: dependencies or assets that arrived, their licenses, and whether the notice files
  needed changing. Say "nothing shipped that changes the boundary" when that is the answer — it is a
  check that was made, not a section to omit. Any non-permissive license goes here as a decision for
  the user.
- Suite results, quoted.
- **Gaps you are deliberately leaving**, each with a reason — a rule that needs a test and can't be
  tested through these harnesses, a doc that needs a decision from the user, an architectural
  invariant the change broke that is out of scope to fix here. This section is the valuable one.
  An empty one had better be true.
