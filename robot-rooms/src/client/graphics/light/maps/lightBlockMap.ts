import * as THREE from "three";
import RoomVolume from "../../../../shared/room/types/roomVolume";
import RoomVolumeUtil from "../../../../shared/room/util/roomVolumeUtil";
import Voxel from "../../../../shared/voxel/types/voxel";
import Vec3 from "../../../../shared/math/types/vec3";
import { COLLISION_LAYER_HEIGHT, MAX_ROOM_X, MAX_ROOM_Z, NUM_VOXEL_COLS, NUM_VOXEL_ROWS, VOXEL_CELL_SIZE }
    from "../../../../shared/system/sharedConstants";
import NumUtil from "../../../../shared/math/util/numUtil";
import Vector3DUtil from "../../../../shared/math/util/vector3DUtil";
import { LIGHT_BLOCK_MAP_FADE_DISTANCE, LIGHT_BLOCK_MAP_MAX_BRIGHTNESS, LIGHT_BLOCK_MAP_MAX_Y,
    LIGHT_BLOCK_MAP_NUM_BLOCKS, LIGHT_BLOCK_MAP_NUM_LAYERS, LIGHT_REGION_SIZE_XZ } from "../../../system/clientConstants";
import LightBlockPropagationUtil, { getLightLuminance, LightPropagationScratch }
    from "../util/lightBlockPropagationUtil";
import LightBlockMapMaterialUtil from "../util/lightBlockMapMaterialUtil";
import LightBlockSmoothingUtil from "../util/lightBlockSmoothingUtil";
import LightBlockDilationUtil from "../util/lightBlockDilationUtil";
import LightRegionUtil from "../util/lightRegionUtil";
import LightSource from "../types/lightSource";

// All lights except the head light, stored as data and delivered to shaders as 3D textures over the
// room's blocks and the layer of air over them. Real THREE lights would recompile every shader when added and
// shine through walls (see @docs/graphics/lighting.md).
export default class LightBlockMap
{
    // Each block's light from every lamp, added up. Kept from one update to the next, so that one lamp's can
    // be taken out and put back in without the others being worked out again.
    private summedLightBuffer = new Float64Array(LIGHT_BLOCK_MAP_NUM_BLOCKS * 3);
    private summedFluxBuffer = new Float64Array(LIGHT_BLOCK_MAP_NUM_BLOCKS * 3);

    // The lights in the sums, each as it was added, with the box around the blocks it got to.
    private summedLights = new Map<string, {lightSource: LightSource, reach: RoomVolume}>();

    // The sums, smoothed. Unbounded floats (lamps can overlap); exposed into bytes in uploadTextures.
    private blockLightBuffer = new Float32Array(LIGHT_BLOCK_MAP_NUM_BLOCKS * 3);
    private blockFluxBuffer = new Float32Array(LIGHT_BLOCK_MAP_NUM_BLOCKS * 3);

    // Which blocks are open now, and which were at the update before, by which the lights in the sums were added.
    private openBlocks = new Uint8Array(LIGHT_BLOCK_MAP_NUM_BLOCKS);
    private previousOpenBlocks = new Uint8Array(LIGHT_BLOCK_MAP_NUM_BLOCKS);

    private scratch = new LightPropagationScratch();

    // The same light a region at a time (see LightRegionUtil), and the brightest light near each region
    // (see LightBlockDilationUtil); read by getNearbyLightAt only, which needs it no finer.
    private regionLightBuffer = new Float32Array(LightRegionUtil.numRegions * 3);
    private openRegions = new Uint8Array(LightRegionUtil.numRegions);
    private nearbyLightBuffer = new Float32Array(LightRegionUtil.numRegions * 3);

    // RGBA because three.js has no sized format for RGB byte 3D textures. Alpha holds openness (color)
    // and the directional share of the light (flux).
    private colorBuffer = new Uint8Array(LIGHT_BLOCK_MAP_NUM_BLOCKS * 4);
    private fluxBuffer = new Uint8Array(LIGHT_BLOCK_MAP_NUM_BLOCKS * 4);
    private colorTexture: THREE.Data3DTexture;
    private fluxTexture: THREE.Data3DTexture;

    private lightSourceByObjectId = new Map<string, LightSource>();

    // Held here rather than read from App, which would create an import cycle.
    private voxels: Voxel[] | undefined;

    // Consumed once per frame, so many transform updates cost one recomputation.
    private needsRecomputation = true;

