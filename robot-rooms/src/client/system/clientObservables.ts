import * as THREE from "three";
import RoomRuntimeMemory from "../../shared/room/types/roomRuntimeMemory";
import Observable from "../../shared/system/types/observable";
import ObservableMap from "../../shared/system/types/observableMap";
import ObservableSet from "../../shared/system/types/observableSet";
import VoxelQuadSelection from "../graphics/types/gizmo/voxelQuadSelection";
import ObjectSelection from "../graphics/types/gizmo/objectSelection";
import type GameObject from "../object/types/gameObject/gameObject";
import Vec3 from "../../shared/math/types/vec3";
import ClientProcess from "./types/clientProcess";
import GameMode from "./types/gameMode";
import PopupState from "../ui/types/popupState";
import CoachMark from "../ui/types/coachMark";
import { ChatVoiceState } from "../ui/types/chatVoiceState";
import UserMonitorState from "../ui/types/userMonitorState";
import CameraMode from "../graphics/types/cameraMode";
import { FeatureFlag } from "../../shared/system/types/featureFlag";
import AddObjectSignal from "../../shared/object/types/addObjectSignal";
import { VIEW_DEGREES } from "../../shared/object/util/npcFacingUtil";
import { Inventory } from "../../shared/inventory/types/inventory";
import { FTUEElementCode } from "../../shared/user/types/ftueElementCode";

// Core Observables

// Fires each update loop tick with deltaTime.
export const updateObservable = new Observable<number>();

// ClientProcesses: async routines that block the app behind the full-screen loading indicator.
export const ongoingClientProcessesObservable = new ObservableMap<ClientProcess>();

// Global feature flags (switches).
export const clientFeatureFlagsObservable = new ObservableSet<FeatureFlag>();

// Socket connection state (see socketsClient.ts).
export const connectionStateObservable = new Observable<string>();

// Whether the game is shut to all but admins, as the server last said (see MaintenanceUtil).
export const underMaintenanceObservable = new Observable<boolean>(false);

// Fires when the current room has fully loaded.
export const roomChangedObservable = new Observable<RoomRuntimeMemory>();

// Fires with the room's id when the room on screen, kept through a dropped connection, has been brought up to date with
// the server's (see RoomResumeUtil).
export const roomResumedObservable = new Observable<string>();

// Gameplay events: what an edit did, for whatever presents it (see ParticleTriggerUtil, AudioTriggerUtil). They fire
// for local, remote and rolled-back edits, never for a room loading or unloading, and own tells the user's (an undo or
// a redo of one included) from someone else's. Never peek() one: it holds the last event.

// A voxel block added, removed, moved or retextured.
export const voxelBlockEditObservable = new Observable<{kind: "add" | "remove" | "move" | "retexture",
    quadIndex: number, own: boolean}>();

// An object added or removed, including players joining and leaving, or a room's object's settings changed. throughDoor:
// a player gone by a door, whose body walks into it (see PlayerGameObject).
export const objectEditObservable = new Observable<{kind: "add" | "remove" | "change", object: AddObjectSignal,
    own: boolean, throughDoor?: boolean}>();

// A room's object placed somewhere else: a drag let go of, a tool's move, an undo or a redo of one, or someone else's.
export const objectPlacedObservable = new Observable<{object: AddObjectSignal, own: boolean}>();

// Fires with an object someone other than the user has just collected, once they have drawn it in.
export const objectCollectedObservable = new Observable<AddObjectSignal>();

// A cannon firing a ball: where its barrel's mouth is, and the way it points.
export const cannonFiredObservable = new Observable<{position: Vec3, direction: Vec3}>();

// A cannon switched on or off by someone, never by itself: where its middle is, and which it is now.
export const cannonSwitchedObservable = new Observable<{position: Vec3, on: boolean}>();

// A cannon turning to scrap, its last ball fired: where its middle is.
export const cannonScrappedObservable = new Observable<{position: Vec3}>();

// A cannon ball bouncing off something: where its middle is as it does, and the way it comes off that (see
// CannonBallGameObject).
export const cannonBallBounceObservable = new Observable<{position: Vec3, normal: Vec3}>();

// A cannon ball shown bursting where it struck, at its middle: as it strikes here, where that is plain, or as the
// server says it has (see CannonBallGameObject).
export const cannonBallBurstObservable = new Observable<{position: Vec3}>();

// The server's word of a ball's burst: where its middle was, the players its blast threw, by their objects' ids, and
// the one of them the ball itself struck, if it struck one, with the way that throws them (see CannonBallState).
export const cannonBlastObservable = new Observable<{position: Vec3, hitObjectIds: string[],
    struck?: {objectId: string, heading: number}}>();

