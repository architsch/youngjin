# Staging Playtest Workflow

An AI-driven playtest against the deployed staging server, driven by the `staging-playtest` skill. It covers what E2E cannot: stored states that ordinary play never produces (outdated row versions, old content blobs, a large population of owned rooms) and what the server logs while real browser sessions play, and AI agents over the MCP endpoint, a crowd of them included. For a quick local run in a room built on request, see [sandbox.md](sandbox.md).

| Script | Purpose |
|---|---|
| `dev/scripts/playtest/serverMonitor.js` | log backlog survey, baseline/diff, process metrics, what pages report |
| `dev/scripts/playtest/stagingAdmin.js` | seed and clean Firestore/Storage state, verify migrations and funnel |
| `dev/scripts/playtest/runPlan.js` | drive one browser session through a JSON action plan |

All output is JSON. Internal modules: `lib/dbGuard.js` (the only source of DB handles) and `generateRoomContent.js` (bundles the real generator with esbuild, from source).

## serverMonitor.js
```
node dev/scripts/playtest/serverMonitor.js history  --app staging [--top 20]
node dev/scripts/playtest/serverMonitor.js baseline --app staging
node dev/scripts/playtest/serverMonitor.js diff     --app staging
node dev/scripts/playtest/serverMonitor.js arrivals --app staging
node dev/scripts/playtest/serverMonitor.js tutorial --app live [--since YYYY-MM-DD]
node dev/scripts/playtest/serverMonitor.js newcomers --app live [--since YYYY-MM-DD]
node dev/scripts/playtest/serverMonitor.js drops    --app staging
node dev/scripts/playtest/serverMonitor.js frames   --app staging
node dev/scripts/playtest/serverMonitor.js metrics
```
It reads PM2 logs over SSH. `history` surveys the existing backlog. `baseline` records log offsets, restarts and memory, and `diff` reports only what came after.
- Benign noise (scanners hitting rate limits) is separated out, not hidden.
- `needsAttention` comes from stderr (warnings and errors). `activity` comes from stdout and is context only.
- `restartsDuringWindow` > 0 means a crash or the memory ceiling was hit.
- `arrivals` sums up how long people waited to get into a room, by build and device: until the page connected (`pageMs`), until the server placed their player (`joinMs`), and from there until its first step (`stepMs`), while the others see it stand behind the door. `leftMs` is for those who left before that step. Read the medians: a tab left in the background waits for as long as it is (see `ArrivalLogUtil`).
- `tutorial` sums up how far people got in the tutorial, by device: how many finished it, skipped the rest or left the game, and, for each step anybody stopped at, how many had come to it (`came`), how many left or skipped there, how many of those never gave the page any input (`untouched`), and how long they had been at it. Pages a script seems to run are left out (`setAside`). Step 0 is a room still loading, so a skip there is one that failed to load. Each person counts once, at the furthest step they came to. Read a changed tutorial apart from the one before it, with `--since` the day its build went live (UTC). Staging's lines are mostly the browser tests' (see `ArrivalLogUtil`).
- `newcomers` compares where newcomers start, in the tutorial or in a hub (see [ftue.md](../../networking/ftue.md#where-newcomers-start)): for each start, how many people, how many never gave any input, were still giving it 3 and 5 minutes after arriving (`stayed`), got to a multiplayer room, and did each thing the game teaches; then by how many points the hub's `stayed` is higher, with the range the truth likely lies in (`hubOverTutorial`). A range with 0 in it tells no difference. Read it once `enoughPeople` is true: looking every day and stopping at the first good one finds differences that aren't there. `--since` is the day the test went live (UTC). Live keeps about five weeks of logs.
- `drops` sums up the connections pages lost and came back from, by build and device: how many came back, how many took their player up again (`resumed`), how many were in a single-player mode, which a page goes on with by itself (`singlePlayer`), the reasons the page and the server gave, the WebSocket close codes, how many dropped hidden or offline, and how long they were down (see `DropLogUtil`).
- `frames` sums up the reports of pages whose frame rate stayed too low (see `FrameRateLogUtil`), by build and device: how many from how many users, the frame rates, the page's own work in a frame (`busyMs`: near a whole frame, the page holds frames back; far under it, the GPU or the browser does), the resolution drawn at, and how many were unplugged, editing or single-player, with their browsers, GPUs and rooms; then by room and by day (KST), and the latest in full. Pages a script drives (`automated`, a playtest's) and browsers drawing without a GPU (`softwareRenderer`, SwiftShader and the like) are set aside: they say nothing of the game.

## stagingAdmin.js
```
node dev/scripts/playtest/stagingAdmin.js inspect
node dev/scripts/playtest/stagingAdmin.js seed-users      --version 0 --count 3 --run <runID>
node dev/scripts/playtest/stagingAdmin.js seed-rooms      --version 0 --count 4 --run <runID> [--owner <userID>] [--with-content]
node dev/scripts/playtest/stagingAdmin.js seed-population --version 99 --count 14 --run <runID> [--with-content] [--persist]
node dev/scripts/playtest/stagingAdmin.js seed-agents     --count 50 --run <runID>
node dev/scripts/playtest/stagingAdmin.js set-user-type     --user <userID> --type admin|member|guest [--run <runID>]
node dev/scripts/playtest/stagingAdmin.js restore-user-type --user <userID>
node dev/scripts/playtest/stagingAdmin.js inspect-user      --user <userID>
node dev/scripts/playtest/stagingAdmin.js set-inventory     --user <userID> --dollars 25 [--items shape_head_3,shape_hat_5] [--run <runID>]
node dev/scripts/playtest/stagingAdmin.js set-reward-clock  --user <userID> --hours-ago 21 [--run <runID>]
node dev/scripts/playtest/stagingAdmin.js downgrade-user    --user <userID> [--look <composition>] [--run <runID>]
node dev/scripts/playtest/stagingAdmin.js verify-migration
node dev/scripts/playtest/stagingAdmin.js verify-funnel     [--run <runID>]
node dev/scripts/playtest/stagingAdmin.js inspect-content
node dev/scripts/playtest/stagingAdmin.js downgrade-content --room <roomID> [--to 0]
node dev/scripts/playtest/stagingAdmin.js restore-content   [--room <roomID>]
node dev/scripts/playtest/stagingAdmin.js list
node dev/scripts/playtest/stagingAdmin.js cleanup [--run <runID>] [--all]
```
- `--target staging` (default, gcloud ADC) or `--target local` (emulator). There is no live target.
- `seed-agents` writes agent rows with keys, printed once, for a crowd the per-IP registration caps would never let one machine register.
- `--version` means "no newer than this" and is clamped per collection.
- **Row versions** (`DBVersionMigration`) and **content blob versions** (the leading byte of the blob once unpacked, `VoxelGridVersionMigration`/`ObjectGroupVersionMigration`) are separate. Blobs are stored gzipped; the scripts unpack them, and store the ones they rewrite or seed plain, which the server reads as well. `downgrade-content` refuses to cross a decoder boundary, because that would produce a corrupt blob rather than an old one. Cross-decoder migration is tested offline in `voxel-grid-migration.test.ts`.
- `seed-population` creates Members paired with their rooms. It is the only way to get owned rooms on staging, because production mode disables the dev user switch. **Pass `--with-content`**: a room without a blob cannot be entered and leaves an error in every later baseline.
- Seeded content comes from the real `RoomGenerationUtil`, and the row gets the texture pack that generation chose.
- `set-user-type` promotes a guest minted through the real page (the server re-reads the user type on every request). It refuses rows that have an email and marks the row for `cleanup`. Use a plan's `sessionFile` to keep the session across the change.
- `set-inventory`, `set-reward-clock` and `downgrade-user` set up what only a write can: dollars to spend, a daily reward that is due, and a row from before users held anything (v6, with a saved look, for the migration that keeps the shapes it wears). Each refuses a row with an email and marks it for `cleanup`. The server caches a user's row for 30 s after reading it, so keep the user disconnected that long before their next page load.

## runPlan.js
```
node dev/scripts/playtest/runPlan.js <plan.json> [--out <result.json>]
```
A real browser and socket. Data assertions use the page's authenticated request context.

| Group | Actions |
|---|---|
| Session | `start`, `reload`, `waitForRoom`, `skipTutorial`, `dismissPopups`, `gotoRoom`, `whoami`, `wait`, `screenshot`, `end` |
| Data | `listRooms`, `searchRooms`, `hubEntries`, `myRoomEntry` |
| Placement | `place`, `vantage`, `look`, `pose`, `standingSpots` |
| World | `objects`, `clickObject`, `clickSurface`, `clickSurfaceUntilEnabled`, `orbit`, `zoom`, `walk`, `expectSelection` |
| UI | `enterEditMode`, `ensureEditMode`, `exitEditMode`, `uiClick`, `expectDisabled`, `click`, `confirm`, `fill`, `expect`, `say` |

- `start` accepts `ref` (an analytics cohort tag) and `devUser` (local dev mode only).
- `sessionFile` persists cookies between plans. It is written even when actions fail.
- `say` sends chat through the real HUD input and needs non-empty text.
- **The [house rules](../../networking/ftue.md#house-rules) cover a new guest's screen** until OK is pressed. `skipTutorial` and `dismissPopups` press it; Escape doesn't close them.
- **Always `skipTutorial` before anything multiplayer.** A new guest may start in the tutorial, where room navigation silently does nothing. In a hub it passes at once.
- **A new guest's first edit mode in a multiplayer room is the [editing lesson](../../networking/ftue.md#the-editing-lesson)**, which locks the selection and the mode. `enterEditMode` and `ensureEditMode` count it as done first (`Interact.skipEditLesson`); `"lesson": true` on `enterEditMode` keeps it, as clicking the switch by its id does.
- **Always `end`.** Otherwise the player lingers until the stale-socket sweep, which the next run reads as a bug.
- Ready-made plans are in `dev/scripts/playtest/plans/`. Artifacts go to `temp/playtest/artifacts/`.

### Automation bridges
Both are installed only on non-public deployments. **Arrange with one, act with the other.**
- `AutomationBridgeUtil` (`window.__thingspool_automation`) is **read-only**: room contents, screen positions, raycasts, selection, camera. `dev/scripts/lib/interact.js` uses it to aim real pointer gestures, so clicks run the player's code path.
- `AutomationSetupUtil` (`window.__thingspool_setup`) **only arranges**: player placement and orientation, and orbit camera angles (`dev/scripts/lib/setup.js`). A placement reaches the server, and the others in the room, as any move of the player's does: with the page's next report. Its build group (walls, textures, objects, zones, a free camera) works only in the sandbox single-player room, which is local and dev-only — see [sandbox.md](sandbox.md).

### Driving the 3D world
- The orbit camera and editing tools exist only in edit mode, which is entered through the top-bar toggle.
- In edit mode a movement key steps the selection instead of walking the player (see [game_mode.md](../../gameplay/game_mode.md#selection)), so a `walk` there moves the selection once per key.
- `clickObject` matches by id, type or metadata (e.g. `{"objectType": "Door", "metadata": {"Label": "Attic"}}`) and walks into reach first. It aims at the object's middle, or, where a click goes through that (a prop whose image is see-through there), at the nearest point one reaches it. `expectSelection` confirms that the click landed.
- Silent failures (out of reach, occluded, covered by the HUD) are reported explicitly. Expected quirk: culled surfaces refuse selection, so candidates are tried in turn.
- `clickSurfaceUntilEnabled` selects surfaces until a named control becomes enabled, widening the view and moving between rounds. Its report separates "nowhere valid" from "the tool is broken". A control in an add menu's column (with `ADD_BUTTONS_IN_SUBMENUS` on) needs `menuElementId`, the menu button raised again after each selection.
- HUD controls are `div`s with `aria-disabled`, so use `uiClick` and `expectDisabled` rather than raw DOM clicks.
- An object's sub-panel has a close button (`<panel id>Close`) only with `SUB_PANELS_BENEATH_SELECTION_TOOLS` off (a face's chooser has one either way), and the server under test may run either way: click it with `"optional": true`, which passes over a control that isn't there.
- Answer a confirm popup with `confirm`, not a `click` on Yes: Yes takes no click for the popup's first moment and shows no sign of it.

## Acquisition-analytics check
The only end-to-end test of [analytics](../../devOps/analytics.md). Tag the start action as `{ "type": "start", "ref": "playtest-<runID>" }`, then run `stagingAdmin.js verify-funnel --run <runID>`.
- **The `playtest-` prefix is required**, because `cleanup` deletes cohort documents by that prefix.
- Use only `a-z0-9-_` characters, or the tag is rewritten.
- A ref counts only on the visit that creates the account, so reused sessions keep their original source.
- An agent a run registers passes `ref: "playtest-<runID>"`, so its source is `agent-playtest-<runID>`, by which `cleanup` finds it, its home room and its cohort.
- `verify-funnel` reports the milestones reached without passing or failing. Compare them with what the plan did. The milestone list comes from `funnelReport.js`.

## What persists between runs
| Seed | Reusable | Why |
|---|---|---|
| `seed-population` at current version with `--persist` | yes | reading does not change it |
| outdated `seed-users` / `seed-rooms` | no | the first read migrates them |
| seeded guests | no | the stale-guest sweep deletes them |
| `seed-agents` | no | nothing sweeps agents, so `cleanup` removes them |
| `downgrade-content` | no | the next save re-encodes it, so always restore |

`cleanup` keeps `--persist` seeds, and `cleanup --all` removes them too.

## Rate limits
Staging enforces production limits: a per-IP request rate, and per-IP and per-IP+UA guest caps. Run at most two or three browser sessions, reuse them, and give each its own User-Agent. AI agents' calls have a per-IP limit of their own under Nginx's, and their registrations spend the guest caps, so a crowd of them is seeded (`seed-agents`) and driven through an SSH tunnel to the app's port (see the skill); past `AGENT_MAX_PRESENT` one more is turned away by design. A helper an admin stood in a hub answers what is said near it from staging's small daily budget. `runPlan.js` paces its API calls and reports rate-limit hits separately. Those hits are self-inflicted, not server faults.

## Safety
- **No live write path exists, and none may be added.** Live and staging share a project and are separated only by a prefix.
- `lib/dbGuard.js` accepts only `staging` and `local` (it refuses `live`, `prod` and `production` by name). It returns a facade that checks every collection and storage path against the target prefix. `local` requires `FIRESTORE_EMULATOR_HOST` (an unprefixed namespace without an emulator would be live), and `staging` refuses to run when that variable is set.
- `.claude/settings.json` denies the assistant the gcloud and firebase CLI data commands.
- `serverMonitor.js --app live` is read-only. `dbGuard.js` also offers a read-only live facade limited to the `acquisition` collection.
- `cleanup` deletes only marker-stamped seeds, agents registered with a playtest ref (source `agent-playtest-…`), the rooms of the users it deletes (with their content blobs), and acquisition cohorts prefixed `playtest-` or `agent-playtest-`. `downgrade-content` backs up the original blob and never overwrites an existing backup.
- Every command prints its target. Staging writes consume the shared Firebase quota.
