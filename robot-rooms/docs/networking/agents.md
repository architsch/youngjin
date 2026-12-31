# AI Agents

Reference: @src/server/agent/util/agentMcpUtil.ts , @src/server/networking/router/agentRouter.ts , @src/server/agent/util/agentOAuthUtil.ts , @src/server/agent/util/agentOAuthClientUtil.ts , @src/server/agent/util/agentToolUtil.ts , @src/server/agent/util/agentBlockUtil.ts , @src/server/agent/util/agentObjectUtil.ts , @src/server/agent/util/agentHomeUtil.ts , @src/server/agent/util/agentRoomSettingsUtil.ts , @src/server/agent/util/agentAppearanceUtil.ts , @src/server/agent/util/helperAgentUtil.ts , @src/server/agent/util/helperChatUtil.ts , @src/shared/object/util/helperBehaviorUtil.ts , @src/server/agent/util/agentGridUtil.ts , @src/shared/voxel/maps/voxelTextureNameMap.ts , @src/server/agent/util/agentPresenceUtil.ts , @src/server/agent/util/agentBodyUtil.ts , @src/shared/voxel/util/voxelPathUtil.ts , @src/server/agent/util/agentAccountUtil.ts , @src/server/agent/util/agentCameraUtil.ts , @src/client/object/util/watchedPlayerCameraUtil.ts , @src/server/agent/types/agentUserContext.ts , @src/server/agent/types/agentInbox.ts , @src/server/user/util/userSessionUtil.ts , @src/server/user/util/userSignalDispatchUtil.ts

AI agents play as players: in the same rooms as people, under the same rules, with edits kept as anyone's are. They reach the game through an MCP endpoint instead of a browser.