// A battery or a wrench put into a pet, as the server says it has been (see InjectPetSignal): which (see
// PetInjectionEnumMap), and where the pet's middle is.
export const petInjectedObservable = new Observable<{injection: number, position: Vec3}>();

// How far to each side of the way the user's player faces the page shows someone, in whole degrees, as the shape of its
// window has it (see GraphicsManager). Nobody farther off hears the user (see HelperBehaviorUtil.pickListener).
export const viewDegreesObservable = new Observable<number>(VIEW_DEGREES);

// Fires as the user walks or turns their player, or turns the orbit camera, by hand: how far, in world units or degrees.
// Nothing else that moves either is told (a push, a door's walk in, a turn to whoever answers). Never peek() it.
export const steeredObservable = new Observable<{by: "walk" | "turn" | "orbit", amount: number}>();

// Fires with each line someone says in the user's room, the user's own included, as it is said: who, by user id, and
// what. Never peek() it: it holds the last line.
export const chatLineObservable = new Observable<{userID: string, text: string}>();

// Fires as a helper's or a pet's answer to a line of the user's own comes up in its bubble (see SpeechBubble): with the
// object that says it, by id. Never peek() it.
export const answerShownObservable = new Observable<string>();

// A pet striking the one it attacks: where the two meet (see PetGameObject).
export const petStrikeObservable = new Observable<{position: Vec3}>();

// A sleeping pet's breath, each time it draws one: over its head.
export const petSnoreObservable = new Observable<{position: Vec3}>();

// What else befalls the user, or those around them, for whatever presents it (see AudioTriggerUtil). Never peek() one:
// it holds the last event.

// The user leaving a room, as the next one comes to take its place, or arriving in one, once it is on screen; or refused
// the one they asked for, and staying in theirs ("" for none yet).
export const roomTravelObservable = new Observable<{kind: "leave" | "arrive" | "refused", roomID: string}>();

// Others, but for admins, who have come into the room an admin is in, and who have left it, by name: told on an admin's
// page alone (see UserMonitorUtil).
export const roomVisitorsObservable = new Observable<{joined: string[], left: string[]}>();

// Fires with the room's id whenever its occupied blocks change, including scripted chunk edits.
export const roomShapeChangedObservable = new Observable<string>("");

// Graphics & UI Observables

// Selected voxel quad (one face of a voxel block), or null.
export const voxelQuadSelectionObservable = new Observable<VoxelQuadSelection | null>(null);

// The one quad a scripted step lets the user select, or null for no such restriction. Narrower than the
// selection lock, which refuses every quad (see VoxelQuadSelection.trySelect).
export const voxelQuadSelectionRestrictionObservable = new Observable<number | null>(null);

// Fires after a lost WebGL context is restored. Anything drawn only into render targets must redraw.
export const graphicsContextRestoredObservable = new Observable<number>(0);

// True while a mirror's reflection is drawn (see MirrorReflectionUtil), which shows what only the camera is kept from
// seeing: the body it is inside, or someone too close to it (see InstancedMeshComposer.setHiddenFromCamera).
export const reflectionDrawingObservable = new Observable<boolean>(false);

// Selected object (including the user's own character), or null.
export const objectSelectionObservable = new Observable<ObjectSelection | null>(null);

// The object selected in play mode, whose tools take the chat input's place, or null (see PlayModeSelectionUtil): only
// one whose type says it can be (see ObjectTypeClientConfig).
export const playModeSelectionObservable = new Observable<GameObject | null>(null);

// Fires as the user selects something by hand (a click on it, a movement key's step, a user monitor's button), with
// what that left selected and what it took, for the history to keep (see RoomEditUtil). Never peek() it: it holds the
// last one.
export const manualSelectionObservable = new Observable<{before: VoxelQuadSelection | ObjectSelection | null,
    after: VoxelQuadSelection | ObjectSelection}>();

// Whether the drag of the selection's outline under way asks for what the selection can't do (see
// SelectionEditGizmoUtil): its outline and handles show red meanwhile.
export const selectionEditBlockedObservable = new Observable<boolean>(false);

// Whether the room's volumes show to whoever may edit them, along with the tools that add and edit one (see
// VolumeGameObject): not until the "volumes on" debug command (see DebugCommandUtil).
export const volumesShownObservable = new Observable<boolean>(false);

// How wide the pets of a name are drawn from side to side, as a share of the width their parts are made at, by the name in
// lower case (see PetGameObject), in place of PET_DEFAULT_WIDTH_SCALE: as the "petscale" debug command last set it (see
// DebugCommandUtil), until the page is loaded again.
export const petDrawnWidthsObservable = new Observable<{[name: string]: number}>({});

