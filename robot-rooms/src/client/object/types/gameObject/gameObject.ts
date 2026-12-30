import * as THREE from "three";
import GraphicsManager from "../../../graphics/graphicsManager";
import App from "../../../app";
import AddObjectSignal from "../../../../shared/object/types/addObjectSignal";
import ObjectTypeConfigMap from "../../../../shared/object/maps/objectTypeConfigMap";
import GameObjectComponent from "../../components/gameObjectComponent";
import ObjectComponentFactory from "../../factories/objectComponentFactory";
import ObjectTypeConfig, { SpawnType } from "../../../../shared/object/types/objectTypeConfig/objectTypeConfig";
import { ObjectMetadataKey } from "../../../../shared/object/types/objectMetadataKey";
import ObjectWaypoint from "../../../../shared/object/types/objectWaypoint";
import { SpeakerActivity } from "../../../../shared/object/types/speakerActivity";
import SpeakerActivityUtil from "../../../../shared/object/util/speakerActivityUtil";
import Vec3 from "../../../../shared/math/types/vec3";
import ObjectPoseUtil from "../../util/objectPoseUtil";
import ObjectTypeClientConfigMap from "../../maps/objectTypeClientConfigMap";
import SpeechLineEffect from "../speechLineEffect";
import ObjectSelection from "../../../graphics/types/gizmo/objectSelection";
import WorldSpaceSelectionUtil from "../../../graphics/util/worldSpaceSelectionUtil";
import GameModeUtil from "../../../system/util/gameModeUtil";
import ObjectScaleUtil from "../../../../shared/object/util/objectScaleUtil";
import Vector3DUtil from "../../../../shared/math/util/vector3DUtil";
import PlayModeClickCallbackMap from "../../maps/playModeClickCallbackMap";
import PlayModeSelectionUtil from "../../../graphics/util/playModeSelectionUtil";

const positionTemp = new THREE.Vector3();
const quaternionTemp = new THREE.Quaternion();

// A new GameObject type needs: a GameObject subclass, an ObjectTypeConfigMap entry (what it is), and
// an ObjectTypeClientConfigMap entry (how it's built and selected).
export default abstract class GameObject
{
    params: AddObjectSignal; // When a GameObject spawns, use these parameters to initialize it.
    obj: THREE.Object3D = new THREE.Object3D(); // The GameObject's authoritative gameplay transform (position/rotation/scale). Networking (transform emitter/receiver), physics, camera, and proximity logic all read and write this.
    visualObj: THREE.Object3D = new THREE.Object3D(); // A child of "obj" that carries only the visual representation (meshes). Cosmetic effects (e.g. EasingMotion's bounce) animate this node so they never disturb the gameplay transform on "obj". It rests at identity; per-mesh local transforms live on the meshes themselves.
    config: ObjectTypeConfig;
    components: {[componentName: string]: GameObjectComponent} = {};
    spawnFinished: boolean = false;

    // The scale last announced by notifyTransformChanged, which a resize is measured against.
    private announcedScale: Vec3;

    constructor(params: AddObjectSignal)
    {
        this.params = params;

        this.config = ObjectTypeConfigMap.getConfigByIndex(this.params.objectTypeIndex);
        this.announcedScale = ObjectScaleUtil.sanitize(params.objectTypeIndex, params.transform.scale);

        GraphicsManager.addObjectToScene(this.obj);
        this.obj.add(this.visualObj);
        this.applyTransform(this.params.transform.pos, this.params.transform.dir);

        for (const [spawnType, componentConfigs] of Object.entries(this.config.components))
        {
            // Only add components which meet the object's spawn condition.
            if (this.meetsSpawnCondition(spawnType as SpawnType))
            {
                for (const [componentName, componentConfig] of Object.entries(componentConfigs))
                {
                    if (this.components[componentName] != undefined)
                        throw new Error(`Duplicate component found (objectId = ${params.objectId}, objectType = ${this.config.objectType}, componentName = ${componentName})`);
                    const component = ObjectComponentFactory.createComponent(this, componentName, componentConfig);
                    this.components[componentName] = component;
                }
            }
        }
    }

