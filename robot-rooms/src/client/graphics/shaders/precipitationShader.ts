import * as THREE from "three";
import { MAX_ROOM_Y } from "../../../shared/system/sharedConstants";
import { PRECIPITATION_AREA_MIN_X, PRECIPITATION_AREA_MIN_Z, PRECIPITATION_AREA_SIZE_X, PRECIPITATION_AREA_SIZE_Z,
    PRECIPITATION_BOTTOM_Y, PRECIPITATION_COVER_HEIGHT, PRECIPITATION_COVER_TEXEL, PRECIPITATION_COVER_TEXELS_PER_UNIT,
    PRECIPITATION_COVER_WIDTH, PRECIPITATION_FACE, PRECIPITATION_FLAG, PRECIPITATION_REFERENCE_Y, PRECIPITATION_TOP_Y }
    from "../precipitation/util/precipitationCoverUtil";
import { LIGHT_BLOCK_MAP_SAMPLE_PARS_GLSL } from "./lightBlockMapGLSL";
import { ATMOSPHERE_AIR_PARS_GLSL, ATMOSPHERE_FOG_TINT_HALF_LIGHT } from "./atmosphereGLSL";
import { ROOM_CELL_PARS_GLSL } from "./roomCellGLSL";

// Rain and snow, spliced into a stock PointsMaterial. Every drop or flake is one point, worked out in the vertex
// stage from the clock alone (see PrecipitationSystem): it falls along a straight slanted path to the first solid
// thing on it (see PrecipitationCoverUtil), carried off that path by the wavering wind and the room's streams, and
// for a moment after it lands the same point is what it leaves there. A point's three numbers are its own for good
// (when in the cycle it starts, how fast it falls, how it differs in look); where it falls is drawn anew each cycle.

// The streams (see PrecipitationStreamUtil) a program has room for.
export const MAX_PRECIPITATION_STREAMS = 32;

// The fastest drop falls this much faster than the slowest, as a share of the slowest's speed. All take the same
// time over a cycle, so the faster ones are done sooner and wait for the next.
export const PRECIPITATION_SPEED_SPREAD = 0.5;

// No point is drawn larger than this share of the view's height.
export const PRECIPITATION_MAX_POINT_SHARE = 0.3;

// How long a drop's streak is, as the time it takes the drop to fall along it.
const STREAK_SECONDS = 0.045;
// How much one drop or flake differs from the next: in size either way, and in brightness down from its color.
const SIZE_VARIANCE = 0.15;
const COLOR_VARIANCE = 0.14;
// How opaque each thing drawn is at its most.
const STREAK_OPACITY = 0.5;
const FLAKE_OPACITY = 0.9;
const RING_OPACITY = 0.6;
const PATCH_OPACITY = 0.85;
// What falls fades in over this much of its fall from the top, out over this much above the bottom, and out
// toward the edge of where it is made.
const FADE_IN_HEIGHT = 1.5;
const FADE_OUT_HEIGHT = 2;
const EDGE_FADE_WIDTH = 2;
// A drop or a flake this near the camera fades out, so that none fills the screen. What one left on a surface
// stays until it is this share as near: it lies flat, often at the feet of whoever looks.
const NEAR_FADE_START = 0.4;
const NEAR_FADE_END = 1.6;
const LANDED_NEAR_FADE_SHARE = 0.3;
// Nothing is drawn thinner than this many pixels: what would be is drawn that thin and fainter.
const MIN_STREAK_PIXELS = 1;
const MIN_FLAKE_PIXELS = 1.5;
// The gusts of a wavering wind come as waves across the room, this many radians to a world unit along x and z for
// each of the two ways it sways, with each drop this share of a turn out of step with its neighbors.
const GUST_WAVES = [0.21, 0.13, -0.11, 0.19];
const GUST_SCATTER = 0.12;
// A stream that blows upward pushes the rain that falls into it out past its rim by this much, and each drop by up to
// this many times as much again, so that what it parts doesn't come down as a sheet round it.
const STREAM_RIM = 0.12;
const STREAM_RIM_SCATTER = 3;
// Snow it throws up instead. Its wind swells as it goes, as its puffs do: this much farther out for each unit up.
const LIFT_SPREAD = 0.4;
// It throws a flake for this many times as long as its wind at the face would take to its end, to somewhere between
// this share of its reach and all of it, and outward to past its rim by the first of these and up to the second more.
const LIFT_PACE = 1.4;
const LIFT_LOWEST_TOP = 0.75;
const LIFT_RIM = 0.1;
const LIFT_RIM_SCATTER = 1.2;
// The flake goes outward for this many times as long as it is thrown up, so that it comes over in an arc.
const LIFT_PUSH_LAG = 1.3;
// How near the face a flake may be caught: this, and as far again as it falls in this many seconds, which it does
// while the wind takes hold of it.
const LIFT_CLEARANCE = 0.3;
const LIFT_CLEARANCE_SECONDS = 0.12;
// The share of a throw a flake must be in the stream for to be thrown in full: one the room's wind has taken out of it
// sooner is thrown by as much less.
const LIFT_HELD_SHARE = 0.6;
// A flake that has no time left to reach the ground, or no way down, melts away in the air over this long, and over no
// more than this share of the time since it was caught.
const MELT_SECONDS = 1.6;
const MELT_SHARE = 0.65;
// What a drop or a flake leaves is drawn only where the surface it landed on is this near to where it stopped: a
// face seen from above, or one standing in the wind (whose height along a path changes fast).
const LANDING_TOLERANCE = 0.06;
const ACROSS_LANDING_TOLERANCE = 0.5;