    constructor()
    {
        // Zero bytes would decode to a direction; start at "no direction" with no directional share.
        this.fluxBuffer.fill(FLUX_ZERO_BYTE);
        for (let blockIndex = 0; blockIndex < LIGHT_BLOCK_MAP_NUM_BLOCKS; ++blockIndex)
            this.fluxBuffer[blockIndex * 4 + 3] = 0;

        this.colorTexture = createBlockTexture(this.colorBuffer);
        this.fluxTexture = createBlockTexture(this.fluxBuffer);

        LightBlockMapMaterialUtil.setTextures(this.colorTexture, this.fluxTexture);
    }

    requestRecomputation()
    {
        this.needsRecomputation = true;
    }

    // This object outlives rooms, so the previous room's lamps must be dropped explicitly.
    resetForRoom(voxels: Voxel[] | undefined)
    {
        this.voxels = voxels;
        this.lightSourceByObjectId.clear();
        this.needsRecomputation = true;
    }

    // Whether the room has any lamp at all. The fog's lamp tint costs nothing when it has none (see
    // AtmosphereMaterialUtil).
    hasLightSources(): boolean
    {
        return this.lightSourceByObjectId.size > 0;
    }

    addLightSource(objectId: string, lightSource: LightSource)
    {
        this.lightSourceByObjectId.set(objectId, lightSource);
        this.needsRecomputation = true;
    }

    removeLightSource(objectId: string)
    {
        if (this.lightSourceByObjectId.delete(objectId))
            this.needsRecomputation = true;
    }

    // Both of a light's points (see LightSource).
    setLightSourcePosition(objectId: string, worldPos: Vec3, outletPos: Vec3)
    {
        const lightSource = this.lightSourceByObjectId.get(objectId);
        if (lightSource == undefined)
            return;
        if (Vector3DUtil.equal(lightSource.worldPos, worldPos) &&
            Vector3DUtil.equal(lightSource.outletPos, outletPos))
            return;
        this.addLightSource(objectId, {...lightSource, worldPos: {...worldPos}, outletPos: {...outletPos}});
    }

    // Lamp light near a point (linear space), used by the head light to yield to the room. Trilinearly
    // interpolated so the head light doesn't step as the player crosses regions.
    getNearbyLightAt(worldPos: Vec3, outLight: THREE.Color): THREE.Color
    {
        // No open region around, as in the air between two thin walls: the light standing at the point
        // itself then, which the blocks know.
        if (!readOpenCells(this.nearbyLightBuffer, this.openRegions, LightRegionUtil.numCols, LightRegionUtil.numRows,
            worldPos.x / LIGHT_REGION_SIZE_XZ, worldPos.y / COLLISION_LAYER_HEIGHT,
            worldPos.z / LIGHT_REGION_SIZE_XZ, outLight))
        {
            readOpenCells(this.blockLightBuffer, this.openBlocks, NUM_VOXEL_COLS, NUM_VOXEL_ROWS,
                worldPos.x / VOXEL_CELL_SIZE, worldPos.y / COLLISION_LAYER_HEIGHT,
                worldPos.z / VOXEL_CELL_SIZE, outLight);
        }
        return outLight.multiplyScalar(getShareLeftAt(worldPos));
    }

    // Spreading the lamps' light is the costly part, so only the lamps an edit touches are spread again.
    update()
    {
        if (!this.needsRecomputation)
            return;
        this.needsRecomputation = false;

        // Nothing reads openness where there is no light, so a lampless room's block edits cost nothing.
        if (this.lightSourceByObjectId.size === 0 && this.summedLights.size === 0)
            return;

        // Always refreshed, so getNearbyLightAt never answers from a room that was left.
        this.previousOpenBlocks.set(this.openBlocks);
        const editedVolume = LightBlockPropagationUtil.markOpen(this.voxels, this.openBlocks);

        const changedVolume = this.addMissingLights(this.takeOutStaleLights(editedVolume));
        LightBlockSmoothingUtil.smooth(this.summedLightBuffer, this.summedFluxBuffer, this.openBlocks,
            changedVolume, this.blockLightBuffer, this.blockFluxBuffer);

        LightRegionUtil.averageOverRegions(this.blockLightBuffer, this.openBlocks,
            this.regionLightBuffer, this.openRegions);
        LightBlockDilationUtil.dilate(this.regionLightBuffer, this.nearbyLightBuffer,
            this.openRegions);

        this.uploadTextures();
    }

