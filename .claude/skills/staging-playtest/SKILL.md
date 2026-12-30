---
name: staging-playtest
description: Run an AI-driven playtest and server-health investigation against the deployed staging server — survey the existing error backlog, seed database states that ordinary play cannot produce (outdated row versions, a large population of room owners), drive concurrent browser sessions and AI agents (a crowd of them included) against it, and correlate everything against the staging server's logs and process metrics. Use after deploying to staging, when asked to playtest staging, verify a deployment, hunt for server-side errors, or check whether a fix actually took effect on a real server.
---

# Staging Playtest

Verifies a deployment the way local tests cannot: against the real server, the real Firestore,
and the real network, with several clients connected at once.

The point is **not** to re-test what a human can try in a minute. Walking around, placing a
voxel, dragging an object — the user does that faster themselves. This exists for the states
that are genuinely hard to produce by hand:

- Rows sitting at an **outdated schema version**, which drive the migration and write-back path.
  Nothing the app writes is ever outdated, so only direct seeding creates them.
- **Room content blobs at an older binary version**, which drive the VoxelGrid decoder chain.
  These are found rather than made — see Step 3.
- A **large population of room owners**, which drives the room-list and search APIs — their
  pagination and the denormalized owner name. Staging runs in production mode, so the dev OAuth
  bypass is off and a browser session can only ever become a guest — twenty owners means twenty
  Google accounts, or one seeding command. (Those two endpoints no longer have any UI in front of
  them; see Step 4.)
- **Concurrency** — several real clients in one room at once.
- **A whole client run, watched** — page errors, failed asset requests and what actually rendered,
  across a room load and a mode change, which a human notices only if they happen to be looking.

Paths and commands here are from `robot-rooms/`, the game's project folder (`cd robot-rooms`
first), except those of `public/`, `.claude/`, `.github/`, the root `CLAUDE.md` and `README.md` and
the license files, which are at the repository's root.

## Roles

Run these as parallel subagents when the user asks for multiple agents; otherwise do them in
sequence yourself. Either way the division of labour is the same:

| Role | Does | Tool |
|---|---|---|
| **Admin** | Seeds and cleans DB/storage state; promotes an account where a scenario needs one; verifies migration and the acquisition funnel landed | `dev/scripts/playtest/stagingAdmin.js` |
| **Playtester** (1–3) | Drives real browser sessions — the world as well as the HUD — and checks room list/search/navigation | `dev/scripts/playtest/runPlan.js` |
| **Monitor** | Surveys the log backlog, baselines, diffs, watches process metrics, sums up what pages report | `dev/scripts/playtest/serverMonitor.js` |

All three print JSON on stdout.

## Step 1 — Survey what is already broken

Always first, before seeding or driving anything. A public server's error log is full of
weather — vulnerability scanners, deprecation notices, sockets replaced on refresh — and an
agent reading it cold will "find errors" every time and report them as regressions.

```
node dev/scripts/playtest/serverMonitor.js history --app staging --top 20
```

Read `needsAttention` and treat it as the **pre-existing backlog**. Anything appearing there is
not a finding of this playtest; it is the baseline to compare against. Report it separately, and
say how long it has been happening (`perFile` gives per-day line counts).

Also confirm what is actually deployed before drawing conclusions about a fix:

```
curl -s https://staging.thingspool.net/health
git -C . rev-parse --short HEAD
node dev/scripts/playtest/serverMonitor.js metrics
```

The health endpoint names the build the process is running, in one request that costs no guest
and no page load. If it does not match the local HEAD, the fix under test is **not on the
server** — say so and stop rather than reporting a fix as verified or as failed. (The same
commit reaches the client as `window.thingspool_env.gitCommit`, which a `start` action reports;
a page whose commit has fallen behind the server's reloads itself, so a run started across a
deployment can lose a session mid-plan.)

`metrics` is worth reading for `uptimeMs` as well as health: a staging process that came up
minutes ago is the deployment under test, while one that has been up for days means the deploy
never landed.

## Step 2 — Baseline

```
node dev/scripts/playtest/serverMonitor.js baseline --app staging
```

Records per-file log byte offsets plus pm2 restart counts and memory. Every later `diff` reports
only what was appended after this point. Re-baseline between phases when you want to attribute
errors to one specific phase.

## Step 3 — Seed the states worth testing

