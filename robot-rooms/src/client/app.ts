import ClientObjectManager from "./object/clientObjectManager";
import ClientVoxelManager from "./voxel/clientVoxelManager";
import SocketsClient from "./networking/client/socketsClient";
import RequestRoomChangeSignal from "../shared/room/types/requestRoomChangeSignal";
import SinglePlayerRoomLoadUtil from "./singlePlayer/util/singlePlayerRoomLoadUtil";
import RoomEditorUtil from "./singlePlayer/util/roomEditorUtil";
import RoomRuntimeMemory from "../shared/room/types/roomRuntimeMemory";
import RoomChangedSignal from "../shared/room/types/roomChangedSignal";
import RoomChangeRejectedSignal from "../shared/room/types/roomChangeRejectedSignal";
import { RoomChangeRejectionReason, RoomChangeRejectionReasonEnumMap } from "../shared/room/types/roomChangeRejectionReason";
import RobotRoomsEnv from "./system/types/robotRoomsEnv";
import GraphicsManager from "./graphics/graphicsManager";
import PhysicsManager from "../shared/physics/physicsManager";
import Room from "../shared/room/types/room";
import { RoomTypeEnumMap } from "../shared/room/types/roomType";
import { endClientProcess, ongoingClientProcessExists, tryStartClientProcess } from "./system/types/clientProcess";
import User from "../shared/user/types/user";
import { roomChangedObservable, updateObservable, singlePlayerObservable, notificationMessageObservable,
    roomTravelObservable } from "./system/clientObservables";
import { roomPrefsChangedObservable } from "../shared/system/sharedObservables";
import "./graphics/types/gizmo/colliderDebugGizmo";
import "./graphics/types/gizmo/objectAttachmentEditGizmos"; // Side-effect: lets the selected attached object be dragged and resized by its outline
import "./graphics/types/gizmo/volumeEditGizmos"; // Side-effect: lets the selected volume be resized by its outline's corners
import "./voxel/util/restrictedZoneOutlineUtil"; // Side-effect: keeps the outlines on the room's restricted zones up to date
import "./object/util/helperHoldUtil"; // Side-effect: holds a helper still for everyone while an admin has it selected
import "./object/util/cannonBlastThrowUtil"; // Side-effect: throws the user's player, and shakes their view, as a cannon ball's blast reaches them
import "./singlePlayer/util/singlePlayerHelperUtil"; // Side-effect: plays a single-player room's NPCs as helpers
import { preloadGenericWorldSpaceGizmos } from "./graphics/types/gizmo/genericWorldSpaceGizmos"; // Side-effect: registers world-space gizmos that are used for general purposes; also exposes a pre-load hook
import "./graphics/particle/util/particleTriggerUtil"; // Side-effect: plays the effects gameplay events call for
import "./audio/util/audioTriggerUtil"; // Side-effect: plays the sounds gameplay and UI events call for
import "./ui/util/signInPromptUtil"; // Side-effect: asks a guest to sign in once the bills they collect come to enough
import "./ui/util/ftueActionUtil"; // Side-effect: records what the user does for the first time, so that nothing shows them how to do it again
import "./singlePlayer/util/editLessonUtil"; // Side-effect: has edit mode open on the editing lesson for whoever is owed it
import ParticleSystem from "./graphics/particle/particleSystem";
import PrecipitationSystem from "./graphics/precipitation/precipitationSystem";
import RoomSolidSystem from "./graphics/solid/roomSolidSystem";
import DollarBillGameObject from "./object/types/gameObject/dollarBillGameObject";
import PlayerGameObject from "./object/types/gameObject/playerGameObject";
import RoomTexturePackChangedSignal from "../shared/room/types/roomTexturePackChangedSignal";
import RoomPrefsChangedSignal from "../shared/room/types/roomPrefsChangedSignal";
import RoomLightingUtil from "./graphics/light/util/roomLightingUtil";
import SinglePlayerManager from "./singlePlayer/singlePlayerManager";
import RoomLoadProgressUtil from "./system/util/roomLoadProgressUtil";
import WatchedPlayerCameraUtil from "./object/util/watchedPlayerCameraUtil";
import AudioManager from "./audio/audioManager";
import WeatherSoundSystem from "./audio/weatherSoundSystem";
import RoomResumeUtil from "./system/util/roomResumeUtil";
import FrameRateReportUtil from "./system/util/frameRateReportUtil";
import FrameRateCapUtil from "./system/util/frameRateCapUtil";