    // Selects the object in edit mode, as the user's own act (see WorldSpaceSelectionUtil.trySelectManually); in
    // play mode, selects it, or lets it go if it is selected, if its type is selected there too (see
    // PlayModeSelectionUtil), or else does what its type does when clicked (see PlayModeClickCallbackMap). Whether any
    // of these happened.
    onClick(instanceId: number, hitPoint: THREE.Vector3): boolean
    {
        if (WorldSpaceSelectionUtil.trySelectManually(() => this.trySelect(instanceId)))
            return true;
        if (GameModeUtil.getGameMode() != "play")
            return false;
        if (this.canBeSelectedInPlayMode())
        {
            PlayModeSelectionUtil.toggle(this);
            return true;
        }

        const entry = PlayModeClickCallbackMap[this.config.objectType];
        const variant = (entry?.variantKey != undefined) ? (this.params.metadata[entry.variantKey]?.str ?? "") : "";
        const callback = entry?.callbacks[variant];
        if (callback == undefined)
            return false;
        callback(this, hitPoint);
        return true;
    }

    // Selects what the given instance shows (the object itself, unless overridden); false if refused.
    trySelect(_instanceId: number): boolean
    {
        return this.canBeSelected() && ObjectSelection.trySelect(this);
    }

    canBeSelected(): boolean
    {
        if (!GameModeUtil.isInEditMode())
            return false;

        const selectionConfig = ObjectTypeClientConfigMap.getConfigByIndex(
            this.params.objectTypeIndex).selection;
        if (!selectionConfig) // Not picked out as an object at all (see VoxelGameObject).
            return false;

        const room = App.getCurrentRoom();
        if (room == undefined)
            return false;

        return selectionConfig.canBeSelectedByUserInEditMode(this, App.getUser(), room);
    }

    // Whether a click selects it in play mode (see PlayModeSelectionUtil): only a type that says so, for this user.
    canBeSelectedInPlayMode(): boolean
    {
        const selectable = ObjectTypeClientConfigMap.getConfigByIndex(this.params.objectTypeIndex)
            .selection?.canBeSelectedByUserInPlayMode;
        const room = App.getCurrentRoom();
        return GameModeUtil.getGameMode() == "play" && selectable != undefined && room != undefined
            && selectable(this, App.getUser(), room);
    }

    // Optional callbacks for subclasses:
    onPlayerProximityStart() {} // Invoked when the object gets close to the player.
    onPlayerProximityEnd() {} // Invoked when the object moves away from the player.
    onSetMetadata(key: ObjectMetadataKey, value: string) // Invoked when the object's metadata is set (e.g. one of the entries in object's "metadata" field).
    {
        for (const component of Object.values(this.components))
        {
            if (component.onSetMetadata)
                component.onSetMetadata(key, value);
        }
    }
    // Invoked after the object moved, turned or was resized, including visualObj's cosmetic motion (see
    // notifyTransformChanged). Baked renderers (instanced meshes, lights) follow it here.
    onTransformChanged(resized: boolean)
    {
        for (const componentName in this.components)
            this.components[componentName].onTransformChanged?.(resized);
    }
    // Visits instances the object renders itself, outside its components (e.g. a canvas's picture), so
    // whole-object actions reach them (see OrbitOcclusionHider).
    forEachOwnedInstance(_visit: (instancedMeshId: string, instanceId: number) => void) {}
    // Invoked when the server sets the object on a path (see SetObjectPathSignal).
    followPath(_waypoints: ObjectWaypoint[]) {}
    // Invoked when someone collects the object, just before it is removed (see ObjectCollectedSignal). collector: their
    // player, if this browser has it; byUser: whether they are this browser's user.
    onCollected(_collector: GameObject | undefined, _byUser: boolean) {}
    // Invoked when its player leaves the room through a door, just before it is removed (see RemoveObjectSignal). Whether
    // it walks into the door, outliving its removal (see PlayerGameObject).
    onLeaveThroughDoor(_door: AddObjectSignal): boolean { return false; }
    // Per-frame update for objects that override this or have a component with update().
    update(deltaTime: number) {}

    async onSpawn(): Promise<void>
    {
        for (const component of Object.values(this.components))
        {
            if (component.onSpawn)
                await component.onSpawn();
        }
        this.spawnFinished = true;
    }

