# Lighting

Reference: @src/client/graphics/light/maps/lightBlockMap.ts , @src/client/graphics/light/util/ , @src/client/graphics/shaders/lightBlockMapGLSL.ts , @src/client/object/components/lightSource.ts , @src/shared/room/types/roomPrefs.ts , @src/shared/room/util/roomPrefsUtil.ts , @src/shared/graphics/light/util/headLightUtil.ts , @src/shared/graphics/light/util/lampLightUtil.ts , @src/client/graphics/util/atmosphereMaterialUtil.ts , @src/client/graphics/util/openAirUtil.ts , @src/client/graphics/shaders/atmosphereGLSL.ts , @src/client/graphics/shaders/skyShader.ts , @src/client/graphics/graphicsManager.ts

A room is lit by four sources:
- **Head lamp**: the only real `THREE.PointLight` in the scene. It is parented to the camera.
- **Lamps**: installed on walls, floors, ceilings and the room's roof, stored as data, and delivered to shaders as a voxel light field. A rent kiosk is one more of them (see [below](#lamps)).
- **Ambient light**.
- **The sky**, over the room alone (`SkyLightUtil`): on its roof, whoever is up there and the top of a hole's sides. It is one uniform, the sky's and the clouds' own color made paler, as strong as shows a face turned straight up about as bright as the sky. None of it comes down into the room.

Everything else (light colors and strengths, fog, smoke, sky, clouds, ground, rain or snow) is the room's **atmosphere**, stored in `RoomPrefs`.

## Why lamps are not three.js lights
- three.js compiles the light count into every shader, so adding or removing a light would recompile every material.
- Point lights shine through walls, and nothing casts shadows.

So lamps are a **field sampled over the room's blocks** (see [voxel_grid.md](../geometry/voxel_grid.md)). Each fragment pays one texture fetch no matter how many lamps there are, and walls occlude for free.

## The light block map (`LightBlockMap`)
It covers the room's blocks and one layer of air over its ceiling, where a lamp on the roof has its light. Nothing can be built there, so no more is kept: past any of its sides, its top included, the light is that of its nearest edge, fading out over a fixed distance, for whatever is out there or flies up. The head lamp's reading and the shaders fade it alike.

Rebuild requests (a lamp changed, block work edited) are batched and handled once per frame. A room with no lamps rebuilds nothing, openness included.

- **Partial rebuilds**: the map keeps the sum of all lamps' light in each block, and the box of blocks each lamp's light got to. An edit takes out of the sums only the lamps it changed and those whose box it touches, spreads these again, and smooths as far as they got. Where that is most of the lamps, all are spread anew. Amounts are rounded so that the sums are exact: a lamp taken out leaves nothing behind. A `LightSource` is therefore replaced, never changed in place.
- **Propagation** (`LightBlockPropagationUtil`): each lamp flood-fills through open blocks (outside the map counts as solid). Brightness uses the **straight-line** distance with point-light falloff, reduced by how much longer the open route is than the straight line. The fill is also bounded by straight-line distance rather than route length, which avoids diamond-shaped light. A lamp has a finite size, so the air at it does not get an infinite spike.
- **Direction**: every block stores a light direction weighted by each lamp's contribution, plus the **share of its light that is directional**. Only that share is subject to the facing (cosine) test, so a second lamp can never darken anything. Surfaces facing away still receive a floor share, which stands in for the missing bounce light.
- **Smoothing** (`LightBlockSmoothingUtil`): the field is smoothed before upload. Solid blocks are excluded from the average instead of counting as dark.
- **Sampling** (`lightBlockMapGLSL`): the sample point is pushed half a block out along the surface normal, into the blocks the surface looks at, so light does not bleed through a wall one block thick. The result is renormalized by the filtered openness, so objects between block centers are not darkened. The light direction meets the relief-perturbed normal.

## Head lamp
- It supplies only the light the room is not already providing. Each frame, the room light **near** where it stands is read (`LightBlockDilationUtil`: nearby brightness discounted by distance, spread only through the open). That reading is kept a **region** at a time, a square of blocks a world unit wide, which is as fine as it needs: a region's light is the mean of its open blocks, and a region no more than half open counts as a wall (`LightRegionUtil`). Where every region around counts as one (the air between two thin walls), the light standing at the point itself is read from the blocks instead. The head lamp then dims along a saturating curve and tints toward the room light's color. Reading nearby light rather than the light at that one point keeps the head lamp from flattening a lamp's pool when the player views it from outside. Over the room it yields to the sky's light the same way.
- It cannot be removed: generated rooms have no lamps, and a player who cannot see cannot place the first one.
- Its reach never changes with the camera. It and the fog are instead measured from a point at most a fixed distance in front of the camera (`GraphicsManager`), so a pulled-back orbit shows the room lit as it is around its subject (see [camera_control.md](camera_control.md)).