const f = (n: number): string => n.toFixed(4);
const T = PRECIPITATION_COVER_TEXEL;
const CHANNELS = ["r", "g", "b", "a"];

const PRECIPITATION_VERTEX_PARS_GLSL = `
    ${LIGHT_BLOCK_MAP_SAMPLE_PARS_GLSL}
    // (whole cycles so far, share of this one, seconds in a cycle, share of a cycle what lands is shown for)
    uniform vec4 precipitationCycle;
    // (x and z gained for each unit fallen, 1 for rain or 2 for snow, 1 if anything carries a drop off its path)
    uniform vec4 precipitationFall;
    // (a drop's width or a flake's diameter, how much of the lamps' hue it takes, the radius of what lands)
    uniform vec3 precipitationLook;
    uniform vec3 precipitationColor;
    // The wavering wind: the angles it has reached (gusts along x and z, then flutter), their rates, and how far
    // each carries a drop (gusts, flutter). Advanced on the CPU.
    uniform vec4 precipitationSway;
    uniform vec4 precipitationSwayRate;
    uniform vec2 precipitationSwayReach;
    // (half the view's width and height in pixels, the largest point in pixels)
    uniform vec3 precipitationView;
    uniform highp sampler2D precipitationCover;
    // Whether the room's roof is drawn (see RoofViewUtil).
    uniform bool precipitationRoofShown;
    // The room's streams: each one's box (with its wind speed at the face, and its range), the middle of the face
    // it leaves, and the way it blows.
    uniform int precipitationStreamCount;
    uniform vec4 precipitationStreamMin[${MAX_PRECIPITATION_STREAMS}];
    uniform vec4 precipitationStreamMax[${MAX_PRECIPITATION_STREAMS}];
    uniform vec4 precipitationStreamFace[${MAX_PRECIPITATION_STREAMS}];
    uniform vec4 precipitationStreamWay[${MAX_PRECIPITATION_STREAMS}];
    #if defined(USE_FOG) && !defined(FOG_EXP2)
        uniform float fogNear;
        uniform float fogFar;
    #endif
    ${ATMOSPHERE_AIR_PARS_GLSL}
    ${ROOM_CELL_PARS_GLSL}

    varying vec4 vPrecipitationColor;
    varying vec4 vPrecipitationShape;
    // (what is drawn: 1 a streak, 2 a flake, 3 a ring, 4 a patch; how far through its time; a number of its own;
    // the point's size in pixels)
    varying vec4 vPrecipitationInfo;

    const float PRECIPITATION_TOP_Y = ${f(PRECIPITATION_TOP_Y)};
    const float PRECIPITATION_BOTTOM_Y = ${f(PRECIPITATION_BOTTOM_Y)};
    const float PRECIPITATION_REFERENCE_Y = ${f(PRECIPITATION_REFERENCE_Y)};
    const float PRECIPITATION_FALL_SPAN = ${f(PRECIPITATION_TOP_Y - PRECIPITATION_BOTTOM_Y)};
    const vec2 PRECIPITATION_AREA_MIN = vec2(${f(PRECIPITATION_AREA_MIN_X)}, ${f(PRECIPITATION_AREA_MIN_Z)});
    const vec2 PRECIPITATION_AREA_SIZE = vec2(${f(PRECIPITATION_AREA_SIZE_X)}, ${f(PRECIPITATION_AREA_SIZE_Z)});
    const float PRECIPITATION_ROOF_Y = ${f(MAX_ROOM_Y)};
    const ivec2 PRECIPITATION_LAST_TEXEL = ivec2(${PRECIPITATION_COVER_WIDTH - 1}, ${PRECIPITATION_COVER_HEIGHT - 1});
    const float PRECIPITATION_TAU = 6.28318530718;
    const float PRECIPITATION_LAMP_TINT_HALF_LIGHT = ${f(ATMOSPHERE_FOG_TINT_HALF_LIGHT)};
    const float PRECIPITATION_DISPLAY_GAMMA = 2.2;

    // What one vertex has worked out, for the stages of main() after the one that works it out.
    float precipitationDrawn;
    vec3 precipitationAxisA;
    vec3 precipitationAxisB;
    vec4 precipitationTint;
    float precipitationSize;
    float precipitationProgress;
    // Its own steps out of time with the wind's sway, and how each stream carries it: from when in its cycle, for
    // how long, how far across the ground at the very most, and how fast it nears that (per cycle).
    vec4 precipitationSwayOffset;
    float precipitationStreamStart[${MAX_PRECIPITATION_STREAMS}];
    float precipitationStreamSpan[${MAX_PRECIPITATION_STREAMS}];
    float precipitationStreamRate[${MAX_PRECIPITATION_STREAMS}];
    vec2 precipitationStreamPush[${MAX_PRECIPITATION_STREAMS}];
    // How an upward stream throws a flake: from when in its cycle (past its end if none does), for how long, how much
    // higher than it would be otherwise, how far across the ground, and whether that leaves it a way down.
    float precipitationLiftStart;
    float precipitationLiftSpan;
    float precipitationLiftHeight;
    vec2 precipitationLiftPush;
    bool precipitationLiftComesDown;

    struct PrecipitationHit
    {
        float height; // where the path stops
        int face;
        bool seen; // whether what lands there is drawn
        bool isObject; // rather than a block
        float plane; // of a face standing in the wind: its x or z
    };

    uint precipitationHash(uint x)
    {
        x ^= x >> 16u;
        x *= 0x7feb352du;
        x ^= x >> 15u;
        x *= 0x846ca68bu;
        x ^= x >> 16u;
        return x;
    }

    // The next of a run of numbers from 0 up to 1.
    float precipitationDraw(inout uint state)
    {
        state = precipitationHash(state + 0x9e3779b9u);
        return float(state >> 8u) * (1.0 / 16777216.0);
    }

    // Whether a face seen from above is drawn: any but the room's roof and what stands on it, while that isn't.
    bool precipitationTopIsDrawn(float height)
    {
        return precipitationRoofShown || height < PRECIPITATION_ROOF_Y - 0.001;
    }

    // What the path that crosses the reference height at a point meets first (see PrecipitationCoverUtil). The
    // map holds it for the path through a texel's middle; this one is told from the face that one met: where it
    // crosses the face's plane, or, past the face's edges, what lies over or under them.
    PrecipitationHit precipitationHitAt(vec2 line)
    {
        ivec2 texel = clamp(ivec2(floor((line - PRECIPITATION_AREA_MIN) * ${f(PRECIPITATION_COVER_TEXELS_PER_UNIT)})),
            ivec2(0), PRECIPITATION_LAST_TEXEL);
        vec4 cover = texelFetch(precipitationCover, texel, 0);
        int code = int(cover.${CHANNELS[T.code]} + 0.5);
        PrecipitationHit hit;
        hit.face = code & 3;
        hit.seen = (code & ${PRECIPITATION_FLAG.unseen}) == 0;
        hit.isObject = (code & ${PRECIPITATION_FLAG.object}) != 0;
        hit.plane = cover.${CHANNELS[T.plane]};
        if (hit.face == ${PRECIPITATION_FACE.none})
        {
            hit.height = PRECIPITATION_BOTTOM_Y;
            hit.seen = false;
            return hit;
        }
        if (hit.face == ${PRECIPITATION_FACE.top})
        {
            hit.height = hit.plane;
            hit.seen = precipitationTopIsDrawn(hit.height);
            return hit;
        }

        float low = cover.${CHANNELS[T.low]};
        float high = cover.${CHANNELS[T.high]};
        float along = (hit.face == ${PRECIPITATION_FACE.acrossX}) ? line.x : line.y;
        float slant = (hit.face == ${PRECIPITATION_FACE.acrossX}) ? precipitationFall.x : precipitationFall.y;
        hit.height = (abs(slant) > 0.00001) ? PRECIPITATION_REFERENCE_Y - (hit.plane - along) / slant : high + 1.0;
        if (hit.height > high)
        {
            hit.seen = (code & ${PRECIPITATION_FLAG.landsOver}) != 0 && precipitationTopIsDrawn(high);
            hit.height = high;
            hit.face = ${PRECIPITATION_FACE.top};
        }
        else if (hit.height < low)
        {
            hit.seen = (code & ${PRECIPITATION_FLAG.landsUnder}) != 0;
            hit.height = low;
            hit.face = ${PRECIPITATION_FACE.top};
        }
        return hit;
    }

    // How high the blocks over a path are, if there are any. An object over it may move away again, and what a stream
    // does with a flake must not change with that while the flake is in the air.
    float precipitationRoofAt(vec2 line)
    {
        PrecipitationHit hit = precipitationHitAt(line);
        return hit.isObject ? PRECIPITATION_BOTTOM_Y : hit.height;
    }

    // Where the path that crosses the reference height at a point starts.
    vec3 precipitationStartOf(vec2 line)
    {
        vec2 start = line - precipitationFall.xy * (PRECIPITATION_TOP_Y - PRECIPITATION_REFERENCE_Y);
        return vec3(start.x, PRECIPITATION_TOP_Y, start.y);
    }

    // Where each stream has hold of the straight path this drop would fall along, and how it carries it. One that
    // blows across the room takes it along, ever slower as its wind falls off toward the end of its range, so that
    // what it carries nears that end and never gathers there; one that blows upward parts the rain that falls into
    // it, outward to a little past its rim (for snow, see precipitationEnterLift). Returns how far they carry it at
    // the very most.
    float precipitationEnterStreams(vec3 start, vec3 perCycle, bool snow)
    {
        float farthest = 0.0;
        // A path along an axis is taken as one that all but is, which the division below needs.
        vec3 safe = mix(perCycle, vec3(0.000001), lessThan(abs(perCycle), vec3(0.000001)));
        for (int i = 0; i < precipitationStreamCount; ++i)
        {
            vec3 boxMin = precipitationStreamMin[i].xyz;
            vec3 boxMax = precipitationStreamMax[i].xyz;
            vec3 throughMin = (boxMin - start) / safe;
            vec3 throughMax = (boxMax - start) / safe;
            vec3 entering = min(throughMin, throughMax);
            vec3 leaving = max(throughMin, throughMax);
            float enter = max(max(entering.x, entering.y), max(entering.z, 0.0));
            float span = min(min(leaving.x, leaving.y), min(leaving.z, 1.0)) - enter;
            precipitationStreamStart[i] = enter;
            precipitationStreamSpan[i] = 0.0;
            precipitationStreamRate[i] = 0.0;
            precipitationStreamPush[i] = vec2(0.0);
            vec3 way = precipitationStreamWay[i].xyz;
            if (span <= 0.0 || (snow && way.y > 0.5))
                continue;

            vec3 face = precipitationStreamFace[i].xyz;
            vec3 entry = start + perCycle * enter;
            float range = precipitationStreamMax[i].w;
            float windPerCycle = precipitationStreamMin[i].w * precipitationCycle.z;
            if (abs(way.y) < 0.5)
            {
                float fromFace = dot(entry - face, way);
                float most = range - fromFace;
                // Where a block ends the stream short of its range, what it carries stops there.
                float reach = max(dot(boxMin - face, way), dot(boxMax - face, way)) - fromFace;
                if (most < 0.001 || reach <= 0.0)
                    continue;
                precipitationStreamPush[i] = way.xz * most;
                precipitationStreamRate[i] = windPerCycle / range;
                precipitationStreamSpan[i] = (reach < most)
                    ? min(span, -log(1.0 - reach / most) / precipitationStreamRate[i]) : span;
            }
            else
            {
                vec2 fromAxis = entry.xz - face.xz;
                float across = length(fromAxis);
                vec2 outward = (across > 0.001) ? fromAxis / across : vec2(1.0, 0.0);
                vec2 toRim = (0.5 * (boxMax.xz - boxMin.xz) - fromAxis * sign(outward))
                    / max(abs(outward), vec2(0.0001));
                float most = min(toRim.x, toRim.y) + ${f(STREAM_RIM)} * (1.0 + ${f(STREAM_RIM_SCATTER)} * position.z);
                float midway = dot(entry + perCycle * (0.5 * span) - face, way);
                precipitationStreamPush[i] = outward * most;
                precipitationStreamRate[i] = windPerCycle * clamp(1.0 - midway / range, 0.0, 1.0) / most;
                precipitationStreamSpan[i] = span;
            }
            farthest += length(precipitationStreamPush[i]);
        }
        return farthest;
    }

    // How much higher a stream has thrown the flake by a point of its cycle: fast at first, then ever slower.
    float precipitationLiftAt(float phase)
    {
        float t = clamp((phase - precipitationLiftStart) / precipitationLiftSpan, 0.0, 1.0);
        float left = 1.0 - t;
        return precipitationLiftHeight * (1.0 - left * left * left * (1.0 + 3.0 * t));
    }

    // How far off its straight path the drop is at a point of its cycle, seen from the point it is at now. One thrown
    // up is on another path as well: the wind goes on taking it across the ground while it isn't falling.
    vec2 precipitationShiftAt(float phase, float phaseNow)
    {
        vec4 angle = precipitationSway + precipitationSwayRate * ((phase - phaseNow) * precipitationCycle.z)
            + precipitationSwayOffset;
        vec2 shift = precipitationSwayReach.x * sin(angle.xy) + precipitationSwayReach.y * sin(angle.zw);
        for (int i = 0; i < precipitationStreamCount; ++i)
        {
            // Thrown up before it came to a stream, it never does.
            if (precipitationStreamStart[i] < precipitationLiftStart)
            {
                shift += precipitationStreamPush[i] * (1.0 - exp(-precipitationStreamRate[i]
                    * clamp(phase - precipitationStreamStart[i], 0.0, precipitationStreamSpan[i])));
            }
        }
        return shift + precipitationFall.xy * precipitationLiftAt(phase) + precipitationLiftPush
            * smoothstep(0.0, ${f(LIFT_PUSH_LAG)} * precipitationLiftSpan, phase - precipitationLiftStart);
    }

    // The paths that cross a stream blowing upward, by where they cross the reference height: the middle of them (xy),
    // and how far from it they go (zw).
    vec4 precipitationLiftPaths(int stream)
    {
        vec3 size = precipitationStreamMax[stream].xyz - precipitationStreamMin[stream].xyz;
        float middleY = precipitationStreamMin[stream].y + 0.5 * size.y;
        return vec4(precipitationStreamFace[stream].xz + precipitationFall.xy * (middleY - PRECIPITATION_REFERENCE_Y),
            0.5 * size.xz + ${f(LIFT_SPREAD)} * size.y + 0.5 * size.y * abs(precipitationFall.xy));
    }

    // From when in its cycle, and until when, a path is in the wind of such a stream: never, where the second is no
    // later than the first.
    vec2 precipitationInsideLift(int stream, vec2 line, vec3 perCycle)
    {
        vec3 size = precipitationStreamMax[stream].xyz - precipitationStreamMin[stream].xyz;
        vec3 start = precipitationStartOf(line) - precipitationStreamFace[stream].xyz;
        // How far out of each of the stream's four sides the path starts, and how much farther out a cycle takes it.
        vec4 outside = vec4(start.xz, -start.xz) - 0.5 * size.xzxz - ${f(LIFT_SPREAD)} * start.y;
        vec4 rate = vec4(perCycle.xz, -perCycle.xz) - ${f(LIFT_SPREAD)} * perCycle.y;
        rate = mix(rate, vec4(0.000001), lessThan(abs(rate), vec4(0.000001)));
        vec4 crossing = -outside / rate;
        vec4 entering = mix(vec4(0.0), crossing, lessThan(rate, vec4(0.0)));
        vec4 leaving = mix(vec4(1.0), crossing, greaterThan(rate, vec4(0.0)));
        float lowest = ${f(LIFT_CLEARANCE)} - ${f(LIFT_CLEARANCE_SECONDS)} * perCycle.y / precipitationCycle.z;
        return vec2(
            max(max(max(entering.x, entering.y), max(entering.z, entering.w)), (size.y - start.y) / perCycle.y),
            min(min(min(leaving.x, leaving.y), min(leaving.z, leaving.w)), (lowest - start.y) / perCycle.y));
    }

    // The flake falls some way into a stream that blows upward, each its own, and is caught there: thrown up toward
    // the stream's end and outward from its middle, past its rim, whence it falls on beside it. With no way down there
    // (under a roof, or into another such stream), it melts away above. strays: how far off its path it may be.
    void precipitationEnterLift(vec2 line, vec3 perCycle, float strays, float phaseNow, inout uint state)
    {
        // More of them deep than not, so that most have a good way to rise.
        float depthShare = sqrt(precipitationDraw(state));
        float topShare = mix(${f(LIFT_LOWEST_TOP)}, 1.0, precipitationDraw(state));
        float pastRim = ${f(LIFT_RIM)} + ${f(LIFT_RIM_SCATTER)} * precipitationDraw(state);
        float fallPerCycle = -perCycle.y;

        int by = -1;
        float caught = 1.0;
        vec2 path = line;
        for (int i = 0; i < precipitationStreamCount; ++i)
        {
            vec4 paths = precipitationLiftPaths(i);
            if (precipitationStreamWay[i].y < 0.5 || any(greaterThan(abs(line - paths.xy), paths.zw + strays)))
                continue;
            // The path it is on by the time it is as low as the stream gets.
            float atTop = max(0.0, (PRECIPITATION_TOP_Y - precipitationStreamMax[i].y) / fallPerCycle);
            vec2 pathThere = line + precipitationShiftAt(atTop, phaseNow);
            vec2 inside = precipitationInsideLift(i, pathThere, perCycle);
            float at = mix(inside.x, inside.y, depthShare);
            if (inside.x < inside.y && at < caught
                && precipitationRoofAt(pathThere) <= PRECIPITATION_TOP_Y - fallPerCycle * inside.x)
            {
                by = i;
                caught = at;
                path = pathThere;
            }
        }
        if (by < 0)
            return;

        vec3 face = precipitationStreamFace[by].xyz;
        vec4 paths = precipitationLiftPaths(by);
        vec3 from = precipitationStartOf(path) + perCycle * caught - face;
        float reach = precipitationStreamMax[by].y - face.y;
        float rise = max(0.0, reach * topShare - from.y);
        float seconds = ${f(LIFT_PACE)} * reach / precipitationStreamMin[by].w;
        // One that the room's wind takes out of the stream sooner is thrown by as much less.
        vec2 slant = precipitationFall.xy;
        float fallSpeed = fallPerCycle / precipitationCycle.z;
        vec2 halfWidth = paths.zw - 0.5 * reach * abs(slant);
        vec2 toLeave = (halfWidth - from.xz * sign(slant)) / max(abs(slant) * fallSpeed, vec2(0.00001));
        float share = clamp(min(toLeave.x, toLeave.y) / (${f(LIFT_HELD_SHARE)} * seconds), 0.05, 1.0);
        precipitationLiftStart = caught;
        precipitationLiftSpan = share * seconds / precipitationCycle.z;
        // What it falls meanwhile is made up for, so that any wind lifts any flake.
        precipitationLiftHeight = share * (rise + 0.8 * fallSpeed * seconds);

        path += slant * precipitationLiftHeight;
        vec2 fromMiddle = path - paths.xy;
        vec2 outward = normalize(fromMiddle / (paths.zw * paths.zw) + vec2(0.0001, 0.0));
        vec2 toRim = (paths.zw - fromMiddle * sign(outward)) / max(abs(outward), vec2(0.0001));
        vec2 push = share * (max(0.0, min(toRim.x, toRim.y)) + pastRim) * outward;

        // No farther than the sky is open at the height it gets to.
        float top = face.y + from.y + share * rise;
        float open = 0.0;
        for (int i = 1; i <= 4 && precipitationRoofAt(path + push * (0.25 * float(i))) < top; ++i)
            open = 0.25 * float(i);
        precipitationLiftPush = push * open;
        precipitationLiftComesDown = open == 1.0;
        for (int i = 0; i < precipitationStreamCount; ++i)
        {
            if (i == by || precipitationStreamWay[i].y < 0.5)
                continue;
            vec2 inside = precipitationInsideLift(i, path + push, perCycle);
            if (max(inside.x, (PRECIPITATION_TOP_Y - top) / fallPerCycle) < inside.y)
                precipitationLiftComesDown = false;
        }
    }

    // How fast it is being carried off that path now, in world units per second.
    vec2 precipitationCarryAt(float phaseNow)
    {
        vec4 angle = precipitationSway + precipitationSwayOffset;
        vec2 carry = precipitationSwayReach.x * precipitationSwayRate.xy * cos(angle.xy)
            + precipitationSwayReach.y * precipitationSwayRate.zw * cos(angle.zw);
        for (int i = 0; i < precipitationStreamCount; ++i)
        {
            float into = phaseNow - precipitationStreamStart[i];
            if (into > 0.0 && into < precipitationStreamSpan[i])
            {
                carry += precipitationStreamPush[i] * (precipitationStreamRate[i]
                    * exp(-precipitationStreamRate[i] * into) / precipitationCycle.z);
            }
        }
        return carry;
    }

    // Where this point is now, and what it is: nothing (it waits for its next cycle, or is under cover), a drop or a
    // flake in the air, or what one has just left where it landed.
    vec3 precipitationCompute()
    {
        precipitationDrawn = 0.0;
        precipitationAxisA = vec3(0.0);
        precipitationAxisB = vec3(0.0);
        precipitationTint = vec4(0.0);
        precipitationProgress = 0.0;
        bool snow = precipitationFall.z > 1.5;
        float own = position.z;
        precipitationSize = precipitationLook.x * (1.0 + ${f(SIZE_VARIANCE)} * (2.0 * own - 1.0));

        float turn = precipitationCycle.y + position.x;
        uint cycle = uint(precipitationCycle.x) + ((turn >= 1.0) ? 1u : 0u);
        float phase = turn - floor(turn);
        uint state = precipitationHash(uint(gl_VertexID) * 2654435769u ^ precipitationHash(cycle));
        vec2 line = PRECIPITATION_AREA_MIN;
        line.x += PRECIPITATION_AREA_SIZE.x * precipitationDraw(state);
        line.y += PRECIPITATION_AREA_SIZE.y * precipitationDraw(state);

        vec2 slant = precipitationFall.xy;
        float fallPerCycle = PRECIPITATION_FALL_SPAN * (1.0 + ${f(PRECIPITATION_SPEED_SPREAD)} * position.y);
        PrecipitationHit hit = precipitationHitAt(line);
        float hitPhase = (PRECIPITATION_TOP_Y - hit.height) / fallPerCycle;
        precipitationLiftStart = 2.0;
        precipitationLiftSpan = 1.0;
        precipitationLiftHeight = 0.0;
        precipitationLiftPush = vec2(0.0);
        precipitationLiftComesDown = true;
        bool carried = precipitationFall.w > 0.5;
        if (carried)
        {
            precipitationSwayOffset = vec4(dot(line, vec2(${f(GUST_WAVES[0])}, ${f(GUST_WAVES[1])})),
                dot(line, vec2(${f(GUST_WAVES[2])}, ${f(GUST_WAVES[3])})), 0.0, 0.0);
            precipitationSwayOffset.x += PRECIPITATION_TAU * ${f(GUST_SCATTER)} * precipitationDraw(state);
            precipitationSwayOffset.y += PRECIPITATION_TAU * ${f(GUST_SCATTER)} * precipitationDraw(state);
            precipitationSwayOffset.z = PRECIPITATION_TAU * precipitationDraw(state);
            precipitationSwayOffset.w = PRECIPITATION_TAU * precipitationDraw(state);
            vec3 perCycle = vec3(slant.x, -1.0, slant.y) * fallPerCycle;
            float strays = precipitationSwayReach.x + precipitationSwayReach.y
                + precipitationEnterStreams(precipitationStartOf(line), perCycle, snow);
            if (snow)
                precipitationEnterLift(line, perCycle, strays, phase, state);
            // Carried off its path, it lands where the path it is on by then does.
            hit = precipitationHitAt(line
                + precipitationShiftAt(hitPhase + precipitationLiftHeight / fallPerCycle, phase));
            hitPhase = (PRECIPITATION_TOP_Y + precipitationLiftHeight - hit.height) / fallPerCycle;
            if (precipitationLiftStart < 1.0
                && (!precipitationLiftComesDown || hitPhase + precipitationCycle.w > 1.0))
            {
                // It melts away in the air instead: by the end of its cycle, or as it would start to fall again.
                hitPhase = min(1.0, precipitationLiftComesDown ? hitPhase
                    : precipitationLiftStart + 1.1 * precipitationLiftSpan);
                hit.seen = false;
                float melting = min(${f(MELT_SECONDS)} / precipitationCycle.z,
                    ${f(MELT_SHARE)} * (hitPhase - precipitationLiftStart));
                precipitationSize *= smoothstep(0.0, melting, hitPhase - phase);
            }
        }

        vec3 worldPos = vec3(0.0);
        vec2 at = line;
        float opacity;
        if (phase < hitPhase)
        {
            float y = PRECIPITATION_TOP_Y - fallPerCycle * phase + precipitationLiftAt(phase);
            vec2 wind = slant * fallPerCycle / precipitationCycle.z;
            if (carried)
            {
                at += precipitationShiftAt(phase, phase);
                // Nothing is drawn where the sky doesn't reach, wherever it was carried.
                if (y <= precipitationHitAt(at).height)
                    return worldPos;
                wind += precipitationCarryAt(phase);
            }
            float belowReference = PRECIPITATION_REFERENCE_Y - y;
            worldPos = vec3(at.x + slant.x * belowReference, y, at.y + slant.y * belowReference);
            precipitationAxisA = vec3(wind.x, -fallPerCycle / precipitationCycle.z, wind.y)
                * ${f(0.5 * STREAK_SECONDS)};
            precipitationDrawn = snow ? 2.0 : 1.0;
            opacity = (snow ? ${f(FLAKE_OPACITY)} : ${f(STREAK_OPACITY)})
                * smoothstep(0.0, ${f(FADE_IN_HEIGHT)}, PRECIPITATION_TOP_Y - y)
                * smoothstep(0.0, ${f(FADE_OUT_HEIGHT)}, y - PRECIPITATION_BOTTOM_Y);
        }
        else if (hit.seen && phase < hitPhase + precipitationCycle.w)
        {
            if (carried)
            {
                at += precipitationShiftAt(hitPhase, phase);
                PrecipitationHit landing = precipitationHitAt(at);
                float tolerance = (landing.face == ${PRECIPITATION_FACE.top})
                    ? ${f(LANDING_TOLERANCE)} : ${f(ACROSS_LANDING_TOLERANCE)};
                if (!landing.seen || abs(landing.height - hit.height) > tolerance)
                    return worldPos;
                hit = landing;
            }
            float belowReference = PRECIPITATION_REFERENCE_Y - hit.height;
            worldPos = vec3(at.x + slant.x * belowReference, hit.height, at.y + slant.y * belowReference);
            // The face's own two axes, and the way it faces: up, or into the wind.
            vec3 facing = vec3(0.0, 1.0, 0.0);
            precipitationAxisA = vec3(1.0, 0.0, 0.0);
            precipitationAxisB = vec3(0.0, 0.0, 1.0);
            if (hit.face == ${PRECIPITATION_FACE.acrossX})
            {
                worldPos.x = hit.plane;
                facing = vec3(-sign(slant.x), 0.0, 0.0);
                precipitationAxisA = vec3(0.0, 1.0, 0.0);
            }
            else if (hit.face == ${PRECIPITATION_FACE.acrossZ})
            {
                worldPos.z = hit.plane;
                facing = vec3(0.0, 0.0, -sign(slant.y));
                precipitationAxisB = vec3(0.0, 1.0, 0.0);
            }
            if (dot(facing, cameraPosition - worldPos) <= 0.0)
                return worldPos;
            precipitationProgress = (phase - hitPhase) / precipitationCycle.w;
            precipitationDrawn = snow ? 4.0 : 3.0;
            opacity = snow ? ${f(PATCH_OPACITY)} : ${f(RING_OPACITY)};
        }
        else
        {
            return worldPos;
        }

        vec2 fromEdge = min(line - PRECIPITATION_AREA_MIN, PRECIPITATION_AREA_MIN + PRECIPITATION_AREA_SIZE - line);
        float nearFade = (precipitationDrawn > 2.5) ? ${f(LANDED_NEAR_FADE_SHARE)} : 1.0;
        opacity *= (1.0 - 0.25 * fract(own * 3.7))
            * smoothstep(0.0, ${f(EDGE_FADE_WIDTH)}, min(fromEdge.x, fromEdge.y))
            * smoothstep(${f(NEAR_FADE_START)} * nearFade, ${f(NEAR_FADE_END)} * nearFade,
                distance(worldPos, cameraPosition));

        vec3 color = precipitationColor * (1.0 - ${f(COLOR_VARIANCE)} * fract(own * 7.13));
        // It takes the lamp light it falls through as lit particles do (see particleShader): the lamps' hue over
        // its own color, in display space. Skipped while the room has no lamp.
        if (precipitationLook.y > 0.0)
        {
            float openness;
            vec3 lamp = lightBlockMapLightAt(worldPos, openness);
            float peak = max(lamp.r, max(lamp.g, lamp.b));
            float amount = peak / (peak + PRECIPITATION_LAMP_TINT_HALF_LIGHT);
            vec3 shown = pow(color, vec3(1.0 / PRECIPITATION_DISPLAY_GAMMA))
                + lamp / max(peak, 0.0001) * (amount * precipitationLook.y);
            color = pow(shown / max(1.0, max(shown.r, max(shown.g, shown.b))), vec3(PRECIPITATION_DISPLAY_GAMMA));
        }
        precipitationTint = vec4(color, opacity);
        return worldPos;
    }

    // Whether the room shows what falls at a place, where all outside it is one color: inside it, or through an opening.
    bool precipitationIsShownAt(vec3 place)
    {
        if (!roomOutsideIsPlain)
            return true;
        // (A streak is drawn as far off as its middle is, so from outside, one that stands out of the room would show over
        // what hides it.)
        float rise = roomHasInside(cameraPosition) ? 0.0
            : (precipitationDrawn < 1.5) ? abs(precipitationAxisA.y) : precipitationSize;
        if (roomHasInside(place) && place.y + rise < roomCellsTop)
            return true;
        float leave;
        return roomIsLeftThroughOpening(cameraPosition, place - cameraPosition, leave) && leave < 1.0;
    }
`;

