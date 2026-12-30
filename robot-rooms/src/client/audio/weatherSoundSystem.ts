import * as THREE from "three";
import App from "../app";
import GraphicsManager from "../graphics/graphicsManager";
import { PrecipitationTypeEnumMap } from "../../shared/room/types/precipitationType";
import RoomPrefs from "../../shared/room/types/roomPrefs";
import RoomPrefsUtil from "../../shared/room/util/roomPrefsUtil";
import WeatherExposure from "./types/weatherExposure";
import WeatherSoundGraph from "./types/weatherSoundGraph";
import WeatherSoundMix from "./types/weatherSoundMix";
import AudioContextUtil from "./util/audioContextUtil";
import WeatherExposureUtil from "./util/weatherExposureUtil";
import WeatherSoundMixUtil from "./util/weatherSoundMixUtil";

// How often it is worked out anew how much of the weather the camera hears, and how quickly what is heard follows that
// and a change to the room's settings, all in seconds.
const LISTENING_SECONDS = 0.125;
const EXPOSURE_SMOOTHING_SECONDS = 0.2;
const MIX_SMOOTHING_SECONDS = 0.15;
// How quickly it comes in, and how long it takes to go.
const FADE_IN_SMOOTHING_SECONDS = 0.4;
const FADE_OUT_SECONDS = 0.3;

// Undefined while the room has nothing to hear.
let mix: WeatherSoundMix | undefined;
let slantX = 0;
let slantZ = 0;
// Made once there is something to hear and the page may make sound, and let go of when there is nothing.
let graph: WeatherSoundGraph | undefined;
let secondsUntilListening = 0;
const exposure: WeatherExposure = {level: 0, cutoffHz: 0, pan: 0};
const ear = new THREE.Vector3();
const earRight = new THREE.Vector3(1, 0, 0);

// The sound of the weather of the room on screen (see docs/audio/audio.md): its wind, whether or not anything falls, and
// its rain. Made in the browser from the room's settings (see WeatherSoundMixUtil), and heard by how much of the sky
// lies open near the camera, behind how many walls (see WeatherExposureUtil).
const WeatherSoundSystem =
{
    // What the room's weather is, whenever that is set (see RoomLightingUtil).
    setRoomPrefs: (prefs: RoomPrefs): void =>
    {
        mix = WeatherSoundMixUtil.get(prefs);
        // The wind alone comes straight down from the open sky.
        const slant = (prefs.precipitationType == PrecipitationTypeEnumMap.None) ? undefined
            : RoomPrefsUtil.getPrecipitationSlant(prefs);
        slantX = slant?.x ?? 0;
        slantZ = slant?.z ?? 0;
        // A part the graph was made without (rain, or wind) takes a new one, made at the next frame.
        if (mix == undefined || graph?.canPlay(mix) == false)
            stop();
        else
            graph?.setMix(mix, MIX_SMOOTHING_SECONDS);
    },
    // After the frame is drawn, so that what is heard comes from where the camera drew it.
    update: (deltaTime: number): void =>
    {
        if (mix == undefined)
            return;
        graph?.advance(deltaTime);
        secondsUntilListening -= deltaTime;
        if (secondsUntilListening > 0)
            return;
        secondsUntilListening = LISTENING_SECONDS;
        const context = AudioContextUtil.get();
        const room = App.getCurrentRoom();
        const camera = GraphicsManager.getCamera();
        if (context == undefined || room == undefined || camera == undefined || !AudioContextUtil.isAudible())
            return;
        const starting = graph == undefined;
        graph ??= new WeatherSoundGraph(context, context.destination, mix);
        ear.setFromMatrixPosition(camera.matrixWorld);
        earRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
        WeatherExposureUtil.measure(room.voxelGrid.voxels, ear, earRight, slantX, slantZ, exposure);
        graph.setExposure(exposure, starting ? FADE_IN_SMOOTHING_SECONDS : EXPOSURE_SMOOTHING_SECONDS);
    },
    // Between rooms.
    unload: (): void =>
    {
        mix = undefined;
        stop();
    },
}

function stop(): void
{
    graph?.stop(FADE_OUT_SECONDS);
    graph = undefined;
    secondsUntilListening = 0;
}

export default WeatherSoundSystem;
