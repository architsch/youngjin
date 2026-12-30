import * as THREE from "three";
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { gameModeObservable, graphicsContextRestoredObservable,
    viewDegreesObservable } from "../system/clientObservables";
import { endClientProcess, ongoingClientProcessExists, tryStartClientProcess } from "../system/types/clientProcess";
import { ATMOSPHERE_COLOR_PALETTE_NAME, LIGHT_COLOR_PALETTE_NAME, MAX_ROOM_X, MAX_ROOM_Y, MAX_ROOM_Z,
    MINUTE_IN_MS } from "../../shared/system/sharedConstants";
import LightBlockMap from "./light/maps/lightBlockMap";
import { getLightLuminance } from "./light/util/lightBlockPropagationUtil";
import SkyLightUtil from "./light/util/skyLightUtil";
import RoomPrefs from "../../shared/room/types/roomPrefs";
import RoomPrefsUtil, { MAX_FOG_DISTANCE } from "../../shared/room/util/roomPrefsUtil";
import HeadLightUtil from "../../shared/graphics/light/util/headLightUtil";
import ColorUtil from "../../shared/math/util/colorUtil";
import NumUtil from "../../shared/math/util/numUtil";
import ShaderPrecompileUtil from "./util/shaderPrecompileUtil";
import AtmosphereMaterialUtil from "./util/atmosphereMaterialUtil";
import ParticleMaterialUtil from "./particle/util/particleMaterialUtil";
import { setEmissiveGlareOutlinesShown, setEmissiveShaderTime } from "./shaders/instancedEmissiveShader";
import MirrorReflectionUtil from "./util/mirrorReflectionUtil";
import { CAMERA_FOV_DEGREES, MIRRORED_LAYER, VIEW_EDGE_DEGREES } from "../system/clientConstants";
import { MAX_VIEW_DEGREES } from "../../shared/object/util/npcFacingUtil";

const minAspectRatio = 0.6;
const maxAspectRatio = 2;

// Capped below the device's reported ratio: extra density is invisible on phones but costs a full
// fragment evaluation per pixel.
const maxPixelRatio = Math.min(2, window.devicePixelRatio);
const minPixelRatio = Math.max(0.5, maxPixelRatio * 0.5);
let currPixelRatio = maxPixelRatio;

// Adaptive resolution is steered by frame time within a band (not toward a target) so the controller
// settles instead of oscillating. The band sits low: a 30fps device must fall below the low-water
// mark and climb back to full density rather than sit at the floor.
const frameTimeHighWater = 1 / 22;
const frameTimeLowWater = 1 / 27;
const frameTimeSmoothingHalfLife = 0.25;

// Longer frames (backgrounded page, room load, context restore) say nothing about draw cost.
const maxMeasurableFrameTime = 0.5;

// Asymmetric: back off fast, recover slowly. Each change reallocates the drawing buffer.
const pixelRatioFallStep = 0.8;
const pixelRatioRiseStep = 1.06;
const pixelRatioFallInterval = 0.4;
const pixelRatioRiseInterval = 2;
// Must stay below the smallest step either rate can produce.
const pixelRatioMinChange = 0.02;

let smoothedFrameTime = frameTimeLowWater;
let lastFrameTime = 0;
let timeSincePixelRatioChange = 0;
// Set on a page whose frames are pictures (see holdFullResolution).
let fullResolutionHeld = false;

// A mirror's reflection draws what its glass covers a second time (see MirrorReflectionUtil): on a touch device, whose
// GPU is slow for its dense screen, at half the density each way.
const reflectionDensity = window.matchMedia("(pointer: coarse)").matches ? 0.5 : 1;

let gameCanvasRoot: HTMLElement;
let overlayCanvasRoot: HTMLElement;
let gameRenderer: THREE.WebGLRenderer;
let overlayRenderer: CSS2DRenderer;
let scene: THREE.Scene;
let ambLight: THREE.AmbientLight;
let pointLight: THREE.PointLight;
let camera: THREE.PerspectiveCamera;

// Scene, camera, lights, renderers and assets are created once and reused across rooms; obsolete
// assets are disposed explicitly where they become obsolete (e.g. a replaced texture pack).
let graphicsInitialized = false;

const contextRecoveryProcessName = "graphicsContextRecovery";
const contextRestoreGracePeriod = 5000;
const contextRecoveryReloadTimeKey = "graphicsContextRecoveryReloadTime";
const contextRecoveryReloadCooldown = 5 * MINUTE_IN_MS;

