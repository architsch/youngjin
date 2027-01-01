import Vec3 from "../../../shared/math/types/vec3";
import NumUtil from "../../../shared/math/util/numUtil";
import RoomWeatherUtil from "../../../shared/room/util/roomWeatherUtil";
import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, MAX_ROOM_Y,
    VOXEL_CELL_SIZE } from "../../../shared/system/sharedConstants";
import Voxel from "../../../shared/voxel/types/voxel";
import VoxelQueryUtil from "../../../shared/voxel/util/voxelQueryUtil";
import RoomExposureUtil from "../../voxel/util/roomExposureUtil";
import WeatherExposure from "../types/weatherExposure";
import SpatialAudioUtil, { SPATIAL_AUDIO_MAX_PAN, SPATIAL_AUDIO_MIN_DISTANCE,
    SPATIAL_AUDIO_OPEN_CUTOFF_HZ } from "./spatialAudioUtil";

// How far off the weather is heard, in world units.
export const WEATHER_SOUND_RANGE = 9;
// What is left of its loudness behind one wall, and behind two. Behind more, it isn't heard.
const WEATHER_WALL_GAINS = [0.4, 0.15];
// How far apart the places it is listened for lie, in blocks.
const LISTENING_STEP_IN_BLOCKS = 2;
const LISTENING_STEP = LISTENING_STEP_IN_BLOCKS * VOXEL_CELL_SIZE;
// Each is the middle of a block.
const MIDDLE = 0.5 * VOXEL_CELL_SIZE;
// How high it is listened for over the room, where it comes down on the roof.
const SKY_Y = MAX_ROOM_Y + 0.5 * VOXEL_CELL_SIZE;

const placeTemp: Vec3 = {x: 0, y: 0, z: 0};
let heard = 0;
let heardCutoff = 0;
let heardSide = 0;

// How much of a room's weather reaches the camera. It is listened for at places spread evenly through the room and
// round it, every other block: at the camera's own height, wherever what falls gets to, and over the roof, where it all
// does. Each is heard the less the farther off it is and the more walls stand in between: blocks as they stand, whatever
// of them the camera has hidden. A camera outside a room that has no weather round it (see RoomExposureUtil) hears that
// inside the room alone.
const WeatherExposureUtil =
{
    // slantX, slantZ: how far across the ground what falls goes for each unit it falls (none, for wind alone).
    measure: (voxels: Voxel[], ear: Vec3, earRight: Vec3, slantX: number, slantZ: number, out: WeatherExposure):
        WeatherExposure =>
    {
        heard = heardCutoff = heardSide = 0;
        // What would be heard out in the open: every place at the camera's height, nothing in between.
        let open = 0;
        const onlyInRoom = RoomExposureUtil.outsideIsPlain() && !RoomExposureUtil.pointIsInRoomInView(ear);
        const underSky = ear.y < SKY_Y && !onlyInRoom;
        const skyRise = SKY_Y - ear.y;
        const minI = Math.ceil((ear.x - WEATHER_SOUND_RANGE - MIDDLE) / LISTENING_STEP);
        const maxI = Math.floor((ear.x + WEATHER_SOUND_RANGE - MIDDLE) / LISTENING_STEP);
        const minJ = Math.ceil((ear.z - WEATHER_SOUND_RANGE - MIDDLE) / LISTENING_STEP);
        const maxJ = Math.floor((ear.z + WEATHER_SOUND_RANGE - MIDDLE) / LISTENING_STEP);
        for (let j = minJ; j <= maxJ; ++j)
        {
            for (let i = minI; i <= maxI; ++i)
            {
                placeTemp.x = i * LISTENING_STEP + MIDDLE;
                placeTemp.z = j * LISTENING_STEP + MIDDLE;
                const dx = placeTemp.x - ear.x;
                const dz = placeTemp.z - ear.z;
                const across = Math.sqrt(dx * dx + dz * dz);
                if (across >= WEATHER_SOUND_RANGE)
                    continue;
                const weight = getWeight(across);
                open += weight;
                placeTemp.y = ear.y;
                if ((!onlyInRoom || RoomExposureUtil.pointIsInRoomInView(placeTemp))
                    && RoomWeatherUtil.reaches(voxels, placeTemp, slantX, slantZ))
                {
                    hear(voxels, ear, earRight, weight, across);
                }
                if (!underSky)
                    continue;
                const distance = Math.sqrt(across * across + skyRise * skyRise);
                if (distance >= WEATHER_SOUND_RANGE)
                    continue;
                placeTemp.y = SKY_Y;
                hear(voxels, ear, earRight, getWeight(distance), distance);
            }
        }
        // Many places heard at once add up as their powers do, so the loudness is the root of their sum.
        out.level = (open > 0) ? Math.sqrt(Math.min(1, heard / open)) : 0;
        out.cutoffHz = (heard > 0) ? Math.exp(heardCutoff / heard) : SPATIAL_AUDIO_OPEN_CUTOFF_HZ;
        out.pan = (heard > 0) ? SPATIAL_AUDIO_MAX_PAN * NumUtil.clampInRange(heardSide / heard, -1, 1) : 0;
        return out;
    },
}

