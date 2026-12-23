import { RELIEF_NOISE_MAX_SLOPE, RELIEF_NOISE_PERIOD, RELIEF_NOISE_TEXELS_PER_CELL } from "../util/reliefNoiseTextureUtil";

// How many times finer each octave of the glass's ripples is than the one before it.
const LACUNARITY = 2.07;

// GLSL: a light seen through a pane of rough rolled glass in front of it. The glass is clear, so its ripples show mostly by
// bending the lines of sight through them, which frays the light wherever it is uneven. The caller binds the noise both are
// made of (see ReliefNoiseTextureUtil).
const ROLLED_GLASS_GLSL = `
    uniform sampler2D reliefNoiseTexture;

    // Turns each octave out of line with the one before, or their grids would show.
    const mat2 GLASS_TURN = mat2(0.8, 0.6, -0.6, 0.8);
    const int GLASS_OCTAVES = 3;
    // How steep each octave's ripples are, and how many times longer upright than across, as rolling the sheet leaves them.
    const float GLASS_STEEPNESS = 0.55;
    const float GLASS_RIPPLE_LENGTH = 2.0;
    // How far behind the glass's face the light is, how far aside a slope of 1 bends a line of sight by there, both in world
    // units, and how much less reds are bent than greens, and blues more.
    const float GLASS_DEPTH = 0.14;
    const float GLASS_BEND = 0.2;
    const float GLASS_DISPERSION = 0.12;
    const float GLASS_REFRACTIVE_INDEX = 1.5;
    // The light, from 0, its dimmest, to 1: how bright it is by the pane's edges and how much more behind its middle, and how
    // uneven, in patches of which there are so many to a world unit each way.
    const float GLASS_LIGHT_LEVEL = 0.5;
    const float GLASS_LIGHT_CENTER = 0.4;
    const float GLASS_LIGHT_UNEVENNESS = 0.58;
    const vec2 GLASS_LIGHT_PATCHES = vec2(1.3, 2.8);
    // What is left of the glow where the light is dimmest, how much deeper its own color is there, and how white it gets where
    // the light is brightest.
    const float GLASS_DIMMEST = 0.76;
    const float GLASS_COLOR_DEPTH = 0.5;
    const float GLASS_WHITENESS = 0.22;
    // How much brighter a slope of 1 facing the upper left is, which shows the ripples where the light is even.
    const float GLASS_SHEEN = 0.08;

    // The noise's height .x, up or down from level, and its slope .yz, at a point given in its cells.
    vec3 glassNoise(vec2 at, float lod)
    {
        return (textureLod(reliefNoiseTexture, at / ${RELIEF_NOISE_PERIOD.toFixed(1)}, lod).xyz * 2.0 - 1.0)
            * vec3(1.0, vec2(${RELIEF_NOISE_MAX_SLOPE.toFixed(2)}));
    }

    // The slope of the glass's face at a point, given in its coarsest ripples.
    vec2 glassSlope(vec2 at, float ripplesPerPixel)
    {
        vec2 slope = vec2(0.0);
        mat2 turned = mat2(1.0);
        at.y /= GLASS_RIPPLE_LENGTH;
        for (int i = 0; i < GLASS_OCTAVES; ++i)
        {
            // An octave finer than the pixels would shimmer.
            float shown = 1.0 - smoothstep(0.3, 0.75, ripplesPerPixel);
            if (shown <= 0.0)
                break;
            float lod = log2(ripplesPerPixel * ${RELIEF_NOISE_TEXELS_PER_CELL.toFixed(1)}) - 1.0;
            slope += shown * GLASS_STEEPNESS * (glassNoise(at, lod).yz * turned);
            at = GLASS_TURN * at * ${LACUNARITY.toFixed(2)} + vec2(17.3, 5.9);
            turned = GLASS_TURN * turned;
            ripplesPerPixel *= ${LACUNARITY.toFixed(2)};
        }
        slope.y /= GLASS_RIPPLE_LENGTH;
        return slope;
    }

    // A light of this color through the glass, at a point of a pane given from its middle, in world units, where the glass has
    // this slope. own: the pane's own place in the noise. toCamera: along the pane's axes.
    vec3 glassGlow(vec3 light, vec2 at, vec2 halfSize, vec2 own, vec2 slope, vec3 toCamera)
    {
        // Where the line of sight meets the light. Entering the glass bends it as well, so it never runs along the pane.
        vec2 view = normalize(toCamera).xy;
        vec2 bent = GLASS_BEND * slope;
        vec2 seen = at + bent
            - GLASS_DEPTH * view / sqrt(GLASS_REFRACTIVE_INDEX * GLASS_REFRACTIVE_INDEX - dot(view, view));

        // How bright the light is there, which way it brightens, and so how bright each color is, as each is bent its own way.
        vec2 reach = halfSize + 0.1;
        vec2 fromMiddle = seen / reach;
        vec2 patchAt = seen * GLASS_LIGHT_PATCHES + own + 7.7;
        vec3 uneven = glassNoise(patchAt, 0.0);
        vec3 unevenFiner = glassNoise(patchAt * 2.3, 0.0);
        float level = GLASS_LIGHT_LEVEL + GLASS_LIGHT_CENTER * (1.0 - dot(fromMiddle, fromMiddle))
            + GLASS_LIGHT_UNEVENNESS * (uneven.x + 0.5 * unevenFiner.x);
        vec2 brightening = -2.0 * GLASS_LIGHT_CENTER * fromMiddle / reach
            + GLASS_LIGHT_UNEVENNESS * GLASS_LIGHT_PATCHES * (uneven.yz + 0.5 * 2.3 * unevenFiner.yz);
        vec3 levels = smoothstep(0.0, 1.0, level + GLASS_DISPERSION * dot(brightening, bent) * vec3(-1.0, 0.0, 1.0));

        vec3 color = pow(light, 1.0 + GLASS_COLOR_DEPTH * (1.0 - levels)) * mix(vec3(GLASS_DIMMEST), vec3(1.0), levels);
        color = mix(color, vec3(1.0), GLASS_WHITENESS * levels * levels);
        return color * (1.0 + GLASS_SHEEN * dot(slope, vec2(-0.94, 0.35)));
    }
`;

export default ROLLED_GLASS_GLSL;
