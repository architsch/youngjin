/**
 * The baked value-noise texture (see ValueNoiseTextureUtil), read by shaders for air, sky, land and texture-less
 * finishes.
 */
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import ValueNoiseTextureUtil
    from "../../../src/client/graphics/util/valueNoiseTextureUtil";

// Fetched by binding onto a material, the util's only interface.
function getBakedTexture(): THREE.Data3DTexture
{
    const shader = { uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
    ValueNoiseTextureUtil.bindUniform(shader);
    return (shader.uniforms as any).valueNoiseTexture.value as THREE.Data3DTexture;
}

function readChannel(texture: THREE.Data3DTexture, size: number,
    x: number, y: number, z: number, channel: number): number
{
    const data = texture.image.data as Uint8Array;
    return data[(((z * size) + y) * size + x) * 4 + channel] / 255;
}

describe("baked value-noise field", () =>
{
    const texture = getBakedTexture();
    const size = texture.image.width;

    it("is continuous across its own wrap", () =>
    {
        // A crease is a seam step larger than interior steps (resolution-independent).
        let seamStep = 0;
        let interiorStep = 0;
        const middle = size >> 1;
        for (let z = 0; z < size; ++z)
        {
            for (let y = 0; y < size; ++y)
            {
                for (let channel = 0; channel < 4; ++channel)
                {
                    seamStep += Math.abs(readChannel(texture, size, size - 1, y, z, channel) -
                        readChannel(texture, size, 0, y, z, channel));
                    interiorStep += Math.abs(readChannel(texture, size, middle, y, z, channel) -
                        readChannel(texture, size, middle + 1, y, z, channel));
                }
            }
        }
        expect(seamStep).toBeLessThanOrEqual(interiorStep);
    });
});