const minFramesPerSecond = 20;
const maxSecondsPerFrame = 1 / minFramesPerSecond;

let env: RobotRoomsEnv;
let user: User;
let currentRoom: Room | undefined;
// The room change under way, which the next one waits for (see onRoomChangedSignalReceived), as does what the server
// says of a room meanwhile (see whenInRoom).
let lastRoomChange: Promise<void> = Promise.resolve();
let lastFrameTime = 0;

const tickTimeQueue: number[] = [];

const App =
{
    setEnv: (newEnv: RobotRoomsEnv) =>
    {
        env = newEnv;
        user = User.fromString(env.userString);
        // Single-player mode is driven by the joined room (see changeRoom), not by
        // this page-embedded flag, which can disagree with the socket's user.
        singlePlayerObservable.set({mode: "", step: ""});
    },
    getEnv: (): RobotRoomsEnv =>
    {
        return env;
    },
    // The live server's client, rather than staging's or a dev server's (see IS_PUBLIC_SITE).
    isPublicSite: (): boolean =>
    {
        return env.mode != "dev" && env.serverType != "Staging";
    },
    // A dev server's client (see IS_DEV_SERVER).
    isDevServer: (): boolean =>
    {
        return env.mode == "dev";
    },
    getUser: (): User =>
    {
        return user;
    },
    // The user whose eyes this page sees through, if it is an agent's camera (see AgentCameraUtil); "" otherwise. Such a
    // page has no user of its own: no player is its.
    getWatchedUserID: (): string =>
    {
        return env?.watchedUserID ?? "";
    },
    getFPS(): number
    {
        return tickTimeQueue.length;
    },
    // The time of the frame being played, or last played, in milliseconds by performance.now()'s clock (see update).
    getFrameTime: (): number =>
    {
        return lastFrameTime;
    },
    getCurrentRoom: (): Room | undefined =>
    {
        return currentRoom;
    },
    // Whether the user is in the room once the room changes under way are over. What the server says of a room after
    // sending it waits on this, so that it reaches the room as sent, in the order said, however long that takes to load.
    whenInRoom: (roomID: string): Promise<boolean> =>
    {
        return lastRoomChange.then(() => currentRoom?.id == roomID);
    },
    onRoomPrefsChangedSignalReceived: async (params: RoomPrefsChangedSignal) => {
        if (!await App.whenInRoom(params.roomID))
            return;
        // Ignored while a local edit is pending (see RoomLightingUtil).
        if (!RoomLightingUtil.applyIncoming(params.prefs))
            return;
        // Announces the room, whose prefs string is what the UI reads back.
        roomPrefsChangedObservable.set(params.roomID);
    },
    onRoomTexturePackChangedSignalReceived: async (params: RoomTexturePackChangedSignal) => {
        if (!await App.whenInRoom(params.roomID))
            return;
        currentRoom!.texturePackPath = params.texturePackPath;
        await ClientVoxelManager.applyVoxelTexturePack(params.texturePackPath);
    },
    getVoxelQuads: (): Uint8Array =>
    {
        return currentRoom!.voxelGrid.quadsMem.quads;
    },
    // Rooms change one at a time: the server can send one nobody asked for (see
    // ServerRoomManager.loadRoomFile), and it may arrive while another is still loading. rejoin: the room the server
    // sends a connection taken up again.
    onRoomChangedSignalReceived: (roomChangedSignal: RoomChangedSignal, rejoin: boolean = false): Promise<void> =>
    {
        const roomChange = lastRoomChange.then(() => changeRoom(roomChangedSignal, rejoin));
        lastRoomChange = roomChange.catch(() => {}); // A failed change must not hold up the next.
        return roomChange;
    },
    // Releases the loading indicator and explains why the user stays put. A camera asks for no room, so a refusal is
    // only the agent's, who stays where the camera is.
    onRoomChangeRejectedSignalReceived: (roomChangeRejectedSignal: RoomChangeRejectedSignal) =>
    {
        if (App.getWatchedUserID().length > 0)
            return;
        if (ongoingClientProcessExists("roomChange"))
            endClientProcess("roomChange");
        roomTravelObservable.set({kind: "refused", roomID: currentRoom?.id ?? ""});
        notificationMessageObservable.set(getRoomChangeRejectionMessage(roomChangeRejectedSignal.reason));
    },
}

