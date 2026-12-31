import * as THREE from "three";
import NumUtil from "../../../shared/math/util/numUtil";
import Voxel from "../../../shared/voxel/types/voxel";
import { COLLISION_LAYER_MAX, NUM_COLLISION_LAYERS, NUM_VOXEL_COLS, NUM_VOXEL_ROWS }
    from "../../../shared/system/sharedConstants";

// How open to the air the room on screen is: 0 within walls and a ceiling, whatever windows and holes they have, and 1
// once enough of them is gone. The sky's fog goes by it (see skyShader).

// How much of its walls and ceiling is gone from a room that still counts as closed, and from one that is all open.
const CLOSED_ROOM_OPEN_SHARE = 0.1;
const OPEN_ROOM_OPEN_SHARE = 0.3;

const CEILING_BIT = 1 << COLLISION_LAYER_MAX;
const NUM_WALL_COLUMNS = 2 * (NUM_VOXEL_ROWS + NUM_VOXEL_COLS) - 4;
// Every layer of the outermost columns, and the ceiling over the others.
const NUM_WALL_AND_CEILING_BLOCKS = NUM_WALL_COLUMNS * (NUM_COLLISION_LAYERS - 1) + NUM_VOXEL_ROWS * NUM_VOXEL_COLS;

// Holder never replaced (three.js re-reads "value"; see AtmosphereMaterialUtil).
const skyOpenAirUniform = { value: 0 };

let voxels: Voxel[] | undefined;
let needsUpdate = false;

const OpenAirUtil =
{
    bindUniform: (shader: THREE.WebGLProgramParametersWithUniforms): void =>
    {
        shader.uniforms.skyOpenAir = skyOpenAirUniform;
    },
    // Those of the room on screen.
    setVoxels: (roomVoxels: Voxel[]): void =>
    {
        voxels = roomVoxels;
        needsUpdate = true;
    },
    requestUpdate: (): void =>
    {
        needsUpdate = true;
    },
    // Once per frame, so that many edits cost one count.
    update: (): void =>
    {
        if (!needsUpdate || voxels == undefined)
            return;
        needsUpdate = false;

        const openShare = 1 - countWallAndCeilingBlocks(voxels) / NUM_WALL_AND_CEILING_BLOCKS;
        skyOpenAirUniform.value = NumUtil.normalizeInRange(openShare, CLOSED_ROOM_OPEN_SHARE, OPEN_ROOM_OPEN_SHARE);
    },
}

function countWallAndCeilingBlocks(roomVoxels: Voxel[]): number
{
    let count = 0;
    for (const { row, col, blockLayerMask } of roomVoxels)
    {
        const isWall = row == 0 || row == NUM_VOXEL_ROWS - 1 || col == 0 || col == NUM_VOXEL_COLS - 1;
        // (Each turn takes the lowest bit out.)
        for (let mask = isWall ? blockLayerMask : blockLayerMask & CEILING_BIT; mask != 0; mask &= mask - 1)
            ++count;
    }
    return count;
}

export default OpenAirUtil;