let contextLost = false;
let contextRestoreCheckScheduled = false;

// The camera-mounted head light (see HeadLightUtil). Starts at the unconfigured room's settings.
const unconfiguredPrefs = RoomPrefsUtil.decode("");
let basePointLightIntensity = HeadLightUtil.getIntensity(unconfiguredPrefs.headLightPowerStep);
let basePointLightDistance = HeadLightUtil.getDistance(unconfiguredPrefs.headLightRangeStep);
let pointLightDecay = HeadLightUtil.getDecay(unconfiguredPrefs.headLightRangeStep);

// Room light (in block map units) at which the room takes half the say over the head light. A
// saturating curve, because a linear ramp over this dynamic range behaves like a switch.
const pointLightRoomHalfBrightness = 0.15;

// Fixed, so clarity never depends on where the camera is: the room's diagonal plus the farthest an
// orbit camera is pulled back from a pivot in its corner (see OrbitCameraPose).
const cameraFar = Math.hypot(MAX_ROOM_X, MAX_ROOM_Z, MAX_ROOM_Y) + 50;

let currViewReferenceOffset = 0;
const currRoomLightNearCamera = new THREE.Color(0, 0, 0);

let currRoomPrefs: RoomPrefs = RoomPrefsUtil.decode("");

const pointLightBaseColor = new THREE.Color(0xffffff);
const pointLightColorTemp = new THREE.Color();

// Never removed: toggling scene.fog recompiles every material, so "no fog" is fog beyond the far
// plane (see refreshFog).
const sceneFog = new THREE.Fog(0x000000, cameraFar, 2 * cameraFar);

// Lamps as data rather than THREE lights (see LightBlockMap). Lives as long as the scene.
const lightBlockMap = new LightBlockMap();

