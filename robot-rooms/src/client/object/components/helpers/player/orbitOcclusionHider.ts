import * as THREE from "three";
import App from "../../../../app";
import GameObject from "../../../types/gameObject/gameObject";
import ClientObjectManager from "../../../clientObjectManager";
import MeshFactory from "../../../../graphics/factories/meshFactory";
import CameraUtil from "../../../../graphics/util/cameraUtil";
import HiddenOccluder from "../../../../graphics/types/mesh/hiddenOccluder";
import OccluderCandidate from "../../../../graphics/types/mesh/occluderCandidate";
import AnimatedSprite from "../../animatedSprite";
import InstancedMeshComposer from "../../instancedMeshComposer";
import InstancedMeshGraphics from "../../instancedMeshGraphics";
import LabelText from "../../labelText";
import ParticleEmitter from "../../particleEmitter";
import OrbitCameraPose from "./orbitCameraPose";
import AABB3 from "../../../../../shared/math/types/aabb3";
import Vec3 from "../../../../../shared/math/types/vec3";
import DirUtil from "../../../../../shared/math/util/dirUtil";
import Geometry3DUtil from "../../../../../shared/math/util/geometry3DUtil";
import Room from "../../../../../shared/room/types/room";
import Voxel from "../../../../../shared/voxel/types/voxel";
import VoxelQueryUtil from "../../../../../shared/voxel/util/voxelQueryUtil";
import ClientVoxelQueryUtil from "../../../../voxel/util/clientVoxelQueryUtil";
import RoomExposureUtil from "../../../../voxel/util/roomExposureUtil";
import VoxelQuadInstanceUtil from "../../../../voxel/util/voxelQuadInstanceUtil";
import PhysicsColliderStateUtil from "../../../../../shared/physics/util/physicsColliderStateUtil";
import ObjectAttachmentUtil from "../../../../../shared/object/util/objectAttachmentUtil";
import { DIRECTION_VECTORS, ORBIT_SIGHT_CONE_RADIUS_PER_DISTANCE,
    ORBIT_SOLID_CUT_RADIUS_PER_DISTANCE } from "../../../../system/clientConstants";
import { roofShownObservable } from "../../../../system/clientObservables";
import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, DIR_VEC_BY_CODE, MAX_ROOM_Y, NEAR_EPSILON,
    NUM_VOXEL_COLS, NUM_VOXEL_QUADS_PER_COLLISION_LAYER, NUM_VOXEL_ROWS,
    VOXEL_CELL_SIZE } from "../../../../../shared/system/sharedConstants";

// Hides whatever stands in the orbit camera's view of its target (see @docs/graphics/camera_control.md).
// - Only objects with an OrbitOccluder (room fabric) and voxel blocks are hidden; characters and
//   gizmos never are.
// - A candidate is in the way if it reaches into the cone of sight, which widens from the orbit's pivot
//   to the camera (see setSightCone), or if it blocks enough of the target.
// - For the latter, the target is sampled over its silhouette. Samples sit on the target's exposed
//   surface (see faceIsExposed): interior samples would condemn whole walls the target is embedded in.
// - Voxels are culled by sweeping the target box toward the camera through the grid, then tested
//   against samples. Other meshes are raycast along the samples, and a hit hides the whole object,
//   an attached one only along with a block it rests on (see restsOnHiddenBlock).
// - The target itself is protected, and what is near it is spared (see setProtectedRegion).
// - Where the room's solid blocks stand in the view (see RoomExposureUtil), no more is hidden for that: they are cut
//   through besides (see carveSolidInTheWay).
// - What stands on the room's roof goes along with that (see roofIsLeftOut, hideThingsOnRoof).
// - Sweeps are throttled: frequent while the camera moves, rare at rest.

const minSweepInterval = 0.15; // seconds between sweeps while the camera keeps moving
const maxSweepInterval = 0.5; // seconds between sweeps while the camera rests
const cameraRestDistSqr = 0.0001; // camera movement below this counts as resting

// Silhouette grid density, and the share of samples a candidate must block to be hidden. The share is
// small because it's of the whole target (a fifth of a character is a whole limb), and sparing a
// block at the opening's rim doesn't save the wall anyway. Geometry merely near the line of sight
// blocks no sample, since samples lie on the target's surface: that is the cone's to take. The grid
// must be fine enough that coverage isn't quantized to whole rows.
const numSilhouetteColumns = 7;
const numSilhouetteRows = 7;
const minBlockedSampleRatio = 0.04;

const maxNumSamples = numSilhouetteColumns * numSilhouetteRows;

// Offset outside a sample's face for the exposure lookup.
const exposureProbeDist = 0.02;

const cameraPos = new THREE.Vector3();
const targetCenterPos = new THREE.Vector3();
const forwardTemp = new THREE.Vector3();
const rightTemp = new THREE.Vector3();
const upTemp = new THREE.Vector3();
const sampleRayTemp = new THREE.Vector3();
const sampleDestTemp = new THREE.Vector3();
const sightRayTemp = new THREE.Ray();

// Sample buffer; only the first numSamples are used, since aims that find no exposed surface are dropped.
const silhouetteSamples = Array.from({length: maxNumSamples}, () => new THREE.Vector3());
let numSamples = 0;
let minBlockedSamples = 1;

// A point as an AABB3, so lines reuse the volume-sweep code.
const pointTemp: AABB3 = {center: {x: 0, y: 0, z: 0}, halfSize: {x: 0, y: 0, z: 0}};

// Inset so surfaces the target rests flush against (floor, host wall) count as hits rather than
// contact. Same trick the physics casts use.
const targetSweepInset = 0.001;
const targetBox: AABB3 = {center: {x: 0, y: 0, z: 0}, halfSize: {x: 0, y: 0, z: 0}};

// Distance a sample ray is carried past its aim: the target's bounding-sphere diameter.
let targetSpan = 0;

// The region nothing may be hidden from, and the one the cone of sight takes nothing from (see setProtectedRegion).
let protectedRegion: Readonly<AABB3> = targetBox;
const nearRegion = RoomExposureUtil.getNearRegion();
let targetIsFace = false;

// What the cut through the solid blocks keeps in view (see setSeenBox).
const seenBox = {center: new THREE.Vector3(), halfSize: new THREE.Vector3()};
const seenBounds = new THREE.Box3();
const halfCell = new THREE.Vector3(0.5 * VOXEL_CELL_SIZE, 0.5 * COLLISION_LAYER_HEIGHT, 0.5 * VOXEL_CELL_SIZE);
const pointVecTemp = new THREE.Vector3();

