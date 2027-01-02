# Single-Player Mode

Reference: @src/shared/room/types/roomType.ts , @src/shared/system/types/featureFlag.ts , @src/server/room/util/roomPickerUtil.ts , @src/server/sockets/socketsServer.ts , @src/shared/singlePlayer/maps/singlePlayerModeConfigMap.ts , @src/shared/singlePlayer/types/tutorialStep.ts , @src/shared/room/types/roomMap.ts , @src/server/ssg/builder/roomMapBuilder.ts , @src/shared/object/util/objectTagUtil.ts , @src/shared/object/types/objectTypeConfig/volumeObjectTypeConfig.ts , @src/client/singlePlayer/singlePlayerManager.ts , @src/client/singlePlayer/util/singlePlayerRoomLoadUtil.ts , @src/client/singlePlayer/util/singlePlayerRoomQueryUtil.ts , @src/client/singlePlayer/util/roomEditorUtil.ts , @src/client/singlePlayer/util/roomTemplateUtil.ts , @src/client/singlePlayer/util/singlePlayerHelperUtil.ts , @src/client/singlePlayer/maps/singlePlayerModeClientConfigMap.ts , @src/client/singlePlayer/maps/singlePlayerActionMap.ts , @src/client/singlePlayer/maps/singlePlayerConditionMap.ts

A single-player room is explored alone and runs entirely on the client. Its main use is the first-time **tutorial**, a scripted experience isolated from other players and from persistence.

## Two independent pieces of state
- **`RoomType` single-player**: a shared template (one per name, no owner) that each client loads from a room file and edits as its own local copy. The server never stores or mutates it.
- **The user's single-player mode** (on `User`/`DBUser`): which experience, if any, to route the user into on connect. New users owe the tutorial, agents excepted. An empty value means finished.

**The client decides whether to run single-player logic from the joined room's `RoomType`**, never from the user flag, so single-player logic can never run in a multiplayer room or the reverse.