    // Takes out of the sums the lights that are gone or changed, and those that got as far as the edited
    // blocks. Returns the volume it was given, widened by all these reached.
    private takeOutStaleLights(editedVolume: RoomVolume): RoomVolume
    {
        // A block opened beside where a light got to lets it further.
        const volumeNearEdit = RoomVolumeUtil.getExpandedVolume(editedVolume, 1);
        let staleLights = [...this.summedLights].filter(([objectId, {lightSource, reach}]) =>
            this.lightSourceByObjectId.get(objectId) !== lightSource ||
            RoomVolumeUtil.volumesIntersect(reach, volumeNearEdit));

        // Taking a light out costs as much as adding it. So past half of them, it is cheaper to add them all anew.
        const startsOver = 2 * staleLights.length > this.summedLights.size;
        if (startsOver)
        {
            staleLights = [...this.summedLights];
            this.summedLightBuffer.fill(0);
            this.summedFluxBuffer.fill(0);
        }

        let changedVolume = editedVolume;
        for (const [objectId, {lightSource, reach}] of staleLights)
        {
            if (!startsOver)
            {
                LightBlockPropagationUtil.accumulate(this.previousOpenBlocks, lightSource, -1,
                    this.summedLightBuffer, this.summedFluxBuffer, this.scratch);
            }
            this.summedLights.delete(objectId);
            changedVolume = RoomVolumeUtil.getUnion(changedVolume, reach);
        }
        return changedVolume;
    }

    // Adds the lights not in the sums. Returns the volume it was given, widened by all these reach.
    private addMissingLights(changedVolume: RoomVolume): RoomVolume
    {
        for (const [objectId, lightSource] of this.lightSourceByObjectId)
        {
            if (this.summedLights.has(objectId))
                continue;
            const reach = LightBlockPropagationUtil.accumulate(this.openBlocks, lightSource, 1,
                this.summedLightBuffer, this.summedFluxBuffer, this.scratch);
            // One that lights nothing (a lamp built over) stays missing, and is tried again at the next update.
            if (reach == undefined)
                continue;
            this.summedLights.set(objectId, {lightSource, reach});
            changedVolume = RoomVolumeUtil.getUnion(changedVolume, reach);
        }
        return changedVolume;
    }

    // Exposes the accumulated light through the byte range the textures hold.
    private uploadTextures()
    {
        for (let blockIndex = 0; blockIndex < LIGHT_BLOCK_MAP_NUM_BLOCKS; ++blockIndex)
        {
            const sourceIndex = blockIndex * 3;
            const targetIndex = blockIndex * 4;

            // Openness, so the shader can renormalize filtered reads that include solid (lightless)
            // blocks; otherwise objects between block centres get darkened.
            this.colorBuffer[targetIndex + 3] = (this.openBlocks[blockIndex] !== 0) ? 255 : 0;

            const lightR = this.blockLightBuffer[sourceIndex];
            const lightG = this.blockLightBuffer[sourceIndex + 1];
            const lightB = this.blockLightBuffer[sourceIndex + 2];
            // Most of a room is usually dark, and dark needs no arithmetic.
            if (lightR === 0 && lightG === 0 && lightB === 0)
            {
                this.colorBuffer[targetIndex    ] = 0;
                this.colorBuffer[targetIndex + 1] = 0;
                this.colorBuffer[targetIndex + 2] = 0;
                this.fluxBuffer[targetIndex    ] = FLUX_ZERO_BYTE;
                this.fluxBuffer[targetIndex + 1] = FLUX_ZERO_BYTE;
                this.fluxBuffer[targetIndex + 2] = FLUX_ZERO_BYTE;
                this.fluxBuffer[targetIndex + 3] = 0;
                continue;
            }

            // Stores sqrt (squared back in the shader) to spend byte precision on dark falloff.
            // Clamped so overexposure saturates instead of wrapping modulo 256.
            this.colorBuffer[targetIndex    ] = toExposedByte(lightR);
            this.colorBuffer[targetIndex + 1] = toExposedByte(lightG);
            this.colorBuffer[targetIndex + 2] = toExposedByte(lightB);

            // Direction only (magnitude lives in the color texture); zero vector for no light.
            const fluxX = this.blockFluxBuffer[sourceIndex];
            const fluxY = this.blockFluxBuffer[sourceIndex + 1];
            const fluxZ = this.blockFluxBuffer[sourceIndex + 2];
            const fluxLength = Math.sqrt(fluxX*fluxX + fluxY*fluxY + fluxZ*fluxZ);
            if (fluxLength > 0)
            {
                const toByte = 127.5 / fluxLength;
                this.fluxBuffer[targetIndex    ] = 127.5 + fluxX * toByte;
                this.fluxBuffer[targetIndex + 1] = 127.5 + fluxY * toByte;
                this.fluxBuffer[targetIndex + 2] = 127.5 + fluxZ * toByte;
            }
            else
            {
                this.fluxBuffer[targetIndex    ] = FLUX_ZERO_BYTE;
                this.fluxBuffer[targetIndex + 1] = FLUX_ZERO_BYTE;
                this.fluxBuffer[targetIndex + 2] = FLUX_ZERO_BYTE;
            }

            // Share of the light that has a net direction (opposing lamps cancel). Only this share is
            // subject to the facing test, so adding a lamp never darkens a surface. <= 1 because both
            // fields accumulate in step; 0 for solid blocks so it renormalizes like color.
            this.fluxBuffer[targetIndex + 3] =
                Math.min(1, fluxLength / getLightLuminance(lightR, lightG, lightB)) * 255;
        }
        this.colorTexture.needsUpdate = true;
        this.fluxTexture.needsUpdate = true;
    }
}

