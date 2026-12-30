/**
 * Rain and snow: what stops them as they fall (see PrecipitationCoverUtil), where they come down for what goes by that
 * without drawing them (see RoomWeatherUtil), and what is heard of them and of the wind (see WeatherSoundMixUtil,
 * WeatherExposureUtil).
 */
import { describe, it, expect } from "vitest";
import { createTestRoom } from "../helpers/roomContent";
import WeatherExposureUtil, { WEATHER_SOUND_RANGE } from "../../../src/client/audio/util/weatherExposureUtil";
import WeatherSoundMixUtil from "../../../src/client/audio/util/weatherSoundMixUtil";
import PrecipitationCoverMap from "../../../src/client/graphics/precipitation/maps/precipitationCoverMap";
import PrecipitationCoverUtil, { PRECIPITATION_AREA_MIN_X, PRECIPITATION_AREA_MIN_Z, PRECIPITATION_COVER_HEIGHT,
    PRECIPITATION_COVER_TEXEL as TEXEL, PRECIPITATION_COVER_TEXELS_PER_UNIT, PRECIPITATION_COVER_WIDTH,
    PRECIPITATION_FACE, PRECIPITATION_FLAG, PRECIPITATION_REFERENCE_Y }
    from "../../../src/client/graphics/precipitation/util/precipitationCoverUtil";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import PhysicsManager from "../../../src/shared/physics/physicsManager";
import { ColliderConfig } from "../../../src/shared/physics/types/colliderConfig";
import { PrecipitationTypeEnumMap } from "../../../src/shared/room/types/precipitationType";
import RoomRuntimeMemory from "../../../src/shared/room/types/roomRuntimeMemory";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import RoomPrefsUtil, { MAX_ROOM_PREFS_STEP } from "../../../src/shared/room/util/roomPrefsUtil";
import RoomWeatherUtil from "../../../src/shared/room/util/roomWeatherUtil";
import Voxel from "../../../src/shared/voxel/types/voxel";
import VoxelGrid from "../../../src/shared/voxel/types/voxelGrid";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MAX, MAX_ROOM_X, MAX_ROOM_Y, MAX_ROOM_Z, NUM_VOXEL_COLS, VOXEL_CELL_SIZE }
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

describe("where rain and snow come down, for what is heard of them and for pets", () => {
    it("is under a gap in the ceiling, or as far beside it as the wind has carried them since", () => {
        const voxels = noBlocks();
        voxels.forEach(voxel => { voxel.blockLayerMask = 1 << COLLISION_LAYER_MAX; });
        voxels[ROW * NUM_VOXEL_COLS + COL].blockLayerMask = 0;
        const underIt = {x: CELL_X, y: 1, z: CELL_Z};
        expect(RoomWeatherUtil.reaches(voxels, underIt, 0, 0)).toBe(true);
        expect(RoomWeatherUtil.reaches(voxels, {...underIt, x: CELL_X + 2}, 0, 0)).toBe(false);

        // Going half as far along as it falls, it lands that much past the gap of what it fell from the ceiling's middle.
        const SLANT = 0.5;
        const carried = SLANT * ((COLLISION_LAYER_MAX + 0.5) * COLLISION_LAYER_HEIGHT - underIt.y);
        expect(RoomWeatherUtil.reaches(voxels, {...underIt, x: CELL_X + carried}, SLANT, 0)).toBe(true);
        expect(RoomWeatherUtil.reaches(voxels, underIt, SLANT, 0)).toBe(false);
    });
});

describe("what is heard of the weather", () => {
    const still = {...RoomPrefsUtil.decode(""), windSpeedStep: 0, precipitationSizeStep: MAX_ROOM_PREFS_STEP};
    const {None, Rain, Snow} = PrecipitationTypeEnumMap;

    it("is the wind, whatever falls, and rain of drops large enough besides: snow lands without a sound", () => {
        const heard = (prefs: typeof still) => {
            const mix = WeatherSoundMixUtil.get(prefs);
            return (mix == undefined) ? "nothing"
                : [WeatherSoundMixUtil.hasWind(mix) ? "wind" : "", WeatherSoundMixUtil.hasRain(mix) ? "rain" : ""].join("");
        };
        const windy = {...still, windSpeedStep: MAX_ROOM_PREFS_STEP};
        expect([None, Rain, Snow].map(type => heard({...still, precipitationType: type}))).toEqual(["nothing", "rain", "nothing"]);
        expect([None, Rain, Snow].map(type => heard({...windy, precipitationType: type}))).toEqual(["wind", "windrain", "wind"]);
        expect(heard({...still, precipitationType: Rain, precipitationSizeStep: 0})).toBe("nothing");
    });

    it("is all of it out in the open, less of it under a gap in the ceiling, and less again in a closed room", () => {
        const ear = {x: 0.5 * MAX_ROOM_X + 0.5 * VOXEL_CELL_SIZE, y: 1, z: 0.5 * MAX_ROOM_Z + 0.5 * VOXEL_CELL_SIZE};
        const hear = (voxels: Voxel[]) => WeatherExposureUtil.measure(voxels, ear, {x: 1, y: 0, z: 0}, 0, 0,
            {level: 0, cutoffHz: 0, pan: 0}).level;
        const room = createTestRoom(ROOM_ID, "", RoomTypeEnumMap.Hub).voxelGrid.voxels;
        expect(hear(noBlocks())).toBe(1);
        const indoors = hear(room);

        // Opened to the sky a third of as far as the weather is heard, each way.
        const isNear = (voxel: Voxel) => Math.max(Math.abs((voxel.col + 0.5) * VOXEL_CELL_SIZE - ear.x),
            Math.abs((voxel.row + 0.5) * VOXEL_CELL_SIZE - ear.z)) < WEATHER_SOUND_RANGE / 3;
        room.filter(isNear).forEach(voxel => { voxel.blockLayerMask = 0; });
        const underGap = hear(room);
        expect(underGap).toBeGreaterThan(indoors);
        expect(underGap).toBeLessThan(1);
    });
});