    async onDespawn(): Promise<void>
    {
        this.obj.removeFromParent();

        for (const component of Object.values(this.components))
        {
            if (component.onDespawn)
                await component.onDespawn();
        }
    }

    isMine(): boolean
    {
        return this.params.sourceUserID == App.getUser().id;
    }

    // Whose words a speech bubble says the object's are (see SpeechBubble).
    getSpeakerName(): string
    {
        return this.params.sourceUserName;
    }

    // What its speech bubble shows it busy with.
    getSpeakerActivity(): SpeakerActivity
    {
        return SpeakerActivityUtil.get(this.params);
    }

    // How a line newly shown in its speech bubble comes up.
    getLineEffect(): SpeechLineEffect
    {
        return "bounce";
    }

    // Whose line the words it now says answer, by their player's object: "" for words that answer nobody's.
    getAnsweredId(): string
    {
        return "";
    }

    // Whom the words it now says are for, by their players' objects, so that their bubble shows to them whatever stands in
    // the way (see SpeechBubble): none, for words that are for whoever sees them.
    getSpokenToIds(): string[]
    {
        return [];
    }

    // How far up or down it looks, which its transform tells along with the way it faces (see PlayerGazeUtil): straight
    // ahead, for all but a player.
    getGazePitch(): number
    {
        return 0;
    }
    setGazePitch(_pitch: number, _headPitch?: number) {}

    // What visualObj hangs from, for what is placed about the object's body rather than drawn as it (e.g. a speech
    // bubble): obj itself, unless a subclass poses the body apart from its transform (see NpcGameObject).
    get bodyObj(): THREE.Object3D
    {
        return this.visualObj.parent ?? this.obj;
    }

    // Aliases
    get position(): THREE.Vector3 { return this.obj.position; }
    get direction(): THREE.Vector3
    {
        const direction = new THREE.Vector3();
        this.obj.getWorldDirection(direction);
        return direction;
    }
    setObjectTransform(pos: Vec3, dir: Vec3)
    {
        positionTemp.copy(this.obj.position);
        quaternionTemp.copy(this.obj.quaternion);
        this.applyTransform(pos, dir);

        // Resting objects are re-set every frame (e.g. a rigidbody under gravity), so only a change is
        // announced.
        const moved = !this.obj.position.equals(positionTemp) || !this.obj.quaternion.equals(quaternionTemp);
        const resized = this.takeResize();
        if (moved || resized)
            this.onTransformChanged(resized);
    }

    // Every other writer of obj or visualObj calls this once it is done, so nothing has to poll for
    // movement.
    notifyTransformChanged()
    {
        this.onTransformChanged(this.takeResize());
    }
    get rotation(): THREE.Euler { return this.obj.rotation; }
    set rotation(r: THREE.Euler) { this.obj.rotation.set(r.x, r.y, r.z); }
    get quaternion(): THREE.Quaternion { return this.obj.quaternion; }
    set quaternion(q: THREE.Quaternion) { this.obj.quaternion.set(q.x, q.y, q.z, q.w); }

    protected meetsSpawnCondition(spawnType: SpawnType): boolean
    {
        return spawnType == "spawnedByAny" ||
            (spawnType == "spawnedByMe" && this.isMine()) ||
            (spawnType == "spawnedByOther" && !this.isMine());
    }

    // Scale lives in params.transform (written before the object is told; see ObjectUpdateUtil), not the
    // three.js transform, so a resize is found by comparing it with the scale last announced.
    private takeResize(): boolean
    {
        if (!this.config.scaling)
            return false;
        const scale = ObjectScaleUtil.sanitize(this.params.objectTypeIndex, this.params.transform.scale);
        const resized = !Vector3DUtil.equal(scale, this.announcedScale);
        this.announcedScale = scale;
        return resized;
    }

    // Not setObjectTransform, which subclasses extend with state the constructor hasn't set up yet: one that extends this
    // reads none.
    protected applyTransform(pos: Vec3, dir: Vec3)
    {
        ObjectPoseUtil.pose(this.obj, this.config.attachment != undefined, pos, dir);
    }
}