import * as THREE from "three";
import EmissiveGlyph from "../../../shared/graphics/mesh/composition/types/emissiveGlyph";
import Vec3 from "../../../shared/math/types/vec3";
import DirUtil from "../../../shared/math/util/dirUtil";
import Geometry3DUtil from "../../../shared/math/util/geometry3DUtil";
import InstancedTexturePackMaterialParams from "../../../shared/graphics/material/types/instancedTexturePackMaterialParams";
import { DIR_VEC_BY_CODE } from "../../../shared/system/sharedConstants";
import { EMISSIVE_ANIMATION_BLINK, EMISSIVE_ANIMATION_DROOP, EMISSIVE_ANIMATION_FLICKER, EMISSIVE_ANIMATION_STEP,
    EMISSIVE_FLAG_DIMS, EMISSIVE_FLAG_GLARE_OUTLINE, EMISSIVE_KIND_BATTERY, EMISSIVE_KIND_FACE }
    from "../shaders/instancedEmissiveShader";

// What is up for a part facing each way in an object that isn't turned, by direction code (see DIR_VEC_BY_CODE), worked
// out once: a room's load bakes thousands.
const RESTING_UPS = DIR_VEC_BY_CODE.map(dir => Geometry3DUtil.getAxisFacingBasis(dir).up);
// The squared sine of the angle below which a part points along its object's up, but for rounding.
const ALONG_UP_EPSILON = 1e-12;

const dirTemp = new THREE.Vector3();
const positionTemp = new THREE.Vector3();
const upTemp = new THREE.Vector3();
const crossTemp = new THREE.Vector3();
const scaleTemp = new THREE.Vector3();
const quaternionTemp = new THREE.Quaternion();
const rotationTemp = new THREE.Matrix4();
const colorTemp = new THREE.Color();