## Routing
On connect (`UserSessionUtil`, as on an agent's first request), `RoomPickerUtil` picks, in order: the room editor (for an admin whose client says it is still in it), the single-player room (if the flag is set), the URL's room, the last room, a hub. A URL room skips an unfinished tutorial altogether, clearing its flag for good, and so does a newcomer's start in a hub (see [ftue.md](ftue.md#where-newcomers-start)); another mode still comes first, and the URL room after it. The reserved **hub keyword** is a pseudo room id that `RoomPickerUtil` resolves to a balanced hub (see [room_population.md](room_population.md)).

## Server contract
- The server sends only the room's identity, and the client fills the room in from its file (see [Rooms](#rooms)).
- A mode its `SinglePlayerModeConfig` marks admin-only (the room editor) is refused to everyone else.
- The user is not registered as a participant, no last room is written, and nothing is removed on exit.
- As defense in depth, room-mutating handlers in `ServerObjectManager` and `ServerVoxelManager` find no bound room and reject the edit. Client edit paths and the transform emitter also skip their signals in single-player rooms.
- `RoomValidationUtil` allows editing in single-player rooms, since edits stay local.

## Rooms
![Tutorial Room](../geometry/figures/tutorial_room.jpg)

- A single-player room is authored by hand and ships as a **room file** under the assets (`RoomFile`; see [my_room.md](my_room.md#room-files)), which the client fetches by URL as it does an image.
- `RoomMap` is the rooms' counterpart of `ImageMap` (see [image_map.md](../graphics/image_map.md)). During SSG, `RoomMapBuilder` lists the room files under a seed's directory in a generated module, and fails the build on a file this build cannot read. A `SinglePlayerModeConfig` names its room by a **roomPath** in that map and says nothing else about it.
- The file is fetched before the client leaves the room it is in. If it can't be had or read, the client asks for a multiplayer room instead, and the mode stays unfinished.
- Steps never know where anything stands, only what the room's author called it (`SinglePlayerRoomQueryUtil`):
  - an object by one of its **tags** (`Tags` metadata, `ObjectTagUtil`): keywords an admin gives an object of any type;
  - a stretch of the room by the name of the **volume** that marks it (`VolumeObjectTypeConfig`): a named box of blocks that draws nothing and stops nobody;
  - a spot with no object of its own by a placeholder object carrying a tag. The player starts on the floor under the object tagged as the start. With none, they come in by the room's default entrance door, as into a multiplayer room (see [room_entrance.md](../geometry/room_entrance.md#spawning)), and in a room without one start in its middle, or as near it as its blocks let anyone stand.
- A thing the room lacks is reported once and read as nothing, so a step carries on as well as it can.
- The tutorial is a single storey: a row of small rooms separated by walls that steps take down, each under a volume of its name. Its fixtures are the receptionist (an Idle NPC; see [NPCs](#npcs)) and the exit door.
- `tutorial_fancy` is another design of the tutorial's room, with the same tags and volumes, kept in the map for later. No mode plays it.

### Room editor
- A single-player mode of its own, open to admins only, with no steps: the admin edits the room with every edit-mode tool, as the superuser of a room nobody else is in.
- Its room is a **template**, not a stored room: nothing of it reaches the server, so it lasts only as the file it is saved as. Leaving it finishes no mode.
- The debug panel's `new room template` command asks what the new room is to be generated from (`RoomTemplateForm`; see [room_generation.md](../geometry/room_generation.md#how-a-room-is-filled)), over a picture of the room it makes, then enters the editor on that room, which the browser generates itself (`RoomTemplateUtil`). From there the room file buttons of room settings save the room and open a file in its place (see [my_room.md](my_room.md#room-files)). Reloading the page leaves it.
- It is given up only on its user's say-so: a new template, a file opened in its place and a door out of it each ask first, and the browser asks before the page is left (but through a door to a web page, which has asked already).
- It goes on without the server. A lost connection puts up no wait, and reloads and redirects nothing. As the connection comes back the client says it is still in the editor, and the server leaves it there. A room the client did not ask for is turned away, and the server told where the user is. Asking for another room is refused while there is no connection.
- Room settings are applied locally there and saved with the file. Tags are edited only there.
- Volumes are hidden there as anywhere, until `volumes on` (see [restricted_zone.md](../gameplay/restricted_zone.md#display)).
- A saved file ships once it is put in the room map's directory, under the path a mode names.
- **Trap**: room files are static assets, which reach every running build at once (see [deployment.md](../devOps/vps/deployment.md)). An edit that the live build's steps cannot play belongs under a new roomPath.

## NPCs
- An NPC (see [player_customization.md](../geometry/player_customization.md#npcs)) is a helper here as in a multiplayer room (see [agents.md](agents.md#helpers)) when its mode plays NPCs (`SinglePlayerModeConfig`) and its personality isn't Idle. The browser plays it alone, by the behavior the server's helpers share, and asks the server only for its replies (telling it what is around the helper, for an answer to send it there, and what the user says, for whoever answers them to know of: see [ai_chat.md](../gameplay/ai_chat.md)).
- The room editor plays none, so that its NPCs stand still where they are put.
- An Idle NPC stands where it was put and says only what the steps give it, as the tutorial's receptionist does.

## Scripted steps
- `SinglePlayerModeConfig` (shared) names the mode's room and who may enter it. `SinglePlayerModeClientConfig` (client) defines named `SinglePlayerStep`s and a teardown.
- A step has **start actions**, **transition rules** (all requirements met → next step after a delay; the first matching rule wins; "none" ends the mode) and **end actions**. Steps refer to each other by name.
- `SinglePlayerManager` evaluates transitions every frame. A single observable holds the current mode and step, and changing it runs the end and start actions.
- The tutorial's editing steps are made by `EditLessonStepUtil`, since a multiplayer room plays the same ones alone, outside any mode, as its [editing lesson](ftue.md#the-editing-lesson): a change to them changes both.
- `SinglePlayerAction` and `SinglePlayerCondition` are tagged variants dispatched through client maps. A new tutorial capability is a new variant plus its handler, with no per-step code. Actions cover tutorial UI, gizmos, feature flags, camera holds, poses and distance, local world edits, selection (including what edit mode opens on and narrowing what the user may select to a single quad), hiding the user's own character, metadata, cosmetic animations and finishing. Conditions observe local state such as proximity, mode, selection, blocks, quad textures, the user's edit tally, camera movement since a noted view, and chat or metadata tests.
- A quad is addressed everywhere by its index, and a **UI element by its DOM id**, which a step may compute (e.g. one cell of the texture strip). An element pointed at is scrolled into view within whatever list holds it.
- **Parameters are functions** (`SinglePlayerParam`) evaluated against the running game, normally when the action runs. An action that sets up something for later (what edit mode opens on) evaluates them when that happens instead. An action can store a computed value under a name for the rest of the mode, so several later actions can target the same thing.
- A step's own actions override constraints that the step itself imposed (e.g. a locked selection).
- The page tells the server each step of the tutorial as it begins (`TutorialStepSignal`), and the server logs how far each person got and how they left it (`ArrivalLogUtil`; `serverMonitor.js tutorial` sums it up, see [workflow.md](../testing/playtest/workflow.md#servermonitorjs)). The steps' names and order are shared (`TUTORIAL_STEPS`).
- To teach an *act* rather than an outcome, conditions wait on a tally of manual edits (not on a specific cell), or on the camera having moved away from a view the step noted.

## Presentation and constraints
- **Tutorial UI** (observable-backed and non-blocking for pointers): headline banner, arrow and outline that track a DOM element, and a gesture diagram. **World gizmos** (always on top): navigation arrow, point-of-interest arrow, quad outline. A single "clear" action removes all of them.
- The two gizmos that mark a **face** hide themselves whenever that face is out of sight — something drawn in between, or the camera behind it. They draw on top of everything, so otherwise they would hang in the middle of the wall in the way.
- **`FeatureFlag`**: an observable set of switches that restrict the UI and interactions (e.g. hide chat, disable voxel edits, lock selection, lock game mode, block undo and redo). A flag restricts the **action itself**, not just the button for it (e.g. the mode lock also blocks the toggle's shortcut key).
- **Selection restriction**: separate from the selection lock, which refuses every quad. A step that asks the user to pick a face out lifts the lock and leaves only that one face selectable, so a stray click can't strand the steps that act on it.

## Finishing
- The tutorial's exit is an ordinary door pointed at the hubs.
- Arriving in a non-single-player room triggers the finish command. The server verifies the user was in the tutorial and clears the flag in memory and in the DB. Skipping sends the user to the picker instead.
- [FTUE](ftue.md) then shows them what they haven't done.
