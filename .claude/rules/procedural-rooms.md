# Procedural Rooms Know Every Type of Object

The rule in one line, as [`../../robot-rooms/CLAUDE.md`](../../robot-rooms/CLAUDE.md) states it: **when a type of
GameObject is added or changed, what a procedural room does about it changes with it, in the same change, unasked.**
This page is why, what that touches, and where the line falls.

## Why

`ProceduralRoomUtil` makes a room at random from a seed: an open plaza with balconies and rooms round it on two
storeys, and in them something of every type of object a room can come with (see
[`../../robot-rooms/docs/geometry/room_generation.md`](../../robot-rooms/docs/geometry/room_generation.md)). It is one
of the room's generic algorithms, for whatever wants a room made that way. Its first use is a dev server's test room
(the hub it starts with, see `TestEnvUtil`), where a feature is tried among everything else the game has.

- **A type the generator doesn't know is missing from the one room everything is tried in.** The new thing is then the
  only thing nobody meets beside the rest.
- **A type it still places the old way is left out without a word.** Every object goes in by the game's own rules (see
  `ProceduralRoomPlacementUtil`), so metadata in a form the type no longer takes, or a place it no longer allows, is
  refused, and the room is built without it.
- **Nothing in the game fails when it drifts**, since no player ever sees such a room. So a table and a test hold it.

## What holds it

- **`ProceduralRoomObjectMap`** (`robot-rooms/src/shared/room/maps/`) says what a procedural room does about every
  type in `ObjectTypeConfigMap`: leaves it out, with the reason (`absent`), or comes with up to so many (`count`), each
  put in by the type's function in `ProceduralRoomObjectUtil` (`add`).
- **`procedural-room.test.ts`** fails on a type the table doesn't say, on an entry for a type there no longer is, and
  on a type the table places that a furnished room came out without, at whatever seed.

## What a change touches

Paths here are from `robot-rooms/`, where the game's commands run too.

1. **A new type** gets its entry in the table, in the same change.
   - **Placed**, unless a room can't come with one: what people bring with them, what the server makes as play goes
     on, what another thing makes. Then `absent`, the reason in a few words.
   - **Its function in `ProceduralRoomObjectUtil`** puts one more of it where it belongs: on the faces its
     `attachment` allows and a person would pick for it (a wall at eye level, a floor, a ceiling, a spot kept for what
     is as solid as a block), through `ProceduralRoomPlacementUtil`, which adds it as a person's adding it would.
   - **In its variants**: each look, size and setting worth meeting, drawn for each one from the build's own random
     numbers, so that a handful of the type show what it can be.
2. **A changed type** has its function follow: a new setting or metadata key gets values across what it can take, one
   removed goes, a new rule on where it may be or how many a room holds is met.
3. **A new kind of block work** (a shape of block, a rule on textures) is the layout's: `ProceduralRoomLayoutUtil` and
   the utils beside it that plan the rooms and the stairs.
4. **A new room-level parameter** is decided there as well (see [`room-generation.md`](room-generation.md)): a setting of
   the room's atmosphere is drawn by `ProceduralRoomPrefsUtil`, within moderate bounds (see *Where the line falls*).
5. **Everything is drawn from the build's random numbers** (`build.rand`), never from `Math.random`, and no shared
   table is reordered in place: the same seed gives the same room, which the test checks.
6. **Check it**: `npx vitest run tests/integration/scenarios/procedural-room.test.ts`, with the other checks of the
   change (see [`work-fits-the-change.md`](work-fits-the-change.md)). Where the type's look or behaviour is what
   changed, the look the change gets anyway can be taken in the test room, where a dev server's arrivals land (`test env` in its
   debug panel builds it anew).

## Where the line falls

- A change that leaves alone what a type is, what it is added with and where it may be (a refactor, a shader, a
  sound) touches none of this.
- **How many of a type** a room comes with, and the numbers the layout is made by, are tuning: the maker's, changed
  in their one line.
- **The plaza stays open**, at the maker's wish (2026-12-22): a room of many walls kept its characters apart, and how
  they deal with one another was hard to try. So the layout is one wide plaza with balconies and half-open rooms round
  it, nothing as solid as a block stands on the plaza's floor but the flights of steps at its sides and the centrepiece
  in its middle (his wish too: a basin with a column in it, for the lamps that light the plaza), and the helpers and
  the room's pets are put there. A change to the layout, or to where a type goes, keeps that; the test checks the plaza.
- **It is a room to try things in**, so, at his wish (2026-12-22), a type's function keeps it: **bright**, by its
  lamps (plain, pale ones but for a few: a lamp's upper strengths are made to glare, and a room of them shows nothing),
  its **cannons switched off** until someone switches one on, and its
  pictures and props **thickest in the plaza**, where the pets are to react to them.
- **Its settings are drawn too**, at his wish (2026-12-29: "to let me test out different CustomizeRoomPanel settings
  quickly"), each "bounded within moderate ranges": random, but never "extreme enough to be visually too annoying and/or
  disruptive of gameplay". The ambient light and the head light are not drawn: they stay "in their default values", a new
  room's. It always rains or snows, plainly enough to be seen at once.
- **It is open to the sky and the land round it**, at his wish of the same day: **parts of its ceiling are open** ("so as
  to be able to easily see the rain/snow particles fall from the sky"), with nothing hanging in a hole, and a couple of
  **windows** in its outer walls show the ground. **The strongest fan** stands on the second floor right under the middle
  of a hole of at least 3 by 3 units, "to test out how far the player can fly above the ceiling".
- **The plain room** every Hub and Regular room starts as is `RoomGenerationUtil`'s, and stays empty but for its door:
  a new placeable type needs nothing from it (see [`room-generation.md`](room-generation.md)).
- **The fake players** of the test room (`FakePlayerUtil`) are no part of the generator. What they do is a table of
  its own, which grows when a new thing people do is worth trying among several of them: offered, not owed.
- The hand-over says what the generator now does about the type, or that the change needed nothing there, and why.
