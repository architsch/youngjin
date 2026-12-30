import * as THREE from "three";
import GameObject from "./gameObject";
import GraphicsManager from "../../../graphics/graphicsManager";
import ObjectSelection from "../../../graphics/types/gizmo/objectSelection";
import VoxelQuadSelection from "../../../graphics/types/gizmo/voxelQuadSelection";
import { cameraModeObservable, myPlayerHiddenObservable,
    objectSelectionObservable } from "../../../system/clientObservables";
import InstancedMeshComposer from "../../components/instancedMeshComposer";
import PeriodicTransformReceiver from "../../components/periodicTransformReceiver";
import SpeechBubble from "../../components/speechBubble";
import SpeechLineEffect from "../speechLineEffect";
import AddObjectSignal from "../../../../shared/object/types/addObjectSignal";
import ObjectWaypoint from "../../../../shared/object/types/objectWaypoint";
import { PLAYER_HEIGHT, PLAYER_MAX_TURN_INPUT, PLAYER_MAX_WALK_INPUT, PLAYER_RADIUS_XZ, PLAYER_TURN_RATE_PER_INPUT,
    PLAYER_WALK_SPEED_PER_INPUT } from "../../../../shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import { ObjectMetadataKey, ObjectMetadataKeyEnumMap } from "../../../../shared/object/types/objectMetadataKey";
import AdminPrefsUtil from "../../../../shared/object/util/adminPrefsUtil";
import DoorEntranceUtil from "../../../../shared/object/util/doorEntranceUtil";
import ObjectPathUtil from "../../../../shared/object/util/objectPathUtil";
import PlayerGazeUtil from "../../../../shared/object/util/playerGazeUtil";
import PlayerCompositionUtil from "../../../../shared/graphics/mesh/composition/util/playerCompositionUtil";
import Vec3 from "../../../../shared/math/types/vec3";
import App from "../../../app";

const playerHalfHeightWithMargin = 0.5 * PLAYER_HEIGHT + 1;
const playerRadiusWithMargin = PLAYER_RADIUS_XZ + 1;
const WALK_SPEED = PLAYER_WALK_SPEED_PER_INPUT * PLAYER_MAX_WALK_INPUT;
// A body walking into a door turns the way it goes as fast as a player can turn.
const WALK_IN_TURN_RATE = PLAYER_TURN_RATE_PER_INPUT * PLAYER_MAX_TURN_INPUT;
// The least change of its pitch a head is posed anew for, in radians.
const HEAD_POSE_STEP = 0.002;

const UP = new THREE.Vector3(0, 1, 0);
const vector3Temp = new THREE.Vector3();
const quaternionTemp = new THREE.Quaternion();

export default class PlayerGameObject extends GameObject
{
    // Bodies walking into the doors their players left the room by (see onLeaveThroughDoor).
    private static walkingIn: Set<PlayerGameObject> = new Set();

    private instancedMeshComposer: InstancedMeshComposer;
    private speechBubble: SpeechBubble;

    // Cached from the AdminPrefs metadata, since the user's own visibility is recomputed per frame.
    private ghostMode: boolean;
    private tooCloseToCamera: boolean = false;

    // How far up or down it looks (see PlayerGazeUtil), and how far its head has got there: its user's own camera says (see
    // PlayerController), or its transform (see PeriodicTransformReceiver).
    private gazePitch: number;
    private headPitch: number;

    // The walk into a door, as the body's middle goes, and the waypoint it is going to.
    private walkIn: ObjectWaypoint[] = [];
    private nextWaypoint: number = 0;

    // After the room's objects have moved this frame.
    static updateWalkingIn(deltaTime: number): void
    {
        for (const player of PlayerGameObject.walkingIn)
            player.walkOn(deltaTime);
    }

    // Those still on their way are gone at once, the room they walked in being left.
    static endWalkingIn(): void
    {
        for (const player of PlayerGameObject.walkingIn)
            player.vanish();
    }

    constructor(params: AddObjectSignal)
    {
        super(params);

        this.instancedMeshComposer = this.components.instancedMeshComposer as InstancedMeshComposer;
        if (!this.instancedMeshComposer)
            throw new Error("PlayerGameObject requires InstancedMeshComposer component");

        this.speechBubble = this.components.speechBubble as SpeechBubble;
        if (!this.speechBubble)
            throw new Error("PlayerGameObject requires SpeechBubble component");

        this.gazePitch = this.headPitch = PlayerGazeUtil.getPitch(params.transform.dir);
        this.instancedMeshComposer.partsRebuiltObservable.addListener("playerGameObject", () => this.poseHead());

        this.ghostMode = AdminPrefsUtil.getObjectPrefs(params).ghostMode;
        // Before spawn, so a ghost is never drawn for a frame.
        this.refreshOtherPlayerVisibility();
    }

    // Recomputed per frame, since the camera eases toward its pose (see refreshOwnVisibility).
    update(_deltaTime: number)
    {
        if (this.isSeenThrough())
            this.refreshOwnVisibility();
    }

    // Other players who come too close are hidden, so they don't clip the camera.
    onPlayerProximityStart()
    {
        this.tooCloseToCamera = true;
        this.refreshOtherPlayerVisibility();
    }
    onPlayerProximityEnd()
    {
        this.tooCloseToCamera = false;
        this.refreshOtherPlayerVisibility();
    }

    getLineEffect(): SpeechLineEffect
    {
        return "pop";
    }

    getGazePitch(): number
    {
        return this.gazePitch;
    }
    // pitch: where its user's view is going, as the others are told it (already eased, the head would be late there).
    // headPitch: how far that view has got, which its user's own page shows.
    setGazePitch(pitch: number, headPitch: number = pitch)
    {
        this.gazePitch = pitch;
        if (Math.abs(headPitch - this.headPitch) < HEAD_POSE_STEP)
            return;
        this.headPitch = headPitch;
        this.poseHead();
        this.instancedMeshComposer.redrawParts();
    }