## Atmosphere settings (`RoomPrefs`)
- Every setting is a small integer step, encoded by `RoomPrefsUtil` into a short string on `Room`, so the atmosphere travels with the room. Colors are palette indices, and each step maps through a curve suited to its quantity.
- Agents can only read them, under the customize-room panel's names (`AgentRoomSettingsUtil`), so a new setting needs its name there too.
- **Light**: ambient color and strength; head-lamp color, power and range. A lamp has intensity and range. Range covers both reach and falloff, since they cannot sensibly vary independently. Ambient and head-lamp strengths run past normal lighting into deliberate overexposure.
- **Light palette**: every entry is full brightness (hue and tint only), because strength is a separate setting.
- **Fog**: color plus start and end distances. **Smoke**: strength, scale, speed, drift and rise. **Sky**: color. **Clouds**: color, opacity, scale, softness, speed. **Ground**: low and peak colors, scale, solidity, softness. **Rain or snow, and wind**: see [precipitation.md](precipitation.md).
- Fog, sky, cloud and ground colors all come from the "Atmosphere" palette: tin's colors, then the light colors unlike any of tin's (none that looks the same at a glance as one already offered).
- The plain color outside a room in the orbit view comes from the "Outside" palette: a dark counterpart of each light color, in the same order, for the room to stand out against.
- Rooms and room files stored with the earlier "Fog" and "Scenery" palettes are converted as they are read (`AtmospherePaletteVersionMigration`): each color goes to the one that looks nearest by CIEDE2000, since plain RGB distance gives greys a hue. The ground's two colors stay distinct where they were, since their difference is all the relief it shows.
- Unconfigured (missing) values decode to defaults.
- **Concurrent edits**: saves are deferred briefly. While a local edit is pending, lighting updates from the server are ignored, so the last writer wins without flicker.
- Not everything in `RoomPrefs` is atmosphere. How the room is seen in the orbit view ([camera_control.md](camera_control.md#the-solid-blocks-in-view-roomsolidsystem)) and a hub's join priority ([room_population.md](../networking/room_population.md)) ride along in the same string, since they are small integers stored on the room like the rest.

## Air, sky and ground (`atmosphereGLSL`, `skyShader`)
- **Fog and smoke** are read by **world position**, so smoke is a 3D volume inside the room. Smoke changes fog *coverage*; lamps change its *color*. Smoke has no hard edge, and its shearing field moves more slowly than the smoke itself, so the smoke deforms rather than scrolls.
- **Lamps tint the air around them**, from one block map sample at the **far end** of the fogged stretch — the air in front of whatever is being looked at. Sampling the middle of the stretch instead lands in dark air short of the lamp (a fragment is only fogged at all once it is distant), so no glow appears around it, and it makes the fog over a point depend on where the player stands rather than on the air there.
- The tint saturates through **one shared denominator**, so only its magnitude is compressed and the lamp's hue passes through. Two traps here: a per-channel curve compresses the brightest channel first and washes a strong lamp white, and normalizing by the brightest channel pins every sample to full saturation however faint it is — which makes lamps of different colors meet at a hard border instead of blending.
- The lamp's color **rides on top of** the fog's, so neither takes the other over: the fog color stays the floor of every channel, and a lamp only ever adds, as it only ever adds to a surface. The two failures either side of this are worth knowing: adding lamp light in *linear* space buries the fog color, whose linear value is far smaller than a lamp's, while *scaling* the fog color leaves its hue permanently in charge, so a green lamp in slate air can only come out slate-green.
- A room with no lamps keeps exactly the color its owner picked, and one with no lamps at all skips the sample on a whole-frame branch.
- **Lit particles** (a fan's wind) take the lamps' light as the fog does, by the same saturating measure, per vertex, and skip it the same way: in display space, the lamps' hue rides on top of the particle's own color. The sum is then scaled back under white by its brightest channel, so a pale particle still takes on the hue instead of clipping white.
- The **sky** is read by **view direction**. It is a full-screen quad drawn **last** among opaque objects, depth-tested at the far plane, so pixels already covered by walls are skipped. It writes no depth. In the orbit view of a room with one color outside it, that is what it paints wherever the ray doesn't leave through an opening (see [camera_control.md](camera_control.md#the-solid-blocks-in-view-roomsolidsystem)).
- **No seam at the room's edge**: the sky is fogged by the room's air along the view ray, measured as view depth up to the room's walls, or its top for a ray going up, and clamped to the far plane, thinned by the smoke where the ray exits the room, and tinted by the lamp light at that exit point — the far end of its stretch, as a surface's fog is tinted at its own. So a gap in a wall shows the same fog as the wall beside it, and a hole in the ceiling the same as the ceiling round it.
- **No box in the open air** (`OpenAirUtil`): where walls and ceiling are gone, such fog would still end where they were, and show the room as a box of light with dark edges. So the more of them the room as a whole has lost, the rounder those edges, and the more the tint is gathered from a few block map samples along the view, in place of the one at its end. A room that has most of them keeps the fog above as it is.
- **The air ends at the room's top** for whoever is over it: while the roof shows (`RoofViewUtil`), a line of sight is fogged only by its part under that top, so the roof is clear to its far end and a hole in it still shows the room's fog. To any other camera the air has no top, one that looks down into the room from over it included.
- **Clouds**: a domain-warped noise field cut at a threshold. The cut width (softness) never drops below one pixel's change. Clouds fade out below the horizon.
- **Ground**: drawn only by the sky, as ridged noise on a plane under the eye. It fades into the air toward the horizon and is fully air at the horizon itself, which avoids a seam. Solidity slows that fade without stopping it. The visible distance is fixed.
- **Speeds** accumulate into running offsets wrapped at the noise period. Computing offsets from time × speed would make the field jump whenever the speed changes.
- All atmosphere values are **uniforms**. Shader defines would recompile materials on every slider change. For the same reason, fog is never removed: "no fog" means distances beyond the far plane.
- A single shared value-noise texture feeds these effects (see [materials_and_shaders.md](materials_and_shaders.md)).

## Lamps
- A lamp is an attached object that may go on any face: a wall, a floor, a ceiling or the roof (see [object_attachment.md](../geometry/object_attachment.md)). Anyone may edit lamps, subject to restricted zones, and every kind of lamp shares one capped count per room (see [object_update.md](../networking/object_update.md)).
- It comes in a few fixed sizes, picked from thumbnails as it is added and later to suit whichever face it is on.
- Its look is a glow over its whole footprint, drawn with the **unlit** material (shared with the player's face, and not lit by the field). Each size has its own pre-encoded look, and the lamp draws the one for its size, so nothing about the look is stored (see [instanced_mesh_composition.md](instanced_mesh_composition.md)).
- The glow's color is derived from its light, which is seen through rough rolled glass, the same for every lamp (see [materials_and_shaders.md](materials_and_shaders.md)).
- In edit mode a glow gets a thin dark outline where the lamp light on the faces around it would show them as bright as the glow itself, so lamps lost in each other's light can still be found and selected. The glow's own material draws it, from the field read once per lamp: no mesh or draw call is added, and play mode shows none.
- Its light is given by two points **in front of its face** (`LightSource`). It comes out in the cell layers touching the face, because the fill stops at once in a block: a lamp built over is dark, and one partly built over lights from what is left open. It is measured from a point further out from a wall than that, which lamp ranges are tuned to.
- Lamp intensity and range steps are the quantities themselves (multiplier, world units), so the UI can display and accept them directly.
- Any type with a `LightSource` lights the field, with the light its config reads from the object. A **rent kiosk** does, at a strength and a range nobody sets, in the color it glows in (see [home.md](../gameplay/home.md#on-screen)).

## What generated rooms come with
Generation writes every setting explicitly (see [room_generation.md](../geometry/room_generation.md)). It places no lamps, and its light is neutral because lighting is a per-room judgement:
- white ambient, head lamp at its default, and fog beyond the far plane;
- a pastel blue sky with some white clouds, seen once the ceiling or a wall is broken open;
- smoke on (invisible until the owner pulls the fog in);
- ground as two near-blacks, because a room with no ground would float in a void;
- no rain or snow, and no wind (see [precipitation.md](precipitation.md#settings));
- every open area seen in the orbit view, with the sky outside: a new room is for anyone to see and build in, and hiding some of it is for one made to be explored (see [camera_control.md](camera_control.md#the-solid-blocks-in-view-roomsolidsystem)).

A room that stored no setting is read with `RoomPrefsUtil`'s defaults instead (a black sky, no clouds). They stay as they are, since a new default would repaint every such room: what new rooms start with is changed in `RoomGenerationUtil`.

Since generated rooms store the default speed steps, those steps are fixed points on their curves. Each speed's maximum is therefore derived from its default rather than chosen.