// The room's own floor is of flat tiles, carrying no thickness of their own.
const tileBoxTemp: AABB3 = {center: {x: 0, y: 0, z: 0},
    halfSize: {x: 0.5 * VOXEL_CELL_SIZE, y: 0, z: 0.5 * VOXEL_CELL_SIZE}};

// All of a voxel, with a margin, so that whatever reaches any block of it, or its floor tile, overlaps this.
const columnMargin = 0.01;
const columnBoxTemp: AABB3 = {center: {x: 0, y: 0.5 * MAX_ROOM_Y, z: 0}, halfSize: {
    x: 0.5 * VOXEL_CELL_SIZE + columnMargin, y: 0.5 * MAX_ROOM_Y + columnMargin, z: 0.5 * VOXEL_CELL_SIZE + columnMargin}};

// The cone of sight (see setSightCone): its tip, and how far its base reaches from the camera along x and z for each
// unit of its radius per distance.
const sightConeTip = new THREE.Vector3();
const sightConeAxisTemp = new THREE.Vector3();
let sightConeSpreadX = 0;
let sightConeSpreadZ = 0;

// The plane that bounds the cone, if any: the axis it faces along, where it lies on that axis, and
// which way along the axis is in front of it.
let sightConeBoundAxis: "x" | "y" | "z" | undefined;
let sightConeBoundCoord = 0;
let sightConeBoundSign = 1;

// Whether the cone takes the room's own floor, and the cell whose blocks it leaves alone (-1 if none).
let sightConeTakesFloor = false;
let sightConeSparedRow = -1;
let sightConeSparedCol = -1;

// The target's faces that hold a sample, by direction code (see DIR_VEC_BY_CODE).
const faceIsSampled: boolean[] = DIR_VEC_BY_CODE.map(() => false);

// The part of a box in front of the plane that bounds the cone.
const boxInFrontTemp: AABB3 = {center: {x: 0, y: 0, z: 0}, halfSize: {x: 0, y: 0, z: 0}};

const quadIndicesTemp: number[] = [];
const intersectionsTemp: THREE.Intersection[] = [];

// Cells are carved up to this layer, if any are (see RoomExposureUtil).
let highestCarvableLayer = -1;

export default class OrbitOcclusionHider
{
    private lastSweepCameraPos = new THREE.Vector3();
    private timeSinceLastSweep = 0;

    // Hidden quads tagged with the sweep that last found them, to release stale ones.
    private sweepTagByHiddenQuadIndex: {[quadIndex: number]: number} = {};
    private sweepCount = 0;

    // What is hidden as in the way, but for voxel quads, keyed by `${meshId}/${instanceId}`.
    private hiddenOccluderByKey: {[occluderKey: string]: HiddenOccluder} = {};

    // Whether the camera is over the room and looks down into it, its roof left out (see RoofViewUtil), or is anywhere
    // outside it where solid blocks stand in the view; and what is hidden along with that, keyed likewise.
    private roofIsLeftOut = false;
    private hiddenWithRoofByKey: {[occluderKey: string]: HiddenOccluder} = {};

    // Whether solid blocks stood in the view at the last sweep, and the clear range it went by (see RoomExposureUtil).
    private solidStands = false;
    private clearRange = 0;

    // The objects any of that belongs to, by their ids.
    private hiddenObjectIds: Set<string> = new Set();

    // This sweep's candidates, keyed by object (or geometry without one).
    private candidateByKey: {[candidateKey: string]: OccluderCandidate} = {};

    update(deltaTime: number, camera: THREE.Camera, target: AABB3): void
    {
        this.timeSinceLastSweep += deltaTime;
        camera.getWorldPosition(cameraPos); // Sweeps follow the eased camera, i.e. the rendered one.
        RoomExposureUtil.setNearRegion(target);
        const solidStands = RoomExposureUtil.solidStandsInView();
        // What stands on the roof goes, and comes back, as soon as the roof does.
        const roofIsLeftOut = !roofShownObservable.peek() && (solidStands
            ? !RoomExposureUtil.pointIsInRoomInView(cameraPos) : cameraPos.y > MAX_ROOM_Y);
        // So does a change to the room's settings.
        const clearRange = RoomExposureUtil.getClearRange();
        if (roofIsLeftOut === this.roofIsLeftOut && solidStands === this.solidStands && clearRange === this.clearRange)
        {
            if (this.timeSinceLastSweep < minSweepInterval)
                return;
            if (this.timeSinceLastSweep < maxSweepInterval &&
                cameraPos.distanceToSquared(this.lastSweepCameraPos) < cameraRestDistSqr)
                return;
        }

        this.roofIsLeftOut = roofIsLeftOut;
        this.solidStands = solidStands;
        this.clearRange = clearRange;
        this.timeSinceLastSweep = 0;
        this.lastSweepCameraPos.copy(cameraPos);
        this.sweep(target);
    }

    // Shows everything again (e.g. when the orbit mode ends), leaving nothing hidden behind.
    revealAll(): void
    {
        this.revealVoxelQuads();
        this.revealHiddenMeshOccluders();
        revealOccluders(this.hiddenWithRoofByKey);
        this.hiddenWithRoofByKey = {};
        this.roofIsLeftOut = false;
        this.solidStands = false;
        for (const objectId of this.hiddenObjectIds)
            setEffectsHidden(objectId, false);
        this.hiddenObjectIds.clear();
    }

    private sweep(target: AABB3): void
    {
        const hiddenBefore = this.hiddenObjectIds;
        this.hiddenObjectIds = new Set();

        const room = App.getCurrentRoom();
        // Hidden instances are parked out of the room where rays can't reach them, so reveal before
        // raycasting (cheap on these small meshes).
        this.revealHiddenMeshOccluders();
        this.hideThingsOnRoof(room);
        this.hideWhatIsInTheWay(target, room?.voxelGrid.voxels);
        this.hideEffectsUnderCover(room);

        for (const objectId of hiddenBefore)
        {
            if (!this.hiddenObjectIds.has(objectId))
                setEffectsHidden(objectId, false);
        }
        for (const objectId of this.hiddenObjectIds)
            setEffectsHidden(objectId, true);
    }

    private hideWhatIsInTheWay(target: AABB3, voxels: Voxel[] | undefined): void
    {
        targetCenterPos.set(target.center.x, target.center.y, target.center.z);
        setTargetBox(target);
        setProtectedRegion(target);
        const targetIsExposed = buildSilhouetteSamples(voxels);
        setSightCone(target);

        if (voxels)
            this.hideVoxelQuadsInTheWay(voxels, targetIsExposed);
        if (targetIsExposed)
            this.hideMeshesInTheWay();
    }