// In place of the stock point size, once the point is projected: its size on the screen, and the shape its
// fragments draw in it, in pixels from its middle. A point that draws nothing is put out of view. Fog thins it
// here rather than painting it in the fog's color, as it does anything it only partly hides.
const PRECIPITATION_POINT_VERTEX_GLSL = `
    gl_PointSize = 1.0;
    vPrecipitationColor = precipitationTint;
    vPrecipitationShape = vec4(0.0);
    vPrecipitationInfo = vec4(0.0);
    float precipitationDepth = -mvPosition.z;
    #if defined(USE_FOG) && !defined(FOG_EXP2)
        vPrecipitationColor.a *= 1.0
            - smoothstep(fogNear, fogFar, precipitationDepth * atmosphereAirShare(transformed));
    #endif
    float precipitationPixels = 0.0;
    if (precipitationDrawn > 0.5 && precipitationDepth > 0.0 && vPrecipitationColor.a > 0.003)
    {
        vec2 precipitationHalfView = precipitationView.xy;
        float precipitationPixelsPerUnit = precipitationHalfView.y * projectionMatrix[1][1] / precipitationDepth;
        if (precipitationDrawn < 1.5)
        {
            // A streak along the drop's motion, as the camera sees it.
            vec4 viewHalf = vec4(mat3(viewMatrix) * precipitationAxisA, 0.0);
            vec4 head = projectionMatrix * (mvPosition + viewHalf);
            vec4 tail = projectionMatrix * (mvPosition - viewHalf);
            vec2 halfLine = 0.5 * (head.xy / max(head.w, 0.01) - tail.xy / max(tail.w, 0.01)) * precipitationHalfView;
            float width = precipitationSize * precipitationPixelsPerUnit;
            vPrecipitationColor.a *= min(1.0, width / ${f(MIN_STREAK_PIXELS)});
            width = max(width, ${f(MIN_STREAK_PIXELS)});
            float reach = max(abs(halfLine.x), abs(halfLine.y));
            float most = 0.5 * (precipitationView.z - width - 2.0);
            if (reach > most)
                halfLine *= max(most, 0.0) / reach;
            precipitationPixels = 2.0 * max(abs(halfLine.x), abs(halfLine.y)) + width + 2.0;
            vPrecipitationShape = vec4(halfLine, 0.5 * width, 0.0);
        }
        else if (precipitationDrawn < 2.5)
        {
            float width = precipitationSize * precipitationPixelsPerUnit;
            float share = min(1.0, width / ${f(MIN_FLAKE_PIXELS)});
            vPrecipitationColor.a *= share * share;
            precipitationPixels = min(max(width, ${f(MIN_FLAKE_PIXELS)}) + 1.0, precipitationView.z);
        }
        else
        {
            // What it left lies flat on the face: a circle there is an ellipse on the screen, told by where the
            // face's two axes go.
            float radius = precipitationLook.z;
            vec2 middle = gl_Position.xy / gl_Position.w;
            vec4 alongA = projectionMatrix * (mvPosition + vec4(mat3(viewMatrix) * precipitationAxisA * radius, 0.0));
            vec4 alongB = projectionMatrix * (mvPosition + vec4(mat3(viewMatrix) * precipitationAxisB * radius, 0.0));
            vec2 a = (alongA.xy / max(alongA.w, 0.01) - middle) * precipitationHalfView;
            vec2 b = (alongB.xy / max(alongB.w, 0.01) - middle) * precipitationHalfView;
            float reach = max(abs(a.x) + abs(b.x), abs(a.y) + abs(b.y));
            float most = 0.5 * (precipitationView.z - 2.0);
            if (reach > most)
            {
                a *= most / reach;
                b *= most / reach;
                reach = most;
            }
            float area = a.x * b.y - a.y * b.x;
            // Seen all but edge-on, or from too far to show, it is left out.
            if (abs(area) > 0.5)
            {
                precipitationPixels = 2.0 * reach + 2.0;
                vPrecipitationShape = vec4(b.y, -b.x, -a.y, a.x) / area;
                // Drawn in front of the face it lies on: a point has one depth, and the face slopes away under it.
                float pull = min(0.5, (1.5 * radius + 0.02) / precipitationDepth);
                gl_Position = projectionMatrix * vec4(mvPosition.xyz * (1.0 - pull), 1.0);
            }
        }
    }
    if (precipitationPixels > 0.0)
    {
        gl_PointSize = precipitationPixels;
        vPrecipitationInfo = vec4(precipitationDrawn, precipitationProgress, position.z, precipitationPixels);
    }
    else
    {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    }
`;

