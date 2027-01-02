# Robot Rooms

The 3D sandbox game at app.thingspool.net, a game by ThingsPool (see [`../CLAUDE.md`](../CLAUDE.md) for the repository as a whole, and for the rules that hold everywhere in it). Everything of the game is in this folder: source, templates, dev scripts, docs, tests, `package.json`, `node_modules`, `dist` and its scratch folder `temp`. Its commands (`npm run ...`, `npx ...`, `node dev/scripts/...`) run here, and the paths below, like those in its docs and scripts, are relative to it.

Outside it, the game has only what the site serves for it, in `../public`: the assets it loads (`app/assets`), its error pages (`error`), both written by its own build, and the agents' manual (`RobotRooms/skill.md`, beside the game's page). Publishing the site adds copies of the client's scripts to it (`app/js`, never committed).

## Technology Stack
- **Runtime**: Node.js with TypeScript
- **Frontend**: Three.js (3D graphics), Web Audio API (sound), React, Tailwind CSS, EJS
- **Networking**: Express.js (HTTP requests, authentication), Socket.IO (real-time communication), Fetch API (HTTP requests from the client and to external APIs), Nginx (VPS's web server)
- **AI**: MCP TypeScript SDK (the endpoint AI agents play over, Streamable HTTP), Claude through the Anthropic Messages API (the helpers' replies)
- **Database**: Firebase (Firestore, Cloud Storage, Content Distribution)
- **Build Tools**: Webpack (typescript compiler, bundler), Sharp (the game's image assets), LAME (its audio bundle)
- **Dev Tools**: Husky (git hooks), PM2 (runtime process management), GitHub (source control, workflows, and static page hosting), VS Code (IDE), Claude Code (AI assistant)
- **Tests**: Playwright (E2E tests), Vitest (Integration tests), fast-check (Property-based testing)

## Project Structure

A folder gets one line here, saying what it holds. Its modules are named in the subsystem's page under `docs`, never listed here.

### `/src` - Main Source Code
- **`/client`** - Client-side code (browser)
  - `/audio` - Sound (AudioManager): clips cut from the one bundled file, streams, which event sounds as what, a pet's voice, and the weather's sound, which the browser makes as it plays
  - `/graphics` - 3D graphics for game objects, voxels, and world-space gizmos
  - `/inventory` - What the user holds, as the server tells it (ClientInventoryManager), and what they earn, buy and rent with it
  - `/networking` - Client-side networking (SocketsClient for Socket.IO, RestAPI and the API clients over it)
  - `/object` - Game object management (ClientObjectManager, component system including Rigidbody, PlayerController, PeriodicTransformEmitter/Receiver), and the user's own pets, which their browser plays
  - `/singlePlayer` - Client-side single-player gameplay logic (SinglePlayerManager): the scripted steps of each mode, loading a mode's room from its file, the room editor, and the helpers the browser plays
  - `/system` - Client-side observables and state management
  - `/ui` - React UI components and styles
  - `/voxel` - Voxel management (ClientVoxelManager)

- **`/server`** - Server-side code (Node.js/Express)
  - `/agent` - AI agents as players (the MCP endpoint they play over, their accounts and sign-in, their bodies and tools, the camera page), the helpers and pets the model answers for, with what they are told under `data/`, and a dev server's fake players, who play at random by the agents' tools
  - `/analytics` - Acquisition analytics (ServerAnalyticsManager)
  - `/db` - Database utilities and types (Firestore, Firebase Storage, caching)
  - `/inventory` - What users hold (ServerInventoryManager), and the dollar bills the server spawns
  - `/networking` - Express.js routers and general networking utilities (e.g. address (URL) formatting, cookies, firebase-admin, and rate-limiter initialization)
  - `/object` - Server-side object management (ServerObjectManager), and what the server plays or decides alone: cannons, the rents of homes, pets
  - `/room` - Game room management, and a dev server's test room
  - `/sockets` - Socket.IO initializer and event handlers
  - `/ssg` - The generator of the game's static content (SSG): its error pages, and the assets it loads from the site (texture atlases, picture and room maps, pre-encoded compositions and their thumbnails, the audio bundle), with the tables in `/src` that index them. The site's own pages are built by the generator in the repository's `/ssg`, never here
  - `/system` - Server-side constants and utilities
  - `/user` - User authentication and state management
  - `/voxel` - Server-side voxel management (ServerVoxelManager)

- **`/shared`** - Code shared between client and server
  - `/graphics` - Shared graphics data (image maps, material params, and the instanced mesh composition system with its codecs and builders)
  - `/inventory` - Inventory types: the kinds of item a user can hold, and the signals that tell them what they hold and buy
  - `/math` - Math utilities (vectors, geometry, etc.)
  - `/networking` - Data encoding/decoding utilities and Socket.IO signal type configs
  - `/object` - Game object types, configs, and shared update logic (ObjectUpdateUtil), and the behavior that is the same wherever a thing is played: helpers, pets, cannons, homes
  - `/physics` - Physics engine (PhysicsManager — collision detection, hitboxes, step-up, gravity)
  - `/room` - Room types, room generation (RoomGenerationUtil — every Hub or Regular room starts out empty; ProceduralRoomUtil — a room made at random from a seed, with something of every type of object), room files, and the room map that catalogs the room files the game ships with
  - `/singlePlayer` - Single-player mode configs and types (SinglePlayerModeConfig — which room file a mode is played in, and who may enter it)
  - `/system` - Shared observables, constants, logging, and error handling
  - `/user` - User types
  - `/voxel` - Voxel/block system (3D world building)

### `/views` - The Game's EJS Templates
- **`/page`** - EJS page templates
  - `/development` - Development-only SSR pages
  - `/dynamic` - SSR pages served in production mode
  - `/static/error` - The error pages, which SSG writes into `../public/error`

- **`/partial/common`** - The head and foot those pages share

### `/dev` - Development Configuration
- **`/config`** - Webpack config files, tsconfig files, Nginx config files
- **`/scripts`** - Dev scripts (e.g. dev-server with hot-reloading capability, secrets injector, the composition and image map editors, the picture preparation tool, the samplers of the helpers' and the pets' words, the checks of a finished change and of its tests)
- **`/clawhub`** - The agents' manual as published on ClawHub (MIT-0): `../public/RobotRooms/skill.md` but for its license, which a test checks
- **`/plugin`** - The plugin package for agents' hosts (a Claude plugin and an Agent Plugins package in one folder): its manifests and README, which `dev/scripts/plugin/buildPlugin.js` puts together with the manual as its skill
- **`/assets`** - Full-resolution samples the image map editor keeps to remake pictures (what canvases and props show) at another size, the images of disabled entries, and the index of its source library, whose photos are gitignored (third-party photos; never shipped)
- **`/private`** - What this public repository must never say of the server (its address, its provider, the ways into it): gitignored, on the maintainer's machine alone, and read by the scripts that reach the server (see `docs/devOps/vps/basic-setup.md`)

### `/docs` - Documents Explaining Technical Details
- One short page for each subsystem, all indexed in `README.md`: read the page of a subsystem before working on it.
- **`/plans`** - Dated design/planning notes, filed by year. **Historical records, not descriptions of the present — edited only with the user's approval.** See "Plan Documents Are Historical Records" below.

### `/tests` - All Tests
- **`/e2e`** - E2E test fixtures, specs, configs, and helpers (Playwright)
- **`/integration`** - Integration tests and helpers (Vitest)

## Important Files
- `README.md` - General guide to Robot Rooms and its documentation links
- `src/client/client.ts`, `src/server/server.ts` - Entrypoints of the client and server apps
- `src/shared/networking/maps/signalTypeConfigMap.ts` - Overview of signals involved in real-time (Socket.IO) communication.
- `src/shared/object/maps/objectTypeConfigMap.ts` - Overview of all types of GameObjects involved in gameplay.
- `src/client/system/clientObservables.ts` - Observables used only by the client app (for internal event handling)
- `src/shared/system/sharedObservables.ts` - Observables used by both the client and server apps (for internal event handling)
- `views/page/dynamic/mypage.ejs` - Page where the client app runs (This is where gameplay takes place). This client app authenticates the user via the server's user-API routes and makes a socket connection (game_sockets) with the server's Socket.IO instance. It is also an agent's camera (`/camera/<token>`, see AgentCameraUtil).
- `src/server/agent/util/agentMcpUtil.ts` - The MCP endpoint AI agents play over: its tools, and `INSTRUCTIONS`, which every agent reads on connecting.
- `../public/RobotRooms/skill.md` - The agents' manual, served at thingspool.net/RobotRooms/skill.md (Apache-2.0; `AGENT_MANUAL_URL` in the code); its ClawHub copy is `dev/clawhub/robot-rooms/SKILL.md`, and the plugin package (`dev/plugin/robot-rooms`) is built around it. `../public/skill.md`, its old address, only points to it.
- `server.json` - The endpoint's entry in the official MCP Registry (`net.thingspool/robot-rooms`), published by hand with `mcp-publisher`; its name, title and `version` are the ones the endpoint reports.

## Architecture Notes
- **Observable Pattern**: Used for state management. Each listener can subscribe to an observable and react to its state changes.
- **Optional Sign-Up**: A new person automatically joins the game as a guest, which is a temporary user profile. In order to save one's progress, the user needs to create his/her own account by selecting one of the given auth providers (Google, GitHub, Discord); nobody is given a room of their own, though a person with an account may rent a home, a part of a room (see `docs/gameplay/home.md`). An AI agent instead registers itself through the MCP endpoint (user type `Agent`, which plays by a member's rules, but rents no home), or its host signs in by the endpoint's own OAuth, and is known by its key; agents are never deleted for inactivity. Detailed flows are illustrated in `docs/networking/authentication.md` and `docs/networking/agents.md`.
- **Agents Are Players Without Sockets**: An AI agent is a `UserContext` with no socket (`AgentUserContext`), kept present by the server between its MCP requests. It arrives and leaves through `UserSessionUtil` and acts only by signals encoded as a browser's and handled by `UserSignalDispatchUtil`, so rooms, managers and signal handlers never assume a socket. Helpers are NPCs, not users. Both keep up with every feature (see *Project Rules* below).
- **Separation between Static and Dynamic Pages**: Static pages (HTML files in `../public`) are being served via GitHub Pages, under the URL: `https://thingspool.net`. Dynamic pages and the server/client apps are being hosted in the VPS, under the URL: `https://app.thingspool.net` (live server) or `https://staging.thingspool.net` (staging server), but for the client's scripts, which the game page loads from the site's CDN where it has them (see `docs/devOps/vps/deployment.md`). During local dev test, a local URL (`http://127.0.0.1:3000`) is used to serve both static and dynamic contents.
- **Stored Formats Keep Their History Apart**: A versioned stored type (e.g. `VoxelGrid`, `ObjectGroup`) holds only its current format. Decoders for older layouts, converters and legacy constants live in a sibling `versionMigration/` directory (e.g. `VoxelGridVersionMigration`), as DB row migrations do in `src/server/db/types/versionMigration/`.

## Project Rules

The game's own rules, beside the repository's (see [`../CLAUDE.md`](../CLAUDE.md)). Each is binding as written, and its page in `../.claude/rules/` is the rule in full: the reasoning, the edge cases, the checklist and the commands. A rule's detail goes on its page, not here.

- **Room Generation Defines What a Room Is** ([`room-generation.md`](../.claude/rules/room-generation.md)): a new room-level parameter must be chosen by room generation in the same change that introduces it: `RoomGenerationUtil`, `ProceduralRoomUtil`, `RoomFile` and every room file shipped under `../public/app/assets/rooms`.
- **Procedural Rooms Know Every Type of Object** ([`procedural-rooms.md`](../.claude/rules/procedural-rooms.md)): when a type of GameObject is added or changed, what a procedural room does about it changes with it, in the same change, unasked: its entry in `ProceduralRoomObjectMap` and the function that places it. A test fails on a type left out.
- **Plan Documents Are Historical Records** ([`plan-documents.md`](../.claude/rules/plan-documents.md)): a file under `docs/plans` is edited only with the user's approval, whatever its date; sweeping edits skip it.
- **Agents Keep Up With Every Feature** ([`agents-keep-up.md`](../.claude/rules/agents-keep-up.md)): when a feature is added or changed, what AI agents can do over MCP and what they are told change with it, in the same change, unasked. A version is bumped only once the one there has been published.
- **Helpers Keep Up With Every Feature** ([`helpers-keep-up.md`](../.claude/rules/helpers-keep-up.md)): when a feature is added or changed, what the helpers are told and the fixed words they say stay true to it, in the same change, unasked: in outline only, never how it works. Their instructions are mostly the game's maker, his writings and their subjects, not the game's mechanics.
- **Documentation Guidelines** ([`documentation.md`](../.claude/rules/documentation.md)): a `docs` page is a short map of one subsystem, for a developer about to work on it: terse, in the present tense, without exact numbers or internal names. `docs/plans` is outside them.
- **Integration Tests Stay Few and Short** ([`tests-stay-small.md`](../.claude/rules/tests-stay-small.md)): a test holds only what would do harm if it broke unnoticed (who may do what, money and ownership, stored data, two sides agreeing, a crash, a feature's main flow), one test a rule, in about 40 lines at most. Most small changes add none, and a new feature two to five. One that takes tuning to pass is made plainer or dropped.
- **A Tweaked Constant Fails No Test** ([`tests-and-constants.md`](../.claude/rules/tests-and-constants.md)): no test fails only because a constant under `src/` took another value. A test reads the constant and follows it, and holds no setting to a value or to another setting.
- **No Test Is Left to Luck** ([`tests-and-luck.md`](../.claude/rules/tests-and-luck.md)): no test passes in one run and fails in the next with nothing changed. One seen to fail now and then is mended or reported, never just run again.
- **Obsolete Audio Files Are Removed Unasked** ([`audio-files.md`](../.claude/rules/audio-files.md)): whenever a change touches the game's sounds, the audio files under `../public/app/assets/audio` that nothing uses any more go in the same change, unasked, but never one a build on the server still plays: staging, live, or the backup a rollback restores.
- **A Sound Is Made in Code Where It Can Be** ([`synthesized-sounds.md`](../.claude/rules/synthesized-sounds.md)): a new sound is made by code, in the browser as it plays or by the build, and not shipped as a recording, wherever that helps performance and saves memory and bandwidth; a recording is for what code can't make sound real. The same holds for anything else code can make as well as a file would.
- **New Images Are Marked New, and Named for Whoever Speaks of Them** ([`new-images.md`](../.claude/rules/new-images.md)): whenever images are added to the picture map, they take the New mark from the ones added before them (a chooser offers the new ones first, tagged), and what helpers, pets and agents call each of them, and what pets say of it, is checked, in the same change, unasked.
- **New Kinds of User Activity Are Put to the Maker** ([`activity-logs.md`](../.claude/rules/activity-logs.md)): whenever a feature gives people a new kind of thing to do in the game, the maker is asked whether it becomes a kind of activity log in the 5-minute history that helpers and pets are told of whoever they answer (`ActivityLog`): none is added unasked, and none passed over in silence. A new type of placeable object gets its words in `ACTIVITY_THING_WORDS` unasked.
