import ObjectGroup from "../../object/types/objectGroup";
import DoorObjectTypeConfig from "../../object/types/objectTypeConfig/doorObjectTypeConfig";
import { COLLISION_LAYER_MIN, DEFAULT_TEXTURE_PACK_PATH, GENERATED_WALL_THICKNESS,
    INITIAL_MULTI_PLAYER_ENTRANCE_POS, NUM_COLLISION_LAYERS_PER_STOREY, NUM_VOXEL_COLS, NUM_VOXEL_ROWS,
    STOREY_FLOOR_COLLISION_LAYER } from "../../system/sharedConstants";
import VoxelGrid from "../../voxel/types/voxelGrid";
import VoxelQuadsRuntimeMemory from "../../voxel/types/voxelQuadsRuntimeMemory";
import Room from "../types/room";
import RoomPalette from "../types/roomPalette";
import RoomPrefs from "../types/roomPrefs";
import { PrecipitationTypeEnumMap } from "../types/precipitationType";
import { RoomType } from "../types/roomType";
import RoomVolume from "../types/roomVolume";
import RoomPrefsUtil from "./roomPrefsUtil";
import RoomVolumeUtil from "./roomVolumeUtil";

// What a generated room is finished in: one texture of the plainest pack, everywhere.
const PALETTE = new RoomPalette(0, 0, 0, 0);

// What is seen once its ceiling or a wall is broken open: a pastel blue sky with some clouds. Only new rooms get it: an
// older one keeps the sky it has.
const NEW_ROOM_SKY_COLOR_INDEX = 54; // "#c2e0ff", in the "Atmosphere" palette
const NEW_ROOM_CLOUD_OPACITY_STEP = 90;
// Weather is a choice about one room, so that sky lets nothing fall until someone has it rain or snow.
const NEW_ROOM_PRECIPITATION_TYPE = PrecipitationTypeEnumMap.None;

// Every room a server makes is born here, empty, for whoever uses it to build in (see
// @docs/geometry/room_generation.md): so every room-level parameter must be decided here.
const RoomGenerationUtil =
{
    // Makes a room an empty one, leaving its identity untouched (works on existing descriptors too): two open
    // storeys inside its boundary wall, with the slab between them, and the door that is its way in.
    generateRoomContent: (room: Room): void =>
    {
        room.texturePackPath = DEFAULT_TEXTURE_PACK_PATH;
        room.voxelGrid = VoxelGrid.createBaseGrid();
        for (const storey of getStoreys())
            RoomVolumeUtil.carveOutVolume(room.voxelGrid.voxels, storey, PALETTE);

        // After carving, once the wall it hangs on is all that is left there. A room without one can't be left.
        room.objectGroup = new ObjectGroup([
            DoorObjectTypeConfig.util.makeEntranceDoor(room.id, INITIAL_MULTI_PLAYER_ENTRANCE_POS)]);
    },
    // A new empty room; the DB assigns its ID.
    generateRoom: (roomName: string, roomType: RoomType,
        ownerUserID: string = "", ownerUserName: string = ""): Room =>
    {
        // What the room is, is an admin's to say (see RoomDescUtil).
        const room = new Room(undefined, roomName, roomType, ownerUserID, ownerUserName,
            "", RoomPrefsUtil.encode(RoomGenerationUtil.getPrefs()), "" /*roomDesc*/,
            new VoxelGrid([], new VoxelQuadsRuntimeMemory()), new ObjectGroup([]));
        RoomGenerationUtil.generateRoomContent(room);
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

export default RoomGenerationUtil;
