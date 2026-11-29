import Vec3 from "../../../shared/math/types/vec3";
import { VALUE_NOISE_SECOND_OCTAVE, VALUE_NOISE_THIRD_OCTAVE } from "../shaders/valueNoiseGLSL";
import ValueNoiseTextureUtil from "./valueNoiseTextureUtil";

// Linear-space colors, as instancedTinShader has them.
const RUST_COLOR: Vec3 = {x: 0.147, y: 0.033, z: 0.009};
const BARE_COLOR: Vec3 = {x: 0.342, y: 0.342, z: 0.319};
const PATINA_TINT: Vec3 = {x: 0.88, y: 0.84, z: 0.72};
const AGE_RUST_SHIFT = 0.45;

// What a point of an "InstancedTin" part's surface looks like before any light falls on it, worked out as
// instancedTinShader works it out (its color_fragment splice, with the game's own noise), for what is drawn without
// the GPU: a pet's preview (see PetPreviewUtil). Change the two together.
const TinLookUtil =
{
    // paint: the part's color, [0,255] sRGB. position: the point on the part's unit geometry, from -0.5 to 0.5 along
    // each axis. partScale: the part's size as drawn. age: its TIN_RUST_ATTRIBUTE. The color there, [0,255] sRGB.
    getColor: (paint: Vec3, position: Vec3, partScale: Vec3, age: number): Vec3 =>
    {
        const at: Vec3 = {x: position.x * partScale.x * 16 + partScale.x * 41,
            y: position.y * partScale.y * 16 + partScale.y * 41, z: position.z * partScale.z * 16 + partScale.z * 41};
        const axisDist = [Math.abs(position.x) * 2, Math.abs(position.y) * 2, Math.abs(position.z) * 2];
        const edge = smoothstep(0.72, 1, axisDist[0] + axisDist[1] + axisDist[2] - Math.max(...axisDist) - Math.min(...axisDist));

        const tinAge = Math.min(1, Math.max(-1, age));
        const patch = getFbm(at) + AGE_RUST_SHIFT * tinAge;
        const grain = ValueNoiseTextureUtil.sample(at.x * 5, at.y * 5, at.z * 5);
        const wear = Math.min(1, edge * (0.35 + 0.65 * grain) * (1 + tinAge));
        const rust = Math.min(1, Math.max(0, smoothstep(0.56, 0.76, patch) + 0.5 * wear * smoothstep(0.40, 0.62, patch)))
            * (0.6 + 0.4 * grain);

        // Aged paint, bare tin where it has worn off, and rust over both.
        const tinted = [toLinear(paint.x) * PATINA_TINT.x, toLinear(paint.y) * PATINA_TINT.y, toLinear(paint.z) * PATINA_TINT.z];
        const gray = 0.2126 * tinted[0] + 0.7152 * tinted[1] + 0.0722 * tinted[2];
        const bare = [BARE_COLOR.x, BARE_COLOR.y, BARE_COLOR.z];
        const rusty = [RUST_COLOR.x, RUST_COLOR.y, RUST_COLOR.z];
        const [r, g, b] = tinted.map((channel, i) => {
            const aged = (gray + (channel - gray) * 0.82) * (0.80 + 0.20 * grain);
            const worn = aged + (bare[i] * (0.85 + 0.3 * grain) - aged) * wear;
            return toSRGB(worn + (rusty[i] * (0.75 + 0.5 * grain) - worn) * rust);
        });
        return {x: r, y: g, z: b};
    },
}

// As the shaders' valueNoiseFbm.
function getFbm(p: Vec3): number
{
    const second = VALUE_NOISE_SECOND_OCTAVE, third = VALUE_NOISE_THIRD_OCTAVE;
    return (0.5 * ValueNoiseTextureUtil.sample(p.x, p.y, p.z)
        + 0.25 * ValueNoiseTextureUtil.sample(p.x * second, p.y * second, p.z * second)
        + 0.125 * ValueNoiseTextureUtil.sample(p.x * third, p.y * third, p.z * third)) / 0.875;
}

function smoothstep(from: number, to: number, x: number): number
{
    const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
    return t * t * (3 - 2 * t);
}

// Between [0,255] sRGB and linear light from 0 to 1.
function toLinear(channel: number): number
{
    const c = channel / 255;
    return (c <= 0.04045) ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function toSRGB(linear: number): number
{
    const c = Math.min(1, Math.max(0, linear));
    return 255 * ((c <= 0.0031308) ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
}

export default TinLookUtil;