const GraphicsManager =
{
    getLightBlockMap: (): LightBlockMap =>
    {
        return lightBlockMap;
    },
    getGameCanvas: (): HTMLCanvasElement =>
    {
        return gameRenderer.domElement;
    },
    getGameRenderer: (): THREE.WebGLRenderer =>
    {
        return gameRenderer;
    },
    addObjectToScene: (obj: THREE.Object3D) =>
    {
        scene.add(obj);
    },
    addObjectToSceneIfNotAlreadyAdded: (obj: THREE.Object3D) =>
    {
        if (obj.parent != scene)
            scene.add(obj);
    },
    getScene: (): THREE.Scene =>
    {
        return scene;
    },
    // Draws at full resolution however slowly frames come, for a page whose frames are pictures (an agent's camera;
    // see WatchedPlayerCameraUtil): a sharp screenshot matters there, and a high frame rate doesn't.
    holdFullResolution: (): void =>
    {
        if (fullResolutionHeld)
            return;
        fullResolutionHeld = true;
        currPixelRatio = maxPixelRatio;
        gameRenderer?.setPixelRatio(currPixelRatio);
    },
    // Whether adaptive resolution has nothing left to give (see updatePixelRatio), so other costs should
    // yield instead (e.g. particle density).
    isResolutionAtFloor: (): boolean =>
    {
        return currPixelRatio <= minPixelRatio + pixelRatioMinChange;
    },
    // The resolution drawn at, as a share of the most this page draws at.
    getResolutionScale: (): number =>
    {
        return currPixelRatio / maxPixelRatio;
    },
    getCamera: (): THREE.PerspectiveCamera =>
    {
        return camera;
    },
    // How far in front of the camera the head light sits and the fog is measured from (0 = at the
    // camera itself; see PlayerCamera). Nothing else moves with it: reach, fadeout and the far plane
    // are fixed, so a pulled-back camera sees the room lit as it is, not as it needs to be seen.
    setViewReferenceOffset: (offset: number) =>
    {
        if (offset === currViewReferenceOffset)
            return;
        currViewReferenceOffset = offset;
        // The camera looks down its own -z, so the light slides toward what it is looking at.
        pointLight.position.z = -offset;
        refreshFog();
    },
    // The room's own light around the head light, which it yields to (see refreshPointLight).
    setPointLightSurroundings: (roomLightNearCamera: THREE.Color) =>
    {
        if (currRoomLightNearCamera.equals(roomLightNearCamera))
            return;
        currRoomLightNearCamera.copy(roomLightNearCamera);
        refreshPointLight();
    },
    setRoomLightingPrefs: (prefs: RoomPrefs) =>
    {
        currRoomPrefs = prefs;

        ambLight.color.set(getPaletteColor(LIGHT_COLOR_PALETTE_NAME, prefs.ambientColorIndex));
        ambLight.intensity = RoomPrefsUtil.getAmbientIntensity(prefs);

        pointLightBaseColor.set(getPaletteColor(LIGHT_COLOR_PALETTE_NAME, prefs.headLightColorIndex));
        basePointLightIntensity = HeadLightUtil.getIntensity(prefs.headLightPowerStep);
        basePointLightDistance = HeadLightUtil.getDistance(prefs.headLightRangeStep);
        pointLightDecay = HeadLightUtil.getDecay(prefs.headLightRangeStep);
        refreshPointLight();

        sceneFog.color.set(getPaletteColor(ATMOSPHERE_COLOR_PALETTE_NAME, prefs.fogColorIndex));
        skyColorTemp.set(getPaletteColor(ATMOSPHERE_COLOR_PALETTE_NAME, prefs.skyColorIndex));
        AtmosphereMaterialUtil.setSkyColor(skyColorTemp);
        AtmosphereMaterialUtil.setSmoke(RoomPrefsUtil.getFogSmokeAmplitude(prefs),
            RoomPrefsUtil.getFogSmokeScale(prefs), RoomPrefsUtil.getFogSmokeSpeed(prefs),
            RoomPrefsUtil.getFogSmokeDrift(prefs));
        cloudColorTemp.set(getPaletteColor(ATMOSPHERE_COLOR_PALETTE_NAME, prefs.cloudColorIndex));
        AtmosphereMaterialUtil.setClouds(cloudColorTemp,
            RoomPrefsUtil.getCloudOpacity(prefs), RoomPrefsUtil.getCloudScale(prefs),
            RoomPrefsUtil.getCloudSoftness(prefs), RoomPrefsUtil.getCloudSpeed(prefs));
        SkyLightUtil.setSky(skyColorTemp, cloudColorTemp, RoomPrefsUtil.getCloudOpacity(prefs));
        groundColorTemp.set(getPaletteColor(ATMOSPHERE_COLOR_PALETTE_NAME, prefs.groundColorIndex));
        peakColorTemp.set(getPaletteColor(ATMOSPHERE_COLOR_PALETTE_NAME, prefs.groundPeakColorIndex));
        AtmosphereMaterialUtil.setGround(groundColorTemp, peakColorTemp,
            RoomPrefsUtil.getGroundScale(prefs), RoomPrefsUtil.getGroundSolidity(prefs),
            RoomPrefsUtil.getGroundSoftness(prefs));
        // The sky covers every pixel; the clear color only matches it for safety.
        gameRenderer.setClearColor(skyColorTemp);
        refreshFog();
    },
    update: () =>
    {
        updatePixelRatio();
        // Once per frame, so dragging a lamp costs one propagation per frame.
        lightBlockMap.update();
        AtmosphereMaterialUtil.setRoomHasLamps(lightBlockMap.hasLightSources());
        ParticleMaterialUtil.setRoomHasLamps(lightBlockMap.hasLightSources());
        AtmosphereMaterialUtil.update(camera);
        setEmissiveShaderTime(performance.now() / 1000);
        setEmissiveGlareOutlinesShown(gameModeObservable.peek() == "edit");
        // Before the room: the glass shows what this draws.
        MirrorReflectionUtil.render(gameRenderer, scene, camera, pointLight,
            fullResolutionHeld ? 1 : reflectionDensity);
        // Each renderer would walk the whole scene's matrices for itself: one walk serves both.
        scene.updateMatrixWorld();
        scene.matrixWorldAutoUpdate = false;
        try
        {
            gameRenderer.render(scene, camera);
            overlayRenderer.render(scene, camera);
        }
        finally
        {
            scene.matrixWorldAutoUpdate = true;
        }
    },
    // Compiles shaders ahead of the first frame that needs them, which would stall on them: what is in the scene, and
    // stand-ins for materials that may appear later (see ShaderPrecompileUtil), against the real scene so the programs
    // match. What a mirror shows is compiled once the room is drawn (see MirrorReflectionUtil).
    precompileSceneShaders: async () =>
    {
        const warmupScene = await ShaderPrecompileUtil.getWarmupScene();
        gameRenderer.compile(scene, camera);
        gameRenderer.compile(warmupScene, camera, scene);
        await ShaderPrecompileUtil.whenProgramsReady(gameRenderer);
    },
    // Makes what every room is drawn with (see graphicsInitialized), ahead of the first one if there is time (see
    // FirstRoomPreparationUtil).
    initialize: () =>
    {
        if (graphicsInitialized)
            return;

        gameCanvasRoot = document.getElementById("gameCanvasRoot") as HTMLElement;
        overlayCanvasRoot = document.getElementById("overlayCanvasRoot") as HTMLElement;

        scene = new THREE.Scene();
        scene.fog = sceneFog;

        scene.add(AtmosphereMaterialUtil.createSkyMesh());

        // Both lights light what a mirror shows as well (see MirrorReflectionUtil): the head light from nearer
        // the glass, so that the viewer's side the glass shows isn't dark.
        ambLight = new THREE.AmbientLight(0xffffff,
            RoomPrefsUtil.getAmbientIntensity(currRoomPrefs));
        ambLight.layers.enable(MIRRORED_LAYER);
        scene.add(ambLight);

        camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEGREES, 1, 0.1, cameraFar);

        // Parented to the camera so it follows the view.
        pointLight = new THREE.PointLight(0xffffff, basePointLightIntensity,
            basePointLightDistance, pointLightDecay);
        pointLight.position.set(0, 1, 0);
        pointLight.layers.enable(MIRRORED_LAYER);
        camera.add(pointLight);
        restCamera();

        gameRenderer = new THREE.WebGLRenderer({ antialias: true });
        gameRenderer.shadowMap.enabled = true;
        gameRenderer.setClearColor("#000000");
        gameRenderer.domElement.style.position = "absolute";
        gameRenderer.domElement.style.margin = "auto auto";
        gameRenderer.domElement.style.top = "0";
        gameRenderer.domElement.style.bottom = "0";
        gameRenderer.domElement.style.left = "0";
        gameRenderer.domElement.style.right = "0";
        gameRenderer.domElement.style.touchAction = "none";
        gameCanvasRoot.appendChild(gameRenderer.domElement);

        overlayRenderer = new CSS2DRenderer();
        overlayRenderer.domElement.style.position = "absolute";
        overlayRenderer.domElement.style.margin = "auto auto";
        overlayRenderer.domElement.style.top = "0";
        overlayRenderer.domElement.style.bottom = "0";
        overlayRenderer.domElement.style.left = "0";
        overlayRenderer.domElement.style.right = "0";
        overlayRenderer.domElement.style.touchAction = "none";
        overlayCanvasRoot.appendChild(overlayRenderer.domElement);

        gameRenderer.domElement.addEventListener("webglcontextlost", onContextLost);
        gameRenderer.domElement.addEventListener("webglcontextrestored", onContextRestore);
        // A context lost in the background is only waited on once the page is visible again.
        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible")
                scheduleContextRestoreCheck();
        });

        logPageLifecycleEvents();

        updateRenderSizes();
        graphicsInitialized = true;
    },
    // Runs the callback every frame from here on, which plays the room and draws it (see update) unless the frame rate
    // cap skips the frame. Only once the room is loaded and its shaders are compiled: a frame drawn sooner would stall
    // on them.
    startLoop: (updateCallback: XRFrameRequestCallback) =>
    {
        window.addEventListener("resize", onResize);
        updateRenderSizes();

        // The arrival frame carries the first use of everything, so start the resolution controller with no
        // history. The resolution itself is kept from the previous room.
        lastFrameTime = 0;
        smoothedFrameTime = frameTimeLowWater;
        timeSincePixelRatioChange = 0;

        gameRenderer.setAnimationLoop(updateCallback);
    },
    // As a room is left. Only per-room hooks are torn down; the scene and assets persist (see graphicsInitialized), and the
    // last frame stays on the screen until the next room's first.
    stopLoop: () =>
    {
        window.removeEventListener("resize", onResize);
        gameRenderer.setAnimationLoop(null);
        restCamera();
    },
}

