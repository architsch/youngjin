import * as THREE from "three";
import { ATMOSPHERE_AIR_PARS_GLSL, ATMOSPHERE_FOG_TINT_PARS_GLSL, ATMOSPHERE_GROUND_PARS_GLSL, ATMOSPHERE_PARS_GLSL,
    ATMOSPHERE_SMOKE_PARS_GLSL } from "./atmosphereGLSL";
import { ROOM_CELL_PARS_GLSL } from "./roomCellGLSL";
import RoomSolidMaterialUtil from "../solid/util/roomSolidMaterialUtil";
import OpenAirUtil from "../util/openAirUtil";
import ValueNoiseTextureUtil from "../util/valueNoiseTextureUtil";
import { MAX_ROOM_X, MAX_ROOM_Y, MAX_ROOM_Z } from "../../../shared/system/sharedConstants";

// Paints every uncovered pixel: sky color, clouds and land, then the room's fog over them (see
// atmosphereGLSL). A full-screen clip-space quad (drawn last; see AtmosphereMaterialUtil), installed
// on a stock unlit material so tone mapping, color conversion and fog match every other surface.

const VERTEX_PARS_GLSL = `
    varying vec2 vSkyScreenPos;
`;

// The quad already spans clip space. Written after the stock projection so downstream chunks still work.
const VERTEX_GLSL = `
    vSkyScreenPos = position.xy;
    gl_Position = vec4(position.xy, 1.0, 1.0);
`;

const FRAGMENT_PARS_GLSL = `
    varying vec2 vSkyScreenPos;
    uniform vec3 skyColor;
    uniform mat4 skyInverseProjection;
    uniform float skyFarDepth;
    ${ATMOSPHERE_PARS_GLSL}
    ${ATMOSPHERE_GROUND_PARS_GLSL}
    ${ATMOSPHERE_AIR_PARS_GLSL}
    ${ATMOSPHERE_SMOKE_PARS_GLSL}
    ${ATMOSPHERE_FOG_TINT_PARS_GLSL}
    ${ROOM_CELL_PARS_GLSL}

    // The room's size; it starts at the origin (see VoxelQueryUtil).
    const vec3 SKY_ROOM_SIZE = vec3(${MAX_ROOM_X.toFixed(1)}, ${MAX_ROOM_Y.toFixed(1)}, ${MAX_ROOM_Z.toFixed(1)});

    // How open to the air the room is, from 0 to 1 (see OpenAirUtil). Where walls and a ceiling stand, the sky's fog
    // ends at them and is lit as their own is there, so that a window matches the wall around it. In the open that
    // would draw the sides of the room in the empty air, so there the edges between them are rounded off, and the
    // fog is lit by the air all along the view.
    uniform float skyOpenAir;

    // How sharp those edges stay: the lower, the rounder.
    const float SKY_OPEN_EDGE_SHARPNESS = 8.0;
    // At how many places along the view the light is read.
    const int SKY_OPEN_AIR_LIGHT_SAMPLES = 4;

    // View depth at which a ray (scaled to one unit of view depth) exits the room: through the nearest
    // boundary wall or, going up, through its top. A side the eye is beyond counts as if it were as far
    // ahead, or the fog would end at a line where the view passes along it. Clamped to (0, far plane].
    float skyRoomExitDepth(vec3 origin, vec3 ray)
    {
        // How far off the side ahead is along each axis, and how much of that a unit of view depth covers: the
        // ray leaves by the side where that is the most.
        vec3 distances = abs(mix(origin, SKY_ROOM_SIZE - origin, step(0.0, ray)));
        vec3 shares = vec3(abs(ray.x), max(ray.y, 0.0), abs(ray.z)) / max(distances, vec3(1e-4));
        float depth = 1.0 / max(max(shares.x, shares.y), max(shares.z, 1e-5));

        if (skyOpenAir > 0.0)
        {
            // (Two sides are about as near where they meet.)
            vec3 nearness = pow(shares * depth, vec3(SKY_OPEN_EDGE_SHARPNESS));
            float edge = nearness.x + nearness.y + nearness.z - 1.0;
            depth *= pow(1.0 + skyOpenAir * edge, -1.0 / SKY_OPEN_EDGE_SHARPNESS);
        }
        return min(depth, skyFarDepth);
    }

    // Where the view comes into the room on its way to the exit: at the eye from within, and only at the
    // exit where it passes the room by.
    vec3 skyRoomEntry(vec3 exitPos)
    {
        if (cameraPosition == clamp(cameraPosition, vec3(0.0), SKY_ROOM_SIZE))
            return cameraPosition;

        // (Never nothing along an axis, as it divides.)
        vec3 way = exitPos - cameraPosition + vec3(1e-5);
        vec3 toOrigin = -cameraPosition / way;
        vec3 toFarCorner = (SKY_ROOM_SIZE - cameraPosition) / way;
        vec3 into = min(toOrigin, toFarCorner);
        vec3 outOf = max(toOrigin, toFarCorner);
        float entry = max(max(into.x, into.y), max(into.z, 0.0));
        return (entry < min(min(outOf.x, outOf.y), min(outOf.z, 1.0))) ? cameraPosition + way * entry : exitPos;
    }

    vec3 skyFogColor(vec3 baseColor, vec3 exitPos)
    {
        if (atmosphereFogLampTint <= 0.0 || skyOpenAir <= 0.0)
            return atmosphereFogColor(baseColor, exitPos);

        // The opener the room, the farther back from the exit.
        vec3 start = mix(exitPos, skyRoomEntry(exitPos), skyOpenAir);
        vec3 lit = vec3(0.0);
        for (int i = 0; i < SKY_OPEN_AIR_LIGHT_SAMPLES; ++i)
        {
            vec3 airPos = mix(start, exitPos, (float(i) + 0.5) / float(SKY_OPEN_AIR_LIGHT_SAMPLES));
            lit += lightBlockMapTexelLight(texture(lightBlockMapColor, lightBlockMapWorldToUVW(airPos)));
        }
        // (One share does for all of them: they are within the map, or all at the exit.)
        lit *= lightBlockMapShareAt(exitPos) / float(SKY_OPEN_AIR_LIGHT_SAMPLES);
        return atmosphereFogColorIn(baseColor, lit);
    }
`;

