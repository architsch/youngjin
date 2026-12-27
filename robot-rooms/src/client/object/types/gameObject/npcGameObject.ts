import * as THREE from "three";
import GameObject from "./gameObject";
import InstancedMeshComposer from "../../components/instancedMeshComposer";
import InstancedMeshGraphics from "../../components/instancedMeshGraphics";
import SpeechBubble from "../../components/speechBubble";
import HelperPrint from "../../components/helpers/npc/helperPrint";
import App from "../../../app";
import GraphicsManager from "../../../graphics/graphicsManager";
import WorldSpaceOutlineCircle from "../../../graphics/types/gizmo/generic/worldSpaceOutlineCircle";
import GizmoDragUtil from "../../../graphics/util/gizmoDragUtil";
import GameModeUtil from "../../../system/util/gameModeUtil";
import { ongoingClientProcessExists } from "../../../system/types/clientProcess";
import { objectSelectionObservable, singlePlayerObservable } from "../../../system/clientObservables";
import { SELECTION_COLOR } from "../../../system/clientConstants";
import Vec3 from "../../../../shared/math/types/vec3";
import AddObjectSignal from "../../../../shared/object/types/addObjectSignal";
import { ObjectMetadataKey, ObjectMetadataKeyEnumMap } from "../../../../shared/object/types/objectMetadataKey";
import BehaviorPrefsUtil from "../../../../shared/object/util/behaviorPrefsUtil";
import HelperBehaviorUtil from "../../../../shared/object/util/helperBehaviorUtil";
import LabelTextUtil from "../../../../shared/object/util/labelTextUtil";
import NpcFacingUtil from "../../../../shared/object/util/npcFacingUtil";
import { RoomTypeEnumMap } from "../../../../shared/room/types/roomType";
import SinglePlayerModeConfigMap from "../../../../shared/singlePlayer/maps/singlePlayerModeConfigMap";
import ObjectPoseUtil from "../../util/objectPoseUtil";
import SpeechLineEffect from "../speechLineEffect";

// A helper's steps (see HelperBehaviorUtil) come as often as the server sends a batch of signals, so each is glided over
// in about that long. A longer move is a jump, as an admin's placing it.
const GLIDE_SECONDS = 0.25;
const MAX_GLIDE_STEP = 1.5;
// A turn eases out over about this long, no faster than this (in degrees a second), and ends once this near.
const TURN_SECONDS = 0.1;
const MAX_TURN_SPEED = 360;
const TURNED_WITHIN = 0.1;
// The circle of how far a helper goes lies this far over its floor.
const WANDER_CIRCLE_LIFT = 0.02;
const LISTENER_KEY = "npcGameObject";

// A radius an admin is dragging a helper's wander slider through, shown round it before it is set (see
// previewWanderRadius).
let wanderRadiusPreview: {objectId: string, radius: number} | undefined = undefined;

// A character an admin stood on a floor (see NpcObjectTypeConfig). Its transform is an attached object's: on the
// floor, facing up out of it. Its body is built upright about its own middle, so it is posed apart from that transform:
// stood on the floor, and turned toward the way it faces (see getFacing) over a moment. Its torso is printed as an AI's
// (see HelperPrint). Where it is played (see isPlayed), it is a helper, an AI character, walking, turning and talking
// (see HelperBehaviorUtil).
export default class NpcGameObject extends GameObject
{
    private body: THREE.Object3D = new THREE.Object3D();
    private instancedMeshComposer: InstancedMeshComposer;
    private speechBubble: SpeechBubble;
    private print: HelperPrint;
    private glide: {from: Vec3, to: Vec3, dir: Vec3, elapsed: number} | undefined = undefined;
    // The way the body faces as drawn (see NpcFacingUtil).
    private drawnFacing: number;
    // Made the first time it is held (see updateWanderCircle).
    private wanderCircle: WorldSpaceOutlineCircle | undefined = undefined;
    private wanderCircleMade: boolean = false;
    private despawned: boolean = false;
    // Whether it has been drawn with its room shown, past the loading (see update).
    private seen: boolean = false;

    // Whether this user holds it, selected in edit mode: it is edited as the room keeps it, facing the way it was put,
    // where a helper is stood as it is held (see HelperBehaviorUtil.standAtHome), and its own turns pass it by meanwhile.
    static isHeld(objectId: string): boolean
    {
        const selection = objectSelectionObservable.peek();
        return selection?.gameObject instanceof NpcGameObject && selection.gameObject.params.objectId == objectId
            && GameModeUtil.isInEditMode();
    }