// In the scene itself while no player has it: every lit shader is compiled for the lights there are in the scene, and the
// head light is there only with the camera.
function restCamera()
{
    scene.add(camera);
}

// Adaptive resolution. Timed here, from draw to draw, rather than by the app loop's step, which is capped. It only
// saves fragment cost, so a stutter that persists at the floor points at the CPU.
function updatePixelRatio()
{
    if (fullResolutionHeld)
        return;
    const now = performance.now() * 0.001;
    const frameTime = (lastFrameTime > 0) ? now - lastFrameTime : frameTimeLowWater;
    lastFrameTime = now;

    if (frameTime > maxMeasurableFrameTime)
        return;

    // Weighted by frame duration so smoothing spans time, not a frame count.
    smoothedFrameTime += (frameTime - smoothedFrameTime) *
        (1 - Math.pow(0.5, frameTime / frameTimeSmoothingHalfLife));
    timeSincePixelRatioChange += frameTime;

    let desiredPixelRatio = currPixelRatio;
    if (smoothedFrameTime > frameTimeHighWater &&
        timeSincePixelRatioChange >= pixelRatioFallInterval)
        desiredPixelRatio = currPixelRatio * pixelRatioFallStep;
    else if (smoothedFrameTime < frameTimeLowWater &&
        timeSincePixelRatioChange >= pixelRatioRiseInterval)
        desiredPixelRatio = currPixelRatio * pixelRatioRiseStep;

    desiredPixelRatio = NumUtil.clampInRange(desiredPixelRatio, minPixelRatio, maxPixelRatio);
    if (Math.abs(desiredPixelRatio - currPixelRatio) < pixelRatioMinChange)
        return;

    currPixelRatio = desiredPixelRatio;
    gameRenderer.setPixelRatio(currPixelRatio);
    timeSincePixelRatioChange = 0;
}

