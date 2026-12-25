# Integration Test Framework

Integration tests run the real server modules (`ServerRoomManager`, `ServerUserManager`, `ServerObjectManager`, `ServerVoxelManager`, `PhysicsManager`, `ObjectUpdateUtil`, `VoxelUpdateUtil`) against a mocked DB, with no network I/O. The DB suite is one exception. The others serve what they test on a loopback port: `agent.test.ts` the MCP endpoint and the camera page, on a throwaway Express app, since the SDK's client and the page need real HTTP, and `maintenance.test.ts` every route and the sockets, since the game is closed at every way in.

Only `maintenance.test.ts` runs the socket flush, so any other suite steps agents' bodies, helpers and dollar bills itself (`AgentBodyUtil.stepAll`, `HelperAgentUtil.stepAll` and `tick`, `DollarBillUtil.stepAll`), and `helper.test.ts` stands in for Claude by stubbing `fetch`.

```
Scenario tests → Scenario runner → Action engine / Invariants / Presets → Server harness → Real server modules
```

## Helpers (`tests/integration/helpers/`)
- **`serverHarness.ts`**: mocks `dbRoomUtil`, `dbUserUtil`, `dbInventoryUtil` and `dbSearchUtil` with in-memory stores (room creation yields real, loadable rooms), calls `setIsServer()`, and supports optional DB latency.
  - Session helpers: `connectUser`, `joinRoom` (explicit destination), `appStartJoin` (mirrors connect-time picking with fallback), `disconnectUser`, `reconnectCaseA` (new socket first), `reconnectCaseB` (old disconnect first), `gracefulShutdown`. Reconnects rebuild the context from the mocked `DBUser`.
  - Population helpers: `loadRoom`, `fillRoomWithUsers`, `setSyntheticRoomPopulation` (fakes participants, so scenarios using it must skip structural invariants).