    // Whether this user is dragging it as they hold it: theirs to move until let go, so the server's moves of it pass
    // it by meanwhile (see ClientObjectManager).
    static isDragged(objectId: string): boolean
    {
        return NpcGameObject.isHeld(objectId) && GizmoDragUtil.isActive();
    }

    // The radius its circle shows while this user drags its wander slider, before the radius is set; none once it is.
    static previewWanderRadius(objectId: string, radius: number | undefined): void
    {
        wanderRadiusPreview = (radius == undefined) ? undefined : {objectId, radius};
    }

    // Whether NPCs are played as helpers in the room the user is in: in any multiplayer room, by the server (see
    // HelperAgentUtil), and in a single-player room whose mode plays them, by the browser (see SinglePlayerHelperUtil).
    static arePlayedHere(): boolean
    {
        const room = App.getCurrentRoom();
        return room != undefined && (room.roomType != RoomTypeEnumMap.SinglePlayer
            || SinglePlayerModeConfigMap[singlePlayerObservable.peek().mode]?.playsNpcs == true);
    }

    constructor(params: AddObjectSignal)
    {
        super(params);

        this.instancedMeshComposer = this.components.instancedMeshComposer as InstancedMeshComposer;
        if (!this.instancedMeshComposer)
            throw new Error("NpcGameObject requires InstancedMeshComposer component");

        this.speechBubble = this.components.speechBubble as SpeechBubble;
        if (!this.speechBubble)
            throw new Error("NpcGameObject requires SpeechBubble component");

        // What draws the body, and what is placed about it, hangs from the pose (see GameObject.bodyObj).
        this.obj.add(this.body);
        this.body.add(this.visualObj);
        this.drawnFacing = this.getFacing();
        this.poseBody();

        this.print = new HelperPrint(this, this.components.instancedMeshGraphics as InstancedMeshGraphics,
            this.instancedMeshComposer);
        // What is printed on its body goes where its body is drawn, each time that is.
        this.instancedMeshComposer.instancesPlacedObservable.addListener(LISTENER_KEY, () => this.print.place());
    }

    async onSpawn(): Promise<void>
    {
        await super.onSpawn();
        await this.print.load();
    }

    // Its name alone: the print on its torso says it is an AI.
    getSpeakerName(): string
    {
        return LabelTextUtil.toName(LabelTextUtil.getText(this.params));
    }

    // For automation (see AutomationBridgeUtil).
    getDrawnFacing(): number
    {
        return this.drawnFacing;
    }

    // Where it was last shown standing, the end of any glide under way: a helper's, wherever it has walked from where its
    // room keeps it (see SetObjectTransformSignal.shown).
    getShownAt(): Vec3
    {
        const at = this.glide?.to ?? this.obj.position;
        return {x: at.x, y: at.y, z: at.z};
    }

    setObjectTransform(pos: Vec3, dir: Vec3)
    {
        const from = this.obj.position;
        const step = Math.hypot(pos.x - from.x, pos.y - from.y, pos.z - from.z);
        if (this.isPlayed() && step > 0 && step <= MAX_GLIDE_STEP && !NpcGameObject.isHeld(this.params.objectId))
        {
            this.glide = {from: {x: from.x, y: from.y, z: from.z}, to: {...pos}, dir: {...dir}, elapsed: 0};
            return;
        }
        this.glide = undefined;
        super.setObjectTransform(pos, dir);
    }

    update(deltaTime: number)
    {
        // Until first seen, it stands where it was last shown, facing that way, at once: a helper's place and facing are
        // shown right after its room, so it would otherwise walk and turn there as the room comes into view.
        const span = this.seen ? deltaTime : Infinity;
        this.seen = !ongoingClientProcessExists("roomChange");
        this.updateGlide(span);
        this.updateTurn(span);
        this.updateWanderCircle();
    }

    async onDespawn(): Promise<void>
    {
        this.despawned = true;
        this.instancedMeshComposer.instancesPlacedObservable.removeListener(LISTENER_KEY);
        this.print.dispose();
        await super.onDespawn();
        this.wanderCircle?.dispose();
        this.wanderCircle = undefined;
    }

    forEachOwnedInstance(visit: (instancedMeshId: string, instanceId: number) => void)
    {
        this.print.forEachInstance(visit);
    }