// The room's own light takes over its share of the head light.
function refreshPointLight()
{
    // Measured like the block map measures light, from light near (not only at) the head light, so a
    // lamp's pool isn't flattened when viewed from outside it (see LightBlockDilationUtil).
    const roomLuminance = getLightLuminance(currRoomLightNearCamera.r, currRoomLightNearCamera.g,
        currRoomLightNearCamera.b);
    const roomShare = roomLuminance / (roomLuminance + pointLightRoomHalfBrightness);

    // No floor: any white head light washes out a lit room's saturated colors up close.
    pointLight.distance = basePointLightDistance;
    pointLight.decay = pointLightDecay;
    pointLight.intensity = basePointLightIntensity * (1 - roomShare);

    // Tinted toward the room light's color, which deepens rather than dilutes the surfaces it adds to.
    pointLightColorTemp.copy(pointLightBaseColor);
    const peak = Math.max(currRoomLightNearCamera.r,
        Math.max(currRoomLightNearCamera.g, currRoomLightNearCamera.b));
    if (peak > 0)
    {
        // Normalized: only the room light's hue matters here.
        pointLightColorTemp.lerpColors(pointLightBaseColor,
            colorTemp.setRGB(currRoomLightNearCamera.r / peak, currRoomLightNearCamera.g / peak,
                currRoomLightNearCamera.b / peak, THREE.LinearSRGBColorSpace),
            roomShare);
    }
    pointLight.color.copy(pointLightColorTemp);
}

// Fog is measured from the camera, so the reference point shifts the whole band out by its offset.
// The fadeout span is the room's own, whatever the camera does.
function refreshFog()
{
    const nearDistance = RoomPrefsUtil.getFogNearDistance(currRoomPrefs);

    // The top of the range means no fog at all, which only holds while the band stays out of reach
    // of the far plane (see sceneFog).
    if (nearDistance >= MAX_FOG_DISTANCE)
    {
        sceneFog.near = cameraFar;
        sceneFog.far = 2 * cameraFar;
        return;
    }

    sceneFog.near = nearDistance + currViewReferenceOffset;
    sceneFog.far = RoomPrefsUtil.getFogFarDistance(currRoomPrefs) + currViewReferenceOffset;
}

function getPaletteColor(paletteName: string, index: number): string
{
    return ColorUtil.rgbToHex(ColorUtil.paletteIndexToRGB(paletteName, index));
}

const colorTemp = new THREE.Color();
const skyColorTemp = new THREE.Color();
const cloudColorTemp = new THREE.Color();
const groundColorTemp = new THREE.Color();
const peakColorTemp = new THREE.Color();

function onResize(ev: UIEvent)
{
    updateRenderSizes();
}

// Mobile browsers drop the WebGL context of backgrounded tabs. Recover in place when the browser
// restores it (keeping socket, room and position); reload only if it never comes back.
function onContextLost()
{
    contextLost = true;
    console.warn("WebGL context lost. Waiting for the browser to restore it.");
    // three.js already requested restoration; show the loading indicator while waiting.
    tryStartClientProcess(contextRecoveryProcessName, 1, 0);
    scheduleContextRestoreCheck();
}

