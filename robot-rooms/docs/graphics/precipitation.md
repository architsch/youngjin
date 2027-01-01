# Rain and Snow

Reference: @src/client/graphics/precipitation/precipitationSystem.ts , @src/client/graphics/shaders/precipitationShader.ts , @src/client/graphics/precipitation/util/precipitationCoverUtil.ts , @src/client/graphics/precipitation/maps/precipitationCoverMap.ts , @src/client/graphics/precipitation/util/precipitationStreamUtil.ts , @src/shared/room/util/roomPrefsUtil.ts , @src/shared/room/util/roomWeatherUtil.ts , @src/client/ui/components/panel/weatherPanel.tsx

`PrecipitationSystem` draws the rain or snow a room is set to have: drops or flakes that fall from above the ceiling, over the room and a margin round it, and stop at the first solid thing. The drops are only a visual, which nothing reads. Where they come down is told without them by `RoomWeatherUtil`, a cast up the slant through the room's blocks alone: what is heard of the weather (see [audio.md](../audio/audio.md)) and what pets make of it (see [pet.md](../gameplay/pet.md)) go by that.

## Settings
- Part of the room's atmosphere in `RoomPrefs` (see [lighting.md](lighting.md#atmosphere-settings-roomprefs)): what falls (`PrecipitationType`: nothing, rain or snow), its color, and steps for size, density and fall speed.
- **The wind is the room's own**: steps for its speed, direction and turbulence, set and kept whether or not anything falls. It slants what falls, and is heard. Rain or snow chosen in still air brings a light wind with it, which leaves with it again unless it was changed (`RoomPrefsUtil`).
- Rain and snow read the same steps on scales of their own (`RoomPrefsUtil`), so one set of steps is an ordinary rain or an ordinary snow.
- The customize-room panel's Weather section (`WeatherPanel`) shows what falls and the wind alone while nothing does.
- **What generated rooms come with**: nothing falling and no wind, whether from `RoomGenerationUtil` or a shipped room file. Weather is a judgement about one room, and shows only where its ceiling or a wall has been opened. A procedural room always has some, with whatever wind it drew and holes in its ceiling, to try it in.

## One point a drop, stateless on the GPU
- All of it is one `THREE.Points`, so one draw call. The vertex stage works out from the clock alone where each point is, so the CPU writes nothing per drop.
- A point keeps three random numbers for good: when in the cycle it starts, how fast it falls, how its look differs. Where it falls is drawn anew each cycle.
- Every path is a straight line, all slanted alike by the room's wind. A point falls along its path to the first solid thing on it, and for a moment after is what it left there, flat on the face it met: a ring for a drop, a melting patch for a flake.
- A streak, a flake and what lands are shapes the fragment stage draws inside the point's square, which the vertex stage sizes in pixels, never larger than the GPU's largest point.
- In the orbit view of a room with one color outside it, only what is inside the room, or seen through an opening, is drawn (see [camera_control.md](camera_control.md#the-solid-blocks-in-view-roomsolidsystem)).
- The density is how many points are drawn; fewer are while adaptive resolution is at its floor (see [frame_rate.md](frame_rate.md)).
- It is built the first time a room has anything fall, its shader compiled before it shows, so a room without weather costs nothing.

## What stops it (`PrecipitationCoverMap`)
- A float texture over the room and its margin holds, for the path through each texel, the first face it meets among the room's blocks and the boxes of its objects, cast on the CPU along the slant (`PrecipitationCoverUtil`).
- The shader tells each point's own path from its texel's face: the top of something is a height, and a side standing in the wind is a plane, crossed at that path's own height, with what lies over and under the face's edges.
- It is cast anew when the room's shape or the slant changes (`roomShapeChangedObservable`). An object that moves is stamped again by itself, and only its rows are uploaded.
- A texel also tells an object from a block. How a flake is thrown up goes by the blocks alone: an object may move while the flake is in the air, which would then jump.
- An object counts by its collision box, where its type draws something (as for lines of sight, see [physics.md](../geometry/physics.md)), not by its mesh.

## Wind
- **The room's wind** slants every path, no further than a steepest slant, since points are made only over the room and its margin.
- **Turbulence** sways a drop off its path: gusts that sweep across the room, and a flutter of its own.
- **Streams** (fans, see [physics.md](../geometry/physics.md)) are listed by `PhysicsForceUtil` and handed to the shader as uniforms. A drop whose straight path crosses one is carried along it, ever slower toward the end of its range. One that blows downward changes nothing.
- **A stream that blows upward** parts the rain, outward past its rim, and throws the snow up: a flake falls some way into it, is caught, rises toward its end and outward, and lands beside it. With no way down there (a roof, another such stream), or no time left in its cycle, it melts away in the air, so the number of points stays the same.
- A drop carried off its path lands where the path it has reached does, and is not drawn where that leaves it under cover.
- With no turbulence and no stream, the shader skips all of this.

## Traps
- A point is clipped whole once its middle leaves the view, so what has landed vanishes at the screen's edge before all of it is out.
- A point has one depth, so what has landed is drawn nearer the camera than the face it lies on, which would cut it otherwise.
- It is translucent and never sorted, and drawn after the blended particles. Fog thins it instead of coloring it.
- A mirror draws it too, sized for the mirror's own picture (see [mirror.md](mirror.md)).
- The cover is one face a texel, so a drop may show, or stop, a fraction of a block from an edge.
- The cover is cast again whole for every change to the room's shape, which is fast enough for an edit but not for something that changed blocks every frame.
