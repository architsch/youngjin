import * as THREE from "three";
import Voxel from "../../../../shared/voxel/types/voxel";
import { COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, NUM_COLLISION_LAYERS, NUM_VOXEL_COLS, NUM_VOXEL_ROWS }
    from "../../../../shared/system/sharedConstants";
import RoomExposureUtil, { NUM_ROOM_CELLS } from "../../../voxel/util/roomExposureUtil";
import { ROOM_CELL_HOLDS_BLOCK, ROOM_CELL_IS_CARVED } from "../../shaders/roomCellGLSL";

const blockFlags = new Uint8Array(NUM_ROOM_CELLS);
const texels = new Uint8Array(NUM_ROOM_CELLS);

// A texel for each cell of the room on screen (see roomCellGLSL): whether it holds a block, and whether it is carved (see
// RoomExposureUtil). There from the start, since the sky's shader has it bound before any room is.
const RoomCellMap =
{
    texture: createTexture(),

    setBlocks: (voxels: Voxel[]): void =>
    {
        for (const {row, col, blockLayerMask} of voxels)
        {
            const firstCellIndex = RoomExposureUtil.getCellIndex(row, col, COLLISION_LAYER_MIN);
            for (let collisionLayer = COLLISION_LAYER_MIN; collisionLayer <= COLLISION_LAYER_MAX; ++collisionLayer)
            {
                blockFlags[firstCellIndex + collisionLayer] =
                    (blockLayerMask & (1 << collisionLayer)) != 0 ? ROOM_CELL_HOLDS_BLOCK : 0;
            }
        }
    },
    // Puts the two together for the GPU.
    update: (): void =>
    {
        const carvedFlags = RoomExposureUtil.getCarvedFlags();
        for (let i = 0; i < NUM_ROOM_CELLS; ++i)
            texels[i] = blockFlags[i] + carvedFlags[i] * ROOM_CELL_IS_CARVED;
        RoomCellMap.texture.needsUpdate = true;
    },
}

function createTexture(): THREE.Data3DTexture
{
    const texture = new THREE.Data3DTexture(texels, NUM_COLLISION_LAYERS, NUM_VOXEL_COLS, NUM_VOXEL_ROWS);
    texture.format = THREE.RedIntegerFormat;
    texture.type = THREE.UnsignedByteType;
    texture.internalFormat = "R8UI";
    texture.minFilter = THREE.NearestFilter;
    texture.magFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.unpackAlignment = 1;
    texture.needsUpdate = true;
    return texture;
}

export default RoomCellMap;