```
# Rows the migration path has to handle. Single-use — see below.
node dev/scripts/playtest/stagingAdmin.js seed-users  --version 0 --count 3 --run <runID>
node dev/scripts/playtest/stagingAdmin.js seed-rooms  --version 0 --count 4 --run <runID> --owner <userID> --with-content

# A population of room owners, for room-list pagination and search.
# Users and rooms carry separate schema versions; --version is read as "no newer than this",
# so a number at or above both collections' current version seeds a current population.
node dev/scripts/playtest/stagingAdmin.js seed-population --version 99 --count 14 --run <runID> --with-content --persist

# AI agents with keys (printed once, in the output), for a crowd the per-address registration caps
# would never let one machine register.
node dev/scripts/playtest/stagingAdmin.js seed-agents --count 50 --run <runID>

# What binary version each room's content blob is actually stored at.
node dev/scripts/playtest/stagingAdmin.js inspect-content

# An account of a kind a browser session on staging cannot become on its own. The id comes from a
# plan's `whoami`; the plan must carry a `sessionFile` so the account outlives the browser.
node dev/scripts/playtest/stagingAdmin.js set-user-type --user <userID> --type admin --run <runID>
```

Every command takes `--target staging` (the default) or `--target local`, and prints the target
it addressed. There is no live target — see Safety.

Four things to get right:

- **`--with-content` matters.** A seeded room with no content blob is listed but cannot be
  entered: the server logs a load failure and falls back to a hub. That fallback is correct
  behaviour, but the room is decorative, and the recurring error pollutes later baselines.
- **Seeded content comes from `RoomGenerationUtil`, and that is the point.** Each room is
  generated by the same code path that runs when a user creates a room, so a seeded room is
  exactly the empty room a new owner is handed. It also means the row carries the parameters
  generation actually decided rather than a default the seeder picked; a room whose row names
  one texture pack while its voxels index another pack's atlas is a room the game could never
  have produced, and testing against it is testing against an unreachable state.
- **Seeding several stale rooms that share one owner is the interesting case.** Each room's
  v0→v1 migration looks the owner up, so N stale rooms fire N concurrent reads of one user
  document — the contention that a single-document test never reproduces.
- **A seed below the current version carries a copy of its own key as a field**, because dropping
  that copy is what one of the migration steps on both collections exists to do. Whether the row came back
  current is only half the assertion; `verify-migration` also reports whether that copy survived
  in storage, which is what a write-back storing the row as the reader had it would leave behind.

### The VoxelGrid decoder chain cannot be seeded from a current room — read the rest, do not manufacture it

`downgrade-content` rewrites byte 0 of a room's content blob and nothing else (the blob is stored
gzipped, so the script unpacks it first and stores the rewritten one plain, as old rooms are; the
server reads either). That is a legitimate
way to manufacture an old room only between versions whose bodies mean the same thing byte for byte.
The current version's means something no earlier one's does: it holds four voxels for each cell an
older version stored, so its body is several times as long and laid out to another count. A blob
whose header was flipped across such a boundary describes itself one way and is written another. The
server does not read that as an old room; it reads it as a corrupt one, and anything it then logs is
a fact about that blob rather than about the migration path.

The tool refuses that case rather than writing it: a downgrade across decoders exits with an error
naming both, and only a downgrade within one is carried out. The ones it still allows are between old
versions that shared a layout (5 to 4, 3 to 2, 1 to 0), so they need a room that is still stored at an
old version to begin with, and are a thin test of the conversion between the two: a version-5 room
stamped as 4 never had the bit set that the conversion drops.

What tests it in earnest costs nothing, because staging supplies it for free. **A room that has not been
saved since the format changed is still stored at the old version**, which makes it a genuine
fixture that no seeding could produce. So:

- Run `inspect-content` early — before anything enters a room — and write down every room whose
  `voxelGridVersion` is below the current one. That list only ever shrinks: the first save after a
  room is entered re-encodes it at the current version, and the fixture is spent.
- Entering one of those rooms **is** the migration test. Watch it in the log diff and in the
  client's own screenshot: a room that decodes wrong renders wrong, and the screenshot is the
  clearer evidence of the two.
- Once `inspect-content` reports nothing below the current version, this path has no live coverage
  on staging at all. Say so in the report rather than leaving it unmentioned. It is covered offline
  instead, by `tests/integration/scenarios/voxel-grid-migration.test.ts` against the recorded
  fixtures under `tests/integration/fixtures/`, which are filed one directory per format era, and
  that suite — not this one — is where a regression in it would surface.