    // What stands on the room's roof, or it would hang in the air before the view where that is not drawn. Released by
    // comparison, as the quads are, since there may be much of it. (A part hidden already stays as it is.)
    private hideThingsOnRoof(room: Room | undefined): void
    {
        const hiddenBeforeByKey = this.hiddenWithRoofByKey;
        this.hiddenWithRoofByKey = {};
        if (room != undefined && (this.roofIsLeftOut || RoomExposureUtil.roomIsCovered()))
        {
            for (const objectId in room.objectById)
            {
                const gameObject = ClientObjectManager.getObjectById(objectId);
                if (!objectIsOccluder(gameObject) || !this.objectIsHiddenWithRoof(gameObject))
                    continue;
                this.hiddenObjectIds.add(objectId);
                forEachPartOf(gameObject, (mesh, instanceId) => {
                    const occluder: HiddenOccluder = {mesh, instanceId};
                    setOccluderHidden(occluder, true);
                    this.hiddenWithRoofByKey[getOccluderKey(mesh, instanceId)] = occluder;
                });
            }
        }
        for (const occluderKey in hiddenBeforeByKey)
        {
            if (this.hiddenWithRoofByKey[occluderKey] == undefined)
                setOccluderHidden(hiddenBeforeByKey[occluderKey], false);
        }
    }

    // The wind of a fan that is covered along with the room would still rise over what covers it.
    private hideEffectsUnderCover(room: Room | undefined): void
    {
        if (room == undefined || !RoomExposureUtil.roomIsCovered())
            return;
        for (const objectId in room.objectById)
        {
            const gameObject = ClientObjectManager.getObjectById(objectId);
            if (gameObject?.components.particleEmitter == undefined)
                continue;
            const {x, y, z} = gameObject.params.transform.pos;
            sightRayTemp.direction.set(x, y, z).sub(cameraPos);
            const distance = sightRayTemp.direction.length();
            sightRayTemp.direction.normalize();
            sightRayTemp.origin.copy(cameraPos);
            if (ClientVoxelQueryUtil.getSightDistanceAlongRay(sightRayTemp) < distance)
                this.hiddenObjectIds.add(objectId);
        }
    }

    // Voxel geometry

    private hideVoxelQuadsInTheWay(voxels: Voxel[], targetIsExposed: boolean): void
    {
        quadIndicesTemp.length = 0;
        highestCarvableLayer = this.solidStands ? RoomExposureUtil.getHighestLayerInView() : -1;
        RoomExposureUtil.beginCarving();
        // No exposed part of the target (camera inside it, or all visible faces buried): nothing hides it but solid blocks.
        if (targetIsExposed)
            collectQuadIndicesInTheWay(voxels);
        if (this.solidStands)
            carveSolidInTheWay(voxels);
        RoomExposureUtil.endCarving();
        if (this.roofIsLeftOut && RoomExposureUtil.roomIsCovered())
            collectQuadIndicesAroundCeilingHoles(voxels);

        // Release by comparison instead of unhiding everything first, which would rewrite the whole
        // voxel instance buffer every sweep.
        ++this.sweepCount;
        for (let i = 0; i < quadIndicesTemp.length; ++i)
        {
            const quadIndex = quadIndicesTemp[i];
            if (this.sweepTagByHiddenQuadIndex[quadIndex] == undefined)
                setVoxelQuadHidden(quadIndex, true);
            this.sweepTagByHiddenQuadIndex[quadIndex] = this.sweepCount;
        }
        for (const quadIndex in this.sweepTagByHiddenQuadIndex)
        {
            if (this.sweepTagByHiddenQuadIndex[quadIndex] !== this.sweepCount)
            {
                setVoxelQuadHidden(Number(quadIndex), false);
                delete this.sweepTagByHiddenQuadIndex[quadIndex];
            }
        }
    }

    private revealVoxelQuads(): void
    {
        for (const quadIndex in this.sweepTagByHiddenQuadIndex)
            setVoxelQuadHidden(Number(quadIndex), false);
        this.sweepTagByHiddenQuadIndex = {};
        RoomExposureUtil.clearCarving();
    }

    // Other geometry

    private hideMeshesInTheWay(): void
    {
        this.candidateByKey = {};
        for (let i = 0; i < numSamples; ++i)
            this.collectCandidatesInFrontOf(silhouetteSamples[i], i);
        this.collectCandidatesInSightCone();

        for (const candidateKey in this.candidateByKey)
        {
            const candidate = this.candidateByKey[candidateKey];
            if (!candidate.inSightCone && candidate.numSamplesBlocked < minBlockedSamples)
                continue; // Barely in the way of anything: not worth emptying its place in the room.
            if (candidate.gameObject.config.attachment != undefined &&
                !this.restsOnHiddenBlock(candidate.gameObject))
            {
                continue; // Part of a face that is left standing.
            }

            // Every part, and not just the one a ray hit.
            this.hiddenObjectIds.add(candidate.gameObject.params.objectId);
            if (candidate.mesh != undefined)
                this.hideOccluder(candidate.mesh, candidate.instanceId);
            forEachPartOf(candidate.gameObject, (mesh, instanceId) => this.hideOccluder(mesh, instanceId));
        }
    }

    // No ray is cast through the cone, so what reaches into it is found by its collider.
    private collectCandidatesInSightCone(): void
    {
        const room = App.getCurrentRoom();
        if (room == undefined)
            return;

        for (const objectId in room.objectById)
        {
            const gameObject = ClientObjectManager.getObjectById(objectId);
            if (!objectIsOccluder(gameObject) || this.objectIsHiddenWithRoof(gameObject))
                continue;
            const colliderState = PhysicsColliderStateUtil.getObjectColliderState(
                gameObject.params.objectTypeIndex, gameObject.params.transform);
            if (colliderState == undefined ||
                !sightConeReaches(colliderState.hitbox, ORBIT_SIGHT_CONE_RADIUS_PER_DISTANCE) ||
                Geometry3DUtil.AABBsOverlap(nearRegion, colliderState.hitbox))
            {
                continue;
            }

            const candidate = this.candidateByKey[objectId];
            if (candidate != undefined)
                candidate.inSightCone = true;
            else
            {
                this.candidateByKey[objectId] = {mesh: undefined, instanceId: -1, gameObject,
                    numSamplesBlocked: 0, lastSampleIndexBlocked: -1, inSightCone: true};
            }
        }
    }

    // Whether this sweep hid any block the object rests on. An attached object goes only along with one, or
    // samples a hair from its face (the floor at the foot of its wall) would take it off a wall left standing.
    private restsOnHiddenBlock(gameObject: GameObject): boolean
    {
        let found = false;
        ObjectAttachmentUtil.forEachSupportingBlock(gameObject.params.objectTypeIndex, gameObject.params.transform,
            (row, col, collisionLayer) => {
                found = this.blockIsHidden(row, col, collisionLayer);
                return !found;
            });
        return found;
    }

    // The layer under the layer range asks about the room's own floor under the cell.
    private blockIsHidden(row: number, col: number, collisionLayer: number): boolean
    {
        if (collisionLayer < COLLISION_LAYER_MIN)
            return this.sweepTagByHiddenQuadIndex[VoxelQueryUtil.getFloorVoxelQuadIndex(row, col)] != undefined;

        const firstQuadIndex = VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(row, col, collisionLayer);
        if (firstQuadIndex < 0)
            return false;
        for (let i = 0; i < NUM_VOXEL_QUADS_PER_COLLISION_LAYER; ++i)
        {
            if (this.sweepTagByHiddenQuadIndex[firstQuadIndex + i] != undefined)
                return true;
        }
        return false;
    }

    private collectCandidatesInFrontOf(sample: THREE.Vector3, sampleIndex: number): void
    {
        // Voxel quads are excluded; the grid sweep handled them (see CameraUtil).
        CameraUtil.castBetweenPoints(cameraPos, sample, intersectionsTemp);

        for (const intersection of intersectionsTemp)
        {
            const mesh = intersection.object as THREE.Mesh;
            const instanceId = (intersection.instanceId != undefined) ? intersection.instanceId : -1;
            const gameObject = CameraUtil.getObjectFromIntersection(intersection);

            if (!objectIsOccluder(gameObject) || objectIsProtected(gameObject) || this.objectIsHiddenWithRoof(gameObject))
                continue;

            this.creditBlockedSample(mesh, instanceId, gameObject, sampleIndex);
        }
    }

    private objectIsHiddenWithRoof(gameObject: GameObject): boolean
    {
        if (!objectIsOnRoof(gameObject))
            return false;
        const {x, z} = gameObject.params.transform.pos;
        return this.roofIsLeftOut || (RoomExposureUtil.roomIsCovered() && !RoomExposureUtil.cellIsNear(
            VoxelQueryUtil.getVoxelRowFromWorldZ(z), VoxelQueryUtil.getVoxelColFromWorldX(x), COLLISION_LAYER_MAX));
    }

    // Per-object accounting, so multi-part objects are judged as a whole and a sample through two parts
    // counts once.
    private creditBlockedSample(mesh: THREE.Mesh, instanceId: number,
        gameObject: GameObject, sampleIndex: number): void
    {
        const candidateKey = gameObject.params.objectId;
        const candidate = this.candidateByKey[candidateKey];
        if (candidate == undefined)
        {
            this.candidateByKey[candidateKey] = {mesh, instanceId, gameObject,
                numSamplesBlocked: 1, lastSampleIndexBlocked: sampleIndex, inSightCone: false};
        }
        else if (candidate.lastSampleIndexBlocked !== sampleIndex)
        {
            candidate.lastSampleIndexBlocked = sampleIndex;
            ++candidate.numSamplesBlocked;
        }
    }

    private hideOccluder(mesh: THREE.Mesh, instanceId: number): void
    {
        const occluderKey = getOccluderKey(mesh, instanceId);
        if (this.hiddenOccluderByKey[occluderKey] != undefined)
            return; // Already hidden, by an earlier sample of this same sweep.

        const occluder: HiddenOccluder = {mesh, instanceId};
        setOccluderHidden(occluder, true);
        this.hiddenOccluderByKey[occluderKey] = occluder;
    }

    private revealHiddenMeshOccluders(): void
    {
        revealOccluders(this.hiddenOccluderByKey);
        this.hiddenOccluderByKey = {};
    }
}

// Every part an object is drawn by, and its label.
function forEachPartOf(gameObject: GameObject, visit: (mesh: THREE.Mesh, instanceId: number) => void): void
{
    const visitInstance = (instancedMeshId: string, instanceId: number) => {
        const mesh = MeshFactory.getMesh(instancedMeshId);
        if (mesh)
            visit(mesh, instanceId);
    };

    // A mesh of the object's own, which is not instanced, goes by the object's id (see CameraUtil).
    const ownMesh = MeshFactory.getMesh(gameObject.params.objectId);
    if (ownMesh)
        visit(ownMesh, -1);

    const composer = gameObject.components.instancedMeshComposer as InstancedMeshComposer | undefined;
    composer?.forEachInstance(visitInstance);

    const labelText = gameObject.components.labelText as LabelText | undefined;
    labelText?.forEachInstance(visitInstance);

    gameObject.forEachOwnedInstance(visitInstance);
}

// What an object shows besides its parts: a fan's blades and wind, a cannon's sleep. Nothing for one gone meanwhile.
function setEffectsHidden(objectId: string, hidden: boolean): void
{
    const components = ClientObjectManager.getObjectById(objectId)?.components;
    (components?.animatedSprite as AnimatedSprite | undefined)?.setHidden(hidden);
    (components?.particleEmitter as ParticleEmitter | undefined)?.setHidden(hidden);
}

// The volume the sweep clears a path for, held a hair inside the target itself (see above).
function setTargetBox(target: AABB3): void
{
    targetBox.center.x = target.center.x;
    targetBox.center.y = target.center.y;
    targetBox.center.z = target.center.z;
    targetBox.halfSize.x = Math.max(0, target.halfSize.x - targetSweepInset);
    targetBox.halfSize.y = Math.max(0, target.halfSize.y - targetSweepInset);
    targetBox.halfSize.z = Math.max(0, target.halfSize.z - targetSweepInset);

    targetSpan = 2 * Math.hypot(targetBox.halfSize.x, targetBox.halfSize.y, targetBox.halfSize.z);
}

// The protected region. A selected face protects all that is near it (see RoomExposureUtil), since its wall and
// anything hung on it are what the user is inspecting. Any other target (character, prop, step point) protects only
// its own volume: what is near it is spared by the cone alone, and hidden where it covers the target, or a wall
// beside a character would hide them. Embedding is handled by sample exposure instead.
function setProtectedRegion(target: AABB3): void
{
    // (A face is framed by its block, or by its tile, which has no height; see WorldSpaceSelectionUtil.)
    const {x, y, z} = target.halfSize;
    targetIsFace = x == halfCell.x && z == halfCell.z && (y == 0 || y == halfCell.y);
    protectedRegion = targetIsFace ? nearRegion : targetBox;
}