const PRECIPITATION_FRAGMENT_PARS_GLSL = `
    varying vec4 vPrecipitationColor;
    varying vec4 vPrecipitationShape;
    varying vec4 vPrecipitationInfo;
`;

// In place of the stock point's map: how much of each pixel of the point what it draws covers.
const PRECIPITATION_FRAGMENT_GLSL = `
    vec2 precipitationPixel = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y) * vPrecipitationInfo.w;
    float precipitationCoverage = 0.0;
    if (vPrecipitationInfo.x < 1.5)
    {
        // Brightest at its head, the way it falls.
        vec2 halfLine = vPrecipitationShape.xy;
        float along = clamp(dot(precipitationPixel, halfLine) / max(dot(halfLine, halfLine), 0.0001), -1.0, 1.0);
        float away = length(precipitationPixel - halfLine * along);
        precipitationCoverage = (1.0 - smoothstep(vPrecipitationShape.z - 0.5, vPrecipitationShape.z + 0.5, away))
            * mix(0.3, 1.0, 0.5 + 0.5 * along);
    }
    else if (vPrecipitationInfo.x < 2.5)
    {
        precipitationCoverage = 1.0 - smoothstep(0.45, 1.0, 2.0 * length(gl_PointCoord - 0.5));
    }
    else
    {
        // In the face's own plane, as shares of the radius of what was left there.
        vec2 onFace = vec2(dot(vPrecipitationShape.xy, precipitationPixel),
            dot(vPrecipitationShape.zw, precipitationPixel));
        float fromMiddle = length(onFace);
        float progress = vPrecipitationInfo.y;
        if (vPrecipitationInfo.x < 3.5)
        {
            // A ring that widens and thins out, around a splash that is gone at once.
            float ring = mix(0.25, 0.9, 1.0 - (1.0 - progress) * (1.0 - progress));
            float thickness = mix(0.22, 0.08, progress);
            precipitationCoverage = max(
                (1.0 - smoothstep(0.0, thickness, abs(fromMiddle - ring))) * pow(1.0 - progress, 1.3),
                (1.0 - smoothstep(0.0, 0.35, fromMiddle)) * max(0.0, 1.0 - 3.0 * progress));
        }
        else
        {
            // An uneven patch that shrinks as it melts.
            float turn = atan(onFace.y, onFace.x);
            float edge = (1.0 - 0.5 * progress) * (0.8 + 0.12 * sin(3.0 * turn + 6.2832 * vPrecipitationInfo.z)
                + 0.08 * sin(5.0 * turn + 17.3 * vPrecipitationInfo.z));
            precipitationCoverage = (1.0 - smoothstep(0.6 * edge, edge, fromMiddle)) * (1.0 - progress * progress);
        }
    }
    diffuseColor = vec4(vPrecipitationColor.rgb, vPrecipitationColor.a * precipitationCoverage);
    if (diffuseColor.a < 0.004)
        discard;
`;

export default function installPrecipitationShader(shader: THREE.WebGLProgramParametersWithUniforms)
{
    shader.vertexShader = PRECIPITATION_VERTEX_PARS_GLSL + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
        #include <begin_vertex>
        transformed = precipitationCompute();
        if (precipitationDrawn > 0.5 && !precipitationIsShownAt(transformed))
            precipitationDrawn = 0.0;
        `
    );
    shader.vertexShader = shader.vertexShader.replace("gl_PointSize = size;", PRECIPITATION_POINT_VERTEX_GLSL);

    shader.fragmentShader = PRECIPITATION_FRAGMENT_PARS_GLSL + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_particle_fragment>",
        PRECIPITATION_FRAGMENT_GLSL);
    // The fog has thinned it already (see the vertex stage).
    shader.fragmentShader = shader.fragmentShader.replace("#include <fog_fragment>", "");
}