// Fires with the id of an object this user has just added from a selected face and selected (see
// ObjectPlacementUtil), whose tools then open on what is left to pick of its look, or carry on from the chooser
// it was picked in (see EditOptionsProps). Never peek() it: it holds the last one.
export const objectInstalledObservable = new Observable<string>("");

// What an automatic selection falls back on when no voxel quad near will do (see VoxelQuadSelection): selects an
// object near the position and returns whether it did. Set by ClientObjectManager, which the selection can't
// import without a cycle through GameObject.
export const nearbyObjectSelectorObservable = new Observable<((position: Vec3) => boolean) | null>(null);

// Current game mode (see GameModeUtil). Stored separately from camera state, which can briefly lack a
// target during selection swaps.
export const gameModeObservable = new Observable<GameMode>("play");

// A scripted step's or the editing lesson's own choice of what edit mode opens on: selects it and returns whether it
// did, or null for the usual opening (see GameModeUtil.enterEditMode).
export const editModeOpeningOverrideObservable = new Observable<(() => boolean) | null>(null);

// Number of focused UI inputs; 0 means game input is free.
export const numActiveInputElementsObservable = new Observable<number>(0);

// Brief notification message (errors, status). Each stacks on those still up; null takes the last one back.
export const notificationMessageObservable = new Observable<string | null>(null);

// Who is in the game, or was of late, as the server last told an admin's page: nobody, on anyone else's (see
// UserMonitorUtil).
export const userMonitorObservable = new Observable<UserMonitorState>({thisRoom: [], otherRooms: [], recentVisitors: []});

// Headline message (e.g. tutorial instructions).
export const headlineMessageObservable = new Observable<string | null>(null);

// Target element for the 2D arrow, or null. arrowSide "below" is for targets at the top of the screen.
export const screenArrowTargetObservable = new Observable<{targetElementId: string,
    arrowBias: "center" | "left" | "right", arrowSide: "above" | "below"} | null>(null);

// The DOM element id that the 2D on-screen rectangular outline should surround, or null to hide it.
export const screenOutlineRectTargetObservable = new Observable<string | null>(null);

// Target element for the capsule outline, or null. thicknessPx allows lighter lines on small controls.
export const screenOutlineCapsuleTargetObservable = new Observable<{targetElementId: string,
    thicknessPx: number} | null>(null);

// All visible coach marks. New marks join rather than replace; removal is handled by FTUEUtil.
export const screenCoachMarksObservable = new Observable<CoachMark[]>([]);

// What the first-time hint on the screen teaches, or null: the other marks that come unasked wait while there is one (see
// FTUEHintUtil).
export const ftueHintObservable = new Observable<FTUEElementCode | null>(null);

// Whether the user is being taken through the editing lesson of a multiplayer room (see EditLessonUtil).
export const editLessonObservable = new Observable<boolean>(false);
// Fires with the face whose spot the server keeps for the user's lesson, out of those asked for, or -1 for none. Never
// peek() it.
export const editLessonSpotKeptObservable = new Observable<number>();

// Diagram (and caption) to show, or null. placement "edge" draws it small beside the action.
export const screenDiagramObservable = new Observable<
    { diagram: "drag_up" | "drag_sideways", text: string, placement: "center" | "side" } | null>(null);

// The world-space XZ location the navigation arrow should guide the player toward, or null to hide it.
export const navigationArrowTargetObservable = new Observable<{ x: number, z: number } | null>(null);

// The world-space location the downward arrow should point at, or null to hide it.
export const downwardArrowTargetObservable = new Observable<THREE.Vector3 | null>(null);

// The voxel-quad whose boundary should be highlighted in world space, or null to hide it. It also
// decides whether the marks are shown at all (see GenericWorldSpaceGizmos).
export const voxelQuadHighlightObservable = new Observable<VoxelQuadSelection | null>(null);

// This observable notifies its listeners whenever a popup needs to be opened/closed.
export const popupStateObservable = new Observable<PopupState>({ popupType: "none" });

// Number of popups on screen; 0 means none stands between the user and the room.
export const numOpenPopupsObservable = new Observable<number>(0);

// Number of closable panels open (see ClosablePanelUtil).
export const numOpenPanelsObservable = new Observable<number>(0);

// How much of the screen's bottom the 2D UI stands along (the selection tools, the chat), in CSS px, as UIRoot
// measures it: the room shows clear of it only above.
export const bottomUIHeightObservable = new Observable<number>(0);

// Camera mode, including the orbit target. Drives PlayerCamera and own-body visibility.
export const cameraModeObservable = new Observable<CameraMode>({type: "firstPerson"});

// Fires with how hard the first-person view is to shake for a moment, from 0 to 1 (see PlayerCamera). Never peek()
// it: it holds the last shake.
export const cameraShakeObservable = new Observable<number>(0);