// How a composed part becomes instance data. Shared by InstancedMeshBinding and the thumbnail renderer
// (see CompositionThumbnailBuilder), so thumbnails show parts exactly as the game does.
const InstancedPartUtil =
{
    // A part's world matrix: scaled, turned to face dir, then offset, all in the parent's frame, as is its up: the one
    // given, or else its object's (see findUp). The parent's world matrix must be current.
    bakePartMatrix: (parent: THREE.Object3D,
        offsetX: number, offsetY: number, offsetZ: number,
        dirX: number, dirY: number, dirZ: number,
        xScale: number, yScale: number, zScale: number,
        out: THREE.Matrix4, up?: Vec3): THREE.Matrix4 =>
    {
        dirTemp.set(dirX, dirY, dirZ);
        if (up != undefined)
            upTemp.set(up.x, up.y, up.z);
        else
            findUp(parent, dirTemp, upTemp);
        quaternionTemp.setFromRotationMatrix(rotationTemp.lookAt(dirTemp, positionTemp.set(0, 0, 0), upTemp));

        return out.compose(positionTemp.set(offsetX, offsetY, offsetZ), quaternionTemp,
            scaleTemp.set(xScale, yScale, zScale)).premultiply(parent.matrixWorld);
    },

    // "InstancedTexturePack" inputs: the rect of texels the instance shows (e.g. a cell, a region of cells, or part of
    // one), from the centre of its first texel to the centre of its last, so filtering never reads past it. In texels
    // from the texture's bottom-left.
    setInstanceTextureRect: (uvStartAttrib: THREE.BufferAttribute, uvSampleSizeAttrib: THREE.BufferAttribute,
        instanceId: number, params: InstancedTexturePackMaterialParams,
        texelX: number, texelY: number, texelWidth: number, texelHeight: number): void =>
    {
        uvStartAttrib.setXY(instanceId, (texelX + 0.5) / params.textureWidth, (texelY + 0.5) / params.textureHeight);
        // The shader spans one cell less a texel per unit of sample size (see getUVScales).
        uvSampleSizeAttrib.setXY(instanceId, (texelWidth - 1) / (params.textureGridCellWidth - 1),
            (texelHeight - 1) / (params.textureGridCellHeight - 1));
    },

    // Colors are sRGB [0,255]; converted to the working color space, as three.js does for material colors.
    setInstanceColor: (mesh: THREE.InstancedMesh, instanceId: number, r: number, g: number, b: number): void =>
    {
        colorTemp.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
        mesh.setColorAt(instanceId, colorTemp);
    },

    // "InstancedWood" moulding inputs: color (3), and band width in world units with +1 proud / -1 sunk (2).
    setInstanceMoulding: (mouldingColorAttrib: THREE.BufferAttribute, mouldingParamsAttrib: THREE.BufferAttribute,
        instanceId: number, r: number, g: number, b: number, thickness: number, convex: boolean): void =>
    {
        colorTemp.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
        mouldingColorAttrib.setXYZ(instanceId, colorTemp.r, colorTemp.g, colorTemp.b);
        mouldingParamsAttrib.setXY(instanceId, thickness, convex ? 1 : -1);
    },

    // "InstancedTin" age (see instancedTinShader): whether that changed it.
    setInstanceRust: (rustAttrib: THREE.BufferAttribute, instanceId: number, rust: number): boolean =>
    {
        if (rustAttrib.getX(instanceId) === Math.fround(rust))
            return false;
        rustAttrib.setX(instanceId, rust);
        return true;
    },

    // What an "InstancedEmissive" instance draws, whether it dims with distance and whether it is outlined in glare
    // (see instancedEmissiveShader): whether that changed it. No glyph is the instance's plain color.
    setInstanceGlyph: (glyphAttrib: THREE.BufferAttribute, shapeAttrib: THREE.BufferAttribute, instanceId: number,
        glyph: EmissiveGlyph | undefined, dims: boolean, outlinedInGlare: boolean): boolean =>
    {
        const values = glyphValuesTemp;
        values.fill(0);
        values[1] = (dims ? EMISSIVE_FLAG_DIMS : 0) + (outlinedInGlare ? EMISSIVE_FLAG_GLARE_OUTLINE : 0);
        values[3] = 1;
        if (glyph?.kind == "face")
        {
            values[0] = EMISSIVE_KIND_FACE;
            values[2] = glyph.eyeStyle + EMISSIVE_ANIMATION_STEP * ((glyph.blinks ? EMISSIVE_ANIMATION_BLINK : 0)
                + (glyph.droops ? EMISSIVE_ANIMATION_DROOP : 0) + (glyph.flickers ? EMISSIVE_ANIMATION_FLICKER : 0));
            values[3] = glyph.brightness;
            values[4] = glyph.eyeOpen;
            values[5] = glyph.mouthCurve;
            values[6] = glyph.mouthStyle;
            values[7] = glyph.marks;
        }
        else if (glyph?.kind == "battery")
        {
            values[0] = EMISSIVE_KIND_BATTERY;
            values[7] = glyph.level;
        }
        else if (glyph?.kind == "glass")
        {
            values[4] = glyph.frequency;
            values[5] = glyph.amplitude;
        }

        const offset = 4 * instanceId;
        let changed = false;
        for (let i = 0; i < 4; ++i)
        {
            changed = changed || glyphAttrib.array[offset + i] !== values[i] || shapeAttrib.array[offset + i] !== values[4 + i];
            glyphAttrib.array[offset + i] = values[i];
            shapeAttrib.array[offset + i] = values[4 + i];
        }
        return changed;
    },
}

// What is up for a part that isn't told: its object's own axis nearest the world's up, so that it turns with its object
// and yet stands upright on the sides of one laid on a floor. A part that points along that axis rolls as in an object
// that isn't turned, which is how its thumbnail shows it.
function findUp(parent: THREE.Object3D, dir: THREE.Vector3, out: THREE.Vector3): void
{
    // How far up the world each of the object's axes reaches.
    const {elements} = parent.matrixWorld;
    const x = elements[1], y = elements[5], z = elements[9];
    if (Math.abs(y) >= Math.max(Math.abs(x), Math.abs(z)))
        out.set(0, Math.sign(y), 0);
    else if (Math.abs(x) > Math.abs(z))
        out.set(Math.sign(x), 0, 0);
    else
        out.set(0, 0, Math.sign(z));

    if (crossTemp.crossVectors(out, dir).lengthSq() < ALONG_UP_EPSILON)
    {
        const restingUp = RESTING_UPS[DirUtil.dirVecToCode(dir)];
        out.set(restingUp.x, restingUp.y, restingUp.z);
    }
}

// A Float32Array, so that what is compared with an attribute's values is rounded as they are.
const glyphValuesTemp = new Float32Array(8);

export default InstancedPartUtil;