// The power a place is heard with by how far off it is: full nearby, none at the range.
function getWeight(distance: number): number
{
    const t = 1 - distance / WEATHER_SOUND_RANGE;
    return t * t;
}

// Adds the place in placeTemp to what is heard.
function hear(voxels: Voxel[], ear: Vec3, earRight: Vec3, weight: number, distance: number): void
{
    const walls = countWalls(voxels, ear, placeTemp, WEATHER_WALL_GAINS.length + 1);
    if (walls > WEATHER_WALL_GAINS.length)
        return;
    const gain = (walls == 0) ? 1 : WEATHER_WALL_GAINS[walls - 1];
    const power = weight * gain * gain;
    heard += power;
    // Pitches are judged in ratios.
    heardCutoff += power * Math.log(SpatialAudioUtil.getOcclusionCutoff(walls));
    // A place right beside the camera is heard from the middle, as a positioned sound is (see SpatialAudioUtil.getPan).
    heardSide += power * ((placeTemp.x - ear.x) * earRight.x + (placeTemp.y - ear.y) * earRight.y
        + (placeTemp.z - ear.z) * earRight.z) / Math.max(distance, SPATIAL_AUDIO_MIN_DISTANCE);
}

// How many walls stand between two points, up to max: how many times the straight line from one to the other comes upon
// a block out of open air. A block the line starts in is none (a camera in a wall isn't deafened), and outside the room
// all is open air. A walk of its own through every cell the line crosses, since hundreds of lines are walked at a time.
function countWalls(voxels: Voxel[], from: Vec3, to: Vec3, max: number): number
{
    let col = VoxelQueryUtil.getVoxelColFromWorldX(from.x);
    let layer = VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(from.y);
    let row = VoxelQueryUtil.getVoxelRowFromWorldZ(from.z);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const colStep = Math.sign(dx);
    const layerStep = Math.sign(dy);
    const rowStep = Math.sign(dz);
    // In shares of the line: where it next crosses into another cell along each axis, and how far apart such crossings lie.
    let nextCol = (dx == 0) ? Infinity : (((colStep > 0) ? col + 1 : col) * VOXEL_CELL_SIZE - from.x) / dx;
    let nextLayer = (dy == 0) ? Infinity : (((layerStep > 0) ? layer + 1 : layer) * COLLISION_LAYER_HEIGHT - from.y) / dy;
    let nextRow = (dz == 0) ? Infinity : (((rowStep > 0) ? row + 1 : row) * VOXEL_CELL_SIZE - from.z) / dz;
    const colShare = VOXEL_CELL_SIZE / Math.abs(dx);
    const layerShare = COLLISION_LAYER_HEIGHT / Math.abs(dy);
    const rowShare = VOXEL_CELL_SIZE / Math.abs(dz);
    let crossingsLeft = Math.abs(VoxelQueryUtil.getVoxelColFromWorldX(to.x) - col)
        + Math.abs(VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(to.y) - layer)
        + Math.abs(VoxelQueryUtil.getVoxelRowFromWorldZ(to.z) - row);
    let walls = 0;
    let inWall = true;
    for (;;)
    {
        const voxel = VoxelQueryUtil.getVoxel(voxels, row, col);
        const blocked = voxel != undefined && layer >= COLLISION_LAYER_MIN && layer <= COLLISION_LAYER_MAX
            && (voxel.blockLayerMask & (1 << layer)) != 0;
        if (blocked && !inWall && ++walls >= max)
            return walls;
        inWall = blocked;
        if (crossingsLeft-- == 0)
            return walls;
        if (nextCol <= nextLayer && nextCol <= nextRow)
        {
            col += colStep;
            nextCol += colShare;
        }
        else if (nextLayer <= nextRow)
        {
            layer += layerStep;
            nextLayer += layerShare;
        }
        else
        {
            row += rowStep;
            nextRow += rowShare;
        }
    }
}

export default WeatherExposureUtil;
