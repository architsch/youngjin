import Vec3 from "../../math/types/vec3";
import { MAX_ROOM_X, MAX_ROOM_Y, MAX_ROOM_Z, VOXEL_CELL_SIZE } from "../../system/sharedConstants";
import Voxel from "../../voxel/types/voxel";
import VoxelQueryUtil from "../../voxel/util/voxelQueryUtil";
import { PrecipitationTypeEnumMap } from "../types/precipitationType";
import RoomWeather from "../types/roomWeather";
import RoomPrefsUtil from "./roomPrefsUtil";

// How far inside the room's sides and top a path's ends are kept, so that neither rounds into a cell beyond them.
const EDGE = 0.001;

let lastPrefs: string | undefined;
let lastWeather: RoomWeather | undefined;

// Where a room's rain or snow comes down, for whatever goes by that without drawing it: what is heard of it (see
// WeatherSoundSystem) and what pets make of it (see PetBehaviorUtil). The drops themselves are PrecipitationSystem's.
const RoomWeatherUtil =
{
    // What falls in a room of these settings, or undefined where nothing does. Asked for many times over of the same
    // room, so the last answer is kept.
    read: (prefs: string): RoomWeather | undefined =>
    {
        if (prefs !== lastPrefs)
        {
            const decoded = RoomPrefsUtil.decode(prefs);
            const slant = RoomPrefsUtil.getPrecipitationSlant(decoded);
            lastPrefs = prefs;
            lastWeather = (decoded.precipitationType == PrecipitationTypeEnumMap.None) ? undefined
                : {type: decoded.precipitationType, slantX: slant.x, slantZ: slant.z};
        }
        return lastWeather;
    },
    // Whether what falls with such a slant reaches a point: no block of the room stands in its path, which comes down
    // from the sky over the room or in over one of its sides. Never one under the floor's height.
    reaches: (voxels: Voxel[], at: Vec3, slantX: number, slantZ: number): boolean =>
    {
        if (at.y < 0)
            return false;
        // Back up the path, by how far it has risen: the stretch of it that lies within the room.
        const from = Math.max(0, getEnterRise(at.x, -slantX, MAX_ROOM_X), getEnterRise(at.z, -slantZ, MAX_ROOM_Z));
        const to = Math.min(MAX_ROOM_Y - at.y, getLeaveRise(at.x, -slantX, MAX_ROOM_X),
            getLeaveRise(at.z, -slantZ, MAX_ROOM_Z)) - EDGE;
        if (from >= to)
            return true;
        // Cell by cell across the ground. The path only rises, so what it crosses of each cell's stack of blocks is
        // one run of layers, which is told at once.
        let col = VoxelQueryUtil.getVoxelColFromWorldX(at.x - slantX * from);
        let row = VoxelQueryUtil.getVoxelRowFromWorldZ(at.z - slantZ * from);
        const colStep = -Math.sign(slantX);
        const rowStep = -Math.sign(slantZ);
        // The rises at which it next crosses into another cell along each axis, and how far apart such crossings lie.
        let colRise = (slantX == 0) ? Infinity : (at.x - ((colStep > 0) ? col + 1 : col) * VOXEL_CELL_SIZE) / slantX;
        let rowRise = (slantZ == 0) ? Infinity : (at.z - ((rowStep > 0) ? row + 1 : row) * VOXEL_CELL_SIZE) / slantZ;
        const colRiseStep = VOXEL_CELL_SIZE / Math.abs(slantX);
        const rowRiseStep = VOXEL_CELL_SIZE / Math.abs(slantZ);
        let low = VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(at.y + from);
        for (;;)
        {
            const leave = Math.min(colRise, rowRise, to);
            const high = VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(at.y + leave);
            const voxel = VoxelQueryUtil.getVoxel(voxels, row, col);
            // (The layers from low to high, one bit each.)
            if (voxel != undefined && (voxel.blockLayerMask & ((2 << high) - (1 << low))) != 0)
                return false;
            if (leave >= to)
                return true;
            if (colRise <= rowRise)
            {
                col += colStep;
                colRise += colRiseStep;
            }
            else
            {
                row += rowStep;
                rowRise += rowRiseStep;
            }
            low = high;
        }
    },
}

// The rises between which a path going along an axis by rate for each unit it rises is within the room's span of it.
function getEnterRise(at: number, rate: number, max: number): number
{
    if (rate == 0)
        return (at >= EDGE && at <= max - EDGE) ? -Infinity : Infinity;
    return Math.min((EDGE - at) / rate, (max - EDGE - at) / rate);
}

function getLeaveRise(at: number, rate: number, max: number): number
{
    if (rate == 0)
        return (at >= EDGE && at <= max - EDGE) ? Infinity : -Infinity;
    return Math.max((EDGE - at) / rate, (max - EDGE - at) / rate);
}

export default RoomWeatherUtil;
