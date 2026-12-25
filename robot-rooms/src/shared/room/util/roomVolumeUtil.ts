import NumUtil from "../../math/util/numUtil";
import { COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, COLLISION_LAYER_NULL, GENERATED_WALL_THICKNESS, NUM_VOXEL_COLS,
    NUM_VOXEL_QUADS_PER_COLLISION_LAYER, NUM_VOXEL_ROWS } from "../../system/sharedConstants";
import Voxel from "../../voxel/types/voxel";
import VoxelQuadUpdateUtil from "../../voxel/util/voxelQuadUpdateUtil";
import VoxelQueryUtil from "../../voxel/util/voxelQueryUtil";
import VoxelUpdateUtil from "../../voxel/util/voxelUpdateUtil";
import RoomPalette from "../types/roomPalette";
import RoomVolume from "../types/roomVolume";

const RoomVolumeUtil =
{
    volumesIntersect(volume1: RoomVolume, volume2: RoomVolume): boolean
    {
        const [rows, cols, layers] = getRangeIntersections(volume1, volume2);
        return rows != null && cols != null && layers != null;
    },
    // The smallest volume that holds both.
    getUnion(volume1: RoomVolume, volume2: RoomVolume): RoomVolume
    {
        return new RoomVolume(
            Math.min(volume1.rowMin, volume2.rowMin), Math.max(volume1.rowMax, volume2.rowMax),
            Math.min(volume1.colMin, volume2.colMin), Math.max(volume1.colMax, volume2.colMax),
            Math.min(volume1.collisionLayerMin, volume2.collisionLayerMin),
            Math.max(volume1.collisionLayerMax, volume2.collisionLayerMax));
    },
    // The volume expanded by `amount` walls on all six sides (negative shrinks): GENERATED_WALL_THICKNESS voxels
    // sideways, and one layer up and down, which is how thick a storey's slab is. So, for volumes laid out in whole
    // walls' thicknesses, expand(a, 1) meets b where the two are less than a wall apart, stacked ones included.
    getExpandedVolume(volume: RoomVolume, amount: number): RoomVolume
    {
        const sideways = amount * GENERATED_WALL_THICKNESS;
        return new RoomVolume(
            volume.rowMin - sideways, volume.rowMax + sideways,
            volume.colMin - sideways, volume.colMax + sideways,
            volume.collisionLayerMin - amount, volume.collisionLayerMax + amount);
    },
    // Carves a volume out of the grid in two passes: remove its blocks, then finish the faces enclosing it in
    // the palette. Which of them are drawn follows from what is still solid, so volumes can be carved in any
    // order.
    carveOutVolume(voxels: Voxel[], volume: RoomVolume, palette: RoomPalette): void
    {
        if (!volumeIsInsideGrid(volume))
        {
            console.error(`RoomVolumeUtil::carveOutVolume :: Volume's bounds are improper (volume = ${JSON.stringify(volume)}).`);
            return;
        }

        // Blocks removed via VoxelUpdateUtil (no room passed, so no validation), which updates faces
        // from actual solidity.
        for (let row = volume.rowMin; row <= volume.rowMax; ++row)
        {
            for (let col = volume.colMin; col <= volume.colMax; ++col)
            {
                for (let layer = volume.collisionLayerMin; layer <= volume.collisionLayerMax; ++layer)
                {
                    VoxelUpdateUtil.removeVoxelBlock(undefined, voxels,
                        VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(row, col, layer));
                }
            }
        }

        // Faces belong to the enclosing blocks and are drawn only where such a block exists.
        for (let row = volume.rowMin; row <= volume.rowMax; ++row)
        {
            for (let layer = volume.collisionLayerMin; layer <= volume.collisionLayerMax; ++layer)
            {
                paintEnclosingFace(voxels, row, volume.colMin-1, "x", "+", layer, palette.wall);
                paintEnclosingFace(voxels, row, volume.colMax+1, "x", "-", layer, palette.wall);
            }
        }
        for (let col = volume.colMin; col <= volume.colMax; ++col)
        {
            for (let layer = volume.collisionLayerMin; layer <= volume.collisionLayerMax; ++layer)
            {
                paintEnclosingFace(voxels, volume.rowMin-1, col, "z", "+", layer, palette.wall);
                paintEnclosingFace(voxels, volume.rowMax+1, col, "z", "-", layer, palette.wall);
            }
        }

        // Floor and ceiling; outside the layer range, the room's own floor/ceiling closes the volume
        // (see COLLISION_LAYER_NULL).
        const floorCollisionLayer = volume.collisionLayerMin - 1;
        const ceilingCollisionLayer = volume.collisionLayerMax + 1;

        for (let row = volume.rowMin; row <= volume.rowMax; ++row)
        {
            for (let col = volume.colMin; col <= volume.colMax; ++col)
            {
                paintEnclosingFace(voxels, row, col, "y", "+", floorCollisionLayer, palette.floor);
                paintEnclosingFace(voxels, row, col, "y", "-", ceilingCollisionLayer, palette.ceiling);
            }
        }
    },
    // Fills a volume with blocks (steps, block work), finished like the space around it: walked on, seen from the
    // side, passed under. After carving; in any order, as carving is.
    fillVolume(voxels: Voxel[], volume: RoomVolume, palette: RoomPalette): void
    {
        if (!volumeIsInsideGrid(volume))
        {
            console.error(`RoomVolumeUtil::fillVolume :: Volume's bounds are improper (volume = ${JSON.stringify(volume)}).`);
            return;
        }

        const textures = new Array<number>(NUM_VOXEL_QUADS_PER_COLLISION_LAYER).fill(palette.wall);
        textures[VoxelQueryUtil.getVoxelQuadIndexOffsetInsideLayer("y", "+")] = palette.floor;
        textures[VoxelQueryUtil.getVoxelQuadIndexOffsetInsideLayer("y", "-")] = palette.ceiling;

        for (let row = volume.rowMin; row <= volume.rowMax; ++row)
        {
            for (let col = volume.colMin; col <= volume.colMax; ++col)
            {
                for (let layer = volume.collisionLayerMin; layer <= volume.collisionLayerMax; ++layer)
                {
                    VoxelUpdateUtil.addVoxelBlock(undefined, voxels,
                        VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(row, col, layer), textures);
                }
            }
        }
    },
}