function getRoomChangeRejectionMessage(reason: RoomChangeRejectionReason): string
{
    switch (reason)
    {
        case RoomChangeRejectionReasonEnumMap.RoomIsAlmostFull:
            return "This room is full. Please try another one.";
        default:
            return "Failed to enter the room. Please try again.";
    }
}

// Unloads the previous room (if any) and loads the new one.
async function changeRoom(roomChangedSignal: RoomChangedSignal, rejoin: boolean)
{
    const roomToJoin = roomChangedSignal.roomRuntimeMemory.room;
    if (RoomEditorUtil.turnAwayUnasked(roomToJoin))
        return;
    if (await keepRoomOnScreen(roomChangedSignal, rejoin))
    {
        if (ongoingClientProcessExists("roomChange"))
            endClientProcess("roomChange");
        FrameRateReportUtil.restart();
        return;
    }

    // Whoever asked for the room has put up the loading screen already; an unasked one puts it up here.
    tryStartClientProcess("roomChange", 1, 0);

    // A single-player room's content is fetched before the room the user is in is given up. Without it there
    // is no room to enter, and the server has already let go of the last one, so it is asked for another.
    if (roomToJoin.roomType == RoomTypeEnumMap.SinglePlayer && !await SinglePlayerRoomLoadUtil.tryLoad(roomToJoin))
    {
        notificationMessageObservable.set("Failed to load the room.");
        SocketsClient.emitRequestRoomChangeSignal(new RequestRoomChangeSignal("", true));
        return;
    }

    // Not on coming back into the same room, as a connection taken up again does.
    if (currentRoom != undefined && currentRoom.id != roomToJoin.id)
        roomTravelObservable.set({kind: "leave", roomID: currentRoom.id});
    try
    {
        if (currentRoom != undefined)
        {
            RoomLoadProgressUtil.enterPhase("unloadingRoom");
            await unloadCurrentRoom();
        }
        await loadRoom(roomChangedSignal.roomRuntimeMemory);
    }
    catch (err)
    {
        leaveUnloadedRoom(err);
        return;
    }

    roomChangedObservable.set(roomChangedSignal.roomRuntimeMemory);

    // Precompile shaders and create gizmos behind the loading screen. Failure only loses the
    // optimization, so it mustn't block loading.
    RoomLoadProgressUtil.enterPhase("compilingShaders");
    try
    {
        await preloadGenericWorldSpaceGizmos();
        await GraphicsManager.precompileSceneShaders();
    }
    catch (err)
    {
        console.error("Failed to pre-load world-space gizmo shaders.", err);
    }

    // Its first callback plays and draws a frame, so the loading screen uncovers the room itself.
    FrameRateCapUtil.restart();
    GraphicsManager.startLoop(update);
    FrameRateReportUtil.restart();
    endClientProcess("roomChange");

    // The joined room decides whether single-player runs (its roomName is the mode id).
    const joinedRoom = roomChangedSignal.roomRuntimeMemory.room;
    keepAddressInStep(joinedRoom);
    if (joinedRoom.roomType == RoomTypeEnumMap.SinglePlayer)
    {
        singlePlayerObservable.set({mode: joinedRoom.roomName, step: "initial"});
    }
    else
    {
        // Ends any single-player experience we just left (tears down UI/flags, tells the server).
        // No-op otherwise.
        SinglePlayerManager.finishSinglePlayerMode();
        // None is owed either: the server skips a pending tutorial for a room the address names (see RoomPickerUtil).
        App.getUser().singlePlayerMode = "";
    }

    roomTravelObservable.set({kind: "arrive", roomID: joinedRoom.id});
}

// A connection taken up again finds the user where the page shows them: in the multiplayer room the server kept them
// in, brought up to date (see RoomResumeUtil), or in a single-player room, which goes on as it was, the server holding
// nothing of it. Whether it did; a room that fails to be brought up to date is loaded anew.
async function keepRoomOnScreen(roomChangedSignal: RoomChangedSignal, rejoin: boolean): Promise<boolean>
{
    const roomToJoin = roomChangedSignal.roomRuntimeMemory.room;
    if (rejoin && currentRoom?.roomType == RoomTypeEnumMap.SinglePlayer && currentRoom.id == roomToJoin.id)
        return true;
    if (!RoomResumeUtil.canResume(currentRoom, roomChangedSignal, env.gitCommit))
        return false;
    try
    {
        await RoomResumeUtil.resume(currentRoom!, roomChangedSignal.roomRuntimeMemory);
        return true;
    }
    catch (err)
    {
        console.error("Failed to bring the room up to date. Loading it anew...", err);
        return false;
    }
}

