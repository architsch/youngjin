import * as THREE from "three";
import RoomPrefs from "../../../shared/room/types/roomPrefs";
import RoomPrefsUtil, { MAX_PRECIPITATION_DENSITY } from "../../../shared/room/util/roomPrefsUtil";
import { PrecipitationTypeEnumMap } from "../../../shared/room/types/precipitationType";
import { ATMOSPHERE_COLOR_PALETTE_NAME } from "../../../shared/system/sharedConstants";
import ColorUtil from "../../../shared/math/util/colorUtil";
import PhysicsManager from "../../../shared/physics/physicsManager";
import PrecipitationMaterialParams from "../../../shared/graphics/material/types/precipitationMaterialParams";
import { graphicsContextRestoredObservable, roofShownObservable,
    roomShapeChangedObservable } from "../../system/clientObservables";
import GraphicsManager from "../graphicsManager";
import MeshFactory from "../factories/meshFactory";
import { PRECIPITATION_MAX_POINT_SHARE, PRECIPITATION_SPEED_SPREAD } from "../shaders/precipitationShader";
import PrecipitationCoverMap from "./maps/precipitationCoverMap";
import { PRECIPITATION_AREA_SIZE_X, PRECIPITATION_AREA_SIZE_Z, PRECIPITATION_BOTTOM_Y, PRECIPITATION_TOP_Y }
    from "./util/precipitationCoverUtil";
import PrecipitationMaterialUtil from "./util/precipitationMaterialUtil";
import PrecipitationStreamUtil from "./util/precipitationStreamUtil";

const FALL_SPAN = PRECIPITATION_TOP_Y - PRECIPITATION_BOTTOM_Y;
// Of all the drops, by how fast each falls (see PRECIPITATION_SPEED_SPREAD): the share of its cycle the average one
// is in the air for where nothing stops it, and how many times the slowest's speed the average speed is.
const AIRBORNE_SHARE = Math.log(1 + PRECIPITATION_SPEED_SPREAD) / PRECIPITATION_SPEED_SPREAD;
const MEAN_SPEED_FACTOR = 1 + 0.5 * PRECIPITATION_SPEED_SPREAD;
// The points it takes to keep one drop in each unit of the air they fall through.
const POINTS_PER_DENSITY = PRECIPITATION_AREA_SIZE_X * PRECIPITATION_AREA_SIZE_Z * FALL_SPAN / AIRBORNE_SHARE;
const MAX_POINTS = Math.ceil(MAX_PRECIPITATION_DENSITY * POINTS_PER_DENSITY);
// The share of them drawn while adaptive resolution has nothing left to give (see GraphicsManager).
const REDUCED_DENSITY = 0.5;
// After the blended particles, so that what falls in front of a puff is drawn over it.
const RENDER_ORDER = 2;
// How much of its lamps' hue a drop or a flake takes on, as a lit particle does (see ParticleMaterialUtil).
const LAMP_TINT = 0.7;
// The clock starts over after this many cycles, a count the shader's floats still hold exactly.
const CYCLE_WRAP = 1 << 20;
// What lands is shown for no longer than every drop has left of its cycle once it is down on the room's floor.
const MAX_LANDED_SHARE = -PRECIPITATION_BOTTOM_Y / FALL_SPAN;
const TAU = 2 * Math.PI;

// What a drop and a flake are like beyond the room's settings. What one leaves where it lands: for how long, and
// how wide for its size. How a wavering wind sways it, in gusts that sweep across the room and in a flutter of its
// own: the seconds a sway of each takes along x and along z, and the share of the wavering speed each carries.
const NATURE_BY_TYPE: {[precipitationType: number]: {landedSeconds: number, landedRadiusPerSize: number,
    minLandedRadius: number, gustSeconds: [number, number], gustShare: number, flutterSeconds: [number, number],
    flutterShare: number}} =
{
    [PrecipitationTypeEnumMap.Rain]: {landedSeconds: 0.3, landedRadiusPerSize: 12, minLandedRadius: 0.07,
        gustSeconds: [2.6, 3.4], gustShare: 1, flutterSeconds: [0.9, 1.1], flutterShare: 0.15},
    [PrecipitationTypeEnumMap.Snow]: {landedSeconds: 1.4, landedRadiusPerSize: 2.2, minLandedRadius: 0.04,
        gustSeconds: [4.5, 5.5], gustShare: 0.55, flutterSeconds: [2.3, 2.9], flutterShare: 0.8},
};

