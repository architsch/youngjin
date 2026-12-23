import * as THREE from "three";
import { VOXEL_CELL_SIZE } from "../../../shared/system/sharedConstants";
import INSTANCE_COLOR_FRAGMENT_GLSL from "./instanceColorGLSL";
import { LIGHT_BLOCK_MAP_SAMPLE_PARS_GLSL } from "./lightBlockMapGLSL";
import ROLLED_GLASS_GLSL from "./rolledGlassGLSL";
import ReliefNoiseTextureUtil from "../util/reliefNoiseTextureUtil";

// An unlit square in its instance's color, or what an instance draws within it instead (see EmissiveGlyph): a face on
// a dark screen, or a battery with some of its cells lit, drawn by the fragment shader from a handful of numbers, so
// that every such square in a room is one mesh and one draw call, whatever each shows. An instance may also dim with the
// camera's distance (see EMISSIVE_DIM_START_DISTANCE), and a plain square be a pane of rough glass with its light behind it
// (see rolledGlassGLSL) and be outlined where lamp light would hide it (see EMISSIVE_GLARE_OUTLINE_START). A mesh that sets
// neither attribute draws plain, even squares.

// Per instance: (what it draws: 0 its color, 1 a face, 2 a battery; its flags, added up; a face's eye style plus
// EMISSIVE_ANIMATION_STEP times its animations; how much of its glow shows), and (the frequency and amplitude of a plain
// square's glass; a face's eye opening, mouth curve, mouth style and marks; a battery's lit cells).
export const EMISSIVE_GLYPH_ATTRIBUTE = "emissiveGlyph";
export const EMISSIVE_GLYPH_SHAPE_ATTRIBUTE = "emissiveGlyphShape";
export const EMISSIVE_KIND_FACE = 1;
export const EMISSIVE_KIND_BATTERY = 2;
// An instance's flags: it dims with distance, and it is outlined in glare.
export const EMISSIVE_FLAG_DIMS = 1;
export const EMISSIVE_FLAG_GLARE_OUTLINE = 2;
// A face's animations, added up: it blinks now and then, its eyes keep drooping shut, and it flickers on and off. The
// step is above every eye style (see EmissiveEyeStyleEnumMap).
export const EMISSIVE_ANIMATION_STEP = 8;
export const EMISSIVE_ANIMATION_BLINK = 1;
export const EMISSIVE_ANIMATION_DROOP = 2;
export const EMISSIVE_ANIMATION_FLICKER = 4;
// A dimming instance shows all of its glow up to this far from the camera, in world units, and none from this far.
export const EMISSIVE_DIM_START_DISTANCE = 5;
export const EMISSIVE_DIM_END_DISTANCE = 20;
// How long a blink's shut eyes last, in seconds, how long a droop takes to come round, how long a flicker's light and
// its dark each last, and how long a tear takes to run down.
export const EMISSIVE_BLINK_SECONDS = 0.13;
export const EMISSIVE_DROOP_SECONDS = 3.2;
export const EMISSIVE_FLICKER_SECONDS = 0.45;
export const EMISSIVE_TEAR_SECONDS = 1.4;
// The lamp light on the faces around an instance outlined in glare (a lamp's glow), in the light block map's units,
// from which its dark outline starts to show, and from which all of it does: a pale face is as white as the glow by
// then.
export const EMISSIVE_GLARE_OUTLINE_START = 4;
export const EMISSIVE_GLARE_OUTLINE_FULL = 8;
// The outline's width in world units, and the least it shows at, in pixels.
const GLARE_OUTLINE_WIDTH = 0.015;
const GLARE_OUTLINE_MIN_PIXELS = 1.5;

// The clock the animations run by, in seconds, wrapped so that it keeps its precision. The holder is never replaced:
// three.js re-reads "value" each frame.
const TIME_WRAP_SECONDS = 3600;
const emissiveTimeUniform = {value: 0};
const emissiveGlareOutlinesUniform = {value: 0};

export function setEmissiveShaderTime(seconds: number): void
{
    emissiveTimeUniform.value = seconds % TIME_WRAP_SECONDS;
}