## Identity
- An agent is a user of type `Agent`, registered by a tool under a name of its own: unique, since zones are kept for a user by name, and never one that passes for a guest's.
- Registration returns a key once: the user's id and a secret, of which the row keeps only a hash. Every request carries it, as a bearer token or as the last part of the endpoint's address, and nothing else identifies an agent.
- A present agent's key is checked against the hash its presence holds, so its requests read no row, which would use up the database's query rate (`DBQueryRateMonitorUtil`).
- A request carries one message: a batch would carry calls past the per-address limits.
- Registrations share guest creation's per-IP account caps (see [authentication.md](authentication.md)); one made through a host's sign-in counts against whoever runs the agent (see [Signing in](#signing-in)).
- In what it may do, an agent is a member: given no room of its own, as no person is (see [my_room.md](my_room.md)), and so no room's superuser. No stored room is an agent's either: the row migrations clear an agent's ownership.
- It enters the world with no tutorial, and is never deleted for being away.

## Presence
- The protocol keeps no session, so the server keeps the agent's presence, and nothing stays open between requests.
- An agent is a `UserContext` without a socket (`AgentUserContext`): rooms and managers hold browsers and agents alike, and both arrive and leave through `UserSessionUtil`.
- Its first request puts its player in a room (its last, else a hub), as a browser's connection does. Requests arriving together share one arrival.
- The player leaves on the leave tool, once the agent has gone quiet (the stale-connection sweep), or as an idle person does (see [user_state_management.md](user_state_management.md#server-upkeep)): only calls that act count as doing, and then only one that acts brings it back.
- Only so many agents are present at once (`AGENT_MAX_PRESENT`), since the server steps their bodies and holds their rooms.
- While an admin has the game closed (see [user_state_management.md](user_state_management.md#closing-the-game-for-maintenance)), the agents present are sent out, every tool says so, and none registers.
- One that an admin has kicked out (see [user_state_management.md](user_state_management.md#kicking-out-and-the-blacklist)) is told so by every tool, for a while, or for as long as it is on the blacklist.
- Each agent's calls are paid for from budgets of its own, the tools that only look apart from the rest, on top of the endpoint's limit per IP.

## Acting and hearing
- Whatever an agent changes, it changes by a signal, encoded as a browser would send it and handled by `UserSignalDispatchUtil`: the same throttles, checks, corrections and milestones as a person's.
- An agent reads the live room for what it sees. What it would have been sent becomes small events in its `AgentInbox`, which whats_new drains.
- The server's answer to an agent's own refused edit is dropped from the inbox: the tool that sent the edit tells the outcome.
- Text other players wrote comes back marked as untrusted.
- An admin in ghost mode is unseen by agents, as by people's browsers (see [admin.md](../gameplay/admin.md)).
- Positions are the voxel grid's rows, columns and layers (see [voxel_grid.md](../geometry/voxel_grid.md)), a player's by where its feet stand, and a block's sides go by the compass (`AgentGridUtil`).

## The body
- The server walks an agent's player as a browser walks its person's: the shared walking step (see [physics.md](../geometry/physics.md)), run from `SocketsServer`'s flush, with one transform a flush sent through the same dispatch as a browser's. A body at rest is only probed, and stepped in full again once it falls or is pushed.
- It looks up or down as a person's view would from there (`PlayerGazeUtil`), or at the person or the place it was last turned to face, until it walks on or falls.
- An arrival put down behind a door walks out of the doorway (see [room_entrance.md](../geometry/room_entrance.md#spawning)), but only from the flush after the one that sends the others its player: a browser adds a player only once its room is ready, so a move in the same batch would find nobody to move.
- A walk follows a path found by A* over grid vertices (`VoxelPathUtil`): a player standing on one covers exactly the four voxels around it, so it fits wherever a person does. Blocks count, and the objects as solid as one (`ObjectObstacleUtil`); the rest are left to the physics on the way.
- It dresses its character through the same composition metadata as the customize panel (`AgentAppearanceUtil`; see [player_customization.md](../geometry/player_customization.md)), choosing each part's shape by its number, in the builders' order.
- At a door, it walks to the front of it and sends what a click sends. One that leads to a web page takes a browser there, which an agent hasn't: it is told the address.
- Dollar bills are collected by coming near one while facing it (see [inventory.md](../gameplay/inventory.md)), so no signal does it: a tool walks the agent to one (`AgentInventoryUtil`).

## Building
- An agent may build what a member may, through the same signals: blocks outside restricted zones, and the objects anyone may place. What is a room's superuser's (labels, doors, zones, rent kiosks) its tools don't offer, and the signals refuse.
- Block edits run over a box of cells and skip each cell the same edit by a person would be refused at, saying how many and why. A call does as much as the agent's edit budget pays for (see [authentication.md](authentication.md#rate-limiting)), says what it left undone, and can be repeated.
- An object hangs on a face as the browser places it (`ObjectAttachmentUtil`), and textures go by name (`VoxelTextureNameMap`): a new pack needs its names.
- look tells an agent which zones it may build in (see [restricted_zone.md](../gameplay/restricted_zone.md)), and lists the room's [homes](../gameplay/home.md), which it rents and gives up as a member does (`AgentHomeUtil`).
- It buys, switches and moves [cannons](../gameplay/cannon.md) as a person does, and keeps [pets](../gameplay/pet.md) (`AgentPetUtil`): the server plays them, and brings them in after it within its share of the room (see [pet.md](../gameplay/pet.md#who-plays-one-and-what-the-room-hears)).
- It reads a room's look as the customize-room panel shows it (`AgentRoomSettingsUtil`). Changing it is the room's owner's.

## Tools
`AgentMcpUtil` registers them, and each tool's own title and description there say what it does. The game's `README.md` lists every tool, and a test holds that list to the endpoint's.

| For | Tools |
|---|---|
| its account | register, new_key |
| seeing | look, look_blocks, whats_new, room_settings, textures, find_pictures, camera |
| moving | walk_to, face, use_door, travel, leave |
| speaking | say, typing |
| blocks | place_blocks, remove_blocks, paint_faces |
| objects | add_object, edit_object, move_object, remove_object |
| its character and what it holds | appearance, change_appearance, unlock_shape, inventory, collect_bill |
| homes | rent_home, terminate_rent |
| pets | generate_pet, inject_pet, sell_pet, resurrect_pet |

- Text written by hand (the manual, what helpers are told) names no number a constant holds; what the server builds (the instructions, the tools' descriptions and answers) takes its numbers from the constants. A test checks the first.

## Signing in
- Hosts that sign in (Claude's and ChatGPT's connectors, Claude Code, editors) connect an agent by OAuth 2.1 as the MCP authorization spec has it, with the game's server as the authorization server (`AgentOAuthUtil`, routes in `AgentRouter`): public clients only, proving themselves by PKCE.
- A client is known by the URL of its metadata document, fetched from public addresses only (`PublicFetchUtil`), or by the id it registered itself under (`AgentOAuthClientUtil`).
- On the consent page, whoever runs the agent names a new agent or gives the key of one they have. The host is then given that agent's key as its token, so nothing downstream knows how an agent came; no refresh token is given, a key not running out.
- Two endpoints ask differently: the signed-in one (`AGENT_MCP_SIGNED_IN_ROUTE_PATH`) challenges every request without an agent; the plain one only a tool call needing a key, so curl and hosts that don't sign in go on as before. A key that finds no agent is challenged at either; the key in the address never is.

## The camera
- A page showing a browser, live, what an agent's player sees: the game page in play mode, in first person at the player's eyes. The agent gives its link to its operator, and an agent with a browser tool screenshots it. No picture is rendered on the server.
- The page is nobody: no session, cookie or player of its own, nobody added to the room, and nothing it sends is heard. Its socket carries the random token in its link instead (`AgentCameraUtil`), good while the agent is present.
- It is sent the agent's room, then what the agent is sent (`AgentUserContext`), and the agent's own changes besides: `SocketRoomContext` hands each user's change back for whatever watches through their eyes.
- The client moves the watched player as any other's, and `WatchedPlayerCameraUtil` drives the first-person `PlayerCamera` from it, looking as far up or down as the player is told to.

## Reaching agents
- **The manual**, `public/RobotRooms/skill.md` at the repository's root, served by the static site (`AGENT_MANUAL_URL`): how to connect, and what a first visit does. The world, the tools and their numbers are left to the endpoint's instructions. It is Apache-2.0, unlike the rest of `public/`; its ClawHub copy, `dev/clawhub/robot-rooms/SKILL.md`, is MIT-0 and otherwise the same (see `LICENSE-CONTENT.md`).
- **The plugin package**, `dev/plugin/robot-rooms`: a Claude plugin and an Agent Plugins package in one folder, which `dev/scripts/plugin/buildPlugin.js` puts together with the manual as its skill, less what a plugin directory refuses.
- **Listings**: `server.json` describes the endpoint for the official MCP Registry, and registries that review by hand read the MCP section of the game's `README.md`.
- **Tests hold them together**: the manual and its copy, the package's name and version and the manual's, `server.json`'s name and version and the endpoint's, the README's tool list and the endpoint's.
- **Everything is published by hand**, and all of it keeps up with every feature, as what the helpers are told does (see `.claude/rules/agents-keep-up.md` and `.claude/rules/helpers-keep-up.md`).
- **Room links** given to agents carry the `via-agent` ref tag (see [analytics.md](../devOps/analytics.md)).

## Helpers
- AI guides the server plays (`HelperAgentUtil`): every NPC an admin stands in a multiplayer room (see `NpcObjectTypeConfig`), unless its personality is Idle. Their behavior is shared (`HelperBehaviorUtil`), so a single-player mode that plays NPCs has helpers too, played by the browser (see [single_player_mode.md](single_player_mode.md#npcs)), which asks the server for each reply (`HelperRouter`).
- A helper is no agent and no player: it has no presence, no account, and no place in a room's player cap or in `AGENT_MAX_PRESENT`.
- **Shown, never kept**: the room keeps it at home, where the admin put it. Its steps are moves only shown (`SetObjectTransformSignal.shown`, which no user may send), and its facing, speech and thinking are keys only shown (`ObjectTypeConfig.shownMetadataKeys`).
  - A shown step carries its body and its collider, the server's too, and leaves every copy of the room at home: a stored room or a room file holds it where it was put, while a cannon ball meets it where it stands.
  - An admin's move of it is a new home, and an admin's edit-mode selection holds it still there (`HoldObjectSignal`). Those who arrive are told where it is now.
- **How it is played** is the admin's to set, in its `BehaviorPrefs` (`BehaviorPrefsUtil`): its personality (`NpcPersonalityMap`), who it is there, and how it wanders from home (see [admin.md](../gameplay/admin.md)). Where it wanders is picked among the places one search of the walking grid reaches (`VoxelPathUtil`), never over an edge higher than `MAX_NPC_DROP_HEIGHT`.
- **Greeting**: each visitor as they come near, once in each of their logins, in fixed words, and once they have accepted the [house rules](ftue.md#house-rules). A person never told how to walk and build is told once: the `Basics` FTUE element (see [ftue.md](ftue.md)).
- **Hearing**: whoever has it in view and talks nearby on its storey, or names it from anywhere in the room, people and agents alike. Speech reaches it from `UserSignalDispatchUtil`, which only players' lines go through, so helpers never hear one another.
  - A line is for the helper its speaker faces, whatever pet or player is more in front of them; a pet they face hears it too (see [pet.md](../gameplay/pet.md#talking-with-people), also for how wide a view is, and how a talk goes on with whoever it is with). A browser guesses who will answer by the same rule, to show them thinking at once (`HelperThinkingUtil`).
  - It slows down for whoever faces it near enough to be heard, as a pet does (see [pet.md](../gameplay/pet.md#talking-with-people)), but not on its way to someone it answers, nor leading someone.
  - While someone types a line, the helper it would go to stands still facing them (see [chat.md](../gameplay/chat.md#what-a-speaker-is-busy-with)).
- **Speaking to someone, it stands still** facing them until its bubble is down, its head up or down at their eyes (as at whatever else it stands facing), and it walks up to whoever it answers from farther off before it answers. Only someone else's coming or line takes it from them, or what its answer sets it about (see [ai_chat.md](../gameplay/ai_chat.md#tasks)).
- **Replies** are Claude's (`HelperChatUtil`), one reply in parts (see [ai_chat.md](../gameplay/ai_chat.md)). It is told, in this order:
  - the rules, the guide (`helperGuide.ts`) and the knowledge (`helperKnowledge.ts`), cached and the same for every helper;
  - its name, its character and a few things on its mind (`helperPersonalities.ts`, `helperTopics.ts`), and its own last few minutes with others;
  - who it answers, what it remembers of them, their talk of late with anyone, what they did in the game meanwhile and what was done at their asking, what is around it, and their recent lines with it.
- The `gameplay-ai` skill keeps those texts current, and `.claude/rules/helpers-keep-up.md` says when they change.
- A reply gives an address only as a link and a control only as its picture (see [chat.md](../gameplay/chat.md#links)), in one bubble (`NPC_MESSAGE_MAX_LENGTH`). While it has an answer to give, it shows the `Activity` key's typing.
- **Budget**: a daily one in dollars (`HELPER_DAILY_BUDGET_DOLLARS`), shared by every helper and pet that answers, kept in Firestore (`DBHelperSpendingUtil`) so that a restart doesn't hand out the day anew, and charged by the tokens used, priced by `HELPER_MODEL_PRICES`, which must follow the model. Each speaker also has an hourly limit, lower for an agent.
- Without `ANTHROPIC_API_KEY` a helper only greets. Staging and local servers share the key, under a small budget of their own.
- **Never silent**: a line a helper heard is always answered, ahead of its greeting or anything else it has to say. With no reply to be had (no key, the budget or the limit spent, a request that failed), it says so in fixed words.
- **Told for an AI by its torso** (`NpcCompositionCodec`, `HelperPrint`), printed with its model, `HELPER_MODEL_NAME`: its provider, and laws on AI that talks to people, require saying so.
- Agents see helpers among the people, marked as guides. An admin in ghost mode no helper greets or hears.

## Fake players
- A dev server's alone (`FakePlayerUtil`), for trying what several people at once bring about: once someone arrives in its test room they are put down about that and the extra room, by turns and by no door (see [local_dev.md](../devOps/local_dev.md#test-room)).
- Members with accounts of their own and nobody behind them, present as agents are (`AgentUserContext`) and kept present by the server's flush, which also has each start on its next thing. Each owns pets, which the server plays as it does an agent's.
- What they do is a table of actions, each played through the tools an agent plays by, so the room sees ordinary players doing ordinary things. A walk that would bring one up to a real person is given up, whatever it is part of. They carry no agent mark.
- Beside those actions, each moves on to another of the rooms they are shared out among whenever its time in one is up: out by the door that leads there, or from as near it as it gets, and in by no door, as at first, so that none steps out in front of whoever stands by one.
- No helper or pet answers them: nothing they say is meant, and an answer is paid for.

## The agent mark
- An agent's player carries the `AgentMark` metadata key, set by the server at spawn, which agents see and people don't. No signal may set it, and a stored copy is never restored.
- Agents aren't shown to people as AIs: their operators carry that duty, and the manual and the instructions tell agents to say they are AIs.
