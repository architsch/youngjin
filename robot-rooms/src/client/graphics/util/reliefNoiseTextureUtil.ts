import * as THREE from "three";

// Gradient noise baked, with its slopes beside its height, into a repeating 2D texture: for glass, whose slopes bend what is
// seen through it (see rolledGlassGLSL). The slopes are why it isn't the shared value noise (see ValueNoiseTextureUtil):
// worked out from filtered heights they come out in steps, a texel each, while stored ones blend from texel to texel. Baked
// rather than worked out per fragment, which costs several times as much.

// How many of the noise's cells the texture holds each way before it repeats, and how many texels each of them.
export const RELIEF_NOISE_PERIOD = 16;
export const RELIEF_NOISE_TEXELS_PER_CELL = 16;
// The steepest slope a texel holds along either axis. (The heights stay within 1 of level.)
export const RELIEF_NOISE_MAX_SLOPE = 2;

// Holder never replaced (three.js re-reads "value"; see AtmosphereMaterialUtil).
const reliefNoiseTextureUniform: {value: THREE.DataTexture | null} = {value: null};

const ReliefNoiseTextureUtil =
{
    // Must be called by every shader install that includes ROLLED_GLASS_GLSL (an unbound sampler reads black). Bakes lazily
    // on first use, i.e. during the loading screen.
    bindUniform: (shader: THREE.WebGLProgramParametersWithUniforms) =>
    {
        reliefNoiseTextureUniform.value ??= bakeTexture();
        shader.uniforms.reliefNoiseTexture = reliefNoiseTextureUniform;
    },
}

function bakeTexture(): THREE.DataTexture
{
    const size = RELIEF_NOISE_PERIOD * RELIEF_NOISE_TEXELS_PER_CELL;
    const data = new Uint8Array(4 * size * size);
    for (let row = 0; row < size; ++row)
    {
        for (let col = 0; col < size; ++col)
        {
            const {height, slopeX, slopeY} = getNoise((col + 0.5) / RELIEF_NOISE_TEXELS_PER_CELL,
                (row + 0.5) / RELIEF_NOISE_TEXELS_PER_CELL);
            const texel = 4 * (row * size + col);
            data[texel] = toByte(height);
            data[texel + 1] = toByte(slopeX / RELIEF_NOISE_MAX_SLOPE);
            data[texel + 2] = toByte(slopeY / RELIEF_NOISE_MAX_SLOPE);
            data[texel + 3] = 255;
        }
    }

    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    // Averaged, a slope levels out, as it should where it is finer than the pixels.
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
}

function getNoise(x: number, y: number): {height: number, slopeX: number, slopeY: number}
{
    const col = Math.floor(x), row = Math.floor(y);
    const fx = x - col, fy = y - row;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const du = 30 * fx * fx * (fx * (fx - 2) + 1), dv = 30 * fy * fy * (fy * (fy - 2) + 1);

    let height = 0, slopeX = 0, slopeY = 0;
    for (let corner = 0; corner < 4; ++corner)
    {
        const right = corner & 1, up = corner >> 1;
        const gradient = getGradient(col + right, row + up);
        const cornerHeight = gradient.x * (fx - right) + gradient.y * (fy - up);
        const shareX = right ? u : 1 - u, shareY = up ? v : 1 - v;
        height += cornerHeight * shareX * shareY;
        slopeX += gradient.x * shareX * shareY + cornerHeight * (right ? du : -du) * shareY;
        slopeY += gradient.y * shareX * shareY + cornerHeight * (up ? dv : -dv) * shareX;
    }
    return {height, slopeX, slopeY};
}

// The slope the noise has at a corner of its cells, along each axis between -1 and 1, the same one a period further on.
function getGradient(col: number, row: number): {x: number, y: number}
{
    let hash = Math.imul(col % RELIEF_NOISE_PERIOD, 374761393) + Math.imul(row % RELIEF_NOISE_PERIOD, 668265263);
    hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
    hash ^= hash >>> 16;
    return {x: (hash & 65535) / 32767.5 - 1, y: (hash >>> 16) / 32767.5 - 1};
}

function toByte(value: number): number
{
    return Math.round(255 * (0.5 + 0.5 * THREE.MathUtils.clamp(value, -1, 1)));
}

export default ReliefNoiseTextureUtil;