// What a direction of zero length encodes to, given that the encoding maps [-1,1] onto [0,255].
const FLUX_ZERO_BYTE = 128;

function toExposedByte(light: number): number
{
    return Math.sqrt(Math.min(1, light / LIGHT_BLOCK_MAP_MAX_BRIGHTNESS)) * 255;
}

// How much of the light at the map's edge is left at a point: all of it within the map, and none far enough outside
// (see LIGHT_BLOCK_MAP_FADE_DISTANCE). As the shaders have it (see lightBlockMapGLSL).
function getShareLeftAt(worldPos: Vec3): number
{
    const distance = Math.hypot(Math.max(0, -worldPos.x, worldPos.x - MAX_ROOM_X),
        Math.max(0, -worldPos.y, worldPos.y - LIGHT_BLOCK_MAP_MAX_Y),
        Math.max(0, -worldPos.z, worldPos.z - MAX_ROOM_Z));
    const share = Math.max(0, 1 - distance / LIGHT_BLOCK_MAP_FADE_DISTANCE);
    return share * share;
}

// Reads a field of 3 entries per cell at a point given in cells (centres sit at half-integers), from the
// open cells around it: closed ones are excluded (not counted as dark), so standing at a wall doesn't
// bring the head light back. A point outside the map reads its edge. False, and black, where no cell around is
// open. The grid is the regions' or the blocks': both are indexed layer fastest, then column, then row.
function readOpenCells(field: Float32Array, isOpen: Uint8Array, numCols: number, numRows: number,
    x: number, y: number, z: number, outLight: THREE.Color): boolean
{
    const col = x - 0.5, row = z - 0.5, layer = y - 0.5;
    const col0 = Math.floor(col), row0 = Math.floor(row), layer0 = Math.floor(layer);
    const colFraction = col - col0, rowFraction = row - row0, layerFraction = layer - layer0;

    let sumR = 0, sumG = 0, sumB = 0, sumWeight = 0;
    for (let rowStep = 0; rowStep < 2; ++rowStep)
    {
        const rowWeight = rowStep === 0 ? 1 - rowFraction : rowFraction;
        const clampedRow = NumUtil.clampInRange(row0 + rowStep, 0, numRows - 1);
        for (let colStep = 0; colStep < 2; ++colStep)
        {
            const colWeight = colStep === 0 ? 1 - colFraction : colFraction;
            const clampedCol = NumUtil.clampInRange(col0 + colStep, 0, numCols - 1);
            for (let layerStep = 0; layerStep < 2; ++layerStep)
            {
                const layerWeight = layerStep === 0 ? 1 - layerFraction : layerFraction;
                const cellIndex = (clampedRow * numCols + clampedCol) * LIGHT_BLOCK_MAP_NUM_LAYERS +
                    NumUtil.clampInRange(layer0 + layerStep, 0, LIGHT_BLOCK_MAP_NUM_LAYERS - 1);
                if (isOpen[cellIndex] === 0)
                    continue;

                const weight = rowWeight * colWeight * layerWeight;
                const at = cellIndex * 3;
                sumR += field[at] * weight;
                sumG += field[at + 1] * weight;
                sumB += field[at + 2] * weight;
                sumWeight += weight;
            }
        }
    }

    const normalize = (sumWeight > 0) ? 1 / sumWeight : 0;
    outLight.setRGB(sumR * normalize, sumG * normalize, sumB * normalize, THREE.LinearSRGBColorSpace);
    return sumWeight > 0;
}

function createBlockTexture(buffer: Uint8Array): THREE.Data3DTexture
{
    // Axes follow the block index layout (layer, column, row), since the first dimension varies fastest;
    // shaders swizzle world positions accordingly (see lightBlockMapGLSL).
    const texture = new THREE.Data3DTexture(buffer, LIGHT_BLOCK_MAP_NUM_LAYERS, NUM_VOXEL_COLS, NUM_VOXEL_ROWS);
    texture.format = THREE.RGBAFormat;
    texture.type = THREE.UnsignedByteType;
    // Data3DTexture defaults to NearestFilter.
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    // Samples outside the map must read its edge, not wrap around.
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.wrapR = THREE.ClampToEdgeWrapping;
    // Linear-space data: leave color space unset to avoid a double conversion.
    texture.needsUpdate = true;
    return texture;
}
