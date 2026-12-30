import AABB3 from "../../math/types/aabb3";
import Vec3 from "../../math/types/vec3";
import { PET_BODY_HEIGHT, PET_CLIMB_LAYERS, PET_HITBOX_WIDTH } from "../../graphics/mesh/composition/types/compositionConstants/petCompositionConstants";
import Room from "../../room/types/room";
import { COLLISION_LAYER_HEIGHT, MAX_NPC_DROP_LAYERS, MAX_ROOM_X, MAX_ROOM_Z,
    VOXEL_CELL_SIZE } from "../../system/sharedConstants";
import Voxel from "../../voxel/types/voxel";
import VoxelWalker from "../../voxel/types/voxelWalker";
import VoxelQueryUtil from "../../voxel/util/voxelQueryUtil";
import ObjectTransform from "../types/objectTransform";
import NpcFacingUtil from "./npcFacingUtil";
import ObjectObstacleUtil from "./objectObstacleUtil";

// A body that only touches a block isn't in it.
const CLEARANCE_MARGIN = 0.01;
// How finely a way is looked along for an edge (see leadsOverEdge): finer than what a pet's body is short of spanning the
// narrowest gap it falls into.
const EDGE_LOOK_STEP = 0.25 * VOXEL_CELL_SIZE;

// A pet as it finds its way about the grid (see VoxelPathUtil): lower than a player, climbing higher, and going down no
// farther than an NPC.
export const PET_WALKER: VoxelWalker = {bodyLayers: Math.ceil(PET_BODY_HEIGHT / COLLISION_LAYER_HEIGHT),
    climbLayers: PET_CLIMB_LAYERS, dropLayers: MAX_NPC_DROP_LAYERS};

// A pet's body in a room. Its position is its middle, and its transform's direction points behind it, as a player's does
// (see FORWARD_DIR).
const PetBodyUtil =
{
    // Where a pet standing on a point of a floor has its middle; and back.
    getStandingPos: (feet: Vec3): Vec3 =>
    {
        return {x: feet.x, y: feet.y + 0.5 * PET_BODY_HEIGHT, z: feet.z};
    },
    getFeet: (pos: Vec3): Vec3 =>
    {
        return {x: pos.x, y: pos.y - 0.5 * PET_BODY_HEIGHT, z: pos.z};
    },
    getBox: (pos: Vec3): AABB3 =>
    {
        return {center: pos, halfSize: {x: 0.5 * PET_HITBOX_WIDTH, y: 0.5 * PET_BODY_HEIGHT, z: 0.5 * PET_HITBOX_WIDTH}};
    },
    // The transform direction of a pet that looks a way across the floor (see NpcFacingUtil), and back.
    getDir: (facing: number): Vec3 =>
    {
        const ahead = NpcFacingUtil.getDir(facing);
        return {x: -ahead.x, y: 0, z: -ahead.z};
    },
    getFacing: (dir: Vec3): number =>
    {
        return NpcFacingUtil.getDegrees({x: -dir.x, y: 0, z: -dir.z});
    },
    // Whether a pet with its middle there is in the room or over it, in no block, and in nothing as solid as one.
    isClear: (room: Room, pos: Vec3): boolean =>
    {
        const half = 0.5 * PET_HITBOX_WIDTH - CLEARANCE_MARGIN;
        const halfHeight = 0.5 * PET_BODY_HEIGHT - CLEARANCE_MARGIN;
        if (!(pos.x - half >= 0 && pos.x + half <= MAX_ROOM_X && pos.z - half >= 0 && pos.z + half <= MAX_ROOM_Z
            && pos.y - halfHeight >= 0 && pos.y + halfHeight <= ObjectTransform.encodableBounds.maxY))
        {
            return false;
        }
        const voxels = room.voxelGrid.voxels;
        const lastRow = VoxelQueryUtil.getVoxelRowFromWorldZ(pos.z + half);
        const lastCol = VoxelQueryUtil.getVoxelColFromWorldX(pos.x + half);
        const lastLayer = VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(pos.y + halfHeight);
        for (let row = VoxelQueryUtil.getVoxelRowFromWorldZ(pos.z - half); row <= lastRow; ++row)
        {
            for (let col = VoxelQueryUtil.getVoxelColFromWorldX(pos.x - half); col <= lastCol; ++col)
            {
                for (let layer = VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(pos.y - halfHeight); layer <= lastLayer; ++layer)
                {
                    if (VoxelQueryUtil.isVoxelBlockPresentAt(voxels, row, col, layer))
                        return false;
                }
            }
        }
        return ObjectObstacleUtil.isBoxClear(room.objectById,
            {center: pos, halfSize: {x: half, y: halfHeight, z: half}});
    },
    // The point of a floor under a pet's feet: where it stands, or, held up off them (by a fan's wind), where it would come
    // down.
    getFloorUnder: (voxels: Voxel[], feet: Vec3): Vec3 =>
    {
        return {x: feet.x, y: findFloorUnder(voxels, feet) * COLLISION_LAYER_HEIGHT, z: feet.z};
    },
    // Whether a pet going straight from point to point of a way, from where its feet are, would come to an edge higher than
    // it goes down (see PET_WALKER), taking steps as it meets them. It sets out over the floor under it (see getFloorUnder).
    leadsOverEdge: (voxels: Voxel[], feet: Vec3, way: Vec3[]): boolean =>
    {
        let floor: number | undefined = findFloorUnder(voxels, feet);
        let from = feet;
        for (const to of way)
        {
            const numSteps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / EDGE_LOOK_STEP);
            for (let i = 1; i <= numSteps; ++i)
            {
                floor = findFloor(voxels, {x: from.x + (to.x - from.x) * i / numSteps, y: 0,
                    z: from.z + (to.z - from.z) * i / numSteps}, floor);
                if (floor == undefined)
                    return true;
            }
            from = to;
        }
        return false;
    },
}

