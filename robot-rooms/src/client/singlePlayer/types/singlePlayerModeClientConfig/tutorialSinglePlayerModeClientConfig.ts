import * as THREE from "three";
import { ObjectMetadataKeyEnumMap } from "../../../../shared/object/types/objectMetadataKey";
import { TutorialStep } from "../../../../shared/singlePlayer/types/tutorialStep";
import { COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, NEAR_EPSILON, NUM_VOXEL_COLS,
    NUM_VOXEL_ROWS, VOXEL_CELL_SIZE } from "../../../../shared/system/sharedConstants";
import { FeatureFlag } from "../../../../shared/system/types/featureFlag";
import { FTUEElementCodeEnumMap } from "../../../../shared/user/types/ftueElementCode";
import VoxelQueryUtil from "../../../../shared/voxel/util/voxelQueryUtil";
import App from "../../../app";
import GraphicsManager from "../../../graphics/graphicsManager";
import ClientObjectManager from "../../../object/clientObjectManager";
import { MODE_SWITCH_OUTLINE_THICKNESS_PX } from "../../../system/clientConstants";
import { voxelQuadSelectionObservable } from "../../../system/clientObservables";
import { MOVE_CAPTION } from "../../../ui/util/ftueUtil";
import SinglePlayerManager from "../../singlePlayerManager";
import EditLessonStepUtil, { EDIT_LESSON_MAX_CAMERA_DIST,
    EDIT_LESSON_MIN_CAMERA_DIST } from "../../util/editLessonStepUtil";
import SinglePlayerRoomQueryUtil from "../../util/singlePlayerRoomQueryUtil";
import SinglePlayerAction from "../singlePlayerAction";
import SinglePlayerStep from "../singlePlayerStep";
import SinglePlayerModeClientConfig from "./singlePlayerModeClientConfig";

let cachedSteps: {[stepName: string]: SinglePlayerStep} | undefined;

// What the tutorial room's maker called the things the steps act on (see SinglePlayerRoomQueryUtil): the
// receptionist and the door out by their tags, and the two walls that come down by their volumes' names.
const NPC_TAG = "npc";
const EXIT_DOOR_TAG = "exit";
const FIRST_WALL_VOLUME_NAME = "wall1";
const SECOND_WALL_VOLUME_NAME = "wall2";

// How far below the camera edit mode's opening face is looked for: about a block's height, landing in the
// middle of a block layer for a standing user rather than on the boundary between two.
export const WALL_QUAD_DEPTH_BELOW_CAMERA = 0.75;

// Step variable (see "set_variable"): the face edit mode opened on, beside which the face the user is asked to pick
// out is chosen.
const WALL_QUAD_VARIABLE = "wallQuadIndex";

const cameraPosTemp = new THREE.Vector3();
const cameraDirTemp = new THREE.Vector3();

// Tutorial steps and teardown. The room is the file the shared TutorialSinglePlayerModeConfig names. Its editing steps
// are the ones a multiplayer room teaches editing by (see EditLessonStepUtil).
const TutorialSinglePlayerModeClientConfig: SinglePlayerModeClientConfig =
{
    loadSteps: () =>
    {
        if (cachedSteps)
            return cachedSteps;

        const steps: Record<TutorialStep, SinglePlayerStep> = {
            "initial": { // Drag to move
                startDelay: 0,
                actionsOnStart: [
                    {type: "ui_diagram", diagram: "drag_up", text: () => MOVE_CAPTION},
                    // Kept out of view and out of the way of clicks meant for the room around it.
                    {type: "set_my_player_hidden", hidden: true},
                    {type: "feature_flag", flag: FeatureFlag.HideChatInput, enable: true},
                    {type: "feature_flag", flag: FeatureFlag.DisableChatSend, enable: true},
                    {type: "feature_flag", flag: FeatureFlag.DisableVoxelQuadSelectionChange, enable: true},
                    {type: "feature_flag", flag: FeatureFlag.DisableObjectSelectionChange, enable: true},
                    {type: "feature_flag", flag: FeatureFlag.DisableManualVoxelBlockAddition, enable: true},
                    {type: "feature_flag", flag: FeatureFlag.DisableManualVoxelBlockRemoval, enable: true},
                    {type: "feature_flag", flag: FeatureFlag.DisableManualVoxelQuadTextureChange, enable: true},
                    {type: "feature_flag", flag: FeatureFlag.DisableManualObjectAddition, enable: true},
                    // The whole way through: an edit undone would leave the steps after it nothing to act on.
                    {type: "feature_flag", flag: FeatureFlag.DisableUndoRedo, enable: true},
                    {type: "feature_flag", flag: FeatureFlag.DisableGameModeTransition, enable: true},
                ],
                transitionRules: [{
                    requirements: [{type: "player_is_nearby", negate: true,
                        targetX: () => SinglePlayerRoomQueryUtil.getPlayerStartPos().x,
                        targetZ: () => SinglePlayerRoomQueryUtil.getPlayerStartPos().z,
                        detectionDist: () => 0.5}],
                    nextStep: "start_edit",
                    nextStepDelay: 500,
                }],
                actionsOnEnd: [
                    {type: "clear_all_ui_and_gizmo"},
                ],
            },
            "start_edit": {
                startDelay: 0,
                actionsOnStart: [
                    {type: "ui_headline", text: () => "Switch to Edit mode."},
                    // The switch sits in the top-right corner, with no room above it for an arrow.
                    {type: "ui_arrow", targetElementId: () => "gameModeToggleSwitch", arrowBias: "center",
                        arrowSide: "below"},
                    // Outline only the track, not its labels.
                    {type: "ui_outline_capsule", targetElementId: () => "gameModeToggleSwitchTrack",
                        thicknessPx: () => MODE_SWITCH_OUTLINE_THICKNESS_PX},
                    {type: "feature_flag", flag: FeatureFlag.DisableGameModeTransition, enable: false},
                    // The next steps build against a wall, so the mode opens on the one ahead rather than
                    // on whatever is in view. Falls back to the floor the user started on.
                    {type: "edit_mode_opening_voxel_quad", quadIndex: () => pickWallQuadAhead(
                        VoxelQueryUtil.getFloorVoxelQuadIndex(
                            VoxelQueryUtil.getVoxelRowFromWorldZ(SinglePlayerRoomQueryUtil.getPlayerStartPos().z),
                            VoxelQueryUtil.getVoxelColFromWorldX(SinglePlayerRoomQueryUtil.getPlayerStartPos().x)))},
                ],
                transitionRules: [{
                    requirements: [{type: "edit_mode_active", negate: false}],
                    nextStep: "change_camera_angle",
                    nextStepDelay: 0,
                }],
                actionsOnEnd: [
                    {type: "clear_all_ui_and_gizmo"},
                    {type: "clear_edit_mode_opening_voxel_quad"},
                    // Locked in edit mode until the step that teaches leaving it.
                    {type: "feature_flag", flag: FeatureFlag.DisableGameModeTransition, enable: true},
                    {type: "set_variable", name: WALL_QUAD_VARIABLE,
                        computeValue: () => voxelQuadSelectionObservable.peek()?.quadIndex ?? -1},
                    // The user may have switched while hugging the wall or from across the room.
                    {type: "orbit_camera_distance_range", minDistance: () => EDIT_LESSON_MIN_CAMERA_DIST,
                        maxDistance: () => EDIT_LESSON_MAX_CAMERA_DIST},
                ],
            },
            // From "change_camera_angle" to "exit_edit_mode", on a face beside the one the mode opened on.
            ...EditLessonStepUtil.makeSteps(
                () => EditLessonStepUtil.pickQuadBeside(SinglePlayerManager.getVariable(WALL_QUAD_VARIABLE)),
                "go_to_npc", [
                    // Lock play mode for the rest of the tutorial.
                    {type: "feature_flag", flag: FeatureFlag.DisableGameModeTransition, enable: true},
                    {type: "feature_flag", flag: FeatureFlag.DisableVoxelQuadSelectionChange, enable: true},
                ]),
            "go_to_npc": {
                startDelay: 500,
                actionsOnStart: [
                    {type: "ui_headline", text: () => "Follow the arrow."},
                    {type: "gizmo_navigation_arrow",
                        targetX: () => SinglePlayerRoomQueryUtil.getTaggedObjectPos(NPC_TAG).x,
                        targetZ: () => SinglePlayerRoomQueryUtil.getTaggedObjectPos(NPC_TAG).z},
                    // The wall between the user and the receptionist comes down.
                    {type: "remove_voxel_blocks",
                        volume: () => SinglePlayerRoomQueryUtil.getVolume(FIRST_WALL_VOLUME_NAME)},
                ],
                transitionRules: [{
                    requirements: [{type: "player_is_nearby", negate: false,
                        targetX: () => SinglePlayerRoomQueryUtil.getTaggedObjectPos(NPC_TAG).x,
                        targetZ: () => SinglePlayerRoomQueryUtil.getTaggedObjectPos(NPC_TAG).z,
                        detectionDist: () => 5}],
                    nextStep: "type_chat_message",
                    nextStepDelay: 0,
                }],
                actionsOnEnd: [
                    {type: "clear_all_ui_and_gizmo"},
                ],
            },
            "type_chat_message": {
                startDelay: 0,
                actionsOnStart: [
                    {type: "ui_headline", text: () => "This is your receptionist.<br>Type your message to say \"Hello\"."},
                    {type: "ui_arrow", targetElementId: () => "chatField", arrowBias: "center"},
                    {type: "ui_outline_rect", targetElementId: () => "chatField"},
                    {type: "feature_flag", flag: FeatureFlag.HideChatInput, enable: false},
                    {type: "feature_flag", flag: FeatureFlag.UseFallbackChatMessage, enable: true},
                ],
                transitionRules: [{
                    requirements: [{type: "chat_input_passes_condition",
                        chatInputCondition: (str: string) => str.trim().length > 0}],
                    nextStep: "send_chat_message",
                    nextStepDelay: 500,
                }],
                actionsOnEnd: [
                    {type: "clear_all_ui_and_gizmo"},
                ],
            },
            "send_chat_message": {
                startDelay: 0,
                actionsOnStart: [
                    {type: "ui_headline", text: () => "Click 'Send' to send your message."},
                    {type: "ui_arrow", targetElementId: () => "chatSendButton", arrowBias: "center"},
                    {type: "ui_outline_rect", targetElementId: () => "chatSendButton"},
                    {type: "feature_flag", flag: FeatureFlag.DisableChatSend, enable: false},
                ],
                transitionRules: [{
                    requirements: [{type: "object_metadata_passes_condition",
                        objectId: () => "my_player",
                        metadataKey: ObjectMetadataKeyEnumMap.SentMessage,
                        metadataValueCondition: (str: string) => str.trim().length > 0}],
                    nextStep: "watch_npc_reply",
                    nextStepDelay: 1000,
                }],
                actionsOnEnd: [
                    {type: "clear_all_ui_and_gizmo"},
                ],
            },
            "watch_npc_reply": {
                startDelay: 0,
                actionsOnStart: [
                    {type: "ui_headline", text: () => "Look! The receptionist greeted you back."},
                    // (For the user, and an answer to their line, which are told before it; see ObjectMetadataKey.SpokenTo,
                    // AnswerTo.)
                    {type: "set_object_metadata",
                            objectId: () => SinglePlayerRoomQueryUtil.getTaggedObjectId(NPC_TAG),
                            metadataKey: ObjectMetadataKeyEnumMap.SpokenTo,
                            metadataValue: () => ClientObjectManager.getMyPlayer()?.params.objectId ?? ""},
                    {type: "set_object_metadata",
                            objectId: () => SinglePlayerRoomQueryUtil.getTaggedObjectId(NPC_TAG),
                            metadataKey: ObjectMetadataKeyEnumMap.AnswerTo,
                            metadataValue: () => ClientObjectManager.getMyPlayer()?.params.objectId ?? ""},
                    {type: "set_object_metadata",
                            objectId: () => SinglePlayerRoomQueryUtil.getTaggedObjectId(NPC_TAG),
                            metadataKey: ObjectMetadataKeyEnumMap.SentMessage,
                            metadataValue: () => "Hello!"},
                    {type: "object_bounce",
                            objectId: () => SinglePlayerRoomQueryUtil.getTaggedObjectId(NPC_TAG),
                            durationSeconds: () => 1.25,
                            positionOffset: () => ({x: 0, y: 0.3, z: 0}), oscillations: () => 3}, // The NPC bobs up and down to "nod" as it greets back.
                ],
                transitionRules: [{
                    requirements: [{type: "always_true"}],
                    nextStep: "exit_through_door",
                    nextStepDelay: 3500,
                }],
                actionsOnEnd: [
                    {type: "clear_all_ui_and_gizmo"},
                ],
            },
            "exit_through_door": {
                startDelay: 0,
                actionsOnStart: [
                    {type: "ui_headline", text: () => "Exit through the door."},
                    // Every lesson before this one taught a basic, so no helper need tell them again.
                    {type: "add_ftue_element", ftueElementCode: FTUEElementCodeEnumMap.Basics},
                    // Aimed past the door, pointing the way out.
                    {type: "gizmo_navigation_arrow",
                        targetX: () => SinglePlayerRoomQueryUtil.getTaggedObjectPos(EXIT_DOOR_TAG).x,
                        targetZ: () => SinglePlayerRoomQueryUtil.getTaggedObjectPos(EXIT_DOOR_TAG).z - 5},
                    // The wall between the receptionist and the door comes down.
                    {type: "remove_voxel_blocks",
                        volume: () => SinglePlayerRoomQueryUtil.getVolume(SECOND_WALL_VOLUME_NAME)},
                ],
                transitionRules: [{
                    requirements: [{type: "room_exited"}],
                    nextStep: "",
                    nextStepDelay: 0,
                }],
                actionsOnEnd: [
                    {type: "clear_all_ui_and_gizmo"},
                    // Flag teardown lives in onModeEnd, so it also runs on skip.
                ],
            },
        };
        cachedSteps = steps;
        return steps;
    },
    onModeEnd: () =>
    {
        // Show the user's character again, give back edit mode's usual opening and the run of the room's
    // faces, and disable all feature flags.
        const actions: SinglePlayerAction[] = [
            {type: "set_my_player_hidden", hidden: false},
            {type: "clear_edit_mode_opening_voxel_quad"},
            {type: "clear_voxel_quad_selection_restriction"},
        ];
        for (const flag of Object.values(FeatureFlag))
        {
            if (typeof flag === "number")
                actions.push({type: "feature_flag", flag, enable: false});
        }
        return actions;
    },
};

// Picked as edit mode opens, since the user walks until then. Walks the grid from the camera along its
// horizontal facing, a little below it, and takes the face of the first block met; falls back if none is.
function pickWallQuadAhead(fallbackQuadIndex: number): number
{
    const room = App.getCurrentRoom();
    if (!room)
        return fallbackQuadIndex;

    const camera = GraphicsManager.getCamera();
    camera.getWorldPosition(cameraPosTemp);
    camera.getWorldDirection(cameraDirTemp);
    const collisionLayer = VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(
        cameraPosTemp.y - WALL_QUAD_DEPTH_BELOW_CAMERA);
    const horizontalLength = Math.hypot(cameraDirTemp.x, cameraDirTemp.z);
    if (collisionLayer < COLLISION_LAYER_MIN || collisionLayer > COLLISION_LAYER_MAX ||
        horizontalLength < NEAR_EPSILON)
    {
        return fallbackQuadIndex;
    }
    const dirX = cameraDirTemp.x / horizontalLength;
    const dirZ = cameraDirTemp.z / horizontalLength;

    let col = VoxelQueryUtil.getVoxelColFromWorldX(cameraPosTemp.x);
    let row = VoxelQueryUtil.getVoxelRowFromWorldZ(cameraPosTemp.z);

    // Walk length between successive column (row) boundaries, and to the next one.
    const colStride = VOXEL_CELL_SIZE / Math.abs(dirX);
    const rowStride = VOXEL_CELL_SIZE / Math.abs(dirZ);
    let colBoundary = (dirX != 0)
        ? Math.abs((col + ((dirX > 0) ? 1 : 0)) * VOXEL_CELL_SIZE - cameraPosTemp.x) / Math.abs(dirX) : Infinity;
    let rowBoundary = (dirZ != 0)
        ? Math.abs((row + ((dirZ > 0) ? 1 : 0)) * VOXEL_CELL_SIZE - cameraPosTemp.z) / Math.abs(dirZ) : Infinity;

    for (let step = 0; step < NUM_VOXEL_ROWS + NUM_VOXEL_COLS; ++step)
    {
        const crossesCol = colBoundary <= rowBoundary;
        if (crossesCol)
        {
            col += (dirX > 0) ? 1 : -1;
            colBoundary += colStride;
        }
        else
        {
            row += (dirZ > 0) ? 1 : -1;
            rowBoundary += rowStride;
        }

        const voxel = VoxelQueryUtil.getVoxel(room.voxelGrid.voxels, row, col);
        if (!voxel)
            break; // Left the room without meeting a block.
        if (!VoxelQueryUtil.isVoxelBlockPresent(voxel, collisionLayer))
            continue;

        // The face turned back toward the camera.
        const quadIndex = crossesCol
            ? VoxelQueryUtil.getVoxelQuadIndex(row, col, "x", (dirX > 0) ? "-" : "+", collisionLayer)
            : VoxelQueryUtil.getVoxelQuadIndex(row, col, "z", (dirZ > 0) ? "-" : "+", collisionLayer);
        return VoxelQueryUtil.isVoxelQuadVisible(room.voxelGrid.voxels, quadIndex) ? quadIndex : fallbackQuadIndex;
    }
    return fallbackQuadIndex;
}

export default TutorialSinglePlayerModeClientConfig;
