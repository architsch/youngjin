# Test Scenario Coverage

A map of the suites in `tests/integration/scenarios/`: one row a suite, its subject in a line. The test names inside each file are the detailed catalog, so read them before adding one: most new tests belong in place of an old one (see [Adding tests](framework.md#adding-tests)). A new suite gets a row, a new subject of an old suite a word in its row, and a case nothing.

## Server gameplay (through the harness)
| Suite | Covers |
|---|---|
| `connection.test.ts` | connecting, disconnecting and reconnecting, a join cut short, what a player keeps across them |
| `message-link.test.ts` | links in messages (see [chat.md](../../gameplay/chat.md#links)): how the markup is read, what becomes a link, what a link shows as |
| `room.test.ts` | a room on the server: loading, joining, switching, saving, unloading, shutdown |
| `room-population.test.ts` | the player cap, hub picking, where a connection starts out, the page addresses served |
| `room-desc.test.ts` | what an admin describes a room as (see [my_room.md](../../networking/my_room.md#room-settings)), and what its words mark the room as |
| `room-ownership.test.ts` | owners and visitors entering, leaving and switching rooms |
| `agent.test.ts` | AI agents as players (see [agents.md](../../networking/agents.md)): registration and keys, presence, the agent mark, what an agent hears, its tools, its limits, signing in, the camera, the endpoint end to end, and what agents read held to it |
| `helper.test.ts` | helpers, the NPCs the server plays as AI guides (see [agents.md](../../networking/agents.md#helpers)): home and shown steps, greetings, who a line is for, replies through a stand-in for Claude, what whoever answers is told of someone's talk and doings of late and of its own, limits and budget |
| `chat-reply.test.ts` | what a helper or a pet writes besides its words (see [ai_chat.md](../../gameplay/ai_chat.md#one-reply-in-parts)), and what is taken out of the words |
| `chat-memory.test.ts` | what helpers and pets remember of whoever they answer (see [ai_chat.md](../../gameplay/ai_chat.md#memory)) |
| `object.test.ts` | moving one's own player and nobody else's, and the size a client may ask for an object |
| `object-ownership.test.ts` | whose name an object may be added, removed or changed in, and the values an add may carry |
| `user-budget.test.ts` | each user's budgets through the dispatch browsers and agents share: what is refused past one, and how it is answered |
| `voxel.test.ts` | block add, remove and move, taken or answered with what the room holds, what a block holds up, the encoded grid |
| `signals.test.ts` | signal relay: the sender left out, a desync sent to everyone, no cross-room leaks, batch order |
| `permissions.test.ts` | anyone may build in Hub and Regular rooms, and ownership is never a per-operation condition |
| `restricted-zones.test.ts` | zones as volumes kept for a user: who may edit in one, what is refused in it, and a save keeping it |
| `restricted-zone-outline.test.ts` | zones as the room's faces show them, in edit mode |
| `door.test.ts` | doors: who may add, move and edit them, their metadata, where players arrive, leaving through one, out to a web page too |
| `npc.test.ts` | NPCs: who may lay and edit one, where one may stand, how it is played, the room keeping it |
| `volume.test.ts` | volumes: the box between two corners, stored and read back, and who may lay one |
| `object-tags.test.ts` | tags: the stored string, an admin's alone to set, an object found by one |
| `ghost-mode.test.ts` | admin-only ghost mode: its codec, relay, saving and restoring, a ghost and other players passing through each other |
| `user-monitor.test.ts` | an admin's list of who is in the game or was of late (see [admin.md](../../gameplay/admin.md)): who is sent it and when, the log of what each did, whose coming and going the admin's page tells of, and its way to someone in another room |
| `player-message-expiry.test.ts` | a player's message clearing itself after a while, through the shared dispatch |
| `player-activity.test.ts` | a player showing what its user is busy with (see [chat.md](../../gameplay/chat.md#what-a-speaker-is-busy-with)) |
| `player-answer-turn.test.ts` | the user's player turning to the one they are talking with as it answers (see [chat.md](../../gameplay/chat.md#messages)) |
| `lamp.test.ts` | lamps: permissions, the per-category cap, the stored light |
| `fan.test.ts` | fans: permissions, the stored setting and color, their push through the real physics |
| `mirror.test.ts` | mirrors: an admin's alone, their cap, their looks and color |
| `inventory.test.ts` | what users hold and the dollar bills that fill it (see [inventory.md](../../gameplay/inventory.md)): signals and paths, a bill's flight, bills in a room, collecting, rewards, what lasts |
| `cannon.test.ts` | cannons and their balls (see [cannon.md](../../gameplay/cannon.md)): stored state, geometry, what a ball strikes and a blast reaches, permissions and price, the cannon and the ball as the server plays them |
| `cannon-client.test.ts` | cannon balls and switches as a browser shows them |
| `pet.test.ts` | pets (see [pet.md](../../gameplay/pet.md)): identity and shown state, the record, sale and injection, needs and frights, being spoken to, its words, its ways and the edges it keeps off, entrance, owning one, bringing one back from its scrap, room pets, the share of a room's places, cheats |
| `home.test.ts` | homes and their rent kiosks (see [home.md](../../gameplay/home.md)): who is offered what at what price, what a kiosk keeps, renting, extending and ending through the real dispatch, a rent's end, room files |
| `state-persistence.test.ts` | what a room and its users keep across reconnects and an empty room, extended invariants |
| `room-file.test.ts` | the room file: its layout and round trip, what it leaves out, older files converted, loading one over a room |
| `race-conditions.test.ts` | concurrency: joins, unloads, simultaneous edits, disconnects, shutdown, latency, travel while a room is being stored |
| `property-based.test.ts` | random action sequences across weight profiles, block edits against an independent model of their rules |
| `single-player.test.ts` | the single-player server contract, the wire format, the tutorial room as its file holds it |

## Server routes, commands and DB
| Suite | Covers |
|---|---|
| `auth-lifecycle.test.ts` | signing in through Google, GitHub or Discord: guests upgraded, members created, existing accounts, verified emails only |
| `guest-creation-limit.test.ts` | per-client and per-IP caps, budget accounting, and which User-Agents count as bots |
| `framed-cover.test.ts` | the cover another site's frame gets in place of the game (see [authentication.md](../../networking/authentication.md#connecting)), over the real routes |
| `page-account.test.ts` | which requests for the game's page make an account (see [analytics.md](../../devOps/analytics.md)), and where a visit came from kept with it, over the real routes |
| `game-page-search.test.ts` | what the game's page tells search engines the game is, over the real routes |
| `client-scripts.test.ts` | the client's scripts on the site's CDN (see [deployment.md](../../devOps/vps/deployment.md#client-scripts-on-the-cdn)): what publishing adds, and where the page loads them from |
| `arrival-log.test.ts` | what the server logs of how long people wait to get into a room, of how far they get in the tutorial, and of what comes of a newcomer, over the real sockets |
| `frame-rate-log.test.ts` | what the server logs of a page's low frame rate report, over the real sockets |
| `dropped-connection.test.ts` | a browser's connection dropped unasked, over the real sockets: its player kept, shown away, taken up again or let go; the user's talk and doings of late, kept by the browser for its next page |
| `idle-departure.test.ts` | a player idle for a long while sent out by the server's sweep (see [user_state_management.md](../../networking/user_state_management.md#server-upkeep)), over the real sockets |
| `socket-refusal.test.ts` | requests the server refuses before any socket is made of them, each answered and logged |
| `room-api.test.ts` | the room API by caller: creating a room, listing the hubs, texture pack and lighting, describing a room, loading a room file |
| `ftue.test.ts` | client recording, the house rules, the hints one at a time, client/server agreement, the add-element command, persistence and migration |
| `edit-lesson.test.ts` | the editing lesson of a multiplayer room (see [ftue.md](../../networking/ftue.md#the-editing-lesson)): when it is done or given up, and the spot the server keeps for it |
| `maintenance.test.ts` | an admin closing the game and opening it again (see [user_state_management.md](../../networking/user_state_management.md#closing-the-game-for-maintenance)), over the real routes and sockets |
| `kick-out.test.ts` | an admin kicking a user out, the blacklist and a user's details (see [user_state_management.md](../../networking/user_state_management.md#kicking-out-and-the-blacklist)), over the real routes and sockets, and the game's page visited by Back |
| `acquisition-analytics.test.ts` | ref sanitizing, arrival cohorts, count-once milestones, returns |
| `db.test.ts` | the real query runners on the Firestore emulator (skipped without one; `npm run test:integration:db`): CRUD, batches, the cache, the query rate monitor, row migrations, sign-in's writes, the transactions and counters written beside them |
| `file-storage.test.ts` | stored files against a stand-in bucket: gzipped and read back, a plain one, a cut-short one |

## Shared and client logic
| Suite | Covers |
|---|---|
| `voxel-path.test.ts` | walking paths over the grid: gaps, climbs, drops, where a whole body fits |
| `helper-behavior.test.ts` | how a helper behaves wherever it is played: where it wanders, whom a line is for of a helper and a pet, standing still for its words, what an answer sets it about |
| `chat-scene.test.ts` | what a helper or a pet is told is around it (see [ai_chat.md](../../gameplay/ai_chat.md#what-is-around-it)), and the words it is told in |
| `pet-task.test.ts` | what a pet's own answer sets it about (see [ai_chat.md](../../gameplay/ai_chat.md#tasks)) |
| `pet-driver.test.ts` | the user's own pets as their browser plays them, told by the server of a talk, and of what is done to the room's blocks |
| `physics-voxel.test.ts` | the physics voxels objects are kept in, answering as a scan of all the room's objects would; a player out on a room's roof |
| `room-generation.test.ts` | every generated room, Hub or Regular: storeys, boundary, entrance door, defaults, the same room every time; and one generated from params of its own |
| `procedural-room.test.ts` | a room made at random (see [room_generation.md](../../geometry/room_generation.md#procedural-rooms)): its table saying every type of object, what a room from any seed holds, its open plaza with its centrepiece and the balconies over it, every floor walked to, the same room from the same seed |
| `test-env.test.ts` | a dev server's test room (see [local_dev.md](../../devOps/local_dev.md#test-room)): made as the server starts or left out, with the extra room beside it, what whoever comes in finds, built anew by its cheat code, and the fake players |
| `room-map.test.ts` | the single-player room map against the room files shipped |
| `room-editor.test.ts` | the room editor opening on a new room and keeping the one it has, with the real client over a socket the suite plays the server on, through dropped connections and the game being shut |
| `room-load.test.ts` | how a browser gets a room onto the screen, with the real app and managers over a stubbed renderer |
| `away-disconnect.test.ts` | a page left hidden in a multiplayer room disconnected after a delay, and connected again once shown, but for an admin's |
| `user-input-report.test.ts` | a page telling the server that its user gave it input (see [user_state_management.md](../../networking/user_state_management.md#server-upkeep)) |
| `user-view-report.test.ts` | a page telling the server how wide a view its window gives (see [pet.md](../../gameplay/pet.md#talking-with-people)) |
| `frame-rate-cap.test.ts` | the frame rate cap (see [frame_rate.md](../../graphics/frame_rate.md#the-loop)) |
| `frame-rate-report.test.ts` | a page telling the server that its frame rate stayed too low (see [frame_rate.md](../../graphics/frame_rate.md#low-frame-rate-reports)) |
| `room-preview.test.ts` | the picture of a room file's room, up to its drawing |
| `voxel-grid-migration.test.ts` | fixture blobs written by earlier encoders, each read back as its version held it |
| `object-group-owners.test.ts` | the owners an object group stores, read back whole from the current layout and the older one |
| `object-transform-migration.test.ts` | object groups stored by earlier versions, read back with their objects where they stood |
| `voxel-quad-index-encoding.test.ts` | quad index encoding and validation, and the bytes block edits are sent as |
| `voxel-surface.test.ts` | what counts as a block, where a quad lies, the face a face runs on into along the room's surface |
| `voxel-quad-visibility.test.ts` | which quads a room draws, kept through any run of edits |
| `voxel-quad-reselection.test.ts` | where the selection goes once an edit or a removal interrupts it, and what an automatic selection settles on |
| `client-signal-reception.test.ts` | what a browser does with what the server says of its room: helpers' shown moves, how far down others look, others' changes, objects gone mid-spawn, bills, rewards, arrivals, door exits |
| `sign-in-prompt.test.ts` | asking a guest to sign in, and giving way to a reward's mark |
| `daily-reward-debug-command.test.ts` | `fast_forward_daily_reward_clock`: an admin's alone, from what is typed to what the server does |
| `cheat-debug-command.test.ts` | `rosebud`: off the live server, from what is typed to the dollars added; `test env`: a dev server's alone, from what is typed to the test room asked for |
| `pet-scale-debug-command.test.ts` | `petscale`: the width a name's pets are drawn at |
| `shape-unlock.test.ts` | buying a locked shape (see [inventory.md](../../gameplay/inventory.md)), through the real dispatch |
| `home-kiosk.test.ts` | a rent kiosk in a browser (see [home.md](../../gameplay/home.md#on-screen)): the server's clock, its buttons and what a press asks |
| `selection-step.test.ts` | the selection stepped by a movement key, as a real camera shows it |
| `game-mode.test.ts` | play and edit mode (see [game_mode.md](../../gameplay/game_mode.md)): transitions, what edit mode opens on, the cameras, selections made by hand, scripted holds, the user's own character and others' |
| `object-edit-gizmos.test.ts` | the selected attached object dragged, resized and turned by its outline, through real presses and drags |
| `gizmo-drag.test.ts` | pointer arbitration between gizmo drags and the camera |
| `zoom-input.test.ts` | the wheel and the pinch as the camera reads them, on the canvas and over the 2D UI |
| `object-attachment.test.ts` | attached objects: the frame each facing lays one out on, which faces hold which types, placement, resizing, quarter-turns, a prop pinned to its image |
| `image-map-editor.test.ts` | the image map editor's processing core: sampling, the source library, entries, the new mark, building a map |
| `image-prep.test.ts` | the picture preparation tool: cut-outs, and a plan carried out |
| `orbit-camera.test.ts` | the orbit camera kept out of what it frames |
| `orbit-occlusion.test.ts` | what the orbit hides to see its target, its cone of sight, and solid blocks standing in the view |
| `line-of-sight.test.ts` | lines of sight through room geometry: doors, the storeys' floors |
| `instanced-mesh-raycast.test.ts` | the game's own cast through an instanced mesh against three.js's |
| `composition.test.ts` | player, door and indexed mesh composition codecs, and who may set one |
| `canvas-frame.test.ts` | the framed panel codecs, a canvas's looks, defaults, permissions, quarter-turns, migrations |
| `picture.test.ts` | the picture map and the two types that show it: tabs, disabled, staging and new images, categories, recipes and notices, canvases and props |
| `label.test.ts` | labels: permissions, lettering settings, a room full of the longest text |
| `texture-atlas.test.ts` | atlas allocation and entries, layout on a quad, cut-out pictures, label lettering, the label font |
| `voxel-texture-pack.test.ts` | the atlases the builder writes, and the shipped packs |
| `tin-look.test.ts` | the tin's look worked out without the GPU, which a pet's picture is painted by |
| `instanced-mesh-capacity.test.ts` | the generated mesh capacity table matching current code, and a full room fitting it |
| `lighting.test.ts` | light propagation a block at a time: occlusion, falloff, direction, accumulation, lamps moved and taken away, the map updated in part, its light fading out past its edges |
| `particle.test.ts` | particles without a GPU: the ring allocator, parameter rows, effect definitions, the events that trigger effects |
| `precipitation.test.ts` | rain and snow without a GPU: what stops them as they fall (see [precipitation.md](../../graphics/precipitation.md#what-stops-it-precipitationcovermap)), where they come down for sounds and pets, and what is heard of the weather |
| `audio.test.ts` | sound (see [audio.md](../../audio/audio.md)) without a browser: the bundle builder, the game's own sounds, positioned sounds, voices, the manager |
| `audio-trigger.test.ts` | which event sounds as what (see [audio.md](../../audio/audio.md#what-sounds)) |
| `pet-voice.test.ts` | a pet's voice (see [audio.md](../../audio/audio.md)), with the audio stood in for |
| `room-prefs.test.ts` | room prefs encoding and defaults, and what older versions stored carried over |
| `room-lighting-edit.test.ts` | client lighting edits and the pending-save rule |
| `range-input.test.ts` | typed slider values |
| `shortcut-keys.test.ts` | which key press goes to which control, and the open panels that keep a key from the tools beneath |
| `chat-focus.test.ts` | the chat's field keeping the keyboard where the main pointer is a mouse or trackpad, the button it offers without it, and what each Escape ends |
| `chat-voice.test.ts` | voice mode in the chat (see [chat.md](../../gameplay/chat.md#messages)), with a stand-in for the browser's recognizer |
| `undo-redo.test.ts` | the user's edits and selections undone and redone (see [game_mode.md](../../gameplay/game_mode.md#undo-and-redo)) |
| `restricted-zone-plan.test.ts` | the room settings' plan of restricted zones (see [restricted_zone.md](../../gameplay/restricted_zone.md#drawing-zones)) |
| `noise-field.test.ts` | the baked value-noise texture |
