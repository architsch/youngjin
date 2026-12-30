# "My Room" Flows

Reference: @src/server/networking/router/api/roomRouter.ts , @src/server/room/serverRoomManager.ts , @src/server/db/types/row/dbRoom.ts , @src/shared/room/types/roomFile.ts , @src/client/ui/components/panel/customizeRoomPanel.tsx , @src/client/graphics/preview/util/roomPreviewUtil.ts , @src/client/ui/components/form/destinationChooserForm.tsx

## Ownership
- Nobody is given a Regular room, a person or an AI agent: the room API refuses whoever asks, and everyone builds in hubs and in rooms others leave open. Rooms people were given before keep their owners. Those agents were given are owned by no one (see [agents.md](agents.md#identity)): open to anyone, with their labels, doors and zones fixed as they are, since only an owner could change them.
- Ownership is recorded on both the room and the user. Permission checks read the user's side through `RoomValidationUtil`.
- Owning a room does not control who may build in it. Anyone may build in a Regular room outside its restricted zones. The owner is the room's superuser: they choose its texture pack and lighting, lay its restricted zones, and manage its doors and labels.

## Room settings
- **Texture pack and lighting** go by HTTP routes that name their target room, under one rule: the room's owner, or an admin targeting a hub. Everyone else is refused.
- **The description** (`roomDesc`) is what the room is, in an admin's words: an admin's alone to write, by a route of its own, in a hub or the admin's own room. It is stored as one line of limited length.
  - Its words **mark** the room (`RoomDescUtil`): one holding "main hub" is the Main Hub, one holding "guest room" a guest room, one holding "apartment room" an apartment room (where [homes](../gameplay/home.md) are rented), letter case aside, and of several the one it names first. Nothing else tells these rooms from others, so a hub nobody has described is none of them. Only of a room behind a door does a helper or a pet go by the door's plate too ("Guest Room 1", "Apartment 1").
  - Of players, only a room's superuser is shown it, in the [room list](#room-list), and any admin, in the user monitor (see [admin.md](../gameplay/admin.md#admin-only-abilities)). Helpers and pets are told it and answer by its mark (see [ai_chat.md](../gameplay/ai_chat.md#where-it-is)), and agents read it in look, with that of each hub a door leads to.
  - A change reaches their next answer and the user monitor, but no other browser already in the room: the admin's alone holds it, for the panel and for a file saved of the room.
- **Restricted zones** are drawn in room settings too, but are stored as volumes among the room's objects, so they go by object signals instead (see [restricted_zone.md](../gameplay/restricted_zone.md#drawing-zones)).

## Room files
An admin who is the room's superuser can save the room to a file on their own machine, and load one over it.

- **`RoomFile`** is a versioned stored format: a signature, the room's contents exactly as they are stored (voxels, then the objects that persist), then its texture pack, `RoomPrefs` and description. It names no room, so any room can take it.
- The contents carry versions of their own; the file's version dates its settings, which carry none. An older file's settings are converted as it is read (`RoomFileVersionMigration`), as a stored room's are when it is loaded; one from before descriptions has none.
- A file holds those bytes gzipped. One holding them plain is read as well.
- Single-player rooms ship as room files too, made in the room editor, where the same buttons save its room and open a file in its place without the server (see [single_player_mode.md](single_player_mode.md#room-editor)).
- **Saving** is done by the client, from its own copy of the room, which keeps helpers at home, where they were put (see [agents.md](agents.md#helpers)).
- **Before loading**, the client reads the file itself and asks over a picture of the room it holds (`RoomPreviewUtil`, `RoomFilePreviewForm`), so nothing is sent until the admin has seen what would replace the room:
  - The room is drawn from outside and above, without perspective, off screen by the game's own renderer: in its own texture pack and its objects' own looks, but evenly lit rather than by its lamps.
  - A room with an upper floor is shown as two storeys apart, since the upper would hide the lower. Each is named, by a 2D canvas rather than the renderer, which would need a texture and a shader for the lettering.
  - Only faces turned toward the camera are drawn, and only the objects on them. The ceiling is left out, so that its blocks round a hole don't lie over the room. Walls the view cuts through are capped.
  - It is an overview seen for a moment, so it is drawn cheaply rather than finely: at the layout's pixel density, not the screen's, and with unsmoothed edges.
  - Everything made for the picture is disposed of once it is read back. What it shares with the game stays the game's: the texture pack's texture, where the game has that pack loaded, and the materials of objects' parts, which keep a shader variant for it.
  - If the picture can't be drawn, the question is asked without it.
- **Loading** is an HTTP route that takes the file as its body, and only for the room the caller is in. Anything but one whole file this build can read is refused. Older contents are converted as they are read, by the voxel and object formats' own versions.
- The server overwrites the room **in place**, one file at a time:
  - Its users are told first, by a socket event sent at once rather than with the next signal batch, and wait as they would for a lost connection. Each is then sent the whole room again, and whatever was queued for them before it is dropped. Its helpers start over at home with it.
  - Players are not part of a file. They stay in the room, and each arrives again at a door (see [room_entrance.md](../geometry/room_entrance.md)).
  - The texture pack, atmosphere and description are the file's, so a file with no description leaves the room with none. The join priority stays the room's own, since it is the room's place among the hubs.
  - Settings are stored first, because nothing retries that write and its failure must leave the room untouched. Contents are stored next, and a failed save stays dirty for the auto-save.
- A client changes rooms one at a time, since a room sent this way can arrive while another is still loading.

## Room list
The room list (`DestinationChooserForm`) is for a room's superuser choosing a door destination (see [room_entrance.md](../geometry/room_entrance.md)), not for travel. It lists only hubs, so no owner's door leads strangers into a private room. They come newest first, by when Firestore created each one's document (no field holds that), and are told apart by their descriptions, which the server searches for a phrase. Entering a specific room either succeeds or is refused with a reason (see [room_population.md](room_population.md)).
