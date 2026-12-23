# Room Generation Defines What a Room Is

The rule in one line, as [`../../robot-rooms/CLAUDE.md`](../../robot-rooms/CLAUDE.md) states it: **a new room-level parameter
must be chosen by room generation in the same change that introduces it.**

## Why

Every multiplayer room is born from `RoomGenerationUtil`, which hands over the same empty room every time,
and every single-player room is shipped as a room file (`RoomFile`) that its `SinglePlayerModeConfig` names.
Nothing else produces a room people play in, so the two define a complete room: its voxels and objects, and every
room-level parameter those were chosen to suit. A room made at random (`ProceduralRoomUtil`, so far a dev server's
test room alone) is held to the same definition.

- **A parameter no generator sets does not exist in practice.** Every room silently holds its default,
  however complete its editing UI is.
- **Room parameters depend on each other, and on the room's contents.** A palette's texture indices mean
  something only within one texture pack, and fog has to agree with the skybox. Generation is the one place
  where those agreements are made.
- **Generated rooms are what almost everyone sees.** Hubs and new rooms are the game's first impression, and
  most are never hand-edited.

## Contents are a narrower obligation than parameters

Generation does not place everything. It lays out a multiplayer room's voxel grid (two open storeys inside
the boundary wall, with the slab between them) and places exactly one object, the door that is the room's way
in. The rest is for the people who use the room to build.

- A new kind of **placeable object** needs nothing from `RoomGenerationUtil`. A procedural room comes with something
  of every type, which is a rule of its own (see [`procedural-rooms.md`](procedural-rooms.md)).
- A new kind of **voxel content** does.
- The **door** is the exception because a room with no door is one nobody can leave, and it is what an
  arriving player is put down behind. Anything else that becomes structurally necessary in that sense belongs
  in generation too.

## What introducing a parameter means

- **Store it wherever the room is stored**, so that it reaches clients along with the room: on `Room` for
  most parameters, or in the room's own content blob where it belongs beside the contents. A parameter kept
  with the voxels is a room-level parameter all the same.
- **Make `RoomGenerationUtil` decide it.** The obligation is to decide, and the decision is sometimes the
  default: a parameter that is a judgement about one particular room is rightly generated empty. What is
  never allowed is leaving it undecided, and the two are told apart only in writing: the parameter's `/docs`
  page says what generated rooms come with, and why.
- **Make `ProceduralRoomUtil` decide it too**: at random among what suits the room it made, where the parameter is
  one a room is tried with, or the default again.
- **Carry it in `RoomFile`**, which is how every single-player room reaches the game, and decide it in each
  room file shipped under `public/app/assets/rooms`: where the value a file is read with is not the one
  wanted, re-save the file from the room editor.
- **Where the parameter has curated data behind it** (as texture packs have palettes in `RoomPaletteMap`),
  extend that curation to cover **every** option a room can be generated with.

Conceptual details live in [`../../robot-rooms/docs/geometry/room_generation.md`](../../robot-rooms/docs/geometry/room_generation.md).