// Whether the room's roof is drawn (see RoofViewUtil).
export const roofShownObservable = new Observable<boolean>(false);

// Whether a scripted step hides the user's own character and its speech bubble, whatever the camera does.
// Hidden parts are parked out of the room, so raycasts pass through them too.
export const myPlayerHiddenObservable = new Observable<boolean>(false);

// A point the orbit camera is held on regardless of selection (scripted steps), or null. Framed like a
// selected block (see WorldSpaceSelectionUtil).
export const orbitCameraTargetOverrideObservable = new Observable<Vec3 | null>(null);

// Orbit zoom position (0 = far, 1 = near) shared by wheel, pinch and slider. The actual distance
// depends on the target (see OrbitCameraPose). An orbit starting overwrites the initial value.
export const orbitCameraZoomObservable = new Observable<number>(0.5);

// Orbit view angles in world space (radians; polar measured from straight up), written by OrbitCameraPose, which
// goes by whatever else writes them (see WorldSpaceSelectionUtil.turnHeldOrbitToward).
export const orbitCameraAnglesObservable = new Observable<{azimuth: number, polar: number}>(
    {azimuth: 0, polar: 0.5 * Math.PI});

// A requested orbit view (angles + zoom), or null once applied. A request rather than a direct write,
// because re-framing would overwrite it; PlayerCamera applies it after framing.
export const orbitCameraViewRequestObservable =
    new Observable<{azimuth: number, polar: number, zoomAmount: number} | null>(null);

// A requested range for the orbit camera's distance from its target, or null once applied. Applied after
// framing, like orbitCameraViewRequestObservable.
export const orbitCameraDistanceRangeRequestObservable =
    new Observable<{min: number, max: number} | null>(null);

// Whether the orbit camera is to keep its angles when its target next changes, sliding alongside the new one
// rather than turning to look at it from where it stands (see SelectionStepUtil). False once applied.
export const orbitCameraAngleHoldRequestObservable = new Observable<boolean>(false);

// This observable notifies its listeners whenever ChatTextInput's input text changes, text still being composed included.
export const chatTextInputObservable = new Observable<string>("");

// Whether the user is typing a line in the chat, or about to speak one (see ChatTypingUtil).
export const chatTypingObservable = new Observable<boolean>(false);

// Whether the chat's microphone listens, or is left out (see ChatVoiceUtil).
export const chatVoiceObservable = new Observable<ChatVoiceState>("unavailable");

// Whether the chat's field is without the keyboard where it is to keep it, and so offers the button that gives it back
// (see ChatFocusUtil): never for the moment a click elsewhere takes it.
export const chatFocusLostObservable = new Observable<boolean>(false);

// Whether a page of the website is shown over the game (see WebPageForm).
export const webPageOpenObservable = new Observable<boolean>(false);

// Fires with an image map's name each time an admin changes its order or its categories (see
// AdminAssetSettingsEditor), for a chooser open at the time to show them.
export const imageMapSettingsChangedObservable = new Observable<string>("");

// User State Observables

// All the user holds, as the server last told (see ClientInventoryManager).
export const inventoryObservable = new Observable<Inventory>({});

// How many of the dollars the user holds the count on the screen doesn't show yet: those of bills still flying to it, and
// of a login's reward not yet shown (see ClientInventoryManager).
export const dollarsInFlightObservable = new Observable<number>(0);

// Fires with an item's type each time more of it reaches the count on the screen. Never peek() it: it holds the last event.
export const inventoryGainObservable = new Observable<string>("");

// Fires with how many dollars the user has just spent. Never peek() it: it holds the last event.
export const dollarsSpentObservable = new Observable<number>(0);

// The id of the element a purchase awaiting the server's answer was asked for from, or null (see PurchaseWaitUtil).
export const pendingPurchaseElementObservable = new Observable<string | null>(null);

// How far along showing a login's reward is: told of it, on the screen, or neither (see LoginRewardUtil).
export const loginRewardStageObservable = new Observable<"none" | "waiting" | "shown">("none");

// Whether the debug panel is open (see DebugPanelUtil).
export const debugPanelOpenObservable = new Observable<boolean>(false);

// Current texture pack URL. "" = none applied yet, so the first real URL registers as a change.
export const texturePackURLObservable = new Observable<string>("");

// Current single-player mode and step. Updated on env load, when the user's mode changes, and by
// SinglePlayerManager on step changes.
export const singlePlayerObservable = new Observable<{mode: string, step: string}>({mode: "", step: ""});

// A line the user said in a single-player room, for its helpers, which are played here, to hear (see
// SinglePlayerHelperUtil).
export const singlePlayerChatLineObservable = new Observable<string>("");