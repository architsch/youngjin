import * as THREE from "three";
import Vec3 from "../../shared/math/types/vec3";
import { COLLISION_LAYER_HEIGHT, MINUTE_IN_MS, NUM_COLLISION_LAYERS, NUM_VOXEL_COLS, NUM_VOXEL_ROWS }
    from "../../shared/system/sharedConstants";

// The camera's field of view, top to bottom, in degrees.
export const CAMERA_FOV_DEGREES = 60;

// How far past the side of the view someone's middle may be, in degrees, for them to count as in it still, one side of
// their body showing (see viewDegreesObservable).
export const VIEW_EDGE_DEGREES = 5;

// The most frames a second a room is played and drawn at, on a screen that shows more (see FrameRateCapUtil).
export const MAX_FRAMES_PER_SECOND = 60;

// Pointer interaction

// Max pointer travel (CSS px) for a click rather than a drag. Touch gets a larger allowance, since
// finger contact points wander.
export const MOUSE_DRAG_THRESHOLD_PX = 4;
export const TOUCH_DRAG_THRESHOLD_PX = 40;

// Edit mode

// How far edit mode looks for something to open on, and how far toward the ground it tilts its look
// when nothing is within reach straight ahead (see GameModeUtil).
export const EDIT_MODE_OPENING_REACH = 8;
export const EDIT_MODE_OPENING_TILT = THREE.MathUtils.degToRad(15);

// How fast the orbit camera's cone of sight widens: the radius it gains per unit of distance from the orbit's pivot,
// where its tip is, toward the camera, where it is widest. What reaches into the cone is hidden (see
// OrbitOcclusionHider), so a larger value clears more of the room from around the line of sight.
export const ORBIT_SIGHT_CONE_RADIUS_PER_DISTANCE = 0.3;

// The same for the cut made around the line of sight through the solid blocks of a room that shows only what is near the
// selection (its Open Areas setting): a larger value cuts more of them away toward the camera, and hides no more of the
// room's own faces. However narrow, the cut leaves everything open within the room's clear range in view.
export const ORBIT_SOLID_CUT_RADIUS_PER_DISTANCE = 0.3;

// True keeps a newly added object selected once its look is complete. False hands the selection to a face near it,
// for the next to be added from (see ObjectPlacementUtil).
export const DISABLE_AUTO_SELECTION_ON_OBJECT_INSTALLATION = true;

// Where the selection tools show an object's sub-panel (see EditOptionsProps). True shows it beneath the tool row,
// whose buttons toggle between panels that have no close button (tools with one panel have no such button): an object's
// tools always show one, and a new object's carry on from the chooser it was picked in. False raises it in the tool
// row's place until it is closed. A face's chooser takes the row's place either way, with a close button (see
// VoxelQuadPlacementOptions), and a new canvas's tools open on its frame list either way.
export const SUB_PANELS_BENEATH_SELECTION_TOOLS = true;

// How a selected face offers what can be added to it (see VoxelQuadPlacementOptions). True groups the add buttons by
// kind, behind a menu button for each kind in the tool row, each raising its own in a column over it. False lays every
// add button out in the row itself. (The helpers tell people of the menus; see HELPER_GUIDE.)
export const ADD_BUTTONS_IN_SUBMENUS = true;

// The selection's outline, and what it and its handles turn while a drag of them is blocked (see
// selectionEditBlockedObservable).
export const SELECTION_COLOR = "#00ff00";
export const SELECTION_BLOCKED_COLOR = "#ff0000";

// How far from the camera a selection has the handles that resize it however small it shows. They keep their size on
// screen while the selection shrinks, so further off it keeps them only while they show far enough apart for a finger
// to take hold of one (see SelectionEditGizmoUtil).
export const SELECTION_HANDLE_MAX_DISTANCE = 12;

// What an automatic selection asks of a voxel quad (see VoxelQuadSelection): to lie no further than this from where
// it looks, with at least this share of its face clear of attached objects. With no such quad, it takes an object
// within the same distance instead. The distance stops just short of the far side of a wall a world unit thick,
// as measured from the middle of the voxel before it.
export const AUTO_SELECTION_MAX_DISTANCE = 1.25;
export const AUTO_SELECTION_MIN_COVERAGE_FREE_RATIO = 0.5;

// How far from the selected object a movement key looks for another to select (see SelectionStepUtil). Measured
// between the two objects' boxes, not their middles, so that large ones hung side by side count as near.
export const SELECTION_STEP_OBJECT_REACH = 3;

// UI

// How long a notification message stays on screen (in milliseconds).
export const NOTIFICATION_DURATION_MS = 3000;

// How long a popup's confirming button takes no click or key press once the popup comes up (in milliseconds; see
// useConfirmArming): a Yes, the Terminate that ends a rent, which can't be undone, and the Kick Out that sends a user out
// of the game.
export const CONFIRM_ARMING_DELAY_MS = 500;
export const TERMINATE_RENT_ARMING_DELAY_MS = 1000;
export const KICK_OUT_ARMING_DELAY_MS = 1000;

// Whether the image chooser offers its category tabs (see ImageMapThumbnailPanel). False hides them, and every
// image is shown as if All were picked.
export const IMAGE_CATEGORY_TABS_ENABLED = true;