### What persists and what does not

| Seed | Reusable? | Why |
|---|---|---|
| `seed-population` at the current version | **Yes** — use `--persist` | Reading it does not change it. A stable population makes pagination deterministic between runs. Check `inspect` reports it as `outdated: 0`; if not, the schema moved and the fixture is now single-use. |
| `seed-users` / `seed-rooms` at an outdated version | **No** | Single-use by nature: the first read migrates the row and writes it back at the current version, after which it is no longer the fixture the test needed. Re-seed every run. |
| Seeded guests (`userType` 2) | **No** | The server's own hourly stale-guest sweep deletes them regardless of intent. |
| `seed-agents` | **No** | Nothing sweeps agents, however long they are away, so `cleanup` removes them. |
| `downgrade-content` | **No** — and only within one decoder | Refused outright across a change of decoder (see above). Where it is allowed, the next room save re-encodes the blob at the current version, so it is single-use. Always `restore-content` afterwards. |
| A room already stored below the current version | **No** | Single-use, and not seeded at all — it is left over from before the format changed. The first save after it is entered spends it. |

## Step 4 — Drive the clients

Write a plan, run it, read the result, write the next plan informed by what happened. Do not try
to drive the browser one click at a time.

```json
{
  "agent": "explorer-1",
  "actions": [
    { "type": "start", "ref": "playtest-<runID>" },
    { "type": "waitForRoom" },
    { "type": "skipTutorial" },
    { "type": "dismissPopups" },
    { "type": "screenshot", "name": "hub" },
    { "type": "enterEditMode" },
    { "type": "screenshot", "name": "edit-mode" },
    { "type": "exitEditMode" },
    { "type": "listRooms", "page": 0 },
    { "type": "searchRooms", "query": "Playtest" },
    { "type": "gotoRoom", "roomID": "<seeded room>" },
    { "type": "waitForRoom" },
    { "type": "dismissPopups" },
    { "type": "screenshot", "name": "seeded-room" },
    { "type": "end" }
  ]
}
```

```
node dev/scripts/playtest/runPlan.js <plan.json> --out <result.json>
```

Non-obvious things that will otherwise waste a run:

- **`skipTutorial` is mandatory before anything multiplayer.** A newly created guest may start in
  the single-player tutorial (others start in a hub, where the action passes at once). Until it
  leaves, `gotoRoom` appears to succeed while the client stays in the tutorial, so every room-list
  and room-entry check silently tests nothing.
- **`dismissPopups` after every arrival.** A new guest's first room, whichever it is, opens the
  house rules, which only their OK closes (`skipTutorial` and `dismissPopups` press it), and the
  user's own room opens a welcome popup the first time. They cover the screen, so a
  screenshot taken behind one photographs the popup instead of the room, and a click aimed at
  the HUD lands on the backdrop. The action reports what it dismissed, so an unexpected popup
  is itself a finding.
- **`end` is mandatory.** Closing without it leaves a ghost player in the room until the stale
  socket sweep notices, which the next run reads as a bug.
- **Give each agent a distinct `userAgent`.** Guest creation is capped per IP *and* User-Agent
  together, so agents sharing a string share one small quota.
- **`ref` on `start` puts this run's guests in their own acquisition cohort**, which is what makes
  Step 5's funnel check readable. It must begin with `playtest-` and be written in `a-z0-9-_`; see
  that step.
- Assertions about data go through the page's own authenticated request context — same session,
  same cookies, no clicking.

### What can be driven, and what cannot

**The HUD** carries stable element ids and is driven for real. `uiClick` and `expectDisabled` are
the ones to reach for: these controls are `div`s carrying `aria-disabled` rather than form elements,
so a greyed-out one is clicked quite happily by anything reading the DOM alone and does nothing —
which is how a refusal comes to be recorded as a success. `click` and `expect` take a raw selector
for UI the harness does not name, and belong in the plan rather than baked in here, since a plan is
written fresh each round and a baked-in selector goes stale silently.

