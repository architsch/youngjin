import * as THREE from "three";
import { COLLISION_LAYER_MAX, COLLISION_LAYER_MIN } from "../../../shared/system/sharedConstants";
import { FeatureFlag } from "../../../shared/system/types/featureFlag";
import VoxelQueryUtil from "../../../shared/voxel/util/voxelQueryUtil";
import App from "../../app";
import VoxelGameObject from "../../object/types/gameObject/voxelGameObject";
import { MODE_SWITCH_OUTLINE_THICKNESS_PX, ORBIT_LEARNED_TURN_DEG } from "../../system/clientConstants";
import { orbitCameraAnglesObservable, orbitCameraZoomObservable } from "../../system/clientObservables";
import { ClientEventType } from "../../system/types/clientEventType";
import SinglePlayerManager from "../singlePlayerManager";
import { EditLessonStep } from "../types/editLessonStep";
import SinglePlayerAction from "../types/singlePlayerAction";
import SinglePlayerStep from "../types/singlePlayerStep";

// How close to and how far from the face edit mode opened on the camera may be as the steps begin.
export const EDIT_LESSON_MIN_CAMERA_DIST = 2.5;
export const EDIT_LESSON_MAX_CAMERA_DIST = 6;

// Viewing a face head-on: a little above the horizon for an upright face, steeply down for one lying
// flat, which is a sliver seen from anywhere near its own level.
const UPRIGHT_QUAD_VIEW_POLAR_DEG = 70;
const FLAT_QUAD_VIEW_POLAR_DEG = 45;

// How far above a face's own middle the arrow marking it points, so its tip is clear of the surface.
const QUAD_ARROW_LIFT = 0.25;

// How far along the texture strip the retexturing step points, in cells: far enough that the texture it
// suggests is plainly not the one the block already wears.
const SUGGESTED_TEXTURE_OFFSET = 6;

// Step variables (see "set_variable"). The edit-mode view is recorded (not imposed) so the
// camera-turning step measures from where the user already is.
const EDIT_VIEW_AZIMUTH_DEG_VARIABLE = "editViewAzimuthDeg";
const EDIT_VIEW_POLAR_DEG_VARIABLE = "editViewPolarDeg";
// The face the user is asked to pick out, which the building steps build against and return to.
const TARGET_QUAD_VARIABLE = "targetQuadIndex";
// The matching face of the block built against it, which the texture steps act on.
const BLOCK_QUAD_VARIABLE = "blockQuadIndex";
// The texture that block was born with, which the user is asked to put back.
const ORIGINAL_TEXTURE_VARIABLE = "originalTextureIndex";

const quadArrowTargetTemp = new THREE.Vector3();

// The steps that teach editing (see EditLessonStep), which begin in edit mode with a face selected, the mode and every
// edit locked, and end as the user leaves the mode. The tutorial plays them among its own, and a multiplayer room
// plays them alone (see EditLessonUtil).
const EditLessonStepUtil =
{
    // Theirs to say, whoever plays the steps: the face to pick out, asked for as the step that marks it begins, the
    // step that follows the last of these, and what that last one does besides as it ends.
    makeSteps: (pickTargetQuad: () => number, stepAfter: string,
        actionsOnLastEnd: SinglePlayerAction[]): Record<EditLessonStep, SinglePlayerStep> => ({
        "change_camera_angle": {
            // Wait for the orbit to settle before recording its view.
            startDelay: 500,
            actionsOnStart: [
                {type: "ui_headline", text: () => "Watch it from different angles!"},
                // Record the current view rather than imposing one.
                {type: "set_variable", name: EDIT_VIEW_AZIMUTH_DEG_VARIABLE,
                    computeValue: () => THREE.MathUtils.radToDeg(
                        orbitCameraAnglesObservable.peek().azimuth)},
                {type: "set_variable", name: EDIT_VIEW_POLAR_DEG_VARIABLE,
                    computeValue: () => THREE.MathUtils.radToDeg(
                        orbitCameraAnglesObservable.peek().polar)},
                {type: "ui_diagram", diagram: "drag_sideways", text: () => "Drag to look around",
                    placement: "side"},
            ],
            transitionRules: [{
                requirements: [{type: "orbit_camera_angle_differs", negate: false,
                    azimuthDeg: () => SinglePlayerManager.getVariable(EDIT_VIEW_AZIMUTH_DEG_VARIABLE),
                    polarDeg: () => SinglePlayerManager.getVariable(EDIT_VIEW_POLAR_DEG_VARIABLE),
                    minDifferenceDeg: () => ORBIT_LEARNED_TURN_DEG}],
                nextStep: "select_block",
                nextStepDelay: 500,
            }],
            actionsOnEnd: [
                {type: "clear_all_ui_and_gizmo"},
            ],
        },
        "select_block": {
            startDelay: 500,
            actionsOnStart: [
                {type: "set_variable", name: TARGET_QUAD_VARIABLE, computeValue: pickTargetQuad},
                {type: "ui_headline", text: () => "Click the highlighted block to select it."},
                // Turned back onto the face, since the step before this one let the user swing the
                // camera anywhere, including behind the wall the face is on.
                {type: "orbit_camera_pose",
                    zoomAmount: () => orbitCameraZoomObservable.peek(),
                    azimuthDeg: () => getViewAnglesFacingQuad(
                        SinglePlayerManager.getVariable(TARGET_QUAD_VARIABLE)).azimuthDeg,
                    polarDeg: () => getViewAnglesFacingQuad(
                        SinglePlayerManager.getVariable(TARGET_QUAD_VARIABLE)).polarDeg},
                {type: "gizmo_voxel_quad_outline_rect",
                    quadIndex: () => SinglePlayerManager.getVariable(TARGET_QUAD_VARIABLE)},
                {type: "gizmo_downward_arrow",
                    targetX: () => getQuadArrowTarget(
                        SinglePlayerManager.getVariable(TARGET_QUAD_VARIABLE)).x,
                    targetY: () => getQuadArrowTarget(
                        SinglePlayerManager.getVariable(TARGET_QUAD_VARIABLE)).y,
                    targetZ: () => getQuadArrowTarget(
                        SinglePlayerManager.getVariable(TARGET_QUAD_VARIABLE)).z},
                // Selecting is the user's to do for this one step, and only onto the marked face: the
                // steps after it all act on that face, and a stray pick would strand them.
                {type: "restrict_voxel_quad_selection",
                    quadIndex: () => SinglePlayerManager.getVariable(TARGET_QUAD_VARIABLE)},
                {type: "feature_flag", flag: FeatureFlag.DisableVoxelQuadSelectionChange, enable: false},
            ],
            transitionRules: [{
                requirements: [{type: "voxel_quad_selected", negate: false,
                    quadIndex: () => SinglePlayerManager.getVariable(TARGET_QUAD_VARIABLE)}],
                nextStep: "change_texture",
                nextStepDelay: 0,
            }],
            actionsOnEnd: [
                {type: "clear_all_ui_and_gizmo"},
                {type: "feature_flag", flag: FeatureFlag.DisableVoxelQuadSelectionChange, enable: true},
                {type: "clear_voxel_quad_selection_restriction"},
            ],
        },
        "change_texture": {
            startDelay: 500,
            actionsOnStart: [
                {type: "set_variable", name: BLOCK_QUAD_VARIABLE, computeValue: () =>
                    getSameQuadOnBlockBuiltAgainst(
                        SinglePlayerManager.getVariable(TARGET_QUAD_VARIABLE))},
                // Noted before the user paints over it, since a later step asks for it back.
                {type: "set_variable", name: ORIGINAL_TEXTURE_VARIABLE, computeValue: () =>
                    getQuadTextureIndex(SinglePlayerManager.getVariable(TARGET_QUAD_VARIABLE))},
                {type: "ui_headline", text: () => "Change the texture."},
                // One texture is suggested rather than the whole strip, but any change moves on.
                {type: "ui_arrow", arrowBias: "center", targetElementId: () => textureOptionElementId(
                    getSuggestedTextureIndex(
                        SinglePlayerManager.getVariable(ORIGINAL_TEXTURE_VARIABLE)))},
                {type: "ui_outline_rect", targetElementId: () => textureOptionElementId(
                    getSuggestedTextureIndex(
                        SinglePlayerManager.getVariable(ORIGINAL_TEXTURE_VARIABLE)))},
                {type: "feature_flag", flag: FeatureFlag.DisableManualVoxelQuadTextureChange, enable: false},
            ],
            transitionRules: [{
                requirements: [{type: "client_events_occurred_after_step_began", negate: false,
                    eventType: ClientEventType.ManuallyChangedVoxelQuadTexture, minNumEvents: () => 1}],
                nextStep: "add_block",
                nextStepDelay: 0,
            }],
            actionsOnEnd: [
                {type: "clear_all_ui_and_gizmo"},
            ],
        },
        // The selection stays locked again through the build/texture/remove steps; the steps move it
        // themselves (see "select_voxel_quad").
        "add_block": {
            startDelay: 500,
            actionsOnStart: [
                {type: "ui_headline", text: () => "Add a block."},
                {type: "ui_arrow", targetElementId: () => "addVoxelBlockButton", arrowBias: "center"},
                {type: "ui_outline_rect", targetElementId: () => "addVoxelBlockButton"},
                {type: "feature_flag", flag: FeatureFlag.DisableManualVoxelBlockAddition, enable: false},
            ],
            transitionRules: [{
                requirements: [{type: "client_events_occurred_after_step_began", negate: false,
                    eventType: ClientEventType.ManuallyAddedVoxelBlock, minNumEvents: () => 1}],
                nextStep: "remove_block",
                nextStepDelay: 0,
            }],
            actionsOnEnd: [
                {type: "clear_all_ui_and_gizmo"},
                {type: "feature_flag", flag: FeatureFlag.DisableManualVoxelBlockAddition, enable: true},
                {type: "select_voxel_quad",
                    quadIndex: () => SinglePlayerManager.getVariable(BLOCK_QUAD_VARIABLE)},
            ],
        },
        "remove_block": {
            startDelay: 500,
            actionsOnStart: [
                {type: "ui_headline", text: () => "Remove the block."},
                {type: "ui_arrow", targetElementId: () => "removeVoxelBlockButton", arrowBias: "center"},
                {type: "ui_outline_rect", targetElementId: () => "removeVoxelBlockButton"},
                {type: "feature_flag", flag: FeatureFlag.DisableManualVoxelBlockRemoval, enable: false},
            ],
            transitionRules: [{
                requirements: [{type: "client_events_occurred_after_step_began", negate: false,
                    eventType: ClientEventType.ManuallyRemovedVoxelBlock, minNumEvents: () => 1}],
                nextStep: "change_texture_back",
                nextStepDelay: 0,
            }],
            actionsOnEnd: [
                {type: "clear_all_ui_and_gizmo"},
                {type: "feature_flag", flag: FeatureFlag.DisableManualVoxelBlockRemoval, enable: true},
                // Back onto the face the block was built against, bare again now.
                {type: "select_voxel_quad",
                    quadIndex: () => SinglePlayerManager.getVariable(TARGET_QUAD_VARIABLE)},
            ],
        },
        "change_texture_back": {
            startDelay: 500,
            actionsOnStart: [
                {type: "ui_headline", text: () => "Change the texture back to the original."},
                {type: "ui_arrow", arrowBias: "center", targetElementId: () => textureOptionElementId(
                    SinglePlayerManager.getVariable(ORIGINAL_TEXTURE_VARIABLE))},
                {type: "ui_outline_rect", targetElementId: () => textureOptionElementId(
                    SinglePlayerManager.getVariable(ORIGINAL_TEXTURE_VARIABLE))},
            ],
            transitionRules: [{
                // This one texture only, unlike the step before it: the point is finding a named one.
                requirements: [{type: "voxel_quad_texture_equals", negate: false,
                    quadIndex: () => SinglePlayerManager.getVariable(TARGET_QUAD_VARIABLE),
                    textureIndex: () => SinglePlayerManager.getVariable(ORIGINAL_TEXTURE_VARIABLE)}],
                nextStep: "exit_edit_mode",
                nextStepDelay: 0,
            }],
            actionsOnEnd: [
                {type: "clear_all_ui_and_gizmo"},
                {type: "feature_flag", flag: FeatureFlag.DisableManualVoxelQuadTextureChange, enable: true},
            ],
        },
        "exit_edit_mode": {
            startDelay: 500,
            actionsOnStart: [
                {type: "ui_headline", text: () => "Switch back to Play mode."},
                // The switch sits in the top-right corner, with no room above it for an arrow.
                {type: "ui_arrow", targetElementId: () => "gameModeToggleSwitch", arrowBias: "center",
                    arrowSide: "below"},
                // Outline only the track, not its labels.
                {type: "ui_outline_capsule", targetElementId: () => "gameModeToggleSwitchTrack",
                    thicknessPx: () => MODE_SWITCH_OUTLINE_THICKNESS_PX},
                // Allow leaving edit mode for this step only (leaving drops the pinned selection anyway).
                {type: "feature_flag", flag: FeatureFlag.DisableGameModeTransition, enable: false},
            ],
            transitionRules: [{
                requirements: [{type: "edit_mode_active", negate: true}],
                nextStep: stepAfter,
                nextStepDelay: 0,
            }],
            actionsOnEnd: [
                {type: "clear_all_ui_and_gizmo"},
                ...actionsOnLastEnd,
            ],
        },
    }),

    // A drawn face beside the given one: the same face of a neighbouring block, looked for along the face
    // first and then a layer up and down. The face itself where there is none.
    pickQuadBeside: (quadIndex: number): number =>
    {
        const room = App.getCurrentRoom();
        if (!room || !VoxelQueryUtil.isValidVoxelQuadIndex(quadIndex))
            return quadIndex;

        const row = VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex);
        const col = VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex);
        const facingAxis = VoxelQueryUtil.getVoxelQuadFacingAxisFromQuadIndex(quadIndex);
        const orientation = VoxelQueryUtil.getVoxelQuadOrientationFromQuadIndex(quadIndex);
        const collisionLayer = VoxelQueryUtil.getVoxelQuadCollisionLayerFromQuadIndex(quadIndex);

        // A face lies in the two axes it doesn't face along; a face of the room's own floor belongs to no
        // layer, so it only moves across the grid.
        const candidates: {row: number, col: number, collisionLayer: number}[] = [];
        for (const step of [-1, 1])
        {
            if (facingAxis != "x")
                candidates.push({row, col: col + step, collisionLayer});
            if (facingAxis != "z")
                candidates.push({row: row + step, col, collisionLayer});
        }
        if (facingAxis != "y")
        {
            for (const step of [-1, 1])
            {
                const layer = collisionLayer + step;
                if (layer >= COLLISION_LAYER_MIN && layer <= COLLISION_LAYER_MAX)
                    candidates.push({row, col, collisionLayer: layer});
            }
        }

        for (const candidate of candidates)
        {
            const voxel = VoxelQueryUtil.getVoxel(room.voxelGrid.voxels, candidate.row, candidate.col);
            if (!voxel)
                continue;
            const candidateQuadIndex = VoxelQueryUtil.getVoxelQuadIndex(candidate.row, candidate.col,
                facingAxis, orientation, candidate.collisionLayer);
            if (candidateQuadIndex >= 0 && VoxelQueryUtil.isVoxelQuadVisible(room.voxelGrid.voxels, candidateQuadIndex))
                return candidateQuadIndex;
        }
        return quadIndex;
    },
}

// What the arrow marking a face points at: the middle of the face itself, raised a little.
function getQuadArrowTarget(quadIndex: number): THREE.Vector3
{
    const voxels = App.getCurrentRoom()?.voxelGrid.voxels;
    const row = VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex);
    const col = VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex);
    const x = VoxelQueryUtil.getWorldXAtVoxelColCenter(col), z = VoxelQueryUtil.getWorldZAtVoxelRowCenter(row);
    if (!voxels || !VoxelQueryUtil.getVoxel(voxels, row, col))
        return quadArrowTargetTemp.set(x, QUAD_ARROW_LIFT, z);

    const d = VoxelQueryUtil.getVoxelQuadTransformDimensions(voxels, quadIndex);
    return quadArrowTargetTemp.set(x + d.offsetX, d.offsetY + QUAD_ARROW_LIFT, z + d.offsetZ);
}

// A view looking at a face head-on (see OrbitCameraPose for the angles). A face lying flat has no
// heading of its own, so the camera keeps the one it has and only tilts.
function getViewAnglesFacingQuad(quadIndex: number): {azimuthDeg: number, polarDeg: number}
{
    const facingAxis = VoxelQueryUtil.getVoxelQuadFacingAxisFromQuadIndex(quadIndex);
    const orientation = VoxelQueryUtil.getVoxelQuadOrientationFromQuadIndex(quadIndex);
    const step = (orientation == "+") ? 1 : -1;

    if (facingAxis == "y")
    {
        return {
            azimuthDeg: THREE.MathUtils.radToDeg(orbitCameraAnglesObservable.peek().azimuth),
            polarDeg: (step > 0) ? FLAT_QUAD_VIEW_POLAR_DEG : (180 - FLAT_QUAD_VIEW_POLAR_DEG),
        };
    }
    return {
        azimuthDeg: THREE.MathUtils.radToDeg(Math.atan2(
            (facingAxis == "x") ? step : 0, (facingAxis == "z") ? step : 0)),
        polarDeg: UPRIGHT_QUAD_VIEW_POLAR_DEG,
    };
}

// The texture a face wears (see VoxelQuadTextureOptions).
function getQuadTextureIndex(quadIndex: number): number
{
    return App.getVoxelQuads()[quadIndex] & 0b01111111;
}

// A few cells further along the texture strip, wrapping at its end.
function getSuggestedTextureIndex(textureIndex: number): number
{
    const materialParams = VoxelGameObject.materialParams;
    if (!materialParams)
        return textureIndex;
    const numTextures =
        Math.floor(materialParams.textureWidth / materialParams.textureGridCellWidth) *
        Math.floor(materialParams.textureHeight / materialParams.textureGridCellHeight);
    return (textureIndex + SUGGESTED_TEXTURE_OFFSET) % numTextures;
}

// The texture strip's own cell for one texture (see VoxelQuadTextureOptions).
function textureOptionElementId(textureIndex: number): string
{
    return `voxelQuadTextureOption.${textureIndex}`;
}

// The same face on the block that adding one against the given face builds (see VoxelEditUtil).
function getSameQuadOnBlockBuiltAgainst(quadIndex: number): number
{
    if (!VoxelQueryUtil.isValidVoxelQuadIndex(quadIndex))
        return -1;

    const row = VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex);
    const col = VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex);
    const facingAxis = VoxelQueryUtil.getVoxelQuadFacingAxisFromQuadIndex(quadIndex);
    const orientation = VoxelQueryUtil.getVoxelQuadOrientationFromQuadIndex(quadIndex);
    const collisionLayer = VoxelQueryUtil.getVoxelQuadCollisionLayerFromQuadIndex(quadIndex);
    const step = (orientation == "+") ? 1 : -1;

    if (facingAxis != "y")
    {
        return VoxelQueryUtil.getVoxelQuadIndex(row + ((facingAxis == "z") ? step : 0),
            col + ((facingAxis == "x") ? step : 0), facingAxis, orientation, collisionLayer);
    }
    // The room's own floor belongs to no layer; a block built on it takes the lowest one.
    const builtLayer = (collisionLayer < COLLISION_LAYER_MIN || collisionLayer > COLLISION_LAYER_MAX)
        ? COLLISION_LAYER_MIN : collisionLayer + step;
    return VoxelQueryUtil.getVoxelQuadIndex(row, col, "y", orientation, builtLayer);
}

export default EditLessonStepUtil;