const MESH_ID = "Precipitation";
const LISTENER_KEY = "PrecipitationSystem";

const uniforms = PrecipitationMaterialUtil.uniforms;

let buildPromise: Promise<void> | undefined;
// Set once its shader is compiled: the frame that first drew it would otherwise stall on that.
let points: THREE.Points | undefined;
let coverMap: PrecipitationCoverMap | undefined;
let currentRoomID: string | undefined;

let type: number = PrecipitationTypeEnumMap.None;
let density = 0;
let cycleSeconds = 1;
let landedShare = 0;
let slantX = 0;
let slantZ = 0;
let swaying = false;
const swayRates = [0, 0, 0, 0];
const swayAngles = [0, 0, 0, 0];
// How many cycles the clock has run, the unfinished one included.
let cycles = 0;

const viewport = new THREE.Vector4();
let maxPointSize: number | undefined;

// The rain or snow of the room on screen (see RoomPrefs): one set of points, each a drop or a flake that the shader
// alone moves (see precipitationShader). Each frame this gives the shader its clock, the wind, what the falling is
// stopped by (see PrecipitationCoverMap) and the streams that carry it off (see PrecipitationStreamUtil).
const PrecipitationSystem =
{
    load: (roomID: string): void =>
    {
        currentRoomID = roomID;
        coverMap?.requestRebuild();
    },
    unload: (): void =>
    {
        currentRoomID = undefined;
        if (points != undefined)
            points.visible = false;
    },
    // What the room has fall, whenever that is set (see RoomLightingUtil). What it is drawn with is made the first
    // time a room has anything fall.
    setRoomPrefs: (prefs: RoomPrefs): void =>
    {
        type = prefs.precipitationType;
        const nature = NATURE_BY_TYPE[type];
        if (nature == undefined)
            return;
        buildPromise ??= build().catch(err => console.error("PrecipitationSystem :: Failed to build:", err));

        const fallSpeed = RoomPrefsUtil.getPrecipitationFallSpeed(prefs);
        const wind = RoomPrefsUtil.getPrecipitationWind(prefs);
        const size = RoomPrefsUtil.getPrecipitationSize(prefs);
        const turbulence = RoomPrefsUtil.getPrecipitationTurbulence(prefs);
        density = RoomPrefsUtil.getPrecipitationDensity(prefs);
        cycleSeconds = FALL_SPAN * MEAN_SPEED_FACTOR / fallSpeed;
        landedShare = Math.min(nature.landedSeconds / cycleSeconds, MAX_LANDED_SHARE);
        slantX = wind.x / fallSpeed;
        slantZ = wind.z / fallSpeed;

        swaying = turbulence > 0;
        swayRates[0] = TAU / nature.gustSeconds[0];
        swayRates[1] = TAU / nature.gustSeconds[1];
        swayRates[2] = TAU / nature.flutterSeconds[0];
        swayRates[3] = TAU / nature.flutterSeconds[1];
        uniforms.precipitationSwayRate.value.fromArray(swayRates);
        // A sway's reach is the speed it carries over its rate.
        uniforms.precipitationSwayReach.value.set(
            nature.gustShare * turbulence * 2 / (swayRates[0] + swayRates[1]),
            nature.flutterShare * turbulence * 2 / (swayRates[2] + swayRates[3]));

        uniforms.precipitationColor.value.set(ColorUtil.rgbToHex(
            ColorUtil.paletteIndexToRGB(ATMOSPHERE_COLOR_PALETTE_NAME, prefs.precipitationColorIndex)));
        uniforms.precipitationLook.value.x = size;
        uniforms.precipitationLook.value.z = Math.max(nature.minLandedRadius, nature.landedRadiusPerSize * size);
    },
    // Before the frame renders.
    update: (deltaTime: number): void =>
    {
        if (points == undefined || coverMap == undefined)
            return;
        const physicsRoom = (currentRoomID == undefined) ? undefined : PhysicsManager.physicsRooms[currentRoomID];
        if (physicsRoom == undefined || NATURE_BY_TYPE[type] == undefined)
        {
            points.visible = false;
            return;
        }
        points.visible = true;

        cycles += deltaTime / cycleSeconds;
        if (cycles >= CYCLE_WRAP)
            cycles -= CYCLE_WRAP;
        const wholeCycles = Math.floor(cycles);
        uniforms.precipitationCycle.value.set(wholeCycles, cycles - wholeCycles, cycleSeconds, landedShare);
        for (let i = 0; i < swayAngles.length; ++i)
            swayAngles[i] = (swayAngles[i] + swayRates[i] * deltaTime) % TAU;
        uniforms.precipitationSway.value.fromArray(swayAngles);

        coverMap.update(physicsRoom, slantX, slantZ);
        uniforms.precipitationRoofShown.value = roofShownObservable.peek();
        const streamCount = PrecipitationStreamUtil.write(physicsRoom);
        uniforms.precipitationStreamCount.value = streamCount;
        // With nothing to carry a drop off its path, the shader skips all that looks for where it went.
        uniforms.precipitationFall.value.set(slantX, slantZ, (type == PrecipitationTypeEnumMap.Snow) ? 2 : 1,
            (swaying || streamCount > 0) ? 1 : 0);
        uniforms.precipitationLook.value.y = GraphicsManager.getLightBlockMap().hasLightSources() ? LAMP_TINT : 0;

        const share = GraphicsManager.isResolutionAtFloor() ? REDUCED_DENSITY : 1;
        points.geometry.setDrawRange(0, Math.min(MAX_POINTS, Math.round(density * share * POINTS_PER_DENSITY)));
    },
}

