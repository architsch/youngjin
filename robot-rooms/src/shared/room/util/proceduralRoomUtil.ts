import ObjectGroup from "../../object/types/objectGroup";
import DoorObjectTypeConfig from "../../object/types/objectTypeConfig/doorObjectTypeConfig";
import PhysicsManager from "../../physics/physicsManager";
import { INITIAL_MULTI_PLAYER_ENTRANCE_POS } from "../../system/sharedConstants";
import VoxelGrid from "../../voxel/types/voxelGrid";
import VoxelQuadsRuntimeMemory from "../../voxel/types/voxelQuadsRuntimeMemory";
import ProceduralRoomObjectMap from "../maps/proceduralRoomObjectMap";
import RoomPaletteMap from "../maps/roomPaletteMap";
import ProceduralRoomBuild from "../types/proceduralRoomBuild";
import ProceduralRoomParams from "../types/proceduralRoomParams";
import Room from "../types/room";
import RoomPalette from "../types/roomPalette";
import RoomRuntimeMemory from "../types/roomRuntimeMemory";
import { RoomType } from "../types/roomType";
import RoomVolume from "../types/roomVolume";
import ProceduralRoomAreaUtil from "./proceduralRoomAreaUtil";
import ProceduralRoomLayoutUtil from "./proceduralRoomLayoutUtil";
import ProceduralRoomPrefsUtil from "./proceduralRoomPrefsUtil";
import RoomPrefsUtil from "./roomPrefsUtil";
import RoomVolumeUtil from "./roomVolumeUtil";

// What a room with a bit of everything is made by (see ProceduralRoomParams).
const MIN_ROOM_DEPTH = 3;
const MAX_ROOM_DEPTH = 4;
const MIN_ROOM_SPAN = 5;
const MAX_ROOM_SPAN = 9;
const BALCONY_DEPTH = 2;
const MIN_OPENING_SPAN = 2;
const NUM_STAIRCASES = 2;
const CENTERPIECE_SPAN = 4;
const NUM_WINDOWS = 2;
const MAX_WINDOW_SPAN = 6;
const NUM_SKYLIGHTS = 8;
const MIN_SKYLIGHT_SPAN = 3;
const MAX_SKYLIGHT_SPAN = 7;
const BLOCK_STACK_CHANCE = 0.2;
const MAX_BLOCK_STACK_HEIGHT = 3;

// Rooms made at random from a seed (see @docs/geometry/room_generation.md): an open plaza with a centrepiece, and
// balconies and rooms round it (see ProceduralRoomLayoutUtil), block work and, where asked for, objects of every type
// a room can be made with (see ProceduralRoomObjectMap). It decides every room-level parameter, as RoomGenerationUtil
// does, but at random (see ProceduralRoomPrefsUtil).
const ProceduralRoomUtil =
{
    getDefaultParams: (seed: number): ProceduralRoomParams =>
    {
        return {seed, texturePackPaths: RoomPaletteMap.getTexturePackPaths(), minRoomDepth: MIN_ROOM_DEPTH,
            maxRoomDepth: MAX_ROOM_DEPTH, minRoomSpan: MIN_ROOM_SPAN, maxRoomSpan: MAX_ROOM_SPAN,
            balconyDepth: BALCONY_DEPTH, minOpeningSpan: MIN_OPENING_SPAN, numStaircases: NUM_STAIRCASES,
            centerpieceSpan: CENTERPIECE_SPAN, numWindows: NUM_WINDOWS, maxWindowSpan: MAX_WINDOW_SPAN,
            numSkylights: NUM_SKYLIGHTS, minSkylightSpan: MIN_SKYLIGHT_SPAN, maxSkylightSpan: MAX_SKYLIGHT_SPAN,
            blockStackChance: BLOCK_STACK_CHANCE, maxBlockStackHeight: MAX_BLOCK_STACK_HEIGHT, furnished: true};
    },
    // Makes a room one, leaving its identity untouched. A furnished room is filled in a physics world of its own,
    // which adding an object goes by (see ObjectUpdateUtil), so it must be one no world is loaded for.
    generateRoomContent: (room: Room, params: ProceduralRoomParams): void =>
    {
        const build = new ProceduralRoomBuild(room, params);
        ProceduralRoomLayoutUtil.plan(build);

        room.voxelGrid = VoxelGrid.createBaseGrid();
        carve(build);
        addBlockStacks(build);

        // After carving, once the wall it hangs on is all that is left there.
        room.objectGroup = new ObjectGroup([
            DoorObjectTypeConfig.util.makeEntranceDoor(room.id, INITIAL_MULTI_PLAYER_ENTRANCE_POS)]);
        if (params.furnished)
            furnish(build);
        room.prefs = RoomPrefsUtil.encode(ProceduralRoomPrefsUtil.draw(build));
    },
    // A new room; the DB assigns its ID. What it is, is for whoever makes it to say (see RoomGenerationUtil).
    generateRoom: (roomName: string, roomType: RoomType, params: ProceduralRoomParams,
        ownerUserID: string = "", ownerUserName: string = ""): Room =>
    {
        const room = new Room(undefined, roomName, roomType, ownerUserID, ownerUserName, "", "" /*prefs*/,
            "" /*roomDesc*/, new VoxelGrid([], new VoxelQuadsRuntimeMemory()), new ObjectGroup([]));
        ProceduralRoomUtil.generateRoomContent(room, params);
        return room;
    },
}

