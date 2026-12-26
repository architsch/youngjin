# Room Generation System

Reference: @src/shared/room/util/roomGenerationUtil.ts , @src/shared/room/util/roomVolumeUtil.ts , @src/shared/room/types/roomVolume.ts , @src/shared/room/maps/roomPaletteMap.ts , @src/shared/room/util/proceduralRoomUtil.ts , @src/shared/room/util/proceduralRoomLayoutUtil.ts , @src/shared/room/maps/proceduralRoomObjectMap.ts

Every room the server creates, Hub or Regular, comes from `RoomGenerationUtil`, and comes out **empty**: somewhere to build, left to the people who use it. Generation produces the room's contents (`VoxelGrid`, `ObjectGroup`) **and** its room-level parameters (texture pack, lighting, etc.), which it writes onto `Room`. Any new room-level parameter must be decided by generation in the same change; see [.claude/rules/room-generation.md](../../../.claude/rules/room-generation.md).

Single-player rooms are not generated. Each is authored by hand and shipped as a room file (see [single_player_mode.md](../networking/single_player_mode.md#rooms)).

## Carving
- A room starts as solid matter, and its spaces are carved out of it as `RoomVolume`s: boxes of voxels over a range of layers (see [voxel_grid.md](voxel_grid.md)).
- Walls, the floor slab and ceilings are never built. They are whatever matter was left uncarved.
- `RoomVolumeUtil` removes a volume's blocks first and finishes the surfaces afterwards, based on what is still solid, in the textures of a `RoomPalette`.

## What a generated room comes with
- **Two open storeys** inside the boundary wall, with the slab between them left solid (see [voxel_grid.md](voxel_grid.md)). The top layer is never carved: its blocks are the ceiling, all there is between the room and the sky.
- A boundary wall several voxels thick (`GENERATED_WALL_THICKNESS`): deep enough to hide whoever arrives behind a door on it, and as wide as a texture tile.
- **One texture of the default pack** on every surface, since how a room looks is its builders' to choose.
- Exactly one object, the **entrance door**: on a boundary wall, pointing at the hubs, and hung after carving (see [room_entrance.md](room_entrance.md)). A room without one could not be left.
- Neutral light under a blue sky with some clouds, no rain or snow, no lamps and no restricted zones, each being a judgement about one room (see [lighting.md](../graphics/lighting.md#what-generated-rooms-come-with), [restricted_zone.md](../gameplay/restricted_zone.md)).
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
  - a centrepiece in the plaza's middle, where the flights leave it a way round (`ProceduralRoomCenterpieceUtil`): a basin, and standing in it a column that the lamps lighting the plaza are put on.
- **The plaza stays open**: nothing as solid as a block stands on its floor but the flights of steps at its sides and the centrepiece, so little stands between those in it, and the helpers and the room's pets are put there. Pictures and props are thickest there too, for the pets to react to.
- Each space is carved in the next palette of the room's texture pack, and stacks of blocks stand on the rooms' floors where they leave a way round.
- **Contents**: `ProceduralRoomObjectMap` says of every type of object that a room comes without it, and why, or how many it comes with and what adds one (`ProceduralRoomObjectUtil`). Each goes where a person's adding it would put it, by the game's own rules (`ProceduralRoomPlacementUtil`), the first of every type before more of any. A new or changed type changes with its entry in the same change (see [.claude/rules/procedural-rooms.md](../../../.claude/rules/procedural-rooms.md)).
- **Room-level parameters**: a texture pack drawn among those with palettes; a generated room's atmosphere but for a stronger ambient light, most of so wide a room being out of a head lamp's reach (its lamps, plain ones but for a few, do the rest); no description, as a generated room's.
- Left unfurnished, it holds its entrance door alone.
