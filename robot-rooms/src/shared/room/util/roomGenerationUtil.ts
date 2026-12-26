import Vec3 from "../../math/types/vec3";
import Vector3DUtil from "../../math/util/vector3DUtil";
import AddObjectSignal from "../../object/types/addObjectSignal";
import ObjectGroup from "../../object/types/objectGroup";
import ObjectTransform from "../../object/types/objectTransform";
import DoorObjectTypeConfig from "../../object/types/objectTypeConfig/doorObjectTypeConfig";
import ObjectAttachmentUtil from "../../object/util/objectAttachmentUtil";
import { COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, DEFAULT_TEXTURE_PACK_PATH, GENERATED_WALL_THICKNESS,
    INITIAL_MULTI_PLAYER_ENTRANCE_POS, NUM_COLLISION_LAYERS_PER_STOREY, NUM_VOXEL_COLS, NUM_VOXEL_ROWS,
    STOREY_FLOOR_COLLISION_LAYER, VOXEL_CELL_SIZE } from "../../system/sharedConstants";
import VoxelGrid from "../../voxel/types/voxelGrid";
import VoxelQuadsRuntimeMemory from "../../voxel/types/voxelQuadsRuntimeMemory";
import VoxelQueryUtil from "../../voxel/util/voxelQueryUtil";
import Room from "../types/room";
import RoomGenerationParams from "../types/roomGenerationParams";
import RoomPrefs from "../types/roomPrefs";
import { PrecipitationTypeEnumMap } from "../types/precipitationType";
import { RoomType } from "../types/roomType";
import RoomVolume from "../types/roomVolume";
import RoomPrefsUtil from "./roomPrefsUtil";

// What a generated room is finished in, everywhere: this texture of the plainest pack.
const TEXTURE_INDEX = 0;

// What is seen once its ceiling or a wall is broken open: a pastel blue sky with some clouds. Only new rooms get it: an
// older one keeps the sky it has.
const NEW_ROOM_SKY_COLOR_INDEX = 54; // "#c2e0ff", in the "Atmosphere" palette
const NEW_ROOM_CLOUD_OPACITY_STEP = 90;
// Weather is a choice about one room, so that sky lets nothing fall until someone has it rain or snow.
const NEW_ROOM_PRECIPITATION_TYPE = PrecipitationTypeEnumMap.None;

// Every room a server makes is born here, empty, for whoever uses it to build in (see
// @docs/geometry/room_generation.md), as is the template a new room starts from in the room editor (see
// RoomTemplateUtil): so every room-level parameter must be decided here.
const RoomGenerationUtil =
{
    // What every room a server makes is: two open storeys inside its boundary wall, with the slab between them and the
    // ceiling over them.
    getDefaultParams: (): RoomGenerationParams =>
    {
        const lastRow = NUM_VOXEL_ROWS - 1, lastCol = NUM_VOXEL_COLS - 1;
        const makeWall = (rowMin: number, rowMax: number, colMin: number, colMax: number) =>
            new RoomVolume(rowMin, rowMax, colMin, colMax, COLLISION_LAYER_MIN, COLLISION_LAYER_MAX);
        return {
            filledZones: [
                makeWall(0, GENERATED_WALL_THICKNESS - 1, 0, lastCol),
                makeWall(lastRow - GENERATED_WALL_THICKNESS + 1, lastRow, 0, lastCol),
                makeWall(0, lastRow, 0, GENERATED_WALL_THICKNESS - 1),
                makeWall(0, lastRow, lastCol - GENERATED_WALL_THICKNESS + 1, lastCol),
            ],
            hasStoreyFloor: true,
            hasCeiling: true,
        };
    },
    // Makes a room the one the params describe, leaving its identity untouched (works on existing descriptors too), with
    // the door that is its way in.
    generateRoomContent: (room: Room, params: RoomGenerationParams = RoomGenerationUtil.getDefaultParams()): void =>
    {
        room.texturePackPath = DEFAULT_TEXTURE_PACK_PATH;
        room.voxelGrid = makeVoxelGrid(params);
        room.objectGroup = new ObjectGroup([]);
        addEntranceDoor(room);
    },
    // A new room; the DB assigns its ID.
    generateRoom: (roomName: string, roomType: RoomType, ownerUserID: string = "", ownerUserName: string = "",
        params: RoomGenerationParams = RoomGenerationUtil.getDefaultParams()): Room =>
    {
        // What the room is, is an admin's to say (see RoomDescUtil).
        const room = new Room(undefined, roomName, roomType, ownerUserID, ownerUserName,
            "", RoomPrefsUtil.encode(RoomGenerationUtil.getPrefs()), "" /*roomDesc*/,
            new VoxelGrid([], new VoxelQuadsRuntimeMemory()), new ObjectGroup([]));
        RoomGenerationUtil.generateRoomContent(room, params);
        return room;
    },
    // The settings a new room starts with, its atmosphere among them (see @docs/graphics/lighting.md). They are stored
    // whole, so that no default changed later (see RoomPrefsUtil) repaints the room.
    getPrefs: (): RoomPrefs =>
    {
        return {...RoomPrefsUtil.decode(""), skyColorIndex: NEW_ROOM_SKY_COLOR_INDEX,
            cloudOpacityStep: NEW_ROOM_CLOUD_OPACITY_STEP, precipitationType: NEW_ROOM_PRECIPITATION_TYPE};
    },
    // The open space of each of a generated room's storeys, the lower first.
    getStoreys,
}

