# The Admin Privilege

Reference: @src/shared/room/util/roomValidationUtil.ts , @src/shared/object/types/objectTypeConfig/doorObjectTypeConfig.ts , @src/shared/object/types/objectTypeConfig/labelObjectTypeConfig.ts , @src/shared/object/types/objectTypeConfig/npcObjectTypeConfig.ts , @src/shared/object/types/objectTypeConfig/volumeObjectTypeConfig.ts , @src/shared/object/types/objectTypeConfig/mirrorObjectTypeConfig.ts , @src/shared/object/util/adminPrefsUtil.ts , @src/server/user/util/userIdentificationUtil.ts

Admin is a user type that is granted manually in the database. Admins decide by hand how hubs connect through doors, which forms the world's room graph.

## Admin-only abilities
- Acting as a hub's superuser (see [restricted_zone.md](restricted_zone.md)). That covers its doors — adding, moving, removing, labeling, linking and coloring them (see [door_design.md](../geometry/door_design.md)) — its labels (see [label_text.md](../graphics/label_text.md)), its texture pack, room settings and restricted zones. A Regular room's owner has the same standing in their own room, as does any player in the dev sandbox (see [sandbox.md](../testing/playtest/sandbox.md)).
- Creating a new hub. The server otherwise creates one only when every hub is full.
- Leading a door out of the game, to a web page, where the admin is the room's superuser (see [room_entrance.md](../geometry/room_entrance.md#door-metadata)).
- Ordering the hubs, by setting each one's join priority (see [room_population.md](../networking/room_population.md)).
- Describing a hub, or a room of their own, in room settings: what marks the Main Hub, the guest rooms and the apartment rooms as such for helpers and pets (see [my_room.md](../networking/my_room.md#room-settings)).
- Closing the game to everyone but admins, on the live server too, and opening it again (see [user_state_management.md](../networking/user_state_management.md#closing-the-game-for-maintenance)).
- Saving a room to a file and loading one over it, in any room the admin is the superuser of (see [my_room.md](../networking/my_room.md#room-files)).
- Laying NPCs (see [player_customization.md](../geometry/player_customization.md#npcs)) and tagging objects, in any room: what a single-player room's steps act on (see [single_player_mode.md](../networking/single_player_mode.md#rooms)). An NPC is a helper, an AI guide played as the personality they pick for it, unless that is Idle, and as whoever their description of it says it is, that goes only to places within the distance they set of where they put it (its way there may run farther), on its floor unless they let it climb, back home between wanders unless they let it roam, and idle between wanders for a while between the least and the most they set (see [agents.md](../networking/agents.md#helpers)).
- Laying and editing volumes in any room, which is otherwise the room's superuser's to do (see [restricted_zone.md](restricted_zone.md#volumes)).
- Laying, moving, resizing, reframing and recoloring a mirror, one to a room, in any room (see [mirror.md](../graphics/mirror.md)).
- Putting up a rent kiosk, in any room, and setting the home it rents out and its monthly fee, its frame and its ink (see [home.md](home.md)). Taking down a home's last kiosk ends its rent.
- Building single-player rooms in the room editor (see [single_player_mode.md](../networking/single_player_mode.md#room-editor)).
- Ghost mode: the admin's own character, body and speech bubble alike, is drawn for nobody, the admin included, and is unseen by agents and helpers (`AdminPrefsUtil`; see [agents.md](../networking/agents.md)). Nobody else selects it in edit mode (see [game_mode.md](game_mode.md#selection)). The character still moves and collides as usual, but it and other players pass through each other (see [physics.md](../geometry/physics.md)). It collects dollar bills as anyone does, and they make way for it, but none come or move for ghosts alone; it hides none from anyone's sight, and only the admin sees it collect one (see [inventory.md](inventory.md)).
- Setting how the image choosers offer pictures: rearranging a chooser's thumbnails, setting the categories each is filed under, and adding, renaming and deleting the categories themselves, by hand, saving it all as the admin's settings file, and taking a saved file back to go on from (see [image_map.md](../graphics/image_map.md#chooser-ui)).

In all other respects an admin edits like any user.

## Admin prefs
An object's admin-only settings live in its `AdminPrefs` metadata, one base-94 character per setting (`AdminPrefsUtil`). Ghost mode is the only one so far, and it lives on the player's character. It is saved with the rest of the player's metadata, so it carries across rooms and sessions. A single-player character has no saved metadata, so ghost mode can be changed only in multiplayer rooms.

## Enforcement
- `RoomValidationUtil` answers both "is this user an admin" and "is this user the room's superuser". Door and label operations run the superuser check on the client and the server.
- `AdminPrefs` is admin-only on any object, by its own rule in `ObjectMetadataEntryMap`; a player may change it only on their own character. `Tags` is admin-only the same way, on an object of any type.
- NPCs, mirrors and rent kiosks are admin-only, and volumes an admin's or the superuser's, by their types' own rules, checked on the client and the server. The server refuses the room editor to anyone but an admin. A saved value is restored only if the user is still an admin, so a demotion also clears ghost mode.
- Admin HTTP routes re-read the user type from the database on every request (`UserIdentificationUtil`), so the client's claims are never trusted.
- Rearranging and filing pictures, editing their categories, and taking a settings file back are checked on the client alone: they change nothing but that client's own choosers, and reach everyone only through a settings file built into the game.

## Door semantics
See [room_entrance.md](../geometry/room_entrance.md). A door's label is the name that the destination room looks up on arrival. A door with no destination, or one that points at its own room, is locked, unless it leads to a web page.

## UI
There is no separate admin mode. In hubs, admins see the superuser's tools: adding a door or a label to a selected wall, selecting doors and labels in edit mode, and room settings. In any room, an admin's tools for a selected face also add an NPC (on a floor), a mirror (its frame picked first), a rent kiosk (on a wall, likewise) and, while volumes are shown, a volume: `volumes on` and `volumes off` show and hide the room's volumes (see [restricted_zone.md](restricted_zone.md#display)). Only admins are offered a new hub in the door destination chooser, and a web page for the door to lead to. The debug panel (`DebugStats`), which any user can have in a multiplayer room or the room editor, is offered by nothing on the screen: the `:debug` chat line opens it. Ghost mode is switched with the `ghost on` and `ghost off` commands in its command input, where `aas` (admin asset settings) opens the editor of the choosers' order and categories (see [image_map.md](../graphics/image_map.md#admins-settings-editor)), `new room template` enters the room editor, and `shutdown on` and `shutdown off` close the game and open it again (a label under the top bar reminds admins meanwhile). Locally, a dev admin is available through `?devuser=` or `?sandboxadmin=` (see [local_dev.md](../devOps/local_dev.md)).