async function build(): Promise<void>
{
    const map = new PrecipitationCoverMap();
    uniforms.precipitationCover.value = map.texture;
    roomShapeChangedObservable.addListener(LISTENER_KEY, () => map.requestRebuild());
    graphicsContextRestoredObservable.addListener(LISTENER_KEY, () => map.requestRebuild());

    // Each point's own three numbers (see precipitationShader).
    const numbers = new Float32Array(3 * MAX_POINTS);
    for (let i = 0; i < numbers.length; ++i)
        numbers[i] = Math.random();
    const built = await MeshFactory.loadPoints(MESH_ID, new PrecipitationMaterialParams(),
        new THREE.BufferAttribute(numbers, 3));
    built.renderOrder = RENDER_ORDER;
    built.visible = false;
    built.onBeforeRender = setView;
    try
    {
        await GraphicsManager.getGameRenderer().compileAsync(built, GraphicsManager.getCamera(),
            GraphicsManager.getScene());
    }
    catch (err)
    {
        console.warn("PrecipitationSystem :: Its shader is left to the first frame that draws it:", err);
    }
    coverMap = map;
    points = built;
}

// A point's size is in the pixels of whatever is being drawn into: the screen, or a mirror's picture of the room.
function setView(renderer: THREE.WebGLRenderer): void
{
    if (maxPointSize == undefined)
    {
        const gl = renderer.getContext();
        maxPointSize = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1] as number;
    }
    renderer.getCurrentViewport(viewport);
    uniforms.precipitationView.value.set(0.5 * viewport.z, 0.5 * viewport.w,
        Math.min(maxPointSize, PRECIPITATION_MAX_POINT_SHARE * viewport.w));
}

export default PrecipitationSystem;