    onSetMetadata(key: ObjectMetadataKey, value: string)
    {
        super.onSetMetadata(key, value);
        if (key !== ObjectMetadataKeyEnumMap.AdminPrefs)
            return;
        this.ghostMode = AdminPrefsUtil.getObjectPrefs(this.params).ghostMode;
        this.refreshOtherPlayerVisibility();
        // Someone else's ghost is nothing to hold selected: the selection moves on from it, as from one who left.
        if (objectSelectionObservable.peek()?.gameObject === this && !this.canBeSelected())
        {
            ObjectSelection.unselect(true);
            VoxelQuadSelection.trySelectBestQuadNearby(this.position);
        }
    }

    // The body walks into the door and goes once behind it, while the rest (its collider, its bubble) goes with the
    // player. Not a ghost's body, which nobody sees, nor the one whose eyes the camera is at.
    onLeaveThroughDoor(door: AddObjectSignal): boolean
    {
        if (this.ghostMode || this.isSeenThrough())
            return false;
        // First the rest of the way its player went, which it is drawn a little behind on.
        const ahead = (this.components.periodicTransformReceiver as PeriodicTransformReceiver).getPlacesAhead();
        this.walkIn = [...ahead.map(pos => ({pos, speed: WALK_SPEED})),
            ...DoorEntranceUtil.getWalkIn(door, ahead[ahead.length - 1] ?? this.position)];
        this.nextWaypoint = 0;
        PlayerGameObject.walkingIn.add(this);
        return true;
    }

    async onDespawn(): Promise<void>
    {
        if (!PlayerGameObject.walkingIn.has(this))
        {
            await super.onDespawn();
            return;
        }
        this.obj.removeFromParent();
        for (const component of Object.values(this.components))
        {
            if (component !== this.instancedMeshComposer)
                await component.onDespawn?.();
        }
    }

    // The body stays upright whatever its direction tells of looking up or down, which is its head's to show.
    protected applyTransform(pos: Vec3, dir: Vec3)
    {
        super.applyTransform(pos, {x: dir.x, y: 0, z: dir.z});
    }

    private poseHead(): void
    {
        PlayerCompositionUtil.poseHead(this.instancedMeshComposer.getParts(), this.headPitch);
    }

    private walkOn(deltaTime: number): void
    {
        const position = this.obj.position;
        this.nextWaypoint = ObjectPathUtil.advance(this.walkIn, this.nextWaypoint, position, deltaTime);
        if (this.nextWaypoint >= this.walkIn.length)
        {
            this.vanish();
            return;
        }
        const to = this.walkIn[this.nextWaypoint].pos;
        const wayX = to.x - position.x;
        const wayZ = to.z - position.z;
        if (wayX * wayX + wayZ * wayZ > 1e-8)
        {
            // Its transform's direction points behind it (see PlayerProximityDetector).
            quaternionTemp.setFromAxisAngle(UP, Math.atan2(-wayX, -wayZ));
            this.obj.quaternion.rotateTowards(quaternionTemp, WALK_IN_TURN_RATE * deltaTime);
        }
        this.notifyTransformChanged();
        this.instancedMeshComposer.update(deltaTime);
    }

    private vanish(): void
    {
        PlayerGameObject.walkingIn.delete(this);
        void this.instancedMeshComposer.onDespawn();
    }

    // A ghost's body and bubble are hidden from everyone (see AdminPrefs), and a body too close from the camera alone. The
    // character the camera is at uses refreshOwnVisibility instead.
    private refreshOtherPlayerVisibility()
    {
        if (this.isSeenThrough())
            return;
        this.instancedMeshComposer.setHidden(this.ghostMode);
        this.instancedMeshComposer.setHiddenFromCamera(this.tooCloseToCamera);
        this.speechBubble.setHidden(this.ghostMode);
    }

    // The body (and bubble) the camera is at is shown when it isn't a ghost, no scripted step hides it, the mode
    // isn't first-person and the camera isn't inside the body; in those last two, the body is hidden from the camera
    // alone, so a mirror still shows it. The body is never hidden as an occluder (see OrbitOccluder), and orbiting
    // one's own character shows it unless a step hides it.
    private refreshOwnVisibility()
    {
        const hidden = this.ghostMode || myPlayerHiddenObservable.peek();
        const seenFromInside = cameraModeObservable.peek().type === "firstPerson" || this.cameraIsInsideOwnBody();
        this.instancedMeshComposer.setHidden(hidden);
        this.instancedMeshComposer.setHiddenFromCamera(seenFromInside);
        this.speechBubble.setHidden(hidden || seenFromInside);
    }

    // Whose eyes the camera is at: the user's own player's, or the agent's a camera page watches (see
    // WatchedPlayerCameraUtil).
    private isSeenThrough(): boolean
    {
        return this.isMine() || this.params.sourceUserID == App.getWatchedUserID();
    }

    private cameraIsInsideOwnBody(): boolean
    {
        if (objectSelectionObservable.peek()?.gameObject === this)
            return false;

        // vector3Temp = Global position of the camera
        GraphicsManager.getCamera().getWorldPosition(vector3Temp);

        const xDiff = Math.abs(vector3Temp.x - this.position.x);
        const yDiff = Math.abs(vector3Temp.y - this.position.y);
        const zDiff = Math.abs(vector3Temp.z - this.position.z);
        return yDiff <= playerHalfHeightWithMargin &&
            xDiff <= playerRadiusWithMargin &&
            zDiff <= playerRadiusWithMargin;
    }
}