// The top layer is left over them as the room's ceiling, whose blocks are all there is between it and the sky.
function getStoreys(): RoomVolume[]
{
    const rowMax = NUM_VOXEL_ROWS - 1 - GENERATED_WALL_THICKNESS;
    const colMax = NUM_VOXEL_COLS - 1 - GENERATED_WALL_THICKNESS;
    return [COLLISION_LAYER_MIN, STOREY_FLOOR_COLLISION_LAYER + 1].map(collisionLayerMin => new RoomVolume(
        GENERATED_WALL_THICKNESS, rowMax, GENERATED_WALL_THICKNESS, colMax,
        collisionLayerMin, collisionLayerMin + NUM_COLLISION_LAYERS_PER_STOREY - 1));
}

// The blocks are set straight into the grid: an edit of one (see RoomVolumeUtil) is announced (see
// voxelQuadChangeObservable), and a browser draws what is announced into the room on screen.
function makeVoxelGrid(params: RoomGenerationParams): VoxelGrid
{
    const makeLayer = (layer: number) => new RoomVolume(0, NUM_VOXEL_ROWS - 1, 0, NUM_VOXEL_COLS - 1, layer, layer);
    const filledVolumes = [...params.filledZones];
    if (params.hasStoreyFloor)
        filledVolumes.push(makeLayer(STOREY_FLOOR_COLLISION_LAYER));
    if (params.hasCeiling)
        filledVolumes.push(makeLayer(COLLISION_LAYER_MAX));

    const voxelGrid = VoxelGrid.createBaseGrid();
    voxelGrid.quadsMem.quads.fill(TEXTURE_INDEX);
    for (const voxel of voxelGrid.voxels)
    {
        voxel.blockLayerMask = 0;
        for (const {rowMin, rowMax, colMin, colMax, collisionLayerMin, collisionLayerMax} of filledVolumes)
        {
            if (voxel.row >= rowMin && voxel.row <= rowMax && voxel.col >= colMin && voxel.col <= colMax)
                voxel.blockLayerMask |= (1 << (collisionLayerMax + 1)) - (1 << collisionLayerMin);
        }
    }
    return voxelGrid;
}

// The door that is the room's way in, without which it can't be left: on the wall every new room has it on (see
// INITIAL_MULTI_PLAYER_ENTRANCE_POS), wherever the room's blocks put that wall's face, the outermost that holds it.
// Where none does, it goes as near its usual place as is open before it, and only the blocks it lacks are put behind it.
function addEntranceDoor(room: Room): void
{
    const {voxels} = room.voxelGrid;
    const door = DoorObjectTypeConfig.util.makeEntranceDoor(room.id, INITIAL_MULTI_PLAYER_ENTRANCE_POS);
    const {pos, dir} = door.transform;
    const hasBlock = ({row, col, layer}: {row: number, col: number, layer: number}) =>
        VoxelQueryUtil.isVoxelBlockPresentAt(voxels, row, col, layer);

    const openPlaces: Vec3[] = [];
    const maxDepth = Math.max(NUM_VOXEL_ROWS, NUM_VOXEL_COLS);
    for (let depth = 1; depth < maxDepth; ++depth)
    {
        const place = Vector3DUtil.add(pos,
            Vector3DUtil.scale(dir, (depth - GENERATED_WALL_THICKNESS) * VOXEL_CELL_SIZE));
        // (What is before a door is what is behind one that faces the other way.)
        if (!getCellsBehind(door, place, Vector3DUtil.scale(dir, -1)).some(hasBlock))
            openPlaces.push(place);
    }
    const distSqr = (place: Vec3) => Vector3DUtil.distSqr(place, pos);
    door.transform.pos = openPlaces.find(place => getCellsBehind(door, place, dir).every(hasBlock))
        ?? openPlaces.sort((a, b) => distSqr(a) - distSqr(b))[0]
        ?? pos;

    for (const {row, col, layer} of getCellsBehind(door, door.transform.pos, dir))
        VoxelQueryUtil.getVoxel(voxels, row, col)!.blockLayerMask |= 1 << layer;
    room.objectGroup.addObject(door);
}

// The cells right behind a door put there, which hold it once they are blocks.
function getCellsBehind(door: AddObjectSignal, pos: Vec3, dir: Vec3): {row: number, col: number, layer: number}[]
{
    const cells: {row: number, col: number, layer: number}[] = [];
    ObjectAttachmentUtil.forEachSupportingBlock(door.objectTypeIndex, new ObjectTransform(pos, dir, door.transform.scale),
        (row, col, layer) => {
            cells.push({row, col, layer});
            return true;
        });
    return cells;
}

export default RoomGenerationUtil;
