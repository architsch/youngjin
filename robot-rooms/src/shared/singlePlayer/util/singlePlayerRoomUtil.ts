import Vec3 from "../../math/types/vec3";
import ObjectTypeConfigMap from "../../object/maps/objectTypeConfigMap";
import { DoorTypeEnumMap } from "../../object/types/doorType";
import ObjectTransform from "../../object/types/objectTransform";
import DoorObjectTypeConfig from "../../object/types/objectTypeConfig/doorObjectTypeConfig";
import { PLAYER_HEIGHT } from "../../object/types/objectTypeConfig/playerObjectTypeConfig";
import DoorEntranceUtil from "../../object/util/doorEntranceUtil";
import ObjectTagUtil from "../../object/util/objectTagUtil";
import Room from "../../room/types/room";
import { COLLISION_LAYER_HEIGHT, MAX_ROOM_X, MAX_ROOM_Y, MAX_ROOM_Z, SINGLE_PLAYER_START_TAG,
    UNIT_VEC3 } from "../../system/sharedConstants";
import VoxelPathUtil from "../../voxel/util/voxelPathUtil";
import VoxelQueryUtil from "../../voxel/util/voxelQueryUtil";

// How far under a point the search for its floor begins, so a point on a ceiling isn't taken to be in it.
const FLOOR_SEARCH_INSET = 0.01;

const doorTypeIndex = ObjectTypeConfigMap.getIndexByType("Door");

const SinglePlayerRoomUtil =
{
    // Where a single-player room's player starts: on the floor under the object tagged as the start; with none, coming in
    // by the room's default entrance, as into a multiplayer room (see DoorEntranceUtil); and with no such door either, in
    // the middle of the room. Of several entrances always the first, since a mode's steps ask again where it was.
    getPlayerStartTransform: (room: Room): ObjectTransform =>
    {
        const marker = ObjectTagUtil.findObject(room, SINGLE_PLAYER_START_TAG);
        if (marker != undefined)
            return standOn(getFloorUnder(room, marker.transform.pos));

        const entrance = Object.values(room.objectById).find(obj => obj.objectTypeIndex == doorTypeIndex
            && DoorObjectTypeConfig.util.getDoorType(obj) == DoorTypeEnumMap.DefaultEntrance);
        if (entrance != undefined)
            return DoorEntranceUtil.getArrivalTransform(room, entrance);

        return standOn(getMiddle(room));
    },
}

// A player standing on a point of a floor, facing north: their transform's direction points behind them.
function standOn(feet: Vec3): ObjectTransform
{
    return new ObjectTransform({x: feet.x, y: feet.y + 0.5 * PLAYER_HEIGHT, z: feet.z}, {x: 0, y: 0, z: 1},
        {...UNIT_VEC3});
}

function getFloorUnder(room: Room, pos: Vec3): Vec3
{
    // (A stored position decodes a little off where it was put; see ObjectTransform.)
    const start = {x: round(pos.x), y: round(pos.y), z: round(pos.z)};
    const origin = {x: start.x, y: start.y - FLOOR_SEARCH_INSET, z: start.z};
    const drop = VoxelQueryUtil.getDistanceToOccupiedBlock(room.voxelGrid.voxels, origin,
        {x: 0, y: -1, z: 0}, MAX_ROOM_Y);
    const floorY = Math.max(0,
        COLLISION_LAYER_HEIGHT * Math.round((origin.y - drop) / COLLISION_LAYER_HEIGHT));
    return {x: start.x, y: floorY, z: start.z};
}

// The middle of the room on its own floor, or as near that as its blocks leave a place to stand.
function getMiddle(room: Room): Vec3
{
    const middle = {x: 0.5 * MAX_ROOM_X + 0.5, y: 0, z: 0.5 * MAX_ROOM_Z + 0.5};
    const vertex = VoxelPathUtil.findNearestStandable(room.voxelGrid.voxels, middle);
    return (vertex == undefined) ? middle : VoxelPathUtil.toWorld(vertex);
}

// To the nearest thousandth of a world unit, which is finer than anything is placed by.
function round(value: number): number
{
    return Math.round(1000 * value) / 1000;
}

export default SinglePlayerRoomUtil;
