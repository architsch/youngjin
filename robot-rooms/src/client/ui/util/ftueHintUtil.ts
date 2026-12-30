import Room from "../../../shared/room/types/room";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import Observable from "../../../shared/system/types/observable";
import { FeatureFlag } from "../../../shared/system/types/featureFlag";
import { FTUEElementCodeEnumMap } from "../../../shared/user/types/ftueElementCode";
import VoxelQueryUtil from "../../../shared/voxel/util/voxelQueryUtil";
import ClientObjectManager from "../../object/clientObjectManager";
import ChatListenerUtil from "../../object/util/chatListenerUtil";
import { MODE_SWITCH_OUTLINE_THICKNESS_PX } from "../../system/clientConstants";
import { cameraModeObservable, chatTextInputObservable, clientFeatureFlagsObservable, ftueHintObservable, gameModeObservable,
    loginRewardStageObservable, numOpenPopupsObservable, screenArrowTargetObservable, screenCoachMarksObservable,
    screenDiagramObservable, screenOutlineCapsuleTargetObservable, screenOutlineRectTargetObservable, singlePlayerObservable,
    updateObservable, voxelBlockEditObservable, voxelQuadSelectionObservable } from "../../system/clientObservables";
import { ongoingClientProcessExists } from "../../system/types/clientProcess";
import VoxelEditUtil from "../../voxel/util/voxelEditUtil";
import CoachMark from "../types/coachMark";
import FTUEHint from "../types/ftueHint";
import FTUEHintLook from "../types/ftueHintLook";
import ChatFocusUtil from "./chatFocusUtil";
import ClosablePanelUtil from "./closablePanelUtil";
import FTUEUtil from "./ftueUtil";

const LISTENER_KEY = "ftueHintUtil";
const {Move, Talk, SendByEnterKey, EnterEditMode, OwnIdentity, TurnEditCamera, AddBlock, RemoveBlock,
    ExitEditMode} = FTUEElementCodeEnumMap;

// All in seconds. How often the hints are looked over.
const CHECK_INTERVAL = 0.1;
// How long a line is left alone before it is taken for a finished one, and whoever was in front of the user counts as
// there still once they aren't.
export const TYPING_PAUSE = 1;
const RECIPIENT_LINGER = 1;
// How long after edit mode opens, or a block is added, the next thing to do with a block is shown.
export const EDIT_STEP_DELAY = 1;
// How long after the page's first multiplayer room appears the top bar's two controls are pointed at, and how long after
// edit mode opens the way out of it is.
export const EDIT_MODE_HINT_DELAY = 60;
export const IDENTITY_HINT_DELAY = 3 * 60;
export const EXIT_HINT_DELAY = 60;

// What shows in play mode: the first of these whose moment it is.
export const PLAY_HINTS: FTUEHint[] = [
    {
        // Without the chat's field, which would take the letters of whoever tries to walk by them.
        ftueElementCode: Move, maxSeconds: 30,
        getLook: () => ({hidesChat: true, diagram: {diagram: "drag_up", placement: "center",
            text: FTUEUtil.getMoveCaption()}}),
    },
    {
        ftueElementCode: Talk, maxSeconds: 40,
        getLook: () => (recipient == undefined || isLineFinished()) ? undefined : {
            outlinedElementId: "chatField",
            mark: {targetElementId: "chatField", atLeftEnd: true,
                text: (recipient.name.length > 0) ? `Talk to ${recipient.name}` : "Say hello"},
        },
    },
    {
        ftueElementCode: Talk, maxSeconds: 20,
        getLook: () => {
            if (recipient == undefined || !isLineFinished())
                return undefined;
            if (!ChatFocusUtil.keepsFocus())
                return {outlinedElementId: "chatSendButton",
                    mark: {targetElementId: "chatSendButton", text: "Click to Send", bouncing: true}};
            return FTUEUtil.hasFTUEElement(SendByEnterKey) ? undefined
                : {mark: {targetElementId: "chatField", atLeftEnd: true, bouncing: true, pink: true,
                    text: "Press the **Enter** key to send"}};
        },
    },
    {
        // Not on a touch screen, whose own keyboard shows the key that sends.
        ftueElementCode: SendByEnterKey, maxSeconds: 5, once: true,
        getLook: () => (!sentByButton || !ChatFocusUtil.keepsFocus() || !hasText()) ? undefined
            : {mark: {targetElementId: "chatField", text: "You can press the **Enter** key to send"}},
    },
    {
        ftueElementCode: EnterEditMode, maxSeconds: 2 * 60, givesWay: true,
        getLook: () => hasPassed("landed", EDIT_MODE_HINT_DELAY) ? markModeSwitch("Try Editing") : undefined,
    },
    {
        ftueElementCode: OwnIdentity, maxSeconds: 2 * 60, givesWay: true,
        getLook: () => !hasPassed("landed", IDENTITY_HINT_DELAY) ? undefined : {
            outlinedElementId: "userIdentityButton",
            mark: {targetElementId: "userIdentityButton", text: "Customize Yourself"},
        },
    },
];

