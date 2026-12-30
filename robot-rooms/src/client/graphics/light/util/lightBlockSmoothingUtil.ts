import RoomVolume from "../../../../shared/room/types/roomVolume";
import { NUM_VOXEL_COLS, NUM_VOXEL_ROWS } from "../../../../shared/system/sharedConstants";
import { LIGHT_BLOCK_MAP_NUM_BLOCKS, LIGHT_BLOCK_MAP_NUM_LAYERS } from "../../../system/clientConstants";

// Smooths the light field across neighbouring blocks. Linear texture filtering has slope
// discontinuities at block boundaries that read as facets. Separable per-axis sweeps, which visit
// only the columns of layers in or beside what changed.

// Narrow tent kernel; wider would visibly shift light away from its lamp.
export const CENTER_WEIGHT = 0.5;
export const NEIGHBOR_WEIGHT = 0.25;

// What renormalizes a sum, by how many of the two neighbours took part in it.
const NORMALIZE_BY_NUM_NEIGHBORS = [
    1 / CENTER_WEIGHT,
    1 / (CENTER_WEIGHT + NEIGHBOR_WEIGHT),
    1 / (CENTER_WEIGHT + 2 * NEIGHBOR_WEIGHT),
];

// Strides follow the block index layout (see LightBlockPropagationUtil): layer fastest, then column, then row.
// So a column (one voxel's blocks) is a contiguous run of layers.
const LAYER_STRIDE = 1;
const COL_STRIDE = LIGHT_BLOCK_MAP_NUM_LAYERS;
const ROW_STRIDE = NUM_VOXEL_COLS * LIGHT_BLOCK_MAP_NUM_LAYERS;
const NUM_COLUMNS = NUM_VOXEL_COLS * NUM_VOXEL_ROWS;

// What the first two sweeps leave for the next, reused across runs (this runs on every lamp drag).
const lightByLayer = new Float32Array(LIGHT_BLOCK_MAP_NUM_BLOCKS * 3);
const fluxByLayer = new Float32Array(LIGHT_BLOCK_MAP_NUM_BLOCKS * 3);
const lightByCol = new Float32Array(LIGHT_BLOCK_MAP_NUM_BLOCKS * 3);
const fluxByCol = new Float32Array(LIGHT_BLOCK_MAP_NUM_BLOCKS * 3);

const LightBlockSmoothingUtil =
{
    // 3 entries per block. Writes the blocks whose smoothed light can differ now that the light, or the
    // openness, of those in the changed volume does. The direction field is smoothed in step with the
    // light: it would otherwise band, and its length must stay within the light's (see
    // LightBlockPropagationUtil). isOpen: see LightBlockPropagationUtil.markOpen.
    smooth(light: Float64Array, flux: Float64Array, isOpen: Uint8Array, changed: RoomVolume,
        outLight: Float32Array, outFlux: Float32Array)
    {
        // A change carries one block along each axis. Each sweep covers what those after it read.
        sweep(light, lightByLayer, flux, fluxByLayer, isOpen, changed, 2, 2,
            LAYER_STRIDE, LIGHT_BLOCK_MAP_NUM_LAYERS);
        sweep(lightByLayer, lightByCol, fluxByLayer, fluxByCol, isOpen, changed, 2, 1,
            COL_STRIDE, NUM_VOXEL_COLS);
        sweep(lightByCol, outLight, fluxByCol, outFlux, isOpen, changed, 1, 1,
            ROW_STRIDE, NUM_VOXEL_ROWS);
    },
}

// One axis of the kernel, over both fields at once (they share every test of openness), in the columns
// of the changed volume and as many rows and cols round it as told. Solid blocks are excluded and weights
// renormalized, so light never crosses walls while smoothing.
function sweep(sourceLight: Float32Array | Float64Array, targetLight: Float32Array,
    sourceFlux: Float32Array | Float64Array, targetFlux: Float32Array, isOpen: Uint8Array,
    changed: RoomVolume, rowMargin: number, colMargin: number, stride: number, axisLength: number)
{
    const entryStride = stride * 3;
    for (let column = 0; column < NUM_COLUMNS; ++column)
    {
        const col = column % NUM_VOXEL_COLS;
        const row = (column - col) / NUM_VOXEL_COLS;
        if (row < changed.rowMin - rowMargin || row > changed.rowMax + rowMargin ||
            col < changed.colMin - colMargin || col > changed.colMax + colMargin)
            continue;

        const firstBlockIndex = column * LIGHT_BLOCK_MAP_NUM_LAYERS;
        // Along x or z a column lies at one position; along y each of its layers is one.
        const columnPosition = Math.floor(firstBlockIndex / stride) % axisLength;
        for (let layer = 0; layer < LIGHT_BLOCK_MAP_NUM_LAYERS; ++layer)
        {
            const blockIndex = firstBlockIndex + layer;
            const at = blockIndex * 3;
            if (isOpen[blockIndex] === 0)
            {
                targetLight[at] = 0;
                targetLight[at + 1] = 0;
                targetLight[at + 2] = 0;
                targetFlux[at] = 0;
                targetFlux[at + 1] = 0;
                targetFlux[at + 2] = 0;
                continue;
            }

            let lightR = sourceLight[at] * CENTER_WEIGHT;
            let lightG = sourceLight[at + 1] * CENTER_WEIGHT;
            let lightB = sourceLight[at + 2] * CENTER_WEIGHT;
            let fluxX = sourceFlux[at] * CENTER_WEIGHT;
            let fluxY = sourceFlux[at + 1] * CENTER_WEIGHT;
            let fluxZ = sourceFlux[at + 2] * CENTER_WEIGHT;

            // Prevents wrapping across the grid edge.
            const positionAlongAxis = (stride === LAYER_STRIDE) ? layer : columnPosition;
            let numNeighbors = 0;
            if (positionAlongAxis > 0 && isOpen[blockIndex - stride] !== 0)
            {
                const lower = at - entryStride;
                lightR += sourceLight[lower] * NEIGHBOR_WEIGHT;
                lightG += sourceLight[lower + 1] * NEIGHBOR_WEIGHT;
                lightB += sourceLight[lower + 2] * NEIGHBOR_WEIGHT;
                fluxX += sourceFlux[lower] * NEIGHBOR_WEIGHT;
                fluxY += sourceFlux[lower + 1] * NEIGHBOR_WEIGHT;
                fluxZ += sourceFlux[lower + 2] * NEIGHBOR_WEIGHT;
                ++numNeighbors;
            }
            if (positionAlongAxis < axisLength - 1 && isOpen[blockIndex + stride] !== 0)
            {
                const upper = at + entryStride;
                lightR += sourceLight[upper] * NEIGHBOR_WEIGHT;
                lightG += sourceLight[upper + 1] * NEIGHBOR_WEIGHT;
                lightB += sourceLight[upper + 2] * NEIGHBOR_WEIGHT;
                fluxX += sourceFlux[upper] * NEIGHBOR_WEIGHT;
                fluxY += sourceFlux[upper + 1] * NEIGHBOR_WEIGHT;
                fluxZ += sourceFlux[upper + 2] * NEIGHBOR_WEIGHT;
                ++numNeighbors;
            }

            const normalize = NORMALIZE_BY_NUM_NEIGHBORS[numNeighbors];
            targetLight[at] = lightR * normalize;
            targetLight[at + 1] = lightG * normalize;
            targetLight[at + 2] = lightB * normalize;
            targetFlux[at] = fluxX * normalize;
            targetFlux[at + 1] = fluxY * normalize;
            targetFlux[at + 2] = fluxZ * normalize;
        }
    }
}

export default LightBlockSmoothingUtil;