**The 3D scene** is driven too, through `dev/scripts/lib/interact.js`. The page is asked where things
are and whether a click would reach them; the click itself is an ordinary pointer gesture on the
canvas. So the tap arbitration, the raycast and the permission check inside the object's own handler
all run, and a world action that fails here is one that would fail for a player. `clickObject` names
its target by identity, type, or the metadata it carries, and walks to it; `clickSurfaceUntilEnabled`
picks out surfaces until the app actually offers the control being aimed for; `expectSelection` is
what proves a click landed. That reaches the room *write* path, which used to be the largest gap.

**Getting to where the acting happens is not itself acting**, and should not be driven that way. A
plan that opens by walking blindly away from the spawn wall spends a minute arriving somewhere it
cannot name, and somewhere slightly different each run. `dev/scripts/lib/setup.js` stands the player
and points the camera directly, through the `place`, `vantage`, `look` and `standingSpots` plan
actions — exact, immediate, and the same every time. Use them to *reach* the situation; keep every
click, selection and edit a real gesture, because those are what the playtest is evidence about.

Two limits on `place` worth stating in the plan rather than discovering:

- **The tools live inside edit mode.** In play mode nothing can be picked out at all, and
  `addDoorButton` and the block tools do not exist until the mode does, so `clickSurfaceUntilEnabled`
  waiting on one from play mode will try every surface and report that no wall would take a door.
  `ensureEditMode` first. The door's button sits in the Housing column, which every new selection puts
  away: give the action `"menuElementId": "housingMenuButton"` to raise it again each time.
- **`place` moves this client exactly; the server keeps its own copy** and sweeps every reported move
  through collision from *its* last known point. Use it to shorten a journey inside a room, never as
  the thing an assertion about a server-side position rests on.

**Being somebody other than a guest** is reached by promoting an account rather than by playing:
`stagingAdmin.js set-user-type --type admin|member`, with the plan carrying a `sessionFile` so the
account survives between the plan that mints it and the plan that uses it. Restore it and clean up
afterwards. This is what opens the admin door-wiring, and `--type member` is the only way to reach
a check that turns on being *registered* rather than on being an admin — a guest fails those a layer
earlier and proves nothing about them.

Ready-made scenarios covering the above live in `dev/scripts/playtest/plans/`, with their running
order in the README beside them.

Two things still cannot be driven, and belong in the report as such:

- **`listRooms` and `searchRooms` exercise the API and nothing else.** A door carries its own
  destination rather than opening a room-list popup, and no room list survives for people — the
  list left is the admin's destination chooser. A green `listRooms` proves the endpoint, its pagination and the denormalized owner name,
  and nothing a person can reach.
