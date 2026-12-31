# Local Development

Every command here runs in this project's folder, `robot-rooms/`, and the paths these pages give are relative to it, but for the static site's `public/`, the license files, `.github/` and `.claude/`, which are at the repository's root. So is the site's own generator, with its templates (the repository's `ssg/`), which is no part of this project: the root `CLAUDE.md` gives its commands.

## Prerequisites
1. Node.js at the version in `.nvmrc`, and `npm ci`.
2. `npm install -g firebase-tools pm2`. Both are global CLIs, so **switching Node.js versions strands them and breaks `npm run dev`**. Reinstall them after a switch (see [maintenance.md](vps/maintenance.md#global-clis-do-not-survive-a-nodejs-switch)). The emulators need no `firebase login`.
3. Java 21 or later on `PATH` (the Firestore and Storage emulators run on the JVM).
4. `npx playwright install chromium`. SSG draws the compositions' thumbnails in it, in a fresh clone and whenever a composition changes, and the server doesn't start without it then.
5. LAME on `PATH` (`brew install lame`), but only to rebuild the audio bundle once a clip changes; SSG fails without it then (see [audio.md](../audio/audio.md)).
6. For AI replies, access to the maker's Google project: `gcloud auth application-default login`. `devRunner.js` and the reply samplers read secrets from Secret Manager with these credentials (`dev/scripts/lib/secrets.js`; see [firebase.md](firebase.md)). The samplers need them, or `ANTHROPIC_API_KEY` in the environment; a dev server goes on [without them](#without-the-makers-secrets).

### Without the maker's secrets
Where Secret Manager can't be read, whatever the reason, `devRunner.js` says why, puts fixed stand-ins in place of the missing secrets and runs as with `SKIP_AI_REPLIES=true`. Nothing else is lost: dev mode fakes every sign-in provider, and the database is emulated. Only `devRunner.js` in dev mode has the stand-ins; staging and live start from `bootstrap.js`, which stops without its secrets.

Nothing is looked up where the environment holds all four secrets already, so AI replies on a key of one's own take `ANTHROPIC_API_KEY` there, with any value for each of the others (`JWT_SECRET_KEY`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`).

## Running
| Command | Purpose |
|---|---|
| `npm run dev` | full stack (SSG, client, server, emulators) |
| `npm run devnossg` | full stack without SSG |
| `npm run devplain` | full stack, its hub a plain empty room in place of the [test room](#test-room); `SKIP_TEST_ENV=true` before any other of these does the same |
| `npm run devclient` / `devserver` / `devcss` | one part only |
| `npm run imageMapEditor` | edit the picture map (what canvases and props show) from samples of photos in its source library (`dev/assets/picture_sources/`, added in its Sources tab by file or address, where one can also be preprocessed into another: a cut-out there uses the model `npm run imagePrep` fetches, and asks before fetching it), at `http://127.0.0.1:3200` (stopping it deletes the sources no entry is sampled from); `-- --workspace <dir>` edits a scratch copy with its own library, `-- --render-samples` / `--render-game-images` / `--contact-sheet` run without the page, as do `--add-sources <url or file> ... [--author <name>] [--url <page> --license <license>]` / `--survey [<source>[:x,y,w,h] ...]` / `--save-samples <plan.json>` (batch sampling, saved disabled; a file is one's own picture by `--author`, or made from the photo at `--url`), and `--mark-new [<path> ...]` (those entries, or the ones a `--save-samples` in the same run saved, become their subfolder's new images, and no other there) / `--set-status <enabled\|staging\|disabled> [<path> ...]` (see the `image-map-sampling` skill and [image_map.md](../graphics/image_map.md)) |
| `npm run imagePrep` | prepare pictures for flat use, writing only under `temp/image_prep/`: `-- --survey <file>[:x,y,w,h] ...` draws them with a grid, `-- --shades <file>[:x,y,w,h] ...` reads their brightness out cell by cell, and `-- --run <plan.json>` carries out a plan (a thing cut out of its background by Segment Anything 2, run on ONNX Runtime, both fetched there on first use, about 1 GB; a picture enlarged with Real-ESRGAN, fetched likewise, macOS only; a face seen at an angle squared up; something round made round; a part painted over with surface from elsewhere in the picture; one part kept; each result fitted within 512 px) and draws a contact sheet (see the `image-upscale-remap` skill) |
| `npm run compositionEditor` | edit `pre_encoding_source.json` with live thumbnails, at `http://127.0.0.1:3100` (see [instanced_mesh_composition.md](../graphics/instanced_mesh_composition.md#indexed-compositions)) |
| `npm run particleEffectEditor` | edit `particleEffects.json` (the particle effects) with a live preview, at `http://127.0.0.1:3300`; `-- --source <path>` edits a copy instead (see [particles.md](../graphics/particles.md)) |

Open `http://127.0.0.1:3000`. Stop with `Ctrl+C`, then run `npm stop`.

SSG here builds the game's static content alone (its error pages and the assets it loads). The dev server also stands in for the static site, serving `public/` as it is, so a page of the site shows a changed source only once the site is built again (`npm run build` in the repository's `ssg/`).

AI agents connect at `http://127.0.0.1:3000/mcp`. Helpers and pets answer through Claude as on the VPS where `devRunner.js` can load `ANTHROPIC_API_KEY` with the other secrets; their replies spend the helpers' real API credit, though the daily cap counts only what this server's emulated database has seen (see [firebase.md](firebase.md#runtime-secrets)). For a run that shouldn't spend, `SKIP_AI_REPLIES=true npm run dev` leaves the key out (helpers only greet, and pets answer in a fixed word or two), and `ANTHROPIC_BASE_URL` points replies at a stand-in instead. `node dev/scripts/helper/sampleHelperReplies.js` hears each personality without a server, and `node dev/scripts/helper/samplePetReplies.js` a few pets, each loading the key the same way unless it is in the environment. The samplers spend outside the helpers' daily cap but within one of their own, shared by every sampler on the machine through a ledger per UTC day in `~/.robot-rooms/helperSampling`, which worktrees share too (`dev/scripts/helper/lib/samplingBudget.js`); once it is spent they ask for no more, and `HELPER_SAMPLING_BUDGET_DOLLARS=<dollars>` sets another for one run.

### If the emulator ports stay open
`Ctrl+C` signals the whole process group. `npm stop` alone does not: it frees port 3000, but the emulators keep 8080, 9199, 4400, 4500, 9150 and 4000. To end a detached run the way `Ctrl+C` would:
```
lsof -nP -iTCP -sTCP:LISTEN | grep -E ':(3000|4000|4400|4500|8080|9150|9199)\b'
ps -o pgid= -p <pid of the concurrently process>
kill -INT -<that process group id>
```
Use SIGINT or SIGTERM, never SIGKILL, which orphans the Java emulators. E2E runs clear these ports themselves (`dev/scripts/e2eDevServer.js`).

## Dev users
`npm run dev` seeds users into the emulator. Log in as one with `?devuser=N`, which sets the auth cookie. Dev mode only.

| N | Username | Type |
|---|---|---|
| 1–3 | DevMember1–3 | Member |
| 4 | DevAdmin | Admin |

## Sandbox seats
`?sandboxuser=<name>` opens the sandbox — an empty single-player room — as a guest, and `?sandboxadmin=<name>` as an admin. Either player is the sandbox's superuser, so it is the quick way to reach the door and label tools without a hub. Each name is its own reusable account, and these too are dev mode only. See [sandbox.md](../testing/playtest/sandbox.md).

## Test room
A room with a bit of everything in it, for trying features among the rest of the game. Dev mode only: it is the hub a dev server starts with, so whoever arrives lands in it (`TestEnvUtil`).
- **Made as the server starts**, at random from a seed its log tells (see [room_generation.md](../geometry/room_generation.md#procedural-rooms)), with something of every type of object, every room setting but the two lights drawn, within moderate bounds, windows in its outer walls, holes in its ceiling that rain or snow falls in by, and a fan on the upper storey that blows whoever steps on it up through one of them. One stored hub: each fresh `npm run dev` makes another, and a restart of the server alone keeps it, with what was built in it.
- **An extra room** beside it, for trying what goes on between rooms: an empty hub, last in the join order, through the test room's door marked "Extra Room". Its own door leads back out of that one.
- **Plain rooms instead**: `npm run devplain`, or `SKIP_TEST_ENV=true` before another command. The hub is then the empty room every hub starts as. E2E runs start their stack this way.
- **Pets** of every kind of owner are there for whoever comes in (`PetCheatUtil`): the room's own, their own (a guest has none) and the fake players'.
- **Fake players** are put down about both rooms once someone comes in, half of them in each (`FakePlayerUtil`), their pets beside them: members nobody plays, who now and then walk about, chat, build or change how they look, at random, and never walk up to a real person. Each moves to the other room every few minutes, at a time of its own. They leave a while after the last person is out of every multiplayer room, and a restart of the server ends them until someone next comes in.

To build the room anew without a restart, send `:debug` as a chat line in a multiplayer room, then type in the panel's command field:
```
test env           # builds the room from a seed it draws and tells, and takes you into it
test env <seed>    # builds that room again
despawn pets       # takes your own pets away, until you next come in
```
On a server started for plain rooms, `test env` makes both rooms all the same, last among the hubs.

## Cookie reset across restarts
The emulator DB is empty on every fresh start, but browser cookies persist. The server stamps each browser with a boot id (`thingspool_dev_boot_id` cookie) that matches a marker document in the emulated DB. After a full restart the marker is gone, so stale browsers have their auth cookies cleared. A hot reload keeps the marker, so sessions survive. Dev only.

## Committing
Run `npm run beforeCommit` (so production bundles and the game's static content are committed: SSG first, from a server built for it, then the bundles, which hold the tables it writes), then commit and push. The pre-commit hook checks the bundles, type-checks the tests and runs the integration tests; it also checks the site's pages and runs its generator's tests, so `npm run build` in the repository's `ssg/` comes first when a source, a template or that generator changed.