- **`roomContent.ts`**: `createTestRoom()` builds a fixed shell (an open floor per storey, the entrance door, a fixed texture pack) of its own, so the suites don't move with the generator. `mockDB.seedRoom()` and `selectionHarness.createRoom()` use it. Single-player rooms are read from their real room files. The generator itself is covered by `room-generation.test.ts`.
- **`scenarioRunner.ts`**: runs a declarative `ScenarioConfig` (`rooms`, `users`, `latency`, `actions`, `invariants`, `assertions`, skip flags) in this order: reset → seed → connect/join → actions → invariants → assertions → cleanup.
- **`actions.ts`**: the `Action` union covers session, room, movement, chat and metadata, voxel, ownership (`setRoomOwner` writes both sides and `DBUser`), `parallel` (`Promise.allSettled`, for race conditions), shutdown and latency operations.
- **`invariants.ts`**: structural consistency checks across users, contexts, rooms, objects, physics and ownership. There are three sets: `"structural"`, `"full"` and `"extended"`. A clean-state check runs after everyone has disconnected (hubs may remain loaded but must be empty). Signal helpers: `getPendingSignals`, `checkMulticastSignalReach`.
- **`scenarioPresets.ts`**: reusable room, user, action, permission and composite presets.
- **`fakeWebAudio.ts`**: stand-ins for the Web Audio API, the media elements streams play through, and the page (its inputs, whether it is shown, whether it has been used); the context's time moves only by `FakeAudioContext.advance`. **`wavFixture.ts`** writes the WAV files the audio bundle builder reads.
- **`pictureFixture.ts`**: `useFixturePictures()` adds an everyday-object image of each size and a painting to the picture map for a suite, each in the subfolder of the type that shows it, so no test depends on which shipped images are enabled.
- **`randomDraws.ts`**: stand-ins for `Math.random`: one number held while something is done, the numbers that tell a chance from any other, numbers spread evenly, and a seeded sequence that lasts for one test (see [Tests and luck](#tests-and-luck)).

## The DB Suite
`scenarios/db.test.ts` runs the real query runners against the emulator, covering all query types, the read-through cache, the rate monitor, row version migration and migration write-back. `emulatorDB.ts` seeds raw stored state (including outdated versions), reads documents exactly as stored, waits for fire-and-forget writes, and captures DB logs.
- **The emulator is more permissive than Firestore** (e.g. it accepts oversized commits), so assert on the commit count rather than on success.
- **Write-back is fire-and-forget**, so wait for the document to change.

See [workflow.md](workflow.md#the-db-suite-and-the-firestore-emulator) for how the emulator is provided.

## Property-based tests
fast-check generates random action sequences across weight profiles (balanced, connect-heavy, voxel-heavy, etc.), with and without latency, in Regular and Hub rooms. Structural invariants are checked after each sequence.

## Tests and constants
No test fails only because a constant under `src/` took another value (`.claude/rules/tests-and-constants.md`):
- **Read it.** Expected values, waits, counts, positions "just inside" something, numbers in expected text and in test names come from the constant, derived the way the code derives them. A module-private constant is exported in place.
- **Assert nothing about it.** No `expect` whose subject is built from constants alone: not a value, not a range, not one setting against another.
- **Build the scene from it.** Where a scene only makes sense for some values, the condition goes to `it.skipIf` or `describe.skipIf`, as wide as the scene allows; never an assertion.
- **Check it**, for a test that goes by such a constant: `npm run test:tweaks -- --tests <file> -t "<name>"` (see [workflow.md](workflow.md#the-tweak-check)).
- **Older tests** still laid out around a value are listed in `tests/integration/tweakDebts.json`. `setup.ts` reports one as skipped, not failed, once its constant has changed (`helpers/tweakDebts.ts`). The list only shrinks: rewriting a listed test to follow its constant, or removing it, takes it off.

## Tests and luck
No test passes in one run and fails in the next with nothing changed (`.claude/rules/tests-and-luck.md`):
- **Random draws are held, never sampled** (`helpers/randomDraws.ts`): just under a chance and right at it (`drawsAbout`), spread evenly over a weighted pick (`evenDraws`), or seeded in a scene too long for either (`seedRandom`), which then expects only what holds at any seed.
- **Time is the test's own**: it sets the clock or steps the code, and waits for the thing itself, never for a time.
- **Check it**, for a test that draws at random, waits, or has things under way at once: `npm run test:repeat -- --tests <file> -t "<name>"` (see [workflow.md](workflow.md#the-repeat-check)).

## Adding tests
Few and short (`.claude/rules/tests-stay-small.md`):
- **What for**: what would do harm if it broke unnoticed. Who may do what, money and ownership, stored formats, two sides that must agree, crashes, and a feature's main flow. Never a look, a distance, a timing, a rate, a wording or a rare case.
- **How many**: none for most small changes, one for a fix, two to five for a feature.
- **How long**: about 40 lines, scene included, built from the helpers above, expecting the outcome alone.
- **One that fails over its own scene or numbers** is made plainer or dropped, never tuned until it passes.
- **A suite's header** says its subject and what is stood in for, in a line or two. Its cases are its test names.

- **Scenario**:
  ```typescript
  it("my new test", async () => {
      await runScenario({
          name: "description",
          rooms: [hubRoom("my-room")],
          users: [userAtCenter("my-room")],
          actions: [{ type: "addVoxel", userIndex: 0, row: 10, col: 10, layer: 0 }],
          assertions: ({ users, harness }) => { /* ... */ },
      });
  });
  ```
- **Outside the harness** (HTTP routes, user commands, DB migrations, client utilities): declare per-file `vi.mock` factories and import the module under test afterwards (see `ftue.test.ts`, `auth-lifecycle.test.ts`, `room-api.test.ts`).
  - Route handlers: find the router `stack` layer by path and method, then walk `layer.route.stack` with mock `req`/`res`. A preset `req.userString` plus a mocked `userIdentificationUtil` stands in for an identified user.
  - Client utilities: mock `src/client/app`, `socketsClient` and `clientObservables` (the real module pulls in three.js), re-exporting real `Observable`s where needed.
- **New action**: add it to the `Action` union, handle it in `executeAction()`, and optionally add it to `buildActionArbitrary()`.
- **New invariant**: add it to `invariants.ts` and wire it into a composite such as `checkStructuralInvariants()`.