- **`gotoRoom` navigates by URL**, which is not travelling by door. Going through a door *can* now
  be driven (`clickObject` on a door, or the admin's `enterDoorButton`), so use that when the
  journey is what is under test.

Two failures in the world are silent and look like faults when they are not: a control hanging off
the current selection spends the first tap on the room putting itself away, and a surface that is
not currently drawn refuses selection. `interact.js` handles both — a second tap, and trying
candidates in turn — but a report that says "the click did nothing" without saying which of these it
was has not looked at the error it was given.

### Reading the client's side of the run

Four things come back per agent and all four are findings, not decoration:

- `pageErrors` / `consoleErrors` — an uncaught exception during a room load is a client bug the
  server log will never show.
- `failedRequests` — same-origin requests that failed or came back 4xx/5xx. This is how a
  deployment that shipped a bundle asking for an asset it did not carry shows itself; nothing
  else in the run notices, because the page still loads and the missing thing is simply not drawn.
  The loud case is one of the page's several client chunks 404ing, which stops the app booting at
  all — so read this list before concluding from a dead session that the build is broken.
- `screenshot.bytes` — a rendered 3D scene is a photograph and cannot compress small. A few KB
  means a blank or single-colour frame.
- The screenshots themselves. **Read them.** They are the only check on whether the thing that
  rendered was the right thing, and rendering is where most recent regressions live.

**There is no GPU here.** The browser falls back to a software rasterizer, and the game runs at a
couple of frames per second in it — the debugger's FPS reading is a fact about this machine, not
about the build, and shrinking the viewport barely moves it, so it is not a fill-rate story
either. The pages report that frame rate to the server themselves, marked as driven by a script, and
`serverMonitor.js frames` sets them aside (see Step 5). Two consequences. Never report that frame rate
as a performance finding. And treat
anything whose appearance depends on *how long* something took — a push that should resolve in
half a second, a transition, an animation caught mid-way — as unmeasurable here: at this frame
rate a moment stretches into tens of seconds, and a screenshot of it is not evidence of a bug.
Set `"viewport"` on the plan to test a phone-shaped screen, which is what it is genuinely for.

### Rate limits shape the whole run

Staging runs in production mode. **20 requests per minute per IP** for both pages and API, and
every agent on this machine shares one IP. Guest creation is capped at **10 per IP per hour** and
**3 per IP+User-Agent per hour**.

So: 2–3 browser sessions, not a swarm. Reuse sessions instead of creating guests. An AI agent's
`register` spends these same guest caps (logged `Guest creation blocked`), so more than a few come from
`seed-agents`. `runPlan.js` paces its
own API calls and reports `rateLimitHits` separately — a non-zero count is self-inflicted, not a
server fault, and must be reported that way.

### AI agents, and a crowd of them

An agent's checks go through Nginx, as any agent's requests do: the MCP endpoint at
`https://staging.thingspool.net/mcp`, with a key from `register` or `seed-agents`. No dev script
speaks MCP: drive agents with the manual's curl commands, or a scratch script on
`@modelcontextprotocol/client` (a dev dependency). Past `AGENT_MAX_PRESENT` a new agent is turned away
by design; that is not a fault. Nginx allows an
address about five requests a second, and the endpoint 300 a minute, so one machine is a few
agents at most. A crowd is driven through an SSH tunnel to the app's own port instead
(`ssh -F dev/private/ssh_config -N -L 13001:127.0.0.1:3001 vps`), each seeded agent sending an
`X-Forwarded-For` of its own, which the app takes from whatever proxies it (`trust proxy` is one hop):
Nginx appends the real address, and the tunnel passes the agent's own. Ramp it, and stop before the
limits that take the server down rather than slow it:

- PM2 restarts the process past `max_memory_restart` (`ecosystem.config.js`). `pm2 jlist` gives
  its memory, and the heap's under `axm_monitor`.
- `DB query rate WARNING` and `CRITICAL — write query rejected` in the error log mean the
  database's query rate is spent: writes are being refused for everyone, people included.
- A crowd that reaches the hubs' population threshold makes the server open a new hub, which
  stays.

A crowd landing in a hub also meets any helper an admin stood there, whose replies are paid for; the staging budget is
small, so a load test keeps its agents quiet near it. Helpers show in the logs three ways: `Helper usage` (hourly, info, in
a `diff`'s `activity`), `Helper reply failed` (an error, in `needsAttention`), and, at boot, `[bootstrap] Optional secret
"ANTHROPIC_API_KEY" not loaded` when they can only greet.

An agent's camera (the link `camera` gives) is opened as a browser tool would: a fresh Playwright context with no
cookies, waiting until "Loading..." is gone, then a screenshot. It is a page for nobody, so it never counts against the
guest caps; each open page is a socket the server feeds for as long as its agent is present.

## Step 5 — Correlate

```
node dev/scripts/playtest/serverMonitor.js diff --app staging
node dev/scripts/playtest/serverMonitor.js frames --app staging
node dev/scripts/playtest/stagingAdmin.js verify-migration
node dev/scripts/playtest/stagingAdmin.js verify-funnel --run <runID>
```

`diff` separates the two streams deliberately: `needsAttention` comes from stderr (what LogUtil
logged as a warning or error), while `activity` comes from stdout (every DB query, every room
save) and is context, not findings. `restartsDuringWindow` is the loudest possible signal — a
process that restarted mid-run either crashed or hit its memory ceiling.

`frames` reads the reports of pages whose frame rate stayed too low, which a page sends only past a
grace after its room appears, never while one loads (see
[docs/graphics/frame_rate.md](../../../robot-rooms/docs/graphics/frame_rate.md#low-frame-rate-reports)).
A run whose sessions stayed in a room longer than that grace and a window has its own pages in
`setAside.automated`, which shows the report's whole way, page to log, working; none there, from a
build that has the report, means it broke. What is not set aside came from real visitors to staging,
mostly the maker's own devices: read it as the `vps-maintenance` skill's Step 4 says, and report it
apart from the run's findings.

`verify-migration` is the assertion that seeding exists to make: a seeded row should have
advanced to the current version **in storage**, not merely in the reply the client received. A
row still at its seeded version after the server has read it means the write-back silently
failed — the data is correct for the caller and permanently wrong on disk, so every subsequent
read re-migrates it forever.

`verify-funnel` covers the one path nothing offline can. The server records where each visitor came
from and how far they got, and the source is read off a real request — so a browser, the server and
the database it writes through are all needed at once, which is only true here. It reports which
milestones the run's cohort reached and which it did not, and deliberately does not pass or fail:
which ones *should* be there depends on what the plan did, and a plan that never left the tutorial
is not a broken funnel. Read it against the actions that ran — a plan with `start`, `skipTutorial`
and `gotoRoom` should show arrived, tutorialDone and enteredRoom.

An empty cohort when the plan ran fine is worth chasing rather than shrugging at, and there are only
three causes: the tag was not written in `a-z0-9-_` and the server rebuilt it into something else,
the session was reused from an earlier run so first-touch attribution kept the original source, or
the deployed build predates the analytics and is not recording at all. `curl -s
https://staging.thingspool.net/health` settles the third.

## Step 6 — Clean up, then report

```
node dev/scripts/playtest/stagingAdmin.js restore-content
node dev/scripts/playtest/stagingAdmin.js cleanup --run <runID>       # keeps --persist seeds
node dev/scripts/playtest/stagingAdmin.js cleanup --all               # removes them too
```

Report in this order, and keep the categories apart — collapsing them is the main way this kind
of report misleads:

1. **New** — in the diff, absent from the Step 1 backlog. The actual findings.
2. **Pre-existing** — in the backlog too. Note the rate; a jump in rate is itself a finding.
3. **Self-inflicted** — rate limiting, guest-cap refusals, errors caused by seeded state that is
   deliberately invalid. Name them so they are not mistaken for defects.
4. **Verified** — what demonstrably worked, with the evidence (migration versions advanced,
   pagination totals, zero fallbacks, screenshots).

State plainly what was *not* covered — at minimum the 3D-aimed interactions and the room write
path they gate (see above), and anything the run had to skip.

## Safety

**Direct database writes are confined to staging and the local emulator. There is no live write
path, and none is to be added.** Live and staging share one Firebase project and one storage
bucket, separated only by a collection-name prefix, so which database is being addressed comes
down to a string comparison — and that is guarded in three places:

1. **`dev/scripts/playtest/lib/dbGuard.js`** is the only place a playtest script obtains a
   Firestore or Storage handle. It resolves `--target staging|local` (`live`, `prod` and
   `production` are refused by name, and no third target exists), and returns handles that check
   every collection name and every storage path against that target's prefix before it reaches
   the SDK. `local` demands the emulator environment variables, because an unprefixed namespace
   with no emulator is not local — it is live.
   **A playtest script must never construct its own `admin.firestore()`.**
2. **`.claude/settings.json`** denies the gcloud and firebase CLI subcommands that could reach
   live data without going through Node at all. These are denials for the assistant only; the
   developer runs them in a terminal as before.
3. **`serverMonitor.js --app live` is read-only** — it tails PM2's logs over SSH and does not
   write. It exists because comparing live's backlog against staging's is useful.

Beyond the target boundary:

- `cleanup` deletes only documents carrying the marker field the seeder stamps on its own seeds.
  It cannot delete organic data. Acquisition cohort documents are the exception to *how* rather
  than to whether: the server writes them, so they carry no marker, and `cleanup` selects them by
  the reserved `playtest-` prefix on their traffic source instead. That is the whole reason the
  prefix is mandatory — a run tagged without it leaves counts behind that cannot be told from real
  visitors and so are never removed. Two more are selected the same way: agents a run registered
  through the endpoint with its playtest ref (their source is `agent-playtest-…`), and the rooms
  still owned by a user that `cleanup` deletes, by their owner.
- `downgrade-content` copies the original blob aside before touching it, and never overwrites an
  existing backup; `restore-content` puts it back and is also run by `cleanup`.
- Every command reports the target it addressed, so which namespace was touched is never
  something the reader of a playtest report has to infer. Quote it in the report.
- **A hub is editable by anybody standing in it**, guests included, so an edit made during a
  playtest is a lasting change to a room every staging visitor arrives in. That is acceptable on
  staging and nowhere else, and it is a change to report rather than one to make in passing — a
  restricted zone above all, since a zone left behind goes on refusing every later run's edits in
  that stretch of the room, and refuses them by greying the tools out rather than by erroring.
- Staging's writes draw on the same Firebase quota as production traffic. Prefer `--persist`
  over reseeding a large population each run.