// What shows in edit mode likewise, however it was opened, and with the user's own character selected as well.
export const EDIT_HINTS: FTUEHint[] = [
    {
        ftueElementCode: TurnEditCamera, maxSeconds: 10,
        getLook: () => (cameraModeObservable.peek().type != "orbit") ? undefined
            : {diagram: {diagram: "drag_sideways", placement: "side", text: "Drag to look around"}},
    },
    {
        ftueElementCode: AddBlock, maxSeconds: 20,
        getLook: () => {
            const selection = voxelQuadSelectionObservable.peek();
            return (selection != null && hasPassed("modeChanged", EDIT_STEP_DELAY)
                && VoxelEditUtil.canAddVoxelBlock(selection)) ? pointAt("addVoxelBlockButton") : undefined;
        },
    },
    {
        // Only for the block the user has just added: any other may be someone else's work.
        ftueElementCode: RemoveBlock, maxSeconds: 15,
        getLook: () => {
            const selection = voxelQuadSelectionObservable.peek();
            return (selection != null && hasPassed("blockAdded", EDIT_STEP_DELAY)
                && getBlock(selection.quadIndex) == addedBlock
                && VoxelEditUtil.canRemoveVoxelBlock(selection)) ? pointAt("removeVoxelBlockButton") : undefined;
        },
    },
    {
        ftueElementCode: ExitEditMode, maxSeconds: 10,
        getLook: () => hasPassed("modeChanged", EXIT_HINT_DELAY) ? markModeSwitch("Click to Stop Editing") : undefined,
    },
];

// Seconds of play since each of these last happened, for those that have.
const secondsSince: {landed?: number, modeChanged?: number, textChanged?: number, blockAdded?: number,
    recipientSeen?: number} = {};

let inMultiplayerRoom = false;
let recipient: {objectId: string, name: string} | undefined;
let sentByButton = false;
let addedBlock = -1;

let secondsSinceCheck = 0;
const shownSeconds = new Map<FTUEHint, number>();
let current: FTUEHint | undefined;
let currentMark: CoachMark | undefined;

// Shows a person new to multiplayer rooms how to do what they haven't done yet (see FTUEActionUtil): one thing at a time,
// each when its moment comes, and each only for so long, so that one ignored never keeps the next from coming. It goes by
// what they have done alone: whoever did it all in the tutorial sees none of it.
const FTUEHintUtil =
{
    // Called with each room before its loading screen goes, so that whatever waits for the hints knows of the first one.
    onRoomEntered: (room: Room): void =>
    {
        inMultiplayerRoom = room.roomType != RoomTypeEnumMap.SinglePlayer;
        recipient = undefined;
        if (inMultiplayerRoom)
        {
            secondsSince.landed ??= 0;
            check();
        }
        else // A single-player room's steps guide the user themselves, by the same diagram, outline and arrow.
            show(undefined, {});
    },
    // The user sent a line by the Send button.
    noteSentByButton: (): void =>
    {
        sentByButton = true;
    },
}

function check(): void
{
    if (!inMultiplayerRoom)
        return;
    updateRecipient();
    for (const hint of isInEditMode() ? EDIT_HINTS : PLAY_HINTS)
    {
        const look = isOpen(hint) ? hint.getLook() : undefined;
        if (look != undefined && isTargetOnScreen(look))
        {
            show(hint, look);
            return;
        }
    }
    show(undefined, {});
}

function isOpen(hint: FTUEHint): boolean
{
    if (FTUEUtil.hasFTUEElement(hint.ftueElementCode) && !(hint.once && hint === current))
        return false;
    if ((shownSeconds.get(hint) ?? 0) >= hint.maxSeconds)
        return false;
    if (numOpenPopupsObservable.peek() > 0 || ClosablePanelUtil.hasPanelOverTools())
        return false;
    // A reward waits for the user to have moved, and whatever comes after that waits for the reward (see LoginRewardUtil).
    if (hint.ftueElementCode != Move && loginRewardStageObservable.peek() != "none")
        return false;
    // Other marks may be waiting for the last hint to go, and come up as it does.
    return !hint.givesWay || (ftueHintObservable.peek() == null
        && screenCoachMarksObservable.peek().every(mark => mark === currentMark));
}