    // Whether it is played as a helper, an AI character: where NPCs are played, as its personality has it.
    // Otherwise its room's script alone moves it or gives it words.
    isPlayed(): boolean
    {
        return NpcGameObject.arePlayedHere() && HelperBehaviorUtil.isPlayed(this.params);
    }

    // Hidden from the camera while it is inside it, as another player's body is (see PlayerGameObject).
    onPlayerProximityStart()
    {
        this.instancedMeshComposer.setHiddenFromCamera(true);
    }
    onPlayerProximityEnd()
    {
        this.instancedMeshComposer.setHiddenFromCamera(false);
    }

    onSetMetadata(key: ObjectMetadataKey, value: string)
    {
        super.onSetMetadata(key, value);
        if (key === ObjectMetadataKeyEnumMap.Label)
            this.speechBubble.refresh();
    }

    // Only its answer to someone's line comes up with anything: its greetings and its words about a task are its own.
    getLineEffect(): SpeechLineEffect
    {
        return (this.getAnsweredId().length > 0) ? "pop" : "none";
    }

    getAnsweredId(): string
    {
        return this.params.metadata[ObjectMetadataKeyEnumMap.AnswerTo]?.str ?? "";
    }

    getSpokenToIds(): string[]
    {
        return (this.params.metadata[ObjectMetadataKeyEnumMap.SpokenTo]?.str ?? "").split(",");
    }

    private updateGlide(deltaTime: number)
    {
        if (this.glide == undefined)
            return;
        const glide = this.glide;
        glide.elapsed += deltaTime;
        const t = Math.min(1, glide.elapsed / GLIDE_SECONDS);
        if (t >= 1)
            this.glide = undefined;
        super.setObjectTransform({x: glide.from.x + (glide.to.x - glide.from.x) * t,
            y: glide.from.y + (glide.to.y - glide.from.y) * t, z: glide.from.z + (glide.to.z - glide.from.z) * t}, glide.dir);
    }

    private updateTurn(deltaTime: number)
    {
        const facing = this.getFacing();
        const turn = NpcFacingUtil.getTurn(this.drawnFacing, facing);
        if (turn == 0)
            return;
        const step = Math.sign(turn) * Math.min(Math.abs(turn) * (1 - Math.exp(-deltaTime / TURN_SECONDS)),
            MAX_TURN_SPEED * deltaTime);
        this.drawnFacing = (Math.abs(turn - step) < TURNED_WITHIN) ? facing : this.drawnFacing + step;
        this.poseBody();
        this.notifyTransformChanged();
    }

    // The way it faces: a helper's as it is played (its Facing), else as its QuarterTurns has it, which is also the way a
    // helper this user holds faces, to be edited.
    private getFacing(): number
    {
        const put = NpcFacingUtil.getDegrees(ObjectPoseUtil.getNpcFacing(this.params));
        if (!this.isPlayed() || NpcGameObject.isHeld(this.params.objectId))
            return put;
        return NpcFacingUtil.decode(this.params.metadata[ObjectMetadataKeyEnumMap.Facing]?.str ?? "") ?? put;
    }

    private poseBody()
    {
        ObjectPoseUtil.poseNpcBody(this.body, this.obj, this.params, NpcFacingUtil.getDir(this.drawnFacing));
    }

    // An NPC this user holds whose personality is played is shown its wander radius (see BehaviorPrefs), round where it
    // stands: at home, as the room keeps it, or as it is being authored.
    private updateWanderCircle()
    {
        const radius = (wanderRadiusPreview?.objectId == this.params.objectId) ? wanderRadiusPreview.radius
            : BehaviorPrefsUtil.getObjectPrefs(this.params).wanderRadius;
        const shown = radius > 0 && HelperBehaviorUtil.isPlayed(this.params) && NpcGameObject.isHeld(this.params.objectId);
        if (shown && !this.wanderCircleMade)
        {
            this.wanderCircleMade = true;
            void WorldSpaceOutlineCircle.create(SELECTION_COLOR).then(circle => {
                if (this.despawned)
                    circle.dispose();
                else
                {
                    circle.addToParent(GraphicsManager.getScene());
                    this.wanderCircle = circle;
                }
            });
        }
        this.wanderCircle?.setVisible(shown);
        if (shown && this.wanderCircle)
        {
            const {pos} = this.params.transform;
            this.wanderCircle.setCircle({x: pos.x, y: pos.y + WANDER_CIRCLE_LIFT, z: pos.z}, radius);
        }
    }
}
