# Object Update Flows

Reference: @src/shared/object/util/objectUpdateUtil.ts , @src/server/object/serverObjectManager.ts , @src/client/object/clientObjectManager.ts , @src/shared/physics/physicsManager.ts

Object edits are optimistic: the client validates and applies an edit through the shared `ObjectUpdateUtil`, then emits a signal. The server re-validates, relays the signal to everyone else on success, and corrects the sender on failure, whether its checks or the sender's edit budget refused it (see [authentication.md](authentication.md#rate-limiting)).

## Add / remove
![Object Addition Flow](figures/object_addition_flow.jpg)

- **Add**: the client registers the object, creates its physics body, spawns it as spawned-by-me, and sends `AddObjectSignal` with a locally computed id. The server re-validates it, including that the id is unused and that the owner it names is the sender, and on failure sends `RemoveObjectSignal` back to the sender.
- **Players**: added and removed by the server alone, as their user joins and leaves a room. A client's request to add or remove one is refused, whoever it belongs to. The removal of one who goes through a door names the door, so the others see them walk into it (see [room_entrance.md](../geometry/room_entrance.md#door-behavior)); a removal a client sends is passed on naming none.
- **Remove**: applied optimistically. On failure the server sends the object back to the sender as it holds it (`AddObjectSignal`), since a block it is attached to stays unremovable for as long as the sender's room lacks it.
- **Spawning takes a while** in the browser (a mesh may still be loading), so `ClientObjectManager` runs the spawns and despawns of one object id in turn: an object removed meanwhile finishes spawning first, and its despawn gives back all of what that took. A game object needs no check of its own for having gone.
- **Category caps**: every object type belongs to a category (`ObjectCategoryEnumMap`), and a room may hold only so many of each (`ObjectCategoryConfigMap`). Types in one category spend that budget together, so a second kind of lamp does not double how many lamps a room can hold. `ObjectGroup` counts what it holds per category as objects come and go; both the client and the server refuse an add that would pass the cap.
- **A price**: a type may cost dollars each time one is added (`ObjectTypeConfig.price`), which the server takes as the last check of an add, refusing it like any other for whoever holds less (see [inventory.md](../gameplay/inventory.md)).
- **The server's own objects**: what the server plays it adds, moves and removes itself, for nobody (`ServerObjectManager`): bills and cannon balls. No user's signal may, no restricted zone holds against it, and a room's saves keep them where their type says so.
- **Restricted zones**: adding, moving (into or out of a zone), removing or changing the metadata of a persistent object whose collider touches a zone is refused for anyone but the superuser and the zone's user (see [restricted_zone.md](../gameplay/restricted_zone.md)), but for a key whose `ObjectMetadataEntryMap` entry allows it there, and a removal its `ObjectTypeConfig` does. Non-persistent objects, including players, are never checked, and neither are volumes, which zones are made of.
- **Local-only objects** (e.g. render objects spawned from the voxel grid) get client-only ids and are never registered, persisted or signaled. They still get physics bodies.

## Transform
![Non-Physical Object Movement Flow](figures/non_physical_object_movement_flow.jpg)

![Physical Object Movement Flow](figures/physical_object_movement_flow.jpg)

`SetObjectTransformSignal` carries the full absolute transform: position, facing and scale.
- **Non-physical** objects (e.g. a canvas dragged by a gizmo) are set directly and emitted.
- **Physical** objects (e.g. players) are driven by a controller, an agent's player by the server (see [agents.md](agents.md#the-body)). A transform emitter sends updates when the change exceeds a threshold. In the other browsers the object's data and collider are at the last place told at once, while its body is drawn going through the places told at an even pace, a little behind. A player's direction is told tilted by how far up or down the player's view is going (`PlayerGazeUtil`), which only its head shows: whatever goes by the way a player faces takes the direction's level part.
- **Helpers**: the server (or the browser, in a single-player room) shows a helper's steps, turns (`Facing`), speech and thinking (`Activity`) to its room as object signals without storing them, so the room keeps it at home and a newcomer is told where it is, right after the room. A step is a move only shown (`SetObjectTransformSignal.shown`), which a browser applies to the helper's body (drawn as another player's is) and collider but not to its copy of the room; a user's is refused. An admin's selection holds it still (`HoldObjectSignal`) (see [agents.md](agents.md#helpers)).
- **Paths**: what the server moves on the wind (a dollar bill) gets a whole path at once (`SetObjectPathSignal`), which replaces any it was on and which every client plays out by itself, so a flight costs one signal. A pet's way is told by the same signal, from whoever plays it, with the places it is carried to marked (see [pet.md](../gameplay/pet.md)). Collecting one tells the room who did, just before it goes, which a removal alone can't, a bill also going when a block destroys it (`ObjectCollectedSignal`; see [inventory.md](../gameplay/inventory.md)).
- **Whoever plays a body says where it is.** The server and the other browsers put it where it is reported, even where a wall stands in the straight way from the last report, since it may have gone round it in between. A player is never put back for where they went; what a forged move could win is held back where it is won (`PlayerMotionCheckUtil`; see [inventory.md](../gameplay/inventory.md)).
- A transform the server's checks refuse (someone else's player, a zone's object) is answered with the one it keeps, to **all** clients, sender included. Otherwise the signal is relayed.
- Validation is against the transform the signal **asks for**, not the one the object currently holds, since the destination is the part a client chose.
- For high-frequency signals such as transforms, a pending signal of the same type is replaced instead of queued.

### Size
A transform's scale multiplies the type's `baseHitboxSize`; `ObjectScaleUtil` is the only way to read it, and turns it into the footprint everything else uses — collider, attached placement, selection outline, mesh composition. A type opts into resizing with `ObjectScalingConfig` (step, minimum and maximum per axis); one without it is fixed at its base size.

A stored scale is never used as read. `ObjectScaleUtil` snaps it onto the type's step grid and clamps it, which absorbs the encoding's coarser quantization and is also what bounds a scale arriving from a client.

### Stored positions
`ObjectTransform` stores each component as a fraction of a fixed range. **Those ranges are part of the stored format.** Changing one silently moves every stored object, so the ranges are frozen and independent of room dimensions. A room that outgrows them needs a new `ObjectGroup` version with a converter in `ObjectGroupVersionMigration`. Objects share a blob with the `VoxelGrid`, whose version dates both.

Versions before the scale existed hold a shorter transform, so `ObjectGroupVersionMigration` reads the body at the version it was written in rather than only converting values afterwards. Changing a type's `baseHitboxSize` likewise needs a converter that rescales its stored objects, or every one of them changes size.

## Metadata
`SetObjectMetadataSignal`. On failure, the server sends back the current server-side value.
- A key may carry a permission rule of its own in `ObjectMetadataEntryMap`, which applies on every object on top of the type's rule (e.g. `AdminPrefs` is admin-only, see [admin.md](../gameplay/admin.md); `AgentMark` and `Facing` are the server's alone, set by no signal). A key marked as applying to any type (`Tags`) goes by that rule alone, so no type has to allow it. Stored player metadata the user may no longer set is not restored on join.
- An add is held to the same rules: refused if it carries any value the user couldn't set on the object once it is there, and stored with each value as setting it would store it.
- A key may hold a user's part and the server's in one value (`CannonState`, see [cannon.md](../gameplay/cannon.md); `ZoneRent`, see [home.md](../gameplay/home.md)): the entry merges what arrives into what is stored by the part it carries, so each writes only its own. What the server writes of an object it plays is no edit: a browser shows it without announcing a change, and nothing of it enters the undo history.