function show(hint: FTUEHint | undefined, look: FTUEHintLook): void
{
    // Recorded before its mark is up, since the recording takes the element's mark down.
    if (hint?.once)
        FTUEUtil.tryAddFTUEElement(hint.ftueElementCode);
    current = hint;

    set(screenDiagramObservable, look.diagram ?? null);
    set(screenOutlineRectTargetObservable, look.outlinedElementId ?? null);
    set(screenOutlineCapsuleTargetObservable, look.outlinedCapsule ?? null);
    set(screenArrowTargetObservable, (look.arrowElementId == undefined) ? null
        : {targetElementId: look.arrowElementId, arrowBias: "center", arrowSide: "above"});
    if (look.hidesChat)
        clientFeatureFlagsObservable.tryAdd(FeatureFlag.HideChatInput);
    else
        clientFeatureFlagsObservable.tryRemove(FeatureFlag.HideChatInput);

    const outlined = look.outlinedElementId != undefined || look.outlinedCapsule != undefined;
    const mark = (hint && look.mark) ? {...look.mark, outlined, ftueElementCode: hint.ftueElementCode} : undefined;
    const marks = screenCoachMarksObservable.peek();
    if (JSON.stringify(mark) != JSON.stringify(marks.find(one => one === currentMark)))
    {
        const others = marks.filter(one => one !== currentMark);
        currentMark = mark;
        screenCoachMarksObservable.set(mark ? [...others, mark] : others);
    }

    set(ftueHintObservable, (hint && !hint.givesWay) ? hint.ftueElementCode : null);
}

// Told only of a change. What it holds is read each time, since the tutorial's end clears the same things after its last
// room is left.
function set<ValueType>(observable: Observable<ValueType>, value: NoInfer<ValueType>): void
{
    if (JSON.stringify(observable.peek()) != JSON.stringify(value))
        observable.set(value);
}

function updateRecipient(): void
{
    const objectIds = (isInEditMode() || FTUEUtil.hasFTUEElement(Talk)) ? [] : ChatListenerUtil.findInFront();
    if (objectIds.length > 0)
    {
        // Whoever it was stays it while in front, so that the name doesn't change with every step of a crowd.
        if (recipient == undefined || !objectIds.includes(recipient.objectId))
            recipient = {objectId: objectIds[0],
                name: ClientObjectManager.getObjectById(objectIds[0])?.getSpeakerName() ?? ""};
        secondsSince.recipientSeen = 0;
    }
    else if (hasPassed("recipientSeen", RECIPIENT_LINGER))
        recipient = undefined;
}

function isInEditMode(): boolean
{
    return gameModeObservable.peek() == "edit";
}

function hasText(): boolean
{
    return chatTextInputObservable.peek().trim().length > 0;
}

function isLineFinished(): boolean
{
    return hasText() && hasPassed("textChanged", TYPING_PAUSE);
}

function hasPassed(moment: keyof typeof secondsSince, seconds: number): boolean
{
    return (secondsSince[moment] ?? -1) >= seconds;
}

function pointAt(elementId: string): FTUEHintLook
{
    return {outlinedElementId: elementId, arrowElementId: elementId};
}

// Outlines the switch's track, as the tutorial does, without the words on either side of it.
function markModeSwitch(text: string): FTUEHintLook
{
    return {mark: {targetElementId: "gameModeToggleSwitch", text},
        outlinedCapsule: {targetElementId: "gameModeToggleSwitchTrack", thicknessPx: MODE_SWITCH_OUTLINE_THICKNESS_PX}};
}

function isTargetOnScreen(look: FTUEHintLook): boolean
{
    return [look.mark?.targetElementId, look.outlinedElementId, look.outlinedCapsule?.targetElementId, look.arrowElementId]
        .every(id => id == undefined || document.getElementById(id) != null);
}

// The block a face is of, by its first face.
function getBlock(quadIndex: number): number
{
    return VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex),
        VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex), VoxelQueryUtil.getVoxelQuadCollisionLayerFromQuadIndex(quadIndex));
}

updateObservable.addListener(LISTENER_KEY, deltaTime => {
    if (!inMultiplayerRoom || ongoingClientProcessExists())
        return;
    // Nothing comes due while a popup is read, the house rules above all (see HouseRulesUtil).
    if (numOpenPopupsObservable.peek() == 0)
    {
        for (const moment of Object.keys(secondsSince) as (keyof typeof secondsSince)[])
            secondsSince[moment]! += deltaTime;
        if (current != undefined)
            shownSeconds.set(current, (shownSeconds.get(current) ?? 0) + deltaTime);
    }
    secondsSinceCheck += deltaTime;
    if (secondsSinceCheck < CHECK_INTERVAL)
        return;
    secondsSinceCheck = 0;
    check();
});
gameModeObservable.addListener(LISTENER_KEY, () => {
    secondsSince.modeChanged = 0;
});
chatTextInputObservable.addListener(LISTENER_KEY, () => {
    secondsSince.textChanged = 0;
});
voxelBlockEditObservable.addListener(LISTENER_KEY, ({kind, quadIndex, own}) => {
    if (kind != "add" || !own)
        return;
    addedBlock = getBlock(quadIndex);
    secondsSince.blockAdded = 0;
});
// The tutorial's end has just cleared what was shown as its user came into their first multiplayer room (see
// SinglePlayerManager).
singlePlayerObservable.addListener(LISTENER_KEY, check);
// At once, or the prompt to sign in would come up as a reward's mark goes, only to make way for the next hint.
loginRewardStageObservable.addListener(LISTENER_KEY, check);
// At once, and before LoginRewardUtil hears of it, or a reward would come up between a popup's going and the next hint.
numOpenPopupsObservable.addListener(LISTENER_KEY, check);

export default FTUEHintUtil;
