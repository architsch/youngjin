# Room Generation System

Reference: @src/shared/room/util/roomGenerationUtil.ts , @src/shared/room/types/roomGenerationParams.ts , @src/shared/room/util/roomVolumeUtil.ts , @src/shared/room/types/roomVolume.ts , @src/shared/room/maps/roomPaletteMap.ts , @src/shared/room/util/proceduralRoomUtil.ts , @src/shared/room/util/proceduralRoomLayoutUtil.ts , @src/shared/room/maps/proceduralRoomObjectMap.ts

Every room the server creates, Hub or Regular, comes from `RoomGenerationUtil`, and comes out **empty**: somewhere to build, left to the people who use it. Generation produces the room's contents (`VoxelGrid`, `ObjectGroup`) **and** its room-level parameters (texture pack, lighting, etc.), which it writes onto `Room`. Any new room-level parameter must be decided by generation in the same change; see [.claude/rules/room-generation.md](../../../.claude/rules/room-generation.md).

Single-player rooms are authored by hand and shipped as room files (see [single_player_mode.md](../networking/single_player_mode.md#rooms)). Only the template a new one is authored from is generated, in its author's browser (see [Room editor](../networking/single_player_mode.md#room-editor)).

## How a room is filled
- A room is open but for what its `RoomGenerationParams` fill with blocks: zones, each a `RoomVolume` (a box of voxels over a range of layers; see [voxel_grid.md](voxel_grid.md)), the floor between its storeys and its ceiling. The boundary walls are zones like any other.
- Every room the server creates is made from the default params, which give what is described below. A template is made from those its author sets.
- The blocks are set straight into the new grid, never by block edits. Those are announced to whoever draws the room, so a browser would draw the new room's into the room on screen.

## What a generated room comes with
- **Two open storeys** inside the boundary wall, with a floor of blocks between them (see [voxel_grid.md](voxel_grid.md)). The top layer is the ceiling: its blocks are all there is between the room and the sky.
- A boundary wall several voxels thick (`GENERATED_WALL_THICKNESS`): deep enough to hide whoever arrives behind a door on it, and as wide as a texture tile.
- **One texture of the default pack** on every surface, since how a room looks is its builders' to choose.
- Exactly one object, the **entrance door**: on a boundary wall, pointing at the hubs (see [room_entrance.md](room_entrance.md)). A room without one could not be left. In a template it goes where that wall's face is, and where no wall is there to hold it, it brings just the blocks it hangs on.
- Neutral light under a blue sky with some clouds, no rain, snow or wind, all of the room seen while it is edited, with a clear range that keeps the blocks right around a selected face, no lamps and no restricted zones, each being a judgement about one room (see [lighting.md](../graphics/lighting.md#what-generated-rooms-come-with), [restricted_zone.md](../gameplay/restricted_zone.md)).
- No description, which is an admin's to write (see [my_room.md](../networking/my_room.md#room-settings)): nothing a generator knows tells what a room is for, so none is born a guest room, an apartment room or the Main Hub.
- Nothing is drawn at random, so every generated room is the same room.

## Curated palettes
`RoomPaletteMap` lists, for each texture pack, sets of the pack's own textures that go together. A generated room uses none of them; a procedural room finishes each of its spaces in one, and the playtest tools dress a sandbox room with them (see [sandbox.md](../testing/playtest/sandbox.md)).

## Procedural rooms
`ProceduralRoomUtil` makes a room at random, for whatever wants one made that way. Nobody playing is given one: its one use is a dev server's test room (see [local_dev.md](../devOps/local_dev.md#test-room)).
- **Everything follows from a seed** (`ProceduralRoomParams`): the same seed and parameters give the same room, so nothing in it is drawn from the game's own random numbers.
- **Layout** (`ProceduralRoomPlan`, set out by `ProceduralRoomLayoutUtil`), planned whole before anything is carved:
  - a plaza in the middle, as high as both storeys, which the entrance opens into by a hall as high, kept clear for whoever arrives;
  - a walk round the plaza on each storey, the upper one a balcony over the lower, both open to it;
  - behind the walks a row of rooms on each side and storey, each with an opening in its front of a drawn width, from a doorway to the whole front;
  - flights of steps up from the plaza's sides to the balconies, and a storey above only with one: every floor is walked to from the entrance;
  - a centrepiece in the plaza's middle, where the flights leave it a way round (`ProceduralRoomCenterpieceUtil`): a basin, and standing in it a column that the lamps lighting the plaza are put on;
  - windows in the outer walls, on each storey, each at the back of a room and in sight through its front (`ProceduralRoomWindowUtil`), which show the land round the room;
  - holes in the ceiling, over the plaza and over the upper storey (`ProceduralRoomSkylightUtil`), which the room's sky shows through and its rain or snow falls in by. Under the middle of one, on the upper storey's floor, stands the strongest fan there is, which blows whoever steps on it up through the hole.
- **The plaza stays open**: nothing as solid as a block stands on its floor but the flights of steps at its sides and the centrepiece, so little stands between those in it, and the helpers and the room's pets are put there. Pictures and props are thickest there too, for the pets to react to.
- **Its roof** has a few of what may lie or stand on one, for whoever is blown up onto it.
- **It is carved**: it starts as solid matter, and its spaces are cut out of that as `RoomVolume`s, so its walls, floors and ceilings are whatever was left. `RoomVolumeUtil` removes a volume's blocks first and finishes the surfaces afterwards, based on what is still solid, in the textures of a `RoomPalette`.
- Each space is carved in the next palette of the room's texture pack, and stacks of blocks stand on the rooms' floors where they leave a way round.
- **Contents**: `ProceduralRoomObjectMap` says of every type of object that a room comes without it, and why, or how many it comes with and what adds one (`ProceduralRoomObjectUtil`). Each goes where a person's adding it would put it, by the game's own rules (`ProceduralRoomPlacementUtil`), the first of every type before more of any. A new or changed type changes with its entry in the same change (see [.claude/rules/procedural-rooms.md](../../../.claude/rules/procedural-rooms.md)).
- **Room-level parameters**: a texture pack drawn among those with palettes; the ambient and the head light, and how the room is seen while it is edited, any generated room's; every other setting of its atmosphere drawn by itself (`ProceduralRoomPrefsUtil`), so that one room after another shows what the settings do, in quiet colors and within what neither tires the eye nor gets in the way of play; always rain or snow; no description, as a generated room's.
- Left unfurnished, it holds its entrance door alone.