// Whether glare outlines show at all: in edit mode, where a lamp has to be found to be selected.
export function setEmissiveGlareOutlinesShown(shown: boolean): void
{
    emissiveGlareOutlinesUniform.value = shown ? 1 : 0;
}

const VERTEX_PARS_GLSL = `
    ${LIGHT_BLOCK_MAP_SAMPLE_PARS_GLSL}
    uniform float emissiveGlareOutlines;
    attribute vec4 ${EMISSIVE_GLYPH_ATTRIBUTE};
    attribute vec4 ${EMISSIVE_GLYPH_SHAPE_ATTRIBUTE};
    varying vec4 vEmissiveGlyph;
    varying vec4 vEmissiveShape;
    // (the square's own position .xy, each from -0.5 to 0.5; its width over its height .z; its instance's own
    // share of a second .w, which keeps instances from blinking together).
    varying vec4 vEmissiveQuad;
    varying float vEmissiveGlow;
    // (the square's width and height in world units .xy; how much of its glare outline shows .z).
    varying vec3 vEmissiveOutline;
    // From here to the camera, in world units along the square's own axes.
    varying vec3 vEmissiveToCamera;
`;

// After <project_vertex>, which gives mvPosition. The glare is the lamp light the faces around the square show, read
// as they read it (see lightBlockMapGLSL): half a block out from its middle, once for the whole square.
const VERTEX_GLSL = `
    vEmissiveGlyph = ${EMISSIVE_GLYPH_ATTRIBUTE};
    vEmissiveShape = ${EMISSIVE_GLYPH_SHAPE_ATTRIBUTE};
    vEmissiveOutline = vec3(1.0, 1.0, 0.0);
    mat4 emissiveToWorld = modelMatrix;
    float emissiveSeed = 0.0;
    #ifdef USE_INSTANCING
        emissiveToWorld = modelMatrix * instanceMatrix;
        emissiveSeed = fract(float(gl_InstanceID) * 0.6180339887);
        vEmissiveOutline.xy = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
    #endif
    vec3 emissiveRight = emissiveToWorld[0].xyz / max(vEmissiveOutline.x, 0.00001);
    vec3 emissiveUp = emissiveToWorld[1].xyz / max(vEmissiveOutline.y, 0.00001);
    vec3 emissiveFacing = cross(emissiveRight, emissiveUp);
    vec3 emissiveFromHere = cameraPosition - (emissiveToWorld * vec4(position, 1.0)).xyz;
    vEmissiveToCamera = vec3(dot(emissiveFromHere, emissiveRight), dot(emissiveFromHere, emissiveUp),
        dot(emissiveFromHere, emissiveFacing));
    if (emissiveGlareOutlines > 0.5 && vEmissiveGlyph.y > ${(EMISSIVE_FLAG_GLARE_OUTLINE - 0.5).toFixed(1)})
    {
        float emissiveOpenness;
        vec3 emissiveGlare = lightBlockMapLightAt(emissiveToWorld[3].xyz
            + emissiveFacing * ${(0.5 * VOXEL_CELL_SIZE).toFixed(4)}, emissiveOpenness);
        vEmissiveOutline.z = smoothstep(${EMISSIVE_GLARE_OUTLINE_START.toFixed(2)},
            ${EMISSIVE_GLARE_OUTLINE_FULL.toFixed(2)}, max(emissiveGlare.r, max(emissiveGlare.g, emissiveGlare.b)));
    }
    vEmissiveQuad = vec4(position.xy, vEmissiveOutline.x / max(vEmissiveOutline.y, 0.00001), emissiveSeed);
    vEmissiveGlow = (mod(vEmissiveGlyph.y, ${(2 * EMISSIVE_FLAG_DIMS).toFixed(1)}) > ${(EMISSIVE_FLAG_DIMS - 0.5).toFixed(1)})
        ? clamp((${EMISSIVE_DIM_END_DISTANCE.toFixed(1)} - length(mvPosition.xyz))
            / ${(EMISSIVE_DIM_END_DISTANCE - EMISSIVE_DIM_START_DISTANCE).toFixed(1)}, 0.0, 1.0)
        : 1.0;
`;