// The steps and the basin once the plaza they stand in is open, and the column once its pool is.
function carve(build: ProceduralRoomBuild): void
{
    const {plan} = build;
    const voxels = build.room.voxelGrid.voxels;
    for (const {volume, palette} of [...plan.openings, ...plan.areas, ...plan.windows, ...plan.skylights])
        RoomVolumeUtil.carveOutVolume(voxels, volume, palette);
    for (const {volume, palette} of [...plan.steps, ...((plan.basin != undefined) ? [plan.basin] : [])])
        RoomVolumeUtil.fillVolume(voxels, volume, palette);
    if (plan.pool != undefined)
        RoomVolumeUtil.carveOutVolume(voxels, plan.pool.volume, plan.pool.palette);
    for (const {volume, palette} of plan.column)
        RoomVolumeUtil.fillVolume(voxels, volume, palette);
}

// Stacks of blocks on the rooms' floors alone, each where something solid may stand (see
// ProceduralRoomAreaUtil.getStandSpots), which keeps every floor walkable round them.
function addBlockStacks(build: ProceduralRoomBuild): void
{
    const {params, rand} = build;
    const voxels = build.room.voxelGrid.voxels;
    for (const {volume, palette} of build.plan.rooms)
    {
        const maxHeight = Math.min(Math.floor(params.maxBlockStackHeight),
            volume.collisionLayerMax - volume.collisionLayerMin);
        if (maxHeight < 1)
            continue;
        for (const spot of ProceduralRoomAreaUtil.getStandSpots(build, volume))
        {
            if (rand.randomFloat(0, 1) >= params.blockStackChance)
                continue;
            RoomVolumeUtil.fillVolume(voxels, new RoomVolume(spot.rowMin, spot.rowMax, spot.colMin, spot.colMax,
                spot.collisionLayerMin, spot.collisionLayerMin + rand.randomInt(0, maxHeight)),
                new RoomPalette(palette.prop, palette.prop, palette.prop, palette.prop));
        }
    }
}

// The first of every type before more of any, so that none goes without for want of room.
function furnish(build: ProceduralRoomBuild): void
{
    const entries = Object.values(ProceduralRoomObjectMap).flatMap(entry => ("add" in entry) ? [entry] : []);
    PhysicsManager.load(new RoomRuntimeMemory(build.room, {}));
    try
    {
        for (const entry of entries)
        {
            if (entry.count > 0)
                entry.add(build, 0);
        }
        for (const entry of entries)
        {
            for (let index = 1; index < entry.count; ++index)
                entry.add(build, index);
        }
    }
    finally
    {
        PhysicsManager.unload(build.room.id);
    }
}

export default ProceduralRoomUtil;
