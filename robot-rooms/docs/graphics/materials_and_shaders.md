# Materials and Shaders

Reference: @src/client/graphics/maps/materialConstructorMap.ts , @src/client/graphics/factories/materialFactory.ts , @src/client/graphics/shaders/ , @src/client/graphics/util/valueNoiseTextureUtil.ts , @src/client/graphics/util/reliefNoiseTextureUtil.ts , @src/client/graphics/util/shaderPrecompileUtil.ts

Almost nothing is textured. Surfaces such as the moulded timber of doors and canvas frames and the aged tin of players are procedural shader code.

## Structure
- Each surface has its own module under `src/client/graphics/shaders` containing its GLSL and the splices into three.js shader chunks. `MaterialConstructorMap` only pairs a material type with a `THREE.Material` and a shader.
- The map also decides, by wrapping, whether a material receives the **lamp light field** (not lamps' own faces) and whether it gets the **room's fog** (not gizmos). A mirror's glass gets both, for the surface it lays over a reflection that has them already (see [mirror.md](mirror.md)).
- Surfaces **extend stock three.js materials** rather than replacing them, so lighting, fog, tone mapping and color conversion stay consistent. This matters where effects must match, such as wall fog and sky fog. All splices are inlined into one `main()`, so earlier declarations stay in scope for later splices.
- three.js's program cache cannot see splices, so **every cached material gets its own cache key** (its material factory id). Without that, different surfaces would share one shader.
- Particles have one material per render state, which computes each instance in the vertex stage (see [particles.md](particles.md)). Rain and snow have one, a points material that does the same for each point (see [precipitation.md](precipitation.md)).
- Two materials draw from numbers each instance carries. The tin takes an age, which shifts how much of it has rusted, from cleaner than the default to rusted through; `TinLookUtil` works the same surface color out without the GPU, for a pet's picture in its form, and changes with the shader. The emissive draws a glyph in its own fragment shader (a face of eyes and a mouth, with marks such as tears or a blush, that blinks, droops or flickers: a pet's, from a table, `FaceGlyphUtil`; or a battery's lit cells) and can dim with the camera's distance, so a lit square needs no texture; with no glyph it is a plain glow, even or seen through a pane of rough rolled glass, by the frequency and amplitude of its ripples (`rolledGlassGLSL`; a lamp's, and a rent kiosk's, rougher), which an instance may have outlined where lamp light would hide it (see [lighting.md](lighting.md#lamps)).

## Shared noise
Wood grain, tin corrosion, clouds, ground and smoke all read **one value-noise field**, baked once at load into a repeating 3D texture by `ValueNoiseTextureUtil`. Its channels hold independent fields, so one fetch can return a vector. This is much cheaper than computing noise per fragment on mobile. Octaves use non-commensurate ratios, so the tiling does not show.

A glow's **glass** reads another field instead, baked by `ReliefNoiseTextureUtil` into a repeating 2D texture that holds its slopes beside its height. The glass shows by its slopes, which bend the light seen through it, and slopes worked out from the shared field's filtered values come out in steps as wide as its texels, which look like blocks.

## Precompiling
Shader compilation stalls the first frame that uses a material, so `GraphicsManager` compiles behind the loading screen, and draws no frame until it is done:
1. the loaded scene;
2. a warm-up scene (`ShaderPrecompileUtil`) with stand-in meshes for every material that could appear later, compiled against the real scene so the programs match.

The first room's are compiled while it is still on its way (see [user_state_management.md](../networking/user_state_management.md#changing-rooms-no-reload)). That holds only while a program's source is the same before and after, so whatever decides it (the lights, the fog, an instanced mesh's colors) is there from the start rather than added at its first use.

What a mirror reflects takes programs of its own, compiled once the room is drawn (see [mirror.md](mirror.md)).

Shaders cannot ship precompiled. WebGL has no program-binary API, and the final source depends on runtime state (light count, fog, instancing). Browsers do cache compiled programs by source text, so the GLSL is assembled deterministically from constants to keep repeat visits fast.
