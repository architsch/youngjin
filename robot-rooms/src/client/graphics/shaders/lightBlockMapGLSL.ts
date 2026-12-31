import { COLLISION_LAYER_HEIGHT, MAX_ROOM_X, MAX_ROOM_Y, MAX_ROOM_Z, VOXEL_CELL_SIZE }
    from "../../../shared/system/sharedConstants";
import { LIGHT_BLOCK_MAP_AMBIENT_SHARE, LIGHT_BLOCK_MAP_FADE_DISTANCE, LIGHT_BLOCK_MAP_MAX_BRIGHTNESS,
    LIGHT_BLOCK_MAP_MAX_Y } from "../../system/clientConstants";

// Samples the light block map (see LightBlockMap) and adds it to a lit material's lighting. Names
// are prefixed to avoid colliding with three.js chunks.

// Samples are pushed half a block along the normal, to the middle of the blocks a face looks into, so
// a wall one block thick doesn't bleed light from its lit side onto its dark side.
const HALF_BLOCK_GLSL = (0.5 * VOXEL_CELL_SIZE).toFixed(4);

export const LIGHT_BLOCK_MAP_PARS_GLSL = `
    varying vec3 vLightBlockMapWorldPos;
    varying vec3 vLightBlockMapWorldNormal;
`;

// The color half of the map, read by world position alone. Split out and include-guarded because the
// fog samples it too (see atmosphereGLSL) and one material can splice both.
export const LIGHT_BLOCK_MAP_SAMPLE_PARS_GLSL = `
    #ifndef LIGHT_BLOCK_MAP_SAMPLE_GLSL_INCLUDED
    #define LIGHT_BLOCK_MAP_SAMPLE_GLSL_INCLUDED
    uniform sampler3D lightBlockMapColor;

    // Under this filtered openness the sample sits inside a wall, where there is no light to read.
    const float LIGHT_BLOCK_MAP_MIN_OPENNESS = 0.004;

    // Where the map ends (it begins at the world's origin).
    const vec3 LIGHT_BLOCK_MAP_END = vec3(
        ${MAX_ROOM_X.toFixed(4)}, ${LIGHT_BLOCK_MAP_MAX_Y.toFixed(4)}, ${MAX_ROOM_Z.toFixed(4)});

    // Texture axes are (layer, column, row), following the block index layout.
    vec3 lightBlockMapWorldToUVW(vec3 worldPos)
    {
        return (worldPos / LIGHT_BLOCK_MAP_END).yxz;
    }

    // Outside the map, the light is that at its nearest edge, fading out with the distance from there (as
    // LightBlockMap has it too): how much of it a world position still has.
    float lightBlockMapShareAt(vec3 worldPos)
    {
        vec3 outside = max(max(-worldPos, worldPos - LIGHT_BLOCK_MAP_END), vec3(0.0));
        float share = max(1.0 - length(outside) * ${(1 / LIGHT_BLOCK_MAP_FADE_DISTANCE).toFixed(8)}, 0.0);
        return share * share;
    }

    // The lamp light in a texel of the map.
    vec3 lightBlockMapTexelLight(vec4 texel)
    {
        // Alpha = filtered openness. Dividing it out stops nearby solid (lightless) blocks from
        // darkening samples. Stored as sqrt(brightness).
        vec3 lit = texel.rgb / max(texel.a, LIGHT_BLOCK_MAP_MIN_OPENNESS);
        return lit * lit * ${LIGHT_BLOCK_MAP_MAX_BRIGHTNESS.toFixed(4)};
    }

    // Lamp light at a world position, plus the filtered openness, which the caller needs to
    // renormalize anything else it reads at the same point.
    vec3 lightBlockMapLightAt(vec3 worldPos, out float openness)
    {
        openness = 0.0;
        float share = lightBlockMapShareAt(worldPos);
        if (share <= 0.0)
            return vec3(0.0);

        vec4 texel = texture(lightBlockMapColor, lightBlockMapWorldToUVW(worldPos));
        openness = texel.a;
        if (openness < LIGHT_BLOCK_MAP_MIN_OPENNESS)
            return vec3(0.0);
        return lightBlockMapTexelLight(texel) * share;
    }
    #endif
`;