const FRAGMENT_PARS_GLSL = `
    uniform float emissiveTime;
    varying vec4 vEmissiveGlyph;
    varying vec4 vEmissiveShape;
    varying vec4 vEmissiveQuad;
    varying float vEmissiveGlow;
    varying vec3 vEmissiveOutline;
    varying vec3 vEmissiveToCamera;

    // Linear-space colors: a screen switched on but showing nothing, an unlit battery cell, and a battery's casing.
    const vec3 EMISSIVE_SCREEN_COLOR = vec3(0.034, 0.036, 0.038);
    const vec3 EMISSIVE_CELL_COLOR = vec3(0.022, 0.024, 0.024);
    const vec3 EMISSIVE_CASING_COLOR = vec3(0.19, 0.20, 0.20);

    ${ROLLED_GLASS_GLSL}

    // Signed distances, negative inside: a box with rounded corners, a round-ended stroke between two points.
    float emissiveRoundBox(vec2 p, vec2 halfSize, float radius)
    {
        vec2 q = abs(p) - halfSize + radius;
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
    }
    float emissiveStroke(vec2 p, vec2 a, vec2 b, float halfWidth)
    {
        vec2 ab = b - a;
        float along = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
        return length(p - a - ab * along) - halfWidth;
    }
    // A stroke along a circle about the origin, either side of straight up by the angle whose sine and cosine sc are.
    float emissiveArc(vec2 p, vec2 sc, float radius, float halfWidth)
    {
        p.x = abs(p.x);
        return ((sc.y * p.x > sc.x * p.y) ? length(p - sc * radius) : abs(length(p) - radius)) - halfWidth;
    }
    // A heart about the origin, this tall, its tip down (Inigo Quilez's, from its tip at the origin).
    float emissiveHeart(vec2 p, float height)
    {
        float scale = 1.1036 / height;
        vec2 q = vec2(abs(p.x), p.y) * scale + vec2(0.0, 0.55);
        if (q.x + q.y > 1.0)
            return (length(q - vec2(0.25, 0.75)) - 0.35355) / scale;
        vec2 toDent = q - vec2(0.0, 1.0);
        vec2 toSide = q - 0.5 * max(q.x + q.y, 0.0);
        return sqrt(min(dot(toDent, toDent), dot(toSide, toSide))) * sign(q.x - q.y) / scale;
    }
    // A five-pointed star about the origin, a point up: its points this far out, its hollows this share of that
    // (Inigo Quilez's).
    float emissiveStar(vec2 p, float radius, float hollow)
    {
        const vec2 K1 = vec2(0.809016994, -0.587785252);
        const vec2 K2 = vec2(-0.809016994, -0.587785252);
        p.x = abs(p.x);
        p -= 2.0 * max(dot(K1, p), 0.0) * K1;
        p -= 2.0 * max(dot(K2, p), 0.0) * K2;
        p.x = abs(p.x);
        p.y -= radius;
        vec2 ba = hollow * vec2(-K1.y, K1.x) - vec2(0.0, 1.0);
        float along = clamp(dot(p, ba) / dot(ba, ba), 0.0, radius);
        return length(p - ba * along) * sign(p.y * ba.x - p.x * ba.y);
    }

    // One eye, about its own middle. towardNose: +1 or -1, the side its other eye is on. Only a round eye, plain or cut
    // by a lid, opens and shuts.
    float emissiveEye(vec2 p, float towardNose, float open, float style)
    {
        const float RADIUS = 0.105;
        if (style > 1.5 && style < 2.5) // crossed
        {
            float reach = 0.8 * RADIUS;
            return min(emissiveStroke(p, vec2(-reach, -reach), vec2(reach, reach), 0.026),
                emissiveStroke(p, vec2(-reach, reach), vec2(reach, -reach), 0.026));
        }
        if (style > 2.5 && style < 3.5) // arched
            return emissiveArc(p + vec2(0.0, 0.55 * RADIUS), vec2(0.866, 0.5), 1.1 * RADIUS, 0.026);
        if (style > 3.5 && style < 4.5)
            return emissiveHeart(p, 2.3 * RADIUS);
        if (style > 4.5 && style < 5.5)
            return emissiveStar(p, 1.4 * RADIUS, 0.45);
        // Shut, a line; opening, an oval growing taller; past open, a larger circle.
        float wide = max(open, 1.0);
        float radius = RADIUS * sqrt(wide);
        float tall = max(min(open, 1.0), 0.0);
        float lineDist = emissiveStroke(p, vec2(-radius, 0.0), vec2(radius, 0.0), 0.02);
        float ovalDist = (length(vec2(p.x, p.y / max(tall, 0.001))) - radius) * max(tall, 0.2);
        float dist = (tall < 0.16) ? lineDist : min(ovalDist, lineDist + 0.02 * (1.0 - tall));
        // Slanted or worried: cut from above by a lid that falls toward the nose, or away from it.
        if (tall >= 0.16 && ((style > 0.5 && style < 1.5) || style > 5.5))
            dist = max(dist, (p.y - 0.3 * radius) + 0.85 * p.x * towardNose * ((style > 5.5) ? -1.0 : 1.0));
        return dist;
    }

    // The mouth, about its own middle: a crescent curving up (curve 1) or down (-1), or a level line (0); an "O"; a
    // grin, flat on top and round below; or a wavering line.
    float emissiveMouth(vec2 p, float curve, float style)
    {
        if (style > 0.5 && style < 1.5)
            return abs(length(p) - 0.075) - 0.026;
        if (style > 1.5 && style < 2.5)
        {
            vec2 halfSize = vec2(0.2, 0.15);
            vec2 q = p - vec2(0.0, 0.05);
            return max((length(q / halfSize) - 1.0) * halfSize.y, q.y);
        }
        if (style > 2.5)
        {
            float wave = 0.028 * sin(p.x * 42.0);
            float slope = 0.028 * 42.0 * cos(p.x * 42.0);
            return max(abs(p.y - wave) / sqrt(1.0 + slope * slope) - 0.02, abs(p.x) - 0.23);
        }
        const float HALF_WIDTH = 0.29;
        const float DEPTH = 0.115;
        float across = clamp(p.x / HALF_WIDTH, -1.0, 1.0);
        float arch = 1.0 - across * across;
        float middle = -curve * DEPTH * arch + 0.5 * curve * DEPTH;
        float halfThick = mix(0.02, 0.014 + 0.036 * arch, min(abs(curve), 1.0));
        return max(abs(p.y - middle) - halfThick, abs(p.x) - HALF_WIDTH);
    }
`;