// What two volumes share of each axis (rows, columns, layers), null where they share none of it.
function getRangeIntersections(volume1: RoomVolume, volume2: RoomVolume): ([number, number] | null)[]
{
    return [
        NumUtil.getRangeIntersection([volume1.rowMin, volume1.rowMax], [volume2.rowMin, volume2.rowMax]),
        NumUtil.getRangeIntersection([volume1.colMin, volume1.colMax], [volume2.colMin, volume2.colMax]),
        NumUtil.getRangeIntersection([volume1.collisionLayerMin, volume1.collisionLayerMax],
            [volume2.collisionLayerMin, volume2.collisionLayerMax]),
    ];
}

// Within the grid and correctly ordered. Touching the room's edge is allowed.
function volumeIsInsideGrid(volume: RoomVolume): boolean
{
    return volume.rowMin >= 0 && volume.rowMax <= NUM_VOXEL_ROWS-1 &&
        volume.colMin >= 0 && volume.colMax <= NUM_VOXEL_COLS-1 &&
        volume.collisionLayerMin >= COLLISION_LAYER_MIN &&
        volume.collisionLayerMax <= COLLISION_LAYER_MAX &&
        volume.rowMin <= volume.rowMax && volume.colMin <= volume.colMax &&
        volume.collisionLayerMin <= volume.collisionLayerMax;
}

// Finishes one enclosing face. It is drawn only if the enclosing block is solid, and outside the layer
// range it is the room's own floor or ceiling (see VoxelQueryUtil.isVoxelQuadVisible).
function paintEnclosingFace(voxels: Voxel[], row: number, col: number,
    facingAxis: "x" | "y" | "z", orientation: "-" | "+", collisionLayer: number,
    textureIndex: number): void
{
    const voxel = VoxelQueryUtil.getVoxel(voxels, row, col);
    if (voxel == undefined)
        return; // outside the room, where there is no face to finish

    // Room floor and ceiling faces share one layer position.
    const quadCollisionLayer = (collisionLayer < COLLISION_LAYER_MIN || collisionLayer > COLLISION_LAYER_MAX)
        ? COLLISION_LAYER_NULL : collisionLayer;
    VoxelQuadUpdateUtil.setVoxelQuadTexture(voxel, VoxelQueryUtil.getVoxelQuadIndex(
        row, col, facingAxis, orientation, quadCollisionLayer), textureIndex);
}

export default RoomVolumeUtil;