// Fog over the sky = fog over the room's air up to the exit depth, thinned by smoke at the exit
// point, so a window shows the same fog as the wall around it. View depth (not distance) matches
// three.js surface fog. Clamping to the far plane keeps no-fog rooms unfogged and stops smoke
// sampled far away from glittering near the zenith. Placed after fog_pars_fragment, which it reads.
const FOG_PARS_GLSL = `
    #ifdef USE_FOG
        float skyFogCoverage(vec3 ray, out vec3 exitPos)
        {
            float depth = skyRoomExitDepth(cameraPosition, ray);
            // Where the ray leaves the room: the far end of the air this fog is made of.
            exitPos = cameraPosition + ray * depth;
            float airDepth = depth * atmosphereAirShare(exitPos);
            #ifdef FOG_EXP2
                float coverage = 1.0 - exp( - fogDensity * fogDensity * airDepth * airDepth );
            #else
                float coverage = smoothstep( fogNear, fogFar, airDepth );
            #endif
            if (atmosphereSmoke.y > 0.0 && coverage > 0.0)
                coverage *= 1.0 - atmosphereSmoke.y * atmosphereSmokeThinning(exitPos);
            return coverage;
        }
    #endif
`;

// View ray: unproject the screen position, then rotate into world space with three.js's own
// viewMatrix (uploaded at draw time, so it's never a frame stale; its transpose undoes the rotation).
// The ray is scaled to unit view depth for the fog. Fog is computed first so fully fogged pixels skip
// painting the expensive sky. Where all outside the room is one color, the sky shows through its openings
// alone (see roomCellGLSL).
const FRAGMENT_GLSL = `
    vec4 skyViewPoint = skyInverseProjection * vec4(vSkyScreenPos, -1.0, 1.0);
    vec3 skyViewRay = skyViewPoint.xyz / skyViewPoint.w;
    vec3 skyRay = (skyViewRay / -skyViewRay.z) * mat3(viewMatrix);
    vec3 skyDir = normalize(skyRay);
    float skyFog = 0.0;
    vec3 skyFogExitPos;
    float skyRoomLeave;
    if (roomOutsideIsPlain && !roomIsLeftThroughOpening(cameraPosition, skyRay, skyRoomLeave))
        diffuseColor.rgb = roomOutsideColor;
    else
    {
        #ifdef USE_FOG
            skyFog = skyFogCoverage(skyRay, skyFogExitPos);
        #endif
        if (skyFog < 1.0)
            diffuseColor.rgb = atmosphereGround(atmosphereColor(skyColor, skyDir), skyDir);
    }
`;

// Replaces the stock fog chunk (same position and color space as every surface's fog), within the
// same program rather than as a second pass.
const FOG_GLSL = `
    #ifdef USE_FOG
        if (skyFog > 0.0)
        {
            gl_FragColor.rgb = mix(gl_FragColor.rgb,
                skyFogColor(fogColor, skyFogExitPos), skyFog);
        }
    #endif
`;

export default function installSkyShader(shader: THREE.WebGLProgramParametersWithUniforms)
{
    ValueNoiseTextureUtil.bindUniform(shader);
    OpenAirUtil.bindUniform(shader);
    RoomSolidMaterialUtil.bindCellUniforms(shader);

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
        "#include <fog_pars_fragment>",
        `
        #include <fog_pars_fragment>
        ${FOG_PARS_GLSL}
        `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
        "#include <color_fragment>",
        `
        #include <color_fragment>
        ${FRAGMENT_GLSL}
        `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
        "#include <fog_fragment>",
        FOG_GLSL
    );
}