// After <color_fragment> and the instance color: diffuseColor is the color the instance lights up in.
const FRAGMENT_GLSL = `
    ${INSTANCE_COLOR_FRAGMENT_GLSL}
    {
        float emissiveKind = vEmissiveGlyph.x;
        vec3 emissiveLight = diffuseColor.rgb * vEmissiveGlow;
        // Where on the square this is, from its middle, in world units, and what a pixel covers of each axis.
        vec2 emissiveAt = vEmissiveQuad.xy * vEmissiveOutline.xy;
        vec2 emissivePixel = max(fwidth(emissiveAt), vec2(0.00001));
        if (emissiveKind < 0.5)
        {
            float frequency = vEmissiveShape.x;
            float amplitude = vEmissiveShape.y;
            if (amplitude > 0.0)
            {
                // Each instance's own stretch of the glass.
                vec2 own = vEmissiveQuad.w * vec2(370.0, 590.0);
                vec2 slope = amplitude * glassSlope(emissiveAt * frequency + own,
                    0.5 * (emissivePixel.x + emissivePixel.y) * frequency);
                emissiveLight = glassGlow(emissiveLight, emissiveAt, 0.5 * vEmissiveOutline.xy, own, slope, vEmissiveToCamera);
            }

            vec2 inward = 0.5 * vEmissiveOutline.xy - abs(emissiveAt);
            vec2 outlineWidth = max(vec2(${GLARE_OUTLINE_WIDTH.toFixed(4)}),
                emissivePixel * ${GLARE_OUTLINE_MIN_PIXELS.toFixed(2)});
            vec2 pastOutline = smoothstep(outlineWidth - emissivePixel, outlineWidth, inward);
            diffuseColor.rgb = emissiveLight * (1.0 - vEmissiveOutline.z * (1.0 - pastOutline.x * pastOutline.y));
        }
        else
        {
            // In units of the square's height, about its middle.
            vec2 p = vec2(vEmissiveQuad.x * vEmissiveQuad.z, vEmissiveQuad.y);
            vec2 halfSize = vec2(0.5 * vEmissiveQuad.z, 0.5);
            float edge = max(fwidth(p.y), 0.0005);
            float time = emissiveTime + vEmissiveQuad.w * 17.0;
            float lit = 0.0;
            vec3 unlit = EMISSIVE_SCREEN_COLOR;

            if (emissiveKind < 1.5)
            {
                if (emissiveRoundBox(p, halfSize, 0.13) > 0.0)
                    discard;
                float animations = floor(vEmissiveGlyph.z / ${EMISSIVE_ANIMATION_STEP.toFixed(1)} + 0.001);
                float style = vEmissiveGlyph.z - animations * ${EMISSIVE_ANIMATION_STEP.toFixed(1)};
                bool blinks = mod(animations, 2.0) > 0.5;
                bool droops = mod(floor(animations / 2.0), 2.0) > 0.5;
                bool flickers = mod(floor(animations / 4.0), 2.0) > 0.5;

                float open = vEmissiveShape.x;
                if (droops)
                    open *= clamp(0.5 + 0.9 * sin(time * ${(2 * Math.PI / EMISSIVE_DROOP_SECONDS).toFixed(4)}), 0.0, 1.0);
                if (blinks && fract(time / (3.1 + 2.0 * vEmissiveQuad.w)) < ${EMISSIVE_BLINK_SECONDS.toFixed(2)} / 3.1)
                    open = 0.0;
                float glow = vEmissiveGlyph.w;
                if (flickers && fract(time / ${(2 * EMISSIVE_FLICKER_SECONDS).toFixed(2)}) > 0.5)
                    glow = 0.0;

                // Rounded, as interpolation can leave it a hair off the whole number, flipping its bits pixel by pixel.
                float marks = floor(vEmissiveShape.w + 0.5);
                bool tears = mod(marks, 2.0) > 0.5;
                bool blush = mod(floor(marks / 2.0), 2.0) > 0.5;
                bool wink = mod(floor(marks / 4.0), 2.0) > 0.5;
                bool askew = mod(floor(marks / 8.0), 2.0) > 0.5;
                bool glance = mod(floor(marks / 16.0), 2.0) > 0.5;

                vec2 gaze = glance ? vec2(0.07, 0.05) : vec2(0.0);
                vec2 leftEye = vec2(-0.24 * vEmissiveQuad.z, 0.12) + gaze;
                vec2 rightEye = vec2(0.24 * vEmissiveQuad.z, 0.12) + gaze;
                float leftSize = askew ? 1.3 : 1.0;
                float rightSize = askew ? 0.75 : 1.0;
                float dist = min(emissiveEye((p - leftEye) / leftSize, 1.0, open, style) * leftSize,
                    wink ? emissiveEye(p - rightEye, -1.0, 1.0, 3.0)
                        : emissiveEye((p - rightEye) / rightSize, -1.0, open, style) * rightSize);
                // A glance draws the mouth aside and shorter; askew, it is turned a little.
                vec2 mouthAt = p - vec2(glance ? 0.1 : 0.0, -0.2);
                if (askew)
                    mouthAt = mat2(0.97, -0.24, 0.24, 0.97) * mouthAt;
                if (glance)
                    mouthAt.x *= 1.8;
                dist = min(dist, emissiveMouth(mouthAt, vEmissiveShape.y, vEmissiveShape.z));
                for (int side = 0; side < 2; ++side)
                {
                    vec2 eye = (side == 0) ? leftEye : rightEye;
                    float outward = (side == 0) ? -1.0 : 1.0;
                    if (tears)
                    {
                        // A stream from under the eye's outer corner, and a drop running down it.
                        vec2 top = eye + vec2(0.07 * outward, -0.1);
                        float run = fract(time / ${EMISSIVE_TEAR_SECONDS.toFixed(2)} + 0.5 * float(side));
                        dist = min(dist, min(emissiveStroke(p, top, top + vec2(0.0, -0.13), 0.018),
                            length(p - top - vec2(0.0, -0.05 - 0.22 * run)) - 0.03));
                    }
                    if (blush)
                    {
                        // Three short strokes aslant on each cheek.
                        for (int i = 0; i < 3; ++i)
                        {
                            vec2 stroke = eye + vec2(0.05 * float(i - 1), -0.17);
                            dist = min(dist, emissiveStroke(p, stroke + vec2(-0.015, -0.024),
                                stroke + vec2(0.015, 0.024), 0.011));
                        }
                    }
                }
                // What is lit, and the glass's glow around it.
                lit = (1.0 - smoothstep(-edge, edge, dist)) + 0.22 * exp(-max(dist, 0.0) * 26.0);
                // Scan lines, faded out where they would be finer than the pixels showing them.
                float lines = 0.86 + 0.14 * sin(p.y * 6.2831853 * 30.0);
                lit *= glow * mix(1.0, lines, clamp(1.0 - edge * 60.0, 0.0, 1.0));
                unlit *= 1.0 - 0.35 * dot(p / halfSize, p / halfSize) * 0.5;
            }
            else
            {
                // The casing with its nub to the right, and three cells in it.
                vec2 casingMiddle = vec2(-0.07 * halfSize.x, 0.0);
                vec2 casingHalf = vec2(0.86 * halfSize.x, 0.42);
                float casing = emissiveRoundBox(p - casingMiddle, casingHalf, 0.1);
                float nub = emissiveRoundBox(p - vec2(0.89 * halfSize.x, 0.0), vec2(0.08 * halfSize.x, 0.17), 0.04);
                if (min(casing, nub) > 0.0)
                    discard;
                unlit = EMISSIVE_CASING_COLOR;
                vec2 inner = casingHalf - 0.09;
                float cellHalf = (inner.x - 0.06) / 3.0;
                for (int i = 0; i < 3; ++i)
                {
                    vec2 cellMiddle = casingMiddle + vec2((float(i) - 1.0) * (2.0 * cellHalf + 0.06), 0.0);
                    float cell = emissiveRoundBox(p - cellMiddle, vec2(cellHalf, inner.y), 0.03);
                    float inside = 1.0 - smoothstep(-edge, edge, cell);
                    unlit = mix(unlit, EMISSIVE_CELL_COLOR, inside);
                    if (float(i) < vEmissiveShape.w - 0.5)
                        lit = max(lit, inside);
                }
            }
            diffuseColor.rgb = unlit + emissiveLight * lit;
        }
    }
`;

// The caller binds the light block map's color uniform (see LightBlockMapMaterialUtil), which the glare is read from.
export default function installInstancedEmissiveShader(shader: THREE.WebGLProgramParametersWithUniforms)
{
    ReliefNoiseTextureUtil.bindUniform(shader);
    shader.uniforms.emissiveTime = emissiveTimeUniform;
    shader.uniforms.emissiveGlareOutlines = emissiveGlareOutlinesUniform;

    shader.vertexShader = VERTEX_PARS_GLSL + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
        "#include <project_vertex>",
        `
        #include <project_vertex>
        ${VERTEX_GLSL}
        `
    );

    shader.fragmentShader = FRAGMENT_PARS_GLSL + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
        "#include <color_fragment>",
        `
        #include <color_fragment>
        ${FRAGMENT_GLSL}
        `
    );
}
