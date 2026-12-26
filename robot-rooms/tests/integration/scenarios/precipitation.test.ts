/** Rain and snow: what stops them as they fall (see PrecipitationCoverUtil). */
import { describe, it, expect } from "vitest";
import { createTestRoom } from "../helpers/roomContent";
import PrecipitationCoverMap from "../../../src/client/graphics/precipitation/maps/precipitationCoverMap";
import PrecipitationCoverUtil, { PRECIPITATION_AREA_MIN_X, PRECIPITATION_AREA_MIN_Z, PRECIPITATION_COVER_HEIGHT,
    PRECIPITATION_COVER_TEXEL as TEXEL, PRECIPITATION_COVER_TEXELS_PER_UNIT, PRECIPITATION_COVER_WIDTH,
    PRECIPITATION_FACE, PRECIPITATION_FLAG, PRECIPITATION_REFERENCE_Y }
    from "../../../src/client/graphics/precipitation/util/precipitationCoverUtil";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import PhysicsManager from "../../../src/shared/physics/physicsManager";
import { ColliderConfig } from "../../../src/shared/physics/types/colliderConfig";
import RoomRuntimeMemory from "../../../src/shared/room/types/roomRuntimeMemory";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import Voxel from "../../../src/shared/voxel/types/voxel";
import VoxelGrid from "../../../src/shared/voxel/types/voxelGrid";
import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MAX, MAX_ROOM_Y, NUM_VOXEL_COLS, VOXEL_CELL_SIZE }
    from "../../../src/shared/system/sharedConstants";

const ROOM_ID = "rainy-room";
// A cell well inside the room, and how many blocks tall the pillar stood in it is.
const ROW = 20, COL = 40, PILLAR_LAYERS = 4;
const CELL_X = (COL + 0.5) * VOXEL_CELL_SIZE, CELL_Z = (ROW + 0.5) * VOXEL_CELL_SIZE;

const anyCollider: ColliderConfig = {
    baseHitboxSize: {sizeX: 1, sizeY: 1, sizeZ: 1},
    applyHardCollisionToOthers: false,
    outgoingSoftCollisionForceMultiplier: 0,
    incomingSoftCollisionForceMultiplier: 0,
    maxClimbableHeight: 0,
};

function noBlocks(): Voxel[]
{
    const voxels = VoxelGrid.createBaseGrid().voxels;
    voxels.forEach(voxel => { voxel.blockLayerMask = 0; });
    return voxels;
}

// What every path meets among the blocks, falling with the given slant.
function cast(voxels: Voxel[], slantX: number): Float32Array
{
    const numTexels = PRECIPITATION_COVER_WIDTH * PRECIPITATION_COVER_HEIGHT;
    const texels = new Float32Array(4 * numTexels);
    PrecipitationCoverUtil.castAtBlocks(voxels, slantX, 0, texels, new Float32Array(numTexels));
    return texels;
}

// Where the map holds the path that crosses the reference height at a point.
function texelAt(x: number, z: number): number
{
    return 4 * (Math.floor((z - PRECIPITATION_AREA_MIN_Z) * PRECIPITATION_COVER_TEXELS_PER_UNIT)
        * PRECIPITATION_COVER_WIDTH + Math.floor((x - PRECIPITATION_AREA_MIN_X) * PRECIPITATION_COVER_TEXELS_PER_UNIT));
}

describe("what stops rain and snow", () => {
    it("is the ceiling, but for where a block of it is gone", () => {
        const voxels = noBlocks();
        voxels.forEach(voxel => { voxel.blockLayerMask = 1 << COLLISION_LAYER_MAX; });
        voxels[ROW * NUM_VOXEL_COLS + COL].blockLayerMask = 0;
        const texels = cast(voxels, 0);

        const throughTheGap = texelAt(CELL_X, CELL_Z), besideIt = texelAt(CELL_X + VOXEL_CELL_SIZE, CELL_Z);
        expect(texels[throughTheGap + TEXEL.code]).toBe(PRECIPITATION_FACE.top);
        expect(texels[throughTheGap + TEXEL.plane]).toBe(0);
        expect(texels[besideIt + TEXEL.plane]).toBe(MAX_ROOM_Y);
    });

    it("is the side of a pillar the wind drives it against", () => {
        const voxels = noBlocks();
        voxels[ROW * NUM_VOXEL_COLS + COL].blockLayerMask = (1 << PILLAR_LAYERS) - 1;
        const pillarTop = PILLAR_LAYERS * COLLISION_LAYER_HEIGHT, pillarSide = COL * VOXEL_CELL_SIZE;
        // As far along as it falls, so the path that meets the side halfway up comes from this far before it.
        const texels = cast(voxels, 1);
        const texel = texelAt(pillarSide - (PRECIPITATION_REFERENCE_Y - 0.5 * pillarTop), CELL_Z);

        // It lands on the pillar's top past the side's upper edge, and on the floor before its lower one.
        expect(texels[texel + TEXEL.code]).toBe(PRECIPITATION_FACE.acrossX | PRECIPITATION_FLAG.landsOver
            | PRECIPITATION_FLAG.landsUnder);
        expect(texels[texel + TEXEL.plane]).toBe(pillarSide);
        expect([texels[texel + TEXEL.low], texels[texel + TEXEL.high]]).toEqual([0, pillarTop]);
    });

    it("is a thing standing under the open sky, until it is gone", () => {
        const room = createTestRoom(ROOM_ID, "", RoomTypeEnumMap.Hub);
        room.voxelGrid.voxels.forEach(voxel => { voxel.blockLayerMask = 0; });
        PhysicsManager.load(new RoomRuntimeMemory(room, {}));
        try
        {
            const physicsRoom = PhysicsManager.physicsRooms[ROOM_ID];
            const map = new PrecipitationCoverMap();
            const texels = map.texture.image.data as Float32Array;
            const underIt = texelAt(CELL_X, CELL_Z);
            map.update(physicsRoom, 0, 0);
            expect(texels[underIt + TEXEL.plane]).toBe(0);

            PhysicsManager.addObject(ROOM_ID, "a-thing", ObjectTypeConfigMap.getIndexByType("Player"), {
                hitbox: {center: {x: CELL_X, y: 1, z: CELL_Z}, halfSize: {x: 1, y: 1, z: 1}},
                colliderConfig: anyCollider,
            });
            map.update(physicsRoom, 0, 0);
            expect(texels[underIt + TEXEL.plane]).toBe(2);

            PhysicsManager.removeObject(ROOM_ID, "a-thing");
            map.update(physicsRoom, 0, 0);
            expect(texels[underIt + TEXEL.plane]).toBe(0);
        }
        finally
        {
            PhysicsManager.unload(ROOM_ID);
        }
    });
});