export const LIGHT_BLOCK_MAP_FRAGMENT_PARS_GLSL = `
    ${LIGHT_BLOCK_MAP_PARS_GLSL}
    ${LIGHT_BLOCK_MAP_SAMPLE_PARS_GLSL}
    uniform sampler3D lightBlockMapFlux;
    uniform vec3 lightBlockMapSkyLight;

    // The sky's light on this fragment (see SkyLightUtil): all of it over the room, less down the sides of a hole in
    // its ceiling, and none below that. An upright face sees half the sky, and one turned down none.
    vec3 readSkyLight(vec3 viewSpaceNormal)
    {
        float height = vLightBlockMapWorldPos.y + vLightBlockMapWorldNormal.y * ${HALF_BLOCK_GLSL};
        float share = smoothstep(${(MAX_ROOM_Y - COLLISION_LAYER_HEIGHT).toFixed(4)},
            ${MAX_ROOM_Y.toFixed(4)} + ${HALF_BLOCK_GLSL}, height);
        // (The world's up, as the view has it.)
        return lightBlockMapSkyLight * (share * (0.5 + 0.5 * dot(viewSpaceNormal, viewMatrix[1].xyz)));
    }

    // Returns lamp light at this fragment, plus the direction toward the light (view space, the
    // three.js convention), the facing cosine against the final perturbed normal, and the share of
    // the light that is directional.
    vec3 readLightBlockMap(vec3 viewSpaceNormal, out vec3 lightDir, out float facing,
        out float directionalShare)
    {
        lightDir = vec3(0.0);
        facing = 0.0;
        directionalShare = 0.0;

        vec3 samplePos = vLightBlockMapWorldPos +
            vLightBlockMapWorldNormal * ${HALF_BLOCK_GLSL};

        float openness;
        vec3 lit = lightBlockMapLightAt(samplePos, openness);
        // ~0 means the sample is inside a wall.
        if (openness < LIGHT_BLOCK_MAP_MIN_OPENNESS)
            return vec3(0.0);

        vec4 fluxTexel = texture(lightBlockMapFlux, lightBlockMapWorldToUVW(samplePos));
        vec3 flux = fluxTexel.rgb * 2.0 - 1.0;
        float fluxLength = length(flux);
        // Flux points along travel, so the light direction is its negation. Zero = no light.
        if (fluxLength > 0.001)
        {
            lightDir = -(mat3(viewMatrix) * (flux / fluxLength));
            facing = max(0.0, dot(viewSpaceNormal, lightDir));
        }
        // Renormalized by openness like the color.
        directionalShare = clamp(fluxTexel.a / openness, 0.0, 1.0);
        return lit;
    }
`;

// Placed after <project_vertex>. The normal skips the inverse transpose: it only offsets the sample
// point, and the quads are axis-aligned. Shading uses three.js's own normal.
export const LIGHT_BLOCK_MAP_VERTEX_GLSL = `
    vec4 lightBlockMapWorldPos4 = vec4(transformed, 1.0);
    vec3 lightBlockMapNormal = objectNormal;
    #ifdef USE_BATCHING
        lightBlockMapWorldPos4 = batchingMatrix * lightBlockMapWorldPos4;
        lightBlockMapNormal = mat3(batchingMatrix) * lightBlockMapNormal;
    #endif
    #ifdef USE_INSTANCING
        lightBlockMapWorldPos4 = instanceMatrix * lightBlockMapWorldPos4;
        lightBlockMapNormal = mat3(instanceMatrix) * lightBlockMapNormal;
    #endif
    vLightBlockMapWorldPos = (modelMatrix * lightBlockMapWorldPos4).xyz;
    vLightBlockMapWorldNormal = normalize(mat3(modelMatrix) * lightBlockMapNormal);
`;

// Diffuse is added to irradiance (where three.js adds light maps). Specular is added as direct
// specular (the light has a direction), so materials like tin keep their sheen and pass through
// their own highlight compression; the math mirrors RE_Direct_BlinnPhong. The facing test applies
// only to the directional share, so adding a lamp can never darken a surface.
export const LIGHT_BLOCK_MAP_FRAGMENT_GLSL = `
    #if defined( RE_IndirectDiffuse )
        vec3 lightBlockMapDir;
        float lightBlockMapFacing;
        float lightBlockMapDirectionalShare;
        vec3 lightBlockMapLit = readLightBlockMap(normal, lightBlockMapDir, lightBlockMapFacing,
            lightBlockMapDirectionalShare);

        const float lightBlockMapAmbientShare = ${LIGHT_BLOCK_MAP_AMBIENT_SHARE.toFixed(4)};
        float lightBlockMapReach = 1.0 -
            lightBlockMapDirectionalShare * (1.0 - lightBlockMapFacing);
        irradiance += lightBlockMapLit *
            (lightBlockMapAmbientShare + (1.0 - lightBlockMapAmbientShare) * lightBlockMapReach);
        irradiance += readSkyLight(normal);

        // PHONG guard: the specular terms only exist on Blinn-Phong materials. Non-directional light
        // produces no highlight, so the share scales this term.
        #if defined( PHONG )
            reflectedLight.directSpecular += lightBlockMapLit * lightBlockMapDirectionalShare *
                lightBlockMapFacing *
                BRDF_BlinnPhong(lightBlockMapDir, geometryViewDir, normal,
                    material.specularColor, material.specularShininess) *
                material.specularStrength;
        #endif
    #endif
`;