// The floor under a pet's feet, by its layer, however far down it is (see PetBodyUtil.getFloorUnder).
function findFloorUnder(voxels: Voxel[], feet: Vec3): number
{
    let layer = Math.round(feet.y / COLLISION_LAYER_HEIGHT);
    let floor = findFloor(voxels, feet, layer);
    while (floor == undefined)
        floor = findFloor(voxels, feet, --layer);
    return floor;
}

// The floor a pet comes onto at a place, by its layer, from the floor of another layer right beside it: the highest under
// any part of its body, of those it could step up or go down to. The one it is on, inside a wall, which stops it; and
// undefined over an edge.
function findFloor(voxels: Voxel[], at: Vec3, layer: number): number | undefined
{
    const half = 0.5 * PET_HITBOX_WIDTH - CLEARANCE_MARGIN;
    const highest = layer + PET_WALKER.climbLayers;
    const none = layer - PET_WALKER.dropLayers - 1;
    const lastRow = VoxelQueryUtil.getVoxelRowFromWorldZ(at.z + half);
    const lastCol = VoxelQueryUtil.getVoxelColFromWorldX(at.x + half);
    let floor = none;
    let walled = true;
    for (let row = VoxelQueryUtil.getVoxelRowFromWorldZ(at.z - half); row <= lastRow; ++row)
    {
        for (let col = VoxelQueryUtil.getVoxelColFromWorldX(at.x - half); col <= lastCol; ++col)
        {
            if (VoxelQueryUtil.isVoxelBlockPresentAt(voxels, row, col, highest))
                continue;
            walled = false;
            let top = highest;
            while (top > floor && !VoxelQueryUtil.isVoxelBlockPresentAt(voxels, row, col, top - 1))
                --top;
            floor = Math.max(floor, top);
        }
    }
    return walled ? layer : (floor == none) ? undefined : floor;
}

export default PetBodyUtil;