// Whether a point lies inside a block of the room. Outside the room counts as open.
function pointIsInBlock(voxels: Voxel[] | undefined, x: number, y: number, z: number): boolean
{
    const collisionLayer = VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(y);
    if (voxels == undefined ||
        collisionLayer < COLLISION_LAYER_MIN || collisionLayer > COLLISION_LAYER_MAX)
        return false;

    const row = VoxelQueryUtil.getVoxelRowFromWorldZ(z);
    const col = VoxelQueryUtil.getVoxelColFromWorldX(x);
    const voxel = VoxelQueryUtil.getVoxel(voxels, row, col);
    return voxel != undefined && VoxelQueryUtil.isVoxelBlockPresent(voxel, collisionLayer);
}

// Per-type OrbitOccluder declaration; object-less geometry is never hidden.
function objectIsOccluder(gameObject: GameObject | undefined): gameObject is GameObject
{
    return gameObject != undefined && gameObject.components.orbitOccluder != undefined;
}

// (By the middle of the roof's blocks, since a stored height is a hair off.)
function objectIsOnRoof(gameObject: GameObject): boolean
{
    const {pos, dir} = gameObject.params.transform;
    return dir.y > 0 && pos.y > MAX_ROOM_Y - 0.5 * COLLISION_LAYER_HEIGHT;
}

// Voxel columns are asked per column, of the object that draws it (see VoxelGameObject).
function voxelIsOccluder(voxel: Voxel): boolean
{
    return objectIsOccluder(ClientObjectManager.getObjectById(voxel.gameObjectId));
}

// Whether the object's volume reaches into the protected region.
function objectIsProtected(gameObject: GameObject | undefined): boolean
{
    if (gameObject == undefined)
        return false;

    const colliderState = PhysicsColliderStateUtil.getObjectColliderState(
        gameObject.params.objectTypeIndex, gameObject.params.transform);
    if (colliderState == undefined) // Nothing solid to speak of, so nothing to protect.
        return false;
    return Geometry3DUtil.AABBsOverlap(protectedRegion, colliderState.hitbox);
}

// Adds the quads worth hiding to quadIndicesTemp. Where solid blocks stand in the view, the cell of each is carved as
// well, since a block left standing without its faces is a hole.
function collectQuadIndicesInTheWay(voxels: Voxel[]): void
{
    // Only the columns the swept target passes over, or the cone of sight reaches, can hold anything in the way.
    const {center, halfSize} = targetBox;
    const reachX = Math.max(halfSize.x, ORBIT_SIGHT_CONE_RADIUS_PER_DISTANCE * sightConeSpreadX);
    const reachZ = Math.max(halfSize.z, ORBIT_SIGHT_CONE_RADIUS_PER_DISTANCE * sightConeSpreadZ);
    forEachVoxelWithin(voxels,
        Math.min(center.x - halfSize.x, cameraPos.x - reachX), Math.max(center.x + halfSize.x, cameraPos.x + reachX),
        Math.min(center.z - halfSize.z, cameraPos.z - reachZ), Math.max(center.z + halfSize.z, cameraPos.z + reachZ),
        collectQuadIndicesInTheWayOfVoxel);
}

function forEachVoxelWithin(voxels: Voxel[], minX: number, maxX: number, minZ: number, maxZ: number,
    visit: (voxel: Voxel, row: number, col: number) => void): void
{
    const minRow = Math.max(0, VoxelQueryUtil.getVoxelRowFromWorldZ(minZ));
    const maxRow = Math.min(NUM_VOXEL_ROWS - 1, VoxelQueryUtil.getVoxelRowFromWorldZ(maxZ));
    const minCol = Math.max(0, VoxelQueryUtil.getVoxelColFromWorldX(minX));
    const maxCol = Math.min(NUM_VOXEL_COLS - 1, VoxelQueryUtil.getVoxelColFromWorldX(maxX));
    for (let row = minRow; row <= maxRow; ++row)
    {
        for (let col = minCol; col <= maxCol; ++col)
        {
            const voxel = VoxelQueryUtil.getVoxel(voxels, row, col);
            if (voxel != undefined)
                visit(voxel, row, col);
        }
    }
}

function collectQuadIndicesInTheWayOfVoxel(voxel: Voxel, row: number, col: number): void
{
    const coneSparesBlocks = sightConeSparedRow >= 0 &&
        Math.abs(row - sightConeSparedRow) <= 1 && Math.abs(col - sightConeSparedCol) <= 1;
    columnBoxTemp.center.x = tileBoxTemp.center.x = VoxelQueryUtil.getWorldXAtVoxelColCenter(col);
    columnBoxTemp.center.z = tileBoxTemp.center.z = VoxelQueryUtil.getWorldZAtVoxelRowCenter(row);

    // Most voxels are clear of both, and none of their blocks is asked about.
    const coneReachesVoxel = !coneSparesBlocks && sightConeReaches(columnBoxTemp, ORBIT_SIGHT_CONE_RADIUS_PER_DISTANCE);
    const targetSweepReachesVoxel = targetSweepReaches(columnBoxTemp) ||
        Geometry3DUtil.AABBsOverlap(targetBox, columnBoxTemp);
    const coneTakesFloor = sightConeTakesFloor && !Geometry3DUtil.AABBsOverlap(nearRegion, tileBoxTemp) &&
        wholeSightConeReaches(tileBoxTemp, ORBIT_SIGHT_CONE_RADIUS_PER_DISTANCE);
    if ((!coneReachesVoxel && !targetSweepReachesVoxel && !coneTakesFloor) || !voxelIsOccluder(voxel))
        return;

    // A blocking block hides all its faces, for a clean opening.
    for (let collisionLayer = COLLISION_LAYER_MIN; collisionLayer <= COLLISION_LAYER_MAX; ++collisionLayer)
    {
        // Most blocks are buried among others and draw nothing, so they are asked nothing further.
        const firstQuadIndex = VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(row, col, collisionLayer);
        if (!VoxelQueryUtil.isVoxelBlockPresent(voxel, collisionLayer) || !blockIsDrawn(firstQuadIndex))
            continue;

        const blockBox = VoxelQueryUtil.getVoxelBlockBox(row, col, collisionLayer);
        // Part of what the orbit is looking at, rather than something in its way.
        if (Geometry3DUtil.AABBsOverlap(protectedRegion, blockBox))
            continue;
        const inSightCone = coneReachesVoxel && !Geometry3DUtil.AABBsOverlap(nearRegion, blockBox) &&
            sightConeReaches(blockBox, ORBIT_SIGHT_CONE_RADIUS_PER_DISTANCE);
        if (!inSightCone && !(targetSweepReachesVoxel && boxIsInTheWay(blockBox)))
            continue;

        if (collisionLayer <= highestCarvableLayer)
            RoomExposureUtil.carve(row, col, collisionLayer);
        for (let i = 0; i < NUM_VOXEL_QUADS_PER_COLLISION_LAYER; ++i)
            collectQuadIndexIfDrawn(firstQuadIndex + i);
    }

    // The room's own floor, which the orbit reaches under.
    const floorQuadIndex = VoxelQueryUtil.getFloorVoxelQuadIndex(row, col);
    if (quadIsDrawn(floorQuadIndex) && !Geometry3DUtil.AABBsOverlap(protectedRegion, tileBoxTemp) &&
        (coneTakesFloor || (targetSweepReachesVoxel && boxIsInTheWay(tileBoxTemp))))
    {
        quadIndicesTemp.push(floorQuadIndex);
        if (highestCarvableLayer >= COLLISION_LAYER_MIN)
            RoomExposureUtil.carve(row, col, COLLISION_LAYER_MIN);
    }
}

// Cuts through the solid blocks that stand in the view: around the line of sight, by a cone of a width of its own, and
// before everything open near the target, which they would hide from the view though nothing else there is hidden. A
// carved block keeps the faces it turns to the open, which don't show from behind, so the cut shows what would be seen
// there if the solid blocks weren't drawn.
function carveSolidInTheWay(voxels: Voxel[]): void
{
    setSeenBox(voxels);
    const {center, halfSize} = seenBox;
    const reachX = ORBIT_SOLID_CUT_RADIUS_PER_DISTANCE * sightConeSpreadX;
    const reachZ = ORBIT_SOLID_CUT_RADIUS_PER_DISTANCE * sightConeSpreadZ;
    forEachVoxelWithin(voxels,
        Math.min(center.x - halfSize.x, cameraPos.x - reachX), Math.max(center.x + halfSize.x, cameraPos.x + reachX),
        Math.min(center.z - halfSize.z, cameraPos.z - reachZ), Math.max(center.z + halfSize.z, cameraPos.z + reachZ),
        carveSolidInTheWayOfVoxel);
}

// The box around the target and every open cell near it.
function setSeenBox(voxels: Voxel[]): void
{
    const {center, halfSize} = nearRegion;
    const lowestLayer = Math.max(COLLISION_LAYER_MIN,
        VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(center.y - halfSize.y));
    const highestLayer = Math.min(highestCarvableLayer,
        VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(center.y + halfSize.y));
    seenBounds.makeEmpty();
    forEachVoxelWithin(voxels, center.x - halfSize.x, center.x + halfSize.x, center.z - halfSize.z, center.z + halfSize.z,
        (voxel, row, col) => {
            for (let collisionLayer = lowestLayer; collisionLayer <= highestLayer; ++collisionLayer)
            {
                if (!VoxelQueryUtil.isVoxelBlockPresent(voxel, collisionLayer))
                {
                    seenBounds.expandByPoint(pointVecTemp.set(VoxelQueryUtil.getWorldXAtVoxelColCenter(col),
                        VoxelQueryUtil.getWorldYAtVoxelCollisionLayerCenter(collisionLayer),
                        VoxelQueryUtil.getWorldZAtVoxelRowCenter(row)));
                }
            }
        });
    seenBounds.expandByVector(halfCell);

    // (A flat target gets a hair of height, and with it the cell it is the floor or the roof of.)
    const {x, y, z} = targetBox.halfSize;
    const targetReach = pointVecTemp.set(x, Math.max(y, targetSweepInset), z);
    seenBounds.expandByPoint(sampleDestTemp.subVectors(targetCenterPos, targetReach));
    seenBounds.expandByPoint(sampleDestTemp.addVectors(targetCenterPos, targetReach));
    seenBounds.getCenter(seenBox.center);
    seenBounds.getSize(seenBox.halfSize).multiplyScalar(0.5);
}

function carveSolidInTheWayOfVoxel(voxel: Voxel, row: number, col: number): void
{
    columnBoxTemp.center.x = VoxelQueryUtil.getWorldXAtVoxelColCenter(col);
    columnBoxTemp.center.z = VoxelQueryUtil.getWorldZAtVoxelRowCenter(row);
    const hidesWhatIsSeen = Geometry3DUtil.pyramidReachesAABB(cameraPos, seenBox, columnBoxTemp);
    const inSightCone = sightConeReaches(columnBoxTemp, ORBIT_SOLID_CUT_RADIUS_PER_DISTANCE);
    if (!hidesWhatIsSeen && !inSightCone)
        return;

    const isOnWall = row == 0 || row == NUM_VOXEL_ROWS - 1 || col == 0 || col == NUM_VOXEL_COLS - 1;
    for (let collisionLayer = COLLISION_LAYER_MIN; collisionLayer <= highestCarvableLayer; ++collisionLayer)
    {
        // An open cell is carved only where something may be drawn over it: on the sides of the room.
        if (!VoxelQueryUtil.isVoxelBlockPresent(voxel, collisionLayer) && !isOnWall &&
            collisionLayer != COLLISION_LAYER_MIN && collisionLayer != highestCarvableLayer)
            continue;
        const cellBox = VoxelQueryUtil.getVoxelBlockBox(row, col, collisionLayer);
        if ((hidesWhatIsSeen && Geometry3DUtil.pyramidReachesAABB(cameraPos, seenBox, cellBox)) ||
            (inSightCone && sightConeReaches(cellBox, ORBIT_SOLID_CUT_RADIUS_PER_DISTANCE)))
        {
            RoomExposureUtil.carve(row, col, collisionLayer);
        }
    }
}

// The sides of the ceiling's holes, which would stand over a room that is all covered (see RoomSolidSystem) while the
// roof is left out.
function collectQuadIndicesAroundCeilingHoles(voxels: Voxel[]): void
{
    for (const {row, col} of voxels)
    {
        if (RoomExposureUtil.cellIsNear(row, col, COLLISION_LAYER_MAX))
            continue;
        // (A block's underside and its top come before its sides.)
        const firstQuadIndex = VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(row, col, COLLISION_LAYER_MAX);
        for (let i = 2; i < NUM_VOXEL_QUADS_PER_COLLISION_LAYER; ++i)
            collectQuadIndexIfDrawn(firstQuadIndex + i);
    }
}

// Only drawn faces have anything to hide (see VoxelQuadInstanceUtil).
function quadIsDrawn(quadIndex: number): boolean
{
    return VoxelQuadInstanceUtil.getInstanceId(quadIndex) >= 0;
}

function collectQuadIndexIfDrawn(quadIndex: number): void
{
    if (quadIsDrawn(quadIndex))
        quadIndicesTemp.push(quadIndex);
}

// Whether any face of the block whose quads start at the given one is drawn.
function blockIsDrawn(firstQuadIndex: number): boolean
{
    for (let i = 0; i < NUM_VOXEL_QUADS_PER_COLLISION_LAYER; ++i)
    {
        if (quadIsDrawn(firstQuadIndex + i))
            return true;
    }
    return false;
}

// A box sweep toward the camera cheaply rejects most blocks; survivors are tested against samples,
// since the sweep keeps the target's full width all the way to the camera and over-condemns.
function boxIsInTheWay(box: AABB3): boolean
{
    if (!targetSweepReaches(box))
        return false;

    let numSamplesBlocked = 0;
    for (let i = 0; i < numSamples; ++i)
    {
        if (traceToCameraHits(silhouetteSamples[i], box))
        {
            if (++numSamplesBlocked >= minBlockedSamples)
                return true;
        }
        else if (numSamplesBlocked + numSamples - i - 1 < minBlockedSamples)
            return false; // Too few samples left over for this one to make up the difference.
    }
    return false;
}

// Whether the target, swept toward the camera, runs into a box. Never one it lies against from the start,
// as a flat target (the room's own floor) does a block standing on it.
function targetSweepReaches(box: AABB3): boolean
{
    return Geometry3DUtil.castAABBAgainstAABB(targetBox, cameraPos, box).hitNormal != undefined;
}

// Traced from the sample outward, so the target's own surface and flush neighbours count as touched,
// not hit.
function traceToCameraHits(sample: THREE.Vector3, box: AABB3): boolean
{
    pointTemp.center.x = sample.x;
    pointTemp.center.y = sample.y;
    pointTemp.center.z = sample.z;
    return Geometry3DUtil.castAABBAgainstAABB(pointTemp, cameraPos, box).hitNormal != undefined;
}

// The cone of sight: its tip at the orbit's pivot and its base at the camera, widening on the way by
// ORBIT_SIGHT_CONE_RADIUS_PER_DISTANCE. What reaches into it is in the way, however little of the target it covers,
// unless it is near the target. (The cut through solid blocks is the same cone, at a width of its own.)
// - The plane of the target's face it leaves through (the first one holding a sample) bounds it. Nothing behind
//   the face being looked at stands in front of it: what lies there is that face's own wall or floor, running on
//   toward the camera with the pivot inside it.
// - It takes the room's own floor only from under it, where that lies between the camera and the room (from inside,
//   a tile has nothing behind it to uncover), and never where the target itself lies in it.
// - Where the target is a tile of it, the blocks over that and against its sides are left to the samples: the tip
//   lies at their foot, so the cone would take them from any view along them.
function setSightCone(target: AABB3): void
{
    OrbitCameraPose.getPivot(target, sightConeTip);

    // The base is a disc facing down the cone's axis, so it reaches least along an axis the cone runs along.
    const axisVec = sightConeAxisTemp.subVectors(cameraPos, sightConeTip);
    sightConeSpreadX = Math.hypot(axisVec.y, axisVec.z);
    sightConeSpreadZ = Math.hypot(axisVec.x, axisVec.y);

    sightConeBoundAxis = undefined;
    let nearestCrossing = Infinity;
    for (let code = 0; code < faceIsSampled.length; ++code)
    {
        if (!faceIsSampled[code])
            continue;
        const normal = DIR_VEC_BY_CODE[code];
        const axis = (normal.x != 0) ? "x" : (normal.y != 0) ? "y" : "z";
        // A face of no size (a point's) has nothing behind it.
        if ((axis != "x" && target.halfSize.x == 0) || (axis != "y" && target.halfSize.y == 0) ||
            (axis != "z" && target.halfSize.z == 0))
        {
            continue;
        }

        // The target's own face rather than the inset one the samples lie on, which the blocks level with
        // the face would stand out in front of.
        const coord = target.center[axis] + normal[axis] * target.halfSize[axis];
        // How far along the way from the tip to the camera the face's plane is crossed.
        const crossing = (coord - sightConeTip[axis]) / axisVec[axis];
        if (crossing < nearestCrossing)
        {
            nearestCrossing = crossing;
            sightConeBoundAxis = axis;
            sightConeBoundCoord = coord;
            sightConeBoundSign = normal[axis];
        }
    }

    const targetIsTile = (sightConeBoundAxis == "y" && target.halfSize.y == 0);
    sightConeTakesFloor = cameraPos.y < 0 && !targetIsTile;
    sightConeSparedRow = targetIsTile ? VoxelQueryUtil.getVoxelRowFromWorldZ(target.center.z) : -1;
    sightConeSparedCol = targetIsTile ? VoxelQueryUtil.getVoxelColFromWorldX(target.center.x) : -1;
}

// Whether a box reaches into the cone of sight: the part of it in front of the plane that bounds the cone.
function sightConeReaches(box: AABB3, radiusPerDistance: number): boolean
{
    const axis = sightConeBoundAxis;
    if (axis == undefined)
        return wholeSightConeReaches(box, radiusPerDistance);

    // How far the box comes out in front of the plane, and how thick the part of it there is.
    const front = sightConeBoundSign * (box.center[axis] - sightConeBoundCoord) + box.halfSize[axis];
    if (front <= 0)
        return false;
    const depth = Math.min(front, 2 * box.halfSize[axis]);

    boxInFrontTemp.center.x = box.center.x;
    boxInFrontTemp.center.y = box.center.y;
    boxInFrontTemp.center.z = box.center.z;
    boxInFrontTemp.halfSize.x = box.halfSize.x;
    boxInFrontTemp.halfSize.y = box.halfSize.y;
    boxInFrontTemp.halfSize.z = box.halfSize.z;
    boxInFrontTemp.center[axis] = sightConeBoundCoord + sightConeBoundSign * (front - 0.5 * depth);
    boxInFrontTemp.halfSize[axis] = 0.5 * depth;
    return wholeSightConeReaches(boxInFrontTemp, radiusPerDistance);
}

// Whether a box reaches into the cone of sight, whatever bounds it.
function wholeSightConeReaches(box: AABB3, radiusPerDistance: number): boolean
{
    return Geometry3DUtil.coneReachesAABB(sightConeTip, cameraPos, radiusPerDistance, box);
}

// Aims a grid over the target's silhouette and moves each aim onto the target's surface along the
// camera ray. Aims that miss, or land on faces walled off by protected geometry, are dropped (a line
// from a buried face would carry off the wall). Returns false if nothing is left (including when the
// camera is inside the target).
function buildSilhouetteSamples(voxels: Voxel[] | undefined): boolean
{
    numSamples = 0;
    faceIsSampled.fill(false);

    forwardTemp.subVectors(targetCenterPos, cameraPos);
    if (forwardTemp.lengthSq() < NEAR_EPSILON)
        return false;
    forwardTemp.normalize();

    rightTemp.crossVectors(forwardTemp, DIRECTION_VECTORS["+y"]);
    if (rightTemp.lengthSq() < NEAR_EPSILON) // Looking straight down the vertical axis.
        rightTemp.copy(DIRECTION_VECTORS["+x"]);
    rightTemp.normalize();
    upTemp.crossVectors(rightTemp, forwardTemp);

    const rightRadius = silhouetteRadius(rightTemp);
    const upRadius = silhouetteRadius(upTemp);
    for (let column = 0; column < numSilhouetteColumns; ++column)
    {
        const u = silhouetteOffset(column, numSilhouetteColumns, rightRadius);
        for (let row = 0; row < numSilhouetteRows; ++row)
        {
            const v = silhouetteOffset(row, numSilhouetteRows, upRadius);
            const sample = silhouetteSamples[numSamples];
            sample.copy(targetCenterPos).addScaledVector(rightTemp, u).addScaledVector(upTemp, v);

            if (placeSampleOnTarget(sample, voxels))
                ++numSamples;
        }
    }

    minBlockedSamples = Math.max(1, Math.ceil(numSamples * minBlockedSampleRatio));
    return numSamples > 0;
}

// Moves an aim onto the target surface. Aims lie on a plane through the target centre, part of which
// is in front of the surface (e.g. a tilted silhouette), so the ray is extended by the target span
// before looking for the entry point. Returns whether the sample counts.
function placeSampleOnTarget(sample: THREE.Vector3, voxels: Voxel[] | undefined): boolean
{
    pointTemp.center.x = cameraPos.x;
    pointTemp.center.y = cameraPos.y;
    pointTemp.center.z = cameraPos.z;

    sampleRayTemp.subVectors(sample, cameraPos);
    const distToAim = sampleRayTemp.length();
    if (distToAim < NEAR_EPSILON) // The camera sits on the aim: no direction to look along.
        return false;
    sampleRayTemp.multiplyScalar(1 + targetSpan / distToAim);
    sampleDestTemp.addVectors(cameraPos, sampleRayTemp);

    const hit = Geometry3DUtil.castAABBAgainstAABB(pointTemp, sampleDestTemp, targetBox);
    if (hit.hitNormal == undefined)
        return false; // The aim went wide of the target, so it speaks for no part of it.

    sample.copy(cameraPos).addScaledVector(sampleRayTemp, hit.hitRayScale);
    if (!faceIsExposed(sample, hit.hitNormal, voxels))
        return false;
    faceIsSampled[DirUtil.dirVecToCode(hit.hitNormal)] = true;
    return true;
}

// Whether a sample's face could ever be visible. Checked just outside the face. Buried means covered by another block,
// for a block, and otherwise by geometry that stays (a picture's host wall, a block the sweep never reaches); a
// character's back against a wall still counts, since clearing that wall is the point.
function faceIsExposed(sample: THREE.Vector3, faceNormal: Vec3, voxels: Voxel[] | undefined): boolean
{
    const x = sample.x + faceNormal.x * exposureProbeDist;
    const y = sample.y + faceNormal.y * exposureProbeDist;
    const z = sample.z + faceNormal.z * exposureProbeDist;
    if (voxels == undefined || !pointIsInBlock(voxels, x, y, z))
        return true;
    if (targetIsFace)
        return false;

    const row = VoxelQueryUtil.getVoxelRowFromWorldZ(z);
    const col = VoxelQueryUtil.getVoxelColFromWorldX(x);
    const collisionLayer = VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(y);
    const blockBox = VoxelQueryUtil.getVoxelBlockBox(row, col, collisionLayer);
    return !Geometry3DUtil.AABBsOverlap(protectedRegion, blockBox) && targetSweepReaches(blockBox);
}

// Half-width of the target along a camera axis (world-axis half-sizes would over-aim at edge-on
// targets).
function silhouetteRadius(axis: THREE.Vector3): number
{
    return Math.abs(axis.x) * targetBox.halfSize.x +
        Math.abs(axis.y) * targetBox.halfSize.y +
        Math.abs(axis.z) * targetBox.halfSize.z;
}

// Aims at cell centres so each sample represents an equal share and stays off the rim.
function silhouetteOffset(sampleIndex: number, numSamples: number, radius: number): number
{
    return radius * (2 * (sampleIndex + 0.5) / numSamples - 1);
}

// Quads not on show have no instance to hide (see VoxelQuadInstanceUtil).
function setVoxelQuadHidden(quadIndex: number, hidden: boolean): void
{
    const instanceId = VoxelQuadInstanceUtil.getInstanceId(quadIndex);
    if (instanceId < 0)
        return;
    InstancedMeshGraphics.setInstanceHidden(
        ClientVoxelQueryUtil.getVoxelInstancedMeshId(), instanceId, hidden);
}

function getOccluderKey(mesh: THREE.Mesh, instanceId: number): string
{
    return `${mesh.name}/${instanceId}`;
}

function revealOccluders(occluderByKey: {[occluderKey: string]: HiddenOccluder}): void
{
    for (const occluderKey in occluderByKey)
        setOccluderHidden(occluderByKey[occluderKey], false);
}

function setOccluderHidden(occluder: HiddenOccluder, hidden: boolean): void
{
    if (occluder.instanceId < 0)
        occluder.mesh.visible = !hidden;
    else // Hiding the mesh itself would take every other instance drawn from it down as well.
        InstancedMeshGraphics.setInstanceHidden(occluder.mesh.name, occluder.instanceId, hidden);
}