// A room the page fails to load (e.g. for want of WebGL) is left for a page that says so: the server has put the user's
// player in it, and only this page could walk it out of the door (see PlayerController).
function leaveUnloadedRoom(err: unknown): void
{
    console.error("Failed to load the room.", err);
    SocketsClient.disconnect();
    window.location.href = `${env.static_server_url}/error/room-load-failure.html`;
}

// The address keeps the room it named (the page's target) while the user is on the way there, through a single-player
// room, or in it. Once they enter any other room it is dropped, from reconnections as from the address bar, so that
// neither brings them back. Whatever follows the path (a ref tag, say) goes at once. A camera page keeps the address it is
// reloaded by.
function keepAddressInStep(joinedRoom: Room): void
{
    if (App.getWatchedUserID().length > 0)
        return;
    if (joinedRoom.roomType != RoomTypeEnumMap.SinglePlayer && joinedRoom.id != env.targetRoomID)
        env.targetRoomID = "";
    window.history.replaceState(null, "", env.targetRoomID.length > 0 ? `/${env.targetRoomID}` : "/");
}

async function loadRoom(roomRuntimeMemory: RoomRuntimeMemory)
{
    currentRoom = roomRuntimeMemory.room;

    // What every room needs is made here, unless it was before the first one came (see FirstRoomPreparationUtil).
    RoomLoadProgressUtil.enterPhase("loadingGraphics");
    GraphicsManager.initialize();
    // Before any object spawns, since objects may own sprites and emitters.
    await ParticleSystem.load();
    // Only a multiplayer room has bills.
    if (currentRoom.roomType != RoomTypeEnumMap.SinglePlayer)
        await DollarBillGameObject.preload();
    PrecipitationSystem.load(currentRoom.id);
    RoomSolidSystem.load(currentRoom.voxelGrid.voxels);
    // Before the first frame, so the room isn't lit like the previous one.
    RoomLightingUtil.applyRoomLighting(currentRoom.prefs);
    PhysicsManager.load(roomRuntimeMemory);
    RoomLoadProgressUtil.enterPhase("loadingObjects");
    await Promise.all([ClientVoxelManager.load(), ClientObjectManager.load(roomRuntimeMemory)]);
}

async function unloadCurrentRoom()
{
    if (currentRoom == undefined)
        throw new Error(`No room to unload.`);

    DollarBillGameObject.landFlying();
    PlayerGameObject.endWalkingIn();
    ClientVoxelManager.unload();
    await ClientObjectManager.unload();
    // After the objects have released their sprites, emitters and sounds.
    ParticleSystem.unload();
    PrecipitationSystem.unload();
    RoomSolidSystem.unload();
    AudioManager.unload();
    WeatherSoundSystem.unload();
    PhysicsManager.unload(currentRoom.id);
    GraphicsManager.stopLoop();

    currentRoom = undefined;
}

// Called at each of the screen's frames with the frame's time (in milliseconds), which comes more evenly than the
// time the call is made at. Plays and draws the room at those the frame rate cap lets through (see FrameRateCapUtil).
function update(frameTime: number)
{
    const startedAt = performance.now();
    const secondsSincePlayed = FrameRateCapUtil.takeFrame(frameTime * 0.001);
    if (secondsSincePlayed == undefined)
        return;
    lastFrameTime = frameTime;
    const deltaTime = Math.min(maxSecondsPerFrame, secondsSincePlayed);

    ClientObjectManager.update(deltaTime);
    // After the watched player has moved this frame.
    WatchedPlayerCameraUtil.update(deltaTime);
    DollarBillGameObject.updateFlying(deltaTime);
    PlayerGameObject.updateWalkingIn(deltaTime);
    ParticleSystem.update(deltaTime);
    RoomSolidSystem.update();
    PrecipitationSystem.update(deltaTime);
    GraphicsManager.update();
    AudioManager.update();
    WeatherSoundSystem.update(deltaTime);
    SinglePlayerManager.update(deltaTime);
    updateObservable.set(deltaTime);

    tickTimeQueue.push(startedAt);
    while (tickTimeQueue[0] <= startedAt - 1000)
        tickTimeQueue.shift();
    FrameRateReportUtil.noteFrame(startedAt, performance.now());
}

export default App;