// How long a finger holds a tile still before it is lifted, to be rearranged (in milliseconds; see useGridReorder).
// A quicker drag scrolls its grid instead, and a quicker release is a click.
export const REORDER_HOLD_MS = 300;

// The most lines the panel over the chat field shows the user's sent message in at full size, and how far its text
// shrinks to fit their height, as a share of that size, before what is left over is cut with an ellipsis (see
// ChatSentMessage).
export const SENT_MESSAGE_MAX_LINES = 2;
export const SENT_MESSAGE_MIN_TEXT_SCALE = 0.5;

// First-time guidance

// How far the user has to walk (in world units) or turn (in degrees) by hand, all told, before they are taken to know how
// to move, and how far to turn the orbit camera (in degrees) before they are taken to know that they can (see
// FTUEActionUtil, and the tutorial).
export const MOVE_LEARNED_WALK_DISTANCE = 1;
export const MOVE_LEARNED_TURN_DEG = 30;
export const ORBIT_LEARNED_TURN_DEG = 20;

// How thick the outline of the switch to edit mode is, which is too small for the line other controls get (in pixels; see
// ScreenOutlineCapsule).
export const MODE_SWITCH_OUTLINE_THICKNESS_PX = 2;

// Networking

// How long Socket.IO waits before trying to connect again after a drop: this long at first, growing with each failed
// try up to the most (in milliseconds; see SocketsClient.init).
export const SOCKET_RECONNECTION_DELAY_MS = 1000;
export const SOCKET_RECONNECTION_DELAY_MAX_MS = 5000;

// How often at most the page tells the server that its user gave it input (in milliseconds; see UserInputReportUtil).
export const USER_INPUT_REPORT_INTERVAL_MS = MINUTE_IN_MS;

// A frame rate the page tells the server of (see FrameRateReportUtil): under this many frames per second, through a whole
// window this long (in milliseconds), not counting this long after a room appears or the page comes back.
export const LOW_FRAME_RATE_FPS = 15;
export const LOW_FRAME_RATE_WINDOW_MS = 10 * 1000;
export const LOW_FRAME_RATE_GRACE_MS = 10 * 1000;

// Voxels

// How wide a patch of the floor plan one VoxelGameObject owns the voxels of, in world units. Each is a
// node of the scene, walked every frame, so the room has a few hundred of them, not one per voxel.
export const VOXEL_GAME_OBJECT_SIZE_XZ = 2;

// three.js

export const DIRECTION_VECTORS: {[key: string]: THREE.Vector3} = {
    "+x": new THREE.Vector3(1, 0, 0),
    "-x": new THREE.Vector3(-1, 0, 0),
    "+y": new THREE.Vector3(0, 1, 0),
    "-y": new THREE.Vector3(0, -1, 0),
    "+z": new THREE.Vector3(0, 0, 1),
    "-z": new THREE.Vector3(0, 0, -1),
};

// Room preview

// Where a room file's preview looks at its room from (see RoomPreviewUtil): toward the camera, which is over one of
// the room's corners. Only what is turned this way is drawn.
export const ROOM_PREVIEW_VIEW_DIR: Vec3 = {x: 1, y: 1, z: -1};

// Mirror

// The three.js layer of what a mirror shows of the room: its blocks, objects, particles, sky and lights. What is
// there for the camera alone (gizmos, outlines) is left off it (see MirrorReflectionUtil).
export const MIRRORED_LAYER = 1;

// Lighting

// Minimum light distance: treats lights as having size (a block and a half), since point falloff
// near the light would spike and clip.
export const LIGHT_SOURCE_MIN_DISTANCE = 0.75;

// What the light map covers (see LightBlockMap): the room's blocks, and one layer of air over its ceiling, where the
// light of a lamp on the roof is kept. MAX_Y is how high that is.
export const LIGHT_BLOCK_MAP_NUM_LAYERS = NUM_COLLISION_LAYERS + 1;
export const LIGHT_BLOCK_MAP_NUM_BLOCKS = NUM_VOXEL_ROWS * NUM_VOXEL_COLS * LIGHT_BLOCK_MAP_NUM_LAYERS;
export const LIGHT_BLOCK_MAP_MAX_Y = LIGHT_BLOCK_MAP_NUM_LAYERS * COLLISION_LAYER_HEIGHT;

// How far outside the light map, on any side of it, the lamps' light at its edge has faded out.
export const LIGHT_BLOCK_MAP_FADE_DISTANCE = 7;

// The head light reads lamp light a region at a time (see LightBlockMap): a square of blocks this wide in
// world units, one layer high. It needs the light no finer, and what it reads is worked out for every one.
export const LIGHT_REGION_SIZE_XZ = 1;

// Brightness mapped to the top of the light texture's range (the room's exposure). Set high so bright
// lamps have headroom; the sqrt encoding (see LightBlockMap) takes that precision from the bright end.
export const LIGHT_BLOCK_MAP_MAX_BRIGHTNESS = 16;

// Share of lamp light that reaches surfaces regardless of facing; stands in for missing bounce light.
export const LIGHT_BLOCK_MAP_AMBIENT_SHARE = 0.45;