import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import { EDIT_LESSON_SPOT_HOLD_MS } from "../../../shared/system/sharedConstants";
import { FeatureFlag } from "../../../shared/system/types/featureFlag";
import { FTUEElementCodeEnumMap } from "../../../shared/user/types/ftueElementCode";
import EditLessonSpotSignal from "../../../shared/voxel/types/editLessonSpotSignal";
import App from "../../app";
import SocketsClient from "../../networking/client/socketsClient";
import { editLessonObservable, editLessonSpotKeptObservable, editModeOpeningOverrideObservable, gameModeObservable,
    roomChangedObservable, singlePlayerObservable, updateObservable,
    voxelQuadSelectionObservable } from "../../system/clientObservables";
import ClientEvent from "../../system/types/clientEvent";
import { ClientEventType } from "../../system/types/clientEventType";
import ClientEventHistoryUtil from "../../system/util/clientEventHistoryUtil";
import FTUEUtil from "../../ui/util/ftueUtil";
import SinglePlayerActionMap from "../maps/singlePlayerActionMap";
import SinglePlayerConditionMap from "../maps/singlePlayerConditionMap";
import { EDIT_LESSON_STEPS, EditLessonStep } from "../types/editLessonStep";
import SinglePlayerAction from "../types/singlePlayerAction";
import SinglePlayerStep from "../types/singlePlayerStep";
import EditLessonFaceUtil from "./editLessonFaceUtil";
import EditLessonStepUtil, { EDIT_LESSON_MAX_CAMERA_DIST, EDIT_LESSON_MIN_CAMERA_DIST } from "./editLessonStepUtil";

const LISTENER_KEY = "editLessonUtil";

// What the tutorial has locked by the time it comes to these steps, each of which unlocks its own.
const LOCKS = [FeatureFlag.DisableVoxelQuadSelectionChange, FeatureFlag.DisableObjectSelectionChange,
    FeatureFlag.DisableManualVoxelBlockAddition, FeatureFlag.DisableManualVoxelBlockRemoval,
    FeatureFlag.DisableManualVoxelQuadTextureChange, FeatureFlag.DisableManualObjectAddition,
    FeatureFlag.DisableUndoRedo, FeatureFlag.DisableGameModeTransition];

let steps: Record<EditLessonStep, SinglePlayerStep> | undefined;
// The step under way, none between two of them; whether its start has been played; and what waits to be: its start, or
// the step after it.
let step: EditLessonStep | undefined;
let stepStarted = false;
let timeout: ReturnType<typeof setTimeout> | undefined;
// The faces proposed to the server, the one the lesson is given on, and whether the server has kept its spot.
let faces: number[] = [];
let face = -1;
let kept = false;
let deadline = 0;

// The editing lesson of a multiplayer room: the tutorial's own steps of editing (see EditLessonStepUtil), played to
// whoever opens edit mode by its switch without having been through them, there or in the tutorial. It is given on a
// face near where the mode would have opened (see EditLessonFaceUtil), whose spot the server keeps from everyone else
// meanwhile (see EditLessonSpotUtil). Only its last step records it as done (see FTUEElementCode.ExitEditMode): given up
// before that, by a room change, a page closed or too long a wait, it is given from its start the next time.
const EditLessonUtil =
{
    // Counts the lesson as done without its being gone through, for a script that drives the page (see
    // AutomationSetupUtil).
    skip: (): void =>
    {
        if (editLessonObservable.peek())
        {
            end(true);
            return;
        }
        FTUEUtil.tryAddFTUEElement(FTUEElementCodeEnumMap.ExitEditMode);
        sync();
    },
}

// Edit mode's opening for whoever is owed the lesson (see GameModeUtil.enterEditMode), which begins it. False where the
// room has no face to give it on: the mode opens as usual, and the lesson stays owed.
function open(): boolean
{
    faces = EditLessonFaceUtil.pickFaces();
    if (faces.length == 0 || !openBeside(faces[0]))
        return false;
    kept = false;
    deadline = Date.now() + EDIT_LESSON_SPOT_HOLD_MS;
    SocketsClient.emitEditLessonSpotSignal(new EditLessonSpotSignal(faces));
    run([
        ...LOCKS.map(flag => setFlag(flag, true)),
        // Kept out of view and out of the way of clicks meant for the room around it.
        {type: "set_my_player_hidden", hidden: true},
        {type: "orbit_camera_distance_range", minDistance: () => EDIT_LESSON_MIN_CAMERA_DIST,
            maxDistance: () => EDIT_LESSON_MAX_CAMERA_DIST},
    ]);
    editLessonObservable.set(true);
    sync();
    goTo(EDIT_LESSON_STEPS[0]);
    return true;
}

// Takes a face for the one the lesson is given on, by selecting the face beside it, which the steps begin from. Whether
// it could.
function openBeside(quadIndex: number): boolean
{
    const besideQuadIndex = EditLessonStepUtil.pickQuadBeside(quadIndex);
    run([{type: "select_voxel_quad", quadIndex: () => besideQuadIndex}]);
    if (voxelQuadSelectionObservable.peek()?.quadIndex != besideQuadIndex)
        return false;
    face = quadIndex;
    return true;
}

// Ends the step under way and begins the next, as SinglePlayerManager does a mode's steps. None ends the lesson, done.
function goTo(next: string): void
{
    clearTimeout(timeout);
    timeout = undefined;
    if (step != undefined)
        run(getSteps()[step].actionsOnEnd);
    step = undefined;
    stepStarted = false;
    if (next == "")
    {
        end(true);
        return;
    }

    step = next as EditLessonStep;
    const {startDelay, actionsOnStart} = getSteps()[step];
    const start = (): void =>
    {
        timeout = undefined;
        run(actionsOnStart);
        stepStarted = true;
    };
    if (startDelay > 0)
        timeout = setTimeout(start, startDelay);
    else
        start();
    ClientEventHistoryUtil.add(new ClientEvent(ClientEventType.SinglePlayerStepChanged));
}

// Ends the lesson: done, which is recorded, or given up, which leaves it owed. Nothing of a step given up is played
// out, since what it would act on may be gone.
function end(done: boolean): void
{
    if (!editLessonObservable.peek())
        return;
    clearTimeout(timeout);
    timeout = undefined;
    step = undefined;
    stepStarted = false;
    run([
        {type: "clear_all_ui_and_gizmo"},
        ...LOCKS.map(flag => setFlag(flag, false)),
        {type: "clear_voxel_quad_selection_restriction"},
        {type: "set_my_player_hidden", hidden: false},
    ]);
    // The server gives the spot up as it records the lesson done (see UserCommandUtil).
    if (done)
        FTUEUtil.tryAddFTUEElement(FTUEElementCodeEnumMap.ExitEditMode);
    else
        SocketsClient.emitEditLessonSpotSignal(new EditLessonSpotSignal([]));
    editLessonObservable.set(false);
    sync();
}

// Has edit mode open on the lesson wherever it is owed, and as usual wherever it isn't.
function sync(): void
{
    const room = App.getCurrentRoom();
    const owed = room != undefined && room.roomType != RoomTypeEnumMap.SinglePlayer
        && singlePlayerObservable.peek().mode == "" && !editLessonObservable.peek()
        && !FTUEUtil.hasFTUEElement(FTUEElementCodeEnumMap.ExitEditMode);
    const opening = editModeOpeningOverrideObservable.peek();
    if (owed && opening == null)
        editModeOpeningOverrideObservable.set(open);
    else if (!owed && opening === open)
        editModeOpeningOverrideObservable.set(null);
}

function getSteps(): Record<EditLessonStep, SinglePlayerStep>
{
    return steps ??= EditLessonStepUtil.makeSteps(() => face, "", []);
}

function setFlag(flag: FeatureFlag, enable: boolean): SinglePlayerAction
{
    return {type: "feature_flag", flag, enable};
}

function run(actions: SinglePlayerAction[]): void
{
    for (const action of actions)
        SinglePlayerActionMap[action.type](action as any);
}

roomChangedObservable.addListener(LISTENER_KEY, () => {
    end(false);
    sync();
});
// The tutorial's end gives edit mode its usual opening back (see TutorialSinglePlayerModeClientConfig).
singlePlayerObservable.addListener(LISTENER_KEY, sync);
// The lesson goes on another face than it began with, which its first step has yet to mark, and is given up where the
// server could keep none.
editLessonSpotKeptObservable.addListener(LISTENER_KEY, quadIndex => {
    if (!editLessonObservable.peek() || kept)
        return;
    if (!faces.includes(quadIndex) || (quadIndex != face && !openBeside(quadIndex)))
        end(false);
    else
        kept = true;
});
updateObservable.addListener(LISTENER_KEY, () => {
    if (!editLessonObservable.peek())
        return;
    // Given up once it has taken as long as its spot is kept, or with the mode closed before the step that closes it.
    if (Date.now() >= deadline
        || (gameModeObservable.peek() != "edit" && step != EDIT_LESSON_STEPS[EDIT_LESSON_STEPS.length - 1]))
    {
        end(false);
        return;
    }
    // The first step waits for the server's word: every step after it acts on the face, whose spot has to be kept by then.
    if (step == undefined || !stepStarted || timeout != undefined || !kept)
        return;
    const rule = getSteps()[step].transitionRules.find(rule =>
        rule.requirements.every(requirement => SinglePlayerConditionMap[requirement.type](requirement as any)));
    if (rule == undefined)
        return;
    if (rule.nextStepDelay > 0)
        timeout = setTimeout(() => goTo(rule.nextStep), rule.nextStepDelay);
    else
        goTo(rule.nextStep);
});

export default EditLessonUtil;
