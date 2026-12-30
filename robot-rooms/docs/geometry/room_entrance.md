# Room Entrances

Reference: @src/shared/object/types/objectTypeConfig/doorObjectTypeConfig.ts , @src/server/room/util/spawnHotspotUtil.ts , @src/shared/object/util/doorEntranceUtil.ts

A room's only entrances are its **doors**. A door is an attached object on a wall (see [object_attachment.md](object_attachment.md)) that is stored with the room and used by clicking it. No hole is cut behind a door: it hangs on solid wall as any attached object does, so room boundaries stay solid all the way round.

Every multiplayer room is generated with exactly one door on a boundary wall. Doors are then added, linked and removed by the room's superuser: an admin in a Hub, the owner in a Regular room (see [restricted_zone.md](../gameplay/restricted_zone.md)).

## Door metadata
Besides its appearance ([door_design.md](door_design.md)), a door stores:
- **Label** (and label color): the text on its plate, which, as read (whitespace collapsed), is also the name other doors look it up by. Labels may repeat.
- **Destination room**: a door with no destination, or one that points at its own room, is locked (unless it leads to a web page, below). A reserved id means "the hubs", and the hub balancer picks one at travel time (see [room_population.md](../networking/room_population.md)). Generated doors use this id, so every room can be left.
- **Destination door label**: which door of the destination room the traveler arrives behind.
- **Destination web page**: an address that only an admin may set, held to the rule a link said in chat is (`MessageLinkUtil`). A door that has one leads out of the game to that page, whatever room it names.
- **Door type**: whether the door counts as one of the room's default entrances.

## Spawning
Players have no saved position. Every entry into a multiplayer room places the player at a door, chosen by `SpawnHotspotUtil` in this order:
1. a door whose label matches the requested one (random among matches);
2. a default-entrance door (random);
3. any door;
4. the room center.

A single-player room with no object tagged as its start is entered by its default entrance in the same way (see [single_player_mode.md](../networking/single_player_mode.md#rooms)).

At a door, the player starts a fixed distance behind the door's face, facing the room, and `PlayerController` walks them forward until they are clear of it (an agent's player, the server: `AgentBodyUtil`). A wall as thick as a generated room's boundary hides them until then; behind a thinner one they start in the open. The walk is limited by both distance and time.

Where blocks or a solid object (a cannon) fill the place that walk would end, it would never get there, since nobody steps up out of a wall. `DoorEntranceUtil` puts the player down instead on the nearest spot in front of the door where a body stands clear, on another storey if that is nearer; failing any, anywhere in the room. Only a player put down where a door puts its arrivals walks out of one, so the browser and the server tell the two apart by where the player stands.

Only the arriving page can walk its player out, which it does once it has loaded the room, and a hidden page runs no frames. So a page out of sight, but for an admin's, joins no room until it is shown (see [user_state_management.md](../networking/user_state_management.md#server-upkeep)), one hidden on its way in makes the walk in one step, and one that fails to load the room leaves it for an error page.

## Door behavior
- **Collider**: a thin pass-through collider, since the wall behind it already blocks movement.
- **Enter prompt**: shown only when the player is close, looking toward the door, in front of its face and has line of sight. The cheap checks run first. The line-of-sight check is needed because users may have built in front of the door.
- **Click**: travels to the destination room, or shows a "locked" notice. A door that points at the hubs hands the player to the balancer, which is also how the tutorial ends. A door that leads to a web page sends the browser there in the tab the game is in, asking nothing first but what the room editor asks of its unsaved room, and the page is done with, as on signing in: the loading screen covers it, it sends nothing more, and one brought back from the back-forward cache reloads (`PageLeaveUtil`); an agent, which has no browser to send, is told the address (see [agents.md](../networking/agents.md)). For the room's superuser, a click selects the door in edit mode instead.
- **Leaving**: the others see a player who goes through a door walk into it, a door to a web page too: in a multiplayer room, the browser's room change request names that door before the page goes, and the server takes the player out of the room by it, into none (`ServerRoomManager`). Their collider and bubble go at once, while their body walks onto the line arrivals walk out along, then in behind the door, where it vanishes (`PlayerGameObject`); a ghost's body and the one the camera is in just go. Only the server names the door, in the `RemoveObjectSignal` it sends the others, and only one the player was last near enough to use, allowing for moves still on their way (`DoorEntranceUtil`). Any other departure is beamed out (see [particles.md](../graphics/particles.md)).
- **Protection**: no cells are reserved around a door. The blocks right behind it cannot be removed while the door hangs on them, and only the room's superuser may remove the door.