function onContextRestore()
{
    contextLost = false;
    console.warn("WebGL context restored.");
    if (ongoingClientProcessExists(contextRecoveryProcessName))
        endClientProcess(contextRecoveryProcessName);

    // The block map's textures are rewritten by the next propagation.
    lightBlockMap.requestRecomputation();

    // Render targets exist only on the GPU, so whoever drew into one must redraw it.
    graphicsContextRestoredObservable.change(numRestorations => numRestorations + 1);
}

// Reloads if the context isn't restored within a grace period of the page being visible. Hidden
// pages don't count down, since the browser won't restore a context for them.
function scheduleContextRestoreCheck()
{
    if (!contextLost || contextRestoreCheckScheduled)
        return;
    if (document.visibilityState !== "visible")
        return;

    contextRestoreCheckScheduled = true;
    setTimeout(() => {
        contextRestoreCheckScheduled = false;
        if (!contextLost || document.visibilityState !== "visible")
            return;

        // Avoid a reload loop on a device that is genuinely out of GPU memory.
        if (reloadedRecently())
        {
            console.warn("WebGL context was not restored, and reloading has already been tried " +
                "recently. Staying on this page rather than reloading again.");
            return;
        }

        recordReloadTime();
        console.warn("WebGL context was not restored. Reloading the page...");
        window.location.reload();
    }, contextRestoreGracePeriod);
}

function reloadedRecently(): boolean
{
    try
    {
        const lastReloadTime = Number(window.sessionStorage.getItem(contextRecoveryReloadTimeKey));
        return lastReloadTime > 0 && Date.now() - lastReloadTime < contextRecoveryReloadCooldown;
    }
    catch (err)
    {
        // Storage unavailable: an occasional extra reload is the lesser mistake.
        return false;
    }
}

function recordReloadTime(): void
{
    try
    {
        window.sessionStorage.setItem(contextRecoveryReloadTimeKey, String(Date.now()));
    }
    catch (err)
    {
    }
}

// Logs page lifecycle events so a blank 3D view can be diagnosed from the console log (lost context
// vs. freeze, bfcache restore, or reload).
function logPageLifecycleEvents()
{
    for (const eventName of ["visibilitychange", "freeze", "resume"])
        document.addEventListener(eventName, () => logPageLifecycleEvent(eventName));
    for (const eventName of ["pageshow", "pagehide"])
        window.addEventListener(eventName, () => logPageLifecycleEvent(eventName));
}

function logPageLifecycleEvent(eventName: string)
{
    const contextIsLost = gameRenderer.getContext().isContextLost();
    console.log(`Page lifecycle event "${eventName}" ` +
        `(visibility: ${document.visibilityState}, WebGL context lost: ${contextIsLost}, ` +
        `window size: ${window.innerWidth}x${window.innerHeight})`);
}

function updateRenderSizes()
{
    const windowWidth = Math.max(1, window.innerWidth);
    const windowHeight = Math.max(1, window.innerHeight);
    const windowAspectRatio = windowWidth / windowHeight;

    let desiredWidth = windowWidth;
    let desiredHeight = windowHeight;
    let desiredAspectRatio = windowAspectRatio;

    if (desiredAspectRatio < minAspectRatio)
    {
        desiredAspectRatio = minAspectRatio;
        desiredHeight = windowWidth / desiredAspectRatio;
    }
    else if (desiredAspectRatio > maxAspectRatio)
    {
        desiredAspectRatio = maxAspectRatio;
        desiredWidth = windowHeight * desiredAspectRatio;
    }

    gameRenderer.setSize(desiredWidth, desiredHeight);
    gameRenderer.setPixelRatio(currPixelRatio);
    overlayRenderer.setSize(desiredWidth, desiredHeight);

    camera.aspect = desiredAspectRatio;
    camera.updateProjectionMatrix();

    const halfViewWidth = Math.atan(Math.tan(THREE.MathUtils.degToRad(0.5 * camera.fov)) * camera.aspect);
    viewDegreesObservable.set(Math.min(MAX_VIEW_DEGREES,
        Math.round(THREE.MathUtils.radToDeg(halfViewWidth)) + VIEW_EDGE_DEGREES));
}

export default GraphicsManager;