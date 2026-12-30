import * as THREE from "three";
import GraphicsManager from "../graphicsManager";
import AABB3 from "../../../shared/math/types/aabb3";
import NumUtil from "../../../shared/math/util/numUtil";
import PhysicsColliderStateUtil from "../../../shared/physics/util/physicsColliderStateUtil";
import SelectionKind from "../types/gizmo/selectionKind";
import Voxel from "../../../shared/voxel/types/voxel";
import VoxelQueryUtil from "../../../shared/voxel/util/voxelQueryUtil";
import { cameraModeObservable, gameModeObservable, manualSelectionObservable, objectSelectionObservable,
    orbitCameraAnglesObservable, orbitCameraTargetOverrideObservable,
    voxelQuadSelectionObservable } from "../../system/clientObservables";
import { COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, MAX_ROOM_Y, NEAR_EPSILON,
    VOXEL_CELL_SIZE } from "../../../shared/system/sharedConstants";
import ObjectSelection from "../types/gizmo/objectSelection";
import VoxelQuadSelection from "../types/gizmo/voxelQuadSelection";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import ObjectHit from "../types/objectHit";
import Vec3 from "../../../shared/math/types/vec3";

const voxelTypeIndex = ObjectTypeConfigMap.getIndexByType("Voxel");

// Framing size for collider-less objects.
const defaultObjectHalfSize = {x: 0.5, y: 0.5, z: 0.5};

// A bare point has no extent; the minimum distance decides the framing.
const pointTargetHalfSize = {x: 0, y: 0, z: 0};

// Minimum orbit distance for in-place edits, so the surrounding wall and room stay in view.
const SELECTION_ORBIT_MIN_DISTANCE = 5;

let orbitTargetHeld = false;

// The copy the orbit is held on meanwhile, if it was orbiting when the hold began.
let heldOrbitTarget: AABB3 | null = null;

// How little is left of a turn of the held view for it to count as made (in radians).
const TURN_TOLERANCE = 1e-6;

const cameraPosTemp = new THREE.Vector3();
const viewRightTemp = new THREE.Vector3();
const orbitDirTemp = new THREE.Vector3();
const facingTemp = new THREE.Vector3();
const turnAxisTemp = new THREE.Vector3();

// The current selection (one voxel quad or one object) and the camera's response to it. The camera
// is pointed from here, not per selection, because replacing a selection is two changes and only the
// outcome matters.

export default class WorldSpaceSelectionUtil
{
    static isAnythingSelected(): boolean
    {
        return VoxelQuadSelection.isSelected() || ObjectSelection.isSelected();
    }

    static unselectAll(force: boolean = false)
    {
        VoxelQuadSelection.unselect(force);
        ObjectSelection.unselect(force);
    }

    // Called by a kind when it takes the selection. Forced: replacement overrides scripted locks.
    static unselectOthers(keptSelection: SelectionKind): void
    {
        if (keptSelection != "voxelQuad" && VoxelQuadSelection.isSelected())
            VoxelQuadSelection.unselect(true);
        if (keptSelection != "object" && ObjectSelection.isSelected())
            ObjectSelection.unselect(true);
    }

    // Keeps the view still while a gizmo drag moves or resizes the selection under it: the orbit's target
    // follows the object's live position, so it is swapped for a copy until releaseOrbitTarget.
    // Re-announcements meanwhile are ignored; the release catches up on them.
    static holdOrbitTarget(): void
    {
        if (orbitTargetHeld)
            return;
        orbitTargetHeld = true;

        const mode = cameraModeObservable.peek();
        if (mode.type !== "orbit")
            return;
        const {center, halfSize} = mode.target;
        heldOrbitTarget = {
            center: {x: center.x, y: center.y, z: center.z},
            halfSize: {x: halfSize.x, y: halfSize.y, z: halfSize.z},
        };
        cameraModeObservable.set({type: "orbit", minDistance: mode.minDistance, target: heldOrbitTarget});
    }

    // Slides the held view toward a point, never past it and no further than a share of the camera's distance from
    // what it holds (so the pace looks the same at any zoom). sideways and upDown (0 to 1) are how much of the way
    // across the view and up or down the room it goes; toward or away from the camera it always goes. Only the
    // copy moves, so the camera goes alongside. Never off a point a scripted step holds the orbit on.
    static slideHeldOrbitTarget(toward: Vec3, maxShareOfViewDistance: number, sideways: number, upDown: number): void
    {
        if (heldOrbitTarget == null || orbitCameraTargetOverrideObservable.peek() != null)
            return;
        const center = heldOrbitTarget.center;
        const camera = GraphicsManager.getCamera();
        camera.getWorldPosition(cameraPosTemp);
        // (Level, whatever roll the camera's easing has left it.)
        viewRightTemp.setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();

        const across = (toward.x - center.x) * viewRightTemp.x + (toward.z - center.z) * viewRightTemp.z;
        const wayX = (toward.x - center.x) - (1 - sideways) * across * viewRightTemp.x;
        const wayY = upDown * (toward.y - center.y);
        const wayZ = (toward.z - center.z) - (1 - sideways) * across * viewRightTemp.z;
        const gap = Math.hypot(wayX, wayY, wayZ);
        if (gap == 0)
            return;
        const viewDistance = Math.hypot(cameraPosTemp.x - center.x, cameraPosTemp.y - center.y, cameraPosTemp.z - center.z);
        const share = Math.min(1, maxShareOfViewDistance * viewDistance / gap);
        center.x += wayX * share;
        center.y += wayY * share;
        center.z += wayZ * share;
    }

    // Turns the held view, by no more than maxTurn, toward where it sees a facing from within an angle of
    // head-on: the shortest way round, to no nearer head-on than that. (The orbit follows its published angles;
    // see OrbitCameraPose.) Not while a scripted step holds the orbit on a point.
    static turnHeldOrbitToward(facing: Vec3, withinAngle: number, maxTurn: number): void
    {
        if (heldOrbitTarget == null || orbitCameraTargetOverrideObservable.peek() != null)
            return;
        const angles = orbitCameraAnglesObservable.peek();
        orbitDirTemp.setFromSphericalCoords(1, angles.polar, angles.azimuth);
        facingTemp.set(facing.x, facing.y, facing.z).normalize();
        const excess = orbitDirTemp.angleTo(facingTemp) - withinAngle;
        if (excess <= TURN_TOLERANCE)
            return;

        const azimuthBefore = Math.atan2(orbitDirTemp.x, orbitDirTemp.z);
        turnAxisTemp.crossVectors(orbitDirTemp, facingTemp);
        // (Seen from straight behind, one way round is as short as the other.)
        if (turnAxisTemp.lengthSq() < NEAR_EPSILON)
            turnAxisTemp.set(0, 1, 0);
        orbitDirTemp.applyAxisAngle(turnAxisTemp.normalize(), Math.min(maxTurn, excess));

        // The azimuth is kept running on from what it was, as a drag leaves it, never wrapped.
        const azimuthTurn = Math.atan2(orbitDirTemp.x, orbitDirTemp.z) - azimuthBefore;
        orbitCameraAnglesObservable.set({
            azimuth: angles.azimuth + azimuthTurn - 2 * Math.PI * Math.round(azimuthTurn / (2 * Math.PI)),
            polar: Math.acos(NumUtil.clampInRange(orbitDirTemp.y, -1, 1)),
        });
    }

    // Points the orbit back at the selection where it now stands.
    static releaseOrbitTarget(): void
    {
        if (!orbitTargetHeld)
            return;
        orbitTargetHeld = false;
        heldOrbitTarget = null;
        syncCameraModeWithSelection(true);
    }

    // What the orbit frames for a voxel quad: its block, or for the room's own floor the flat tile, which
    // carries no thickness of its own. So for its roof, over which the view then stands (see RoofViewUtil).
    static getVoxelQuadOrbitTarget(voxel: Voxel, quadIndex: number): AABB3
    {
        const collisionLayer = VoxelQueryUtil.getVoxelQuadCollisionLayerFromQuadIndex(quadIndex);
        const isRoof = VoxelQueryUtil.isRoofVoxelQuad(quadIndex);
        if (isRoof || collisionLayer < COLLISION_LAYER_MIN || collisionLayer > COLLISION_LAYER_MAX)
        {
            return {
                center: {x: VoxelQueryUtil.getWorldXAtVoxelColCenter(voxel.col), y: isRoof ? MAX_ROOM_Y : 0,
                    z: VoxelQueryUtil.getWorldZAtVoxelRowCenter(voxel.row)},
                halfSize: {x: 0.5 * VOXEL_CELL_SIZE, y: 0, z: 0.5 * VOXEL_CELL_SIZE},
            };
        }
        return VoxelQueryUtil.getVoxelBlockBox(voxel.row, voxel.col, collisionLayer);
    }

    // Makes a selection that is the user's own act (a click, a movement key's step, a user monitor's button), and
    // announces it if it moved the selection (see manualSelectionObservable). Whether it selected.
    static trySelectManually(select: () => boolean): boolean
    {
        const quadBefore = voxelQuadSelectionObservable.peek();
        const objectBefore = objectSelectionObservable.peek();
        if (!select())
            return false;

        // What it took is of the kind that changed: the other kind may not have let go yet (see ObjectSelection).
        const quad = voxelQuadSelectionObservable.peek();
        const object = objectSelectionObservable.peek();
        const after = (quad != null && quad !== quadBefore) ? quad : (object !== objectBefore) ? object : null;
        if (after != null)
            manualSelectionObservable.set({before: quadBefore ?? objectBefore, after});
        return true;
    }

    // Selects the first voxel quad or object along a line of sight (nearest first) that can be selected.
    // Refusing objects (e.g. a helper, to anyone but an admin) are looked past; a refusing quad ends the search,
    // since a room surface hides what lies behind it.
    static trySelectInLineOfSight(lineOfSight: ObjectHit[]): boolean
    {
        for (const {gameObject, instanceId} of lineOfSight)
        {
            // Selects the quad for a voxel, or the object itself (see GameObject.trySelect).
            if (gameObject.trySelect(instanceId))
                return true;

            const isVoxelQuad = gameObject.params.objectTypeIndex == voxelTypeIndex;
            if (isVoxelQuad)
                return false;
        }
        return false;
    }
}

// Points the camera at whatever is currently selected, for as long as edit mode lasts. force: re-target
// even onto an unchanged volume, to trade a held copy for the live one (see holdOrbitTarget).
function syncCameraModeWithSelection(force: boolean = false): void
{
    if (orbitTargetHeld)
        return;

    const framing = getSelectionOrbitFraming();
    const mode = cameraModeObservable.peek();

    // A free camera belongs to whoever set that mode; selections don't move it.
    if (mode.type === "free")
        return;

    if (!framing)
    {
        if (mode.type === "orbit")
            cameraModeObservable.set({type: "firstPerson"});
        return;
    }

    // A re-announced but unmoved selection (e.g. after a metadata edit) keeps the current orbit, so
    // an in-progress glide isn't cut short.
    if (!force && mode.type === "orbit" && targetsMatch(mode.target, framing.target))
        return;

    cameraModeObservable.set({type: "orbit", ...framing});
}

function targetsMatch(a: AABB3, b: AABB3): boolean
{
    return a.center.x == b.center.x && a.center.y == b.center.y && a.center.z == b.center.z &&
        a.halfSize.x == b.halfSize.x && a.halfSize.y == b.halfSize.y && a.halfSize.z == b.halfSize.z;
}

// Orbit target and minimum distance, or null outside edit mode (play-mode clicks never orbit).
function getSelectionOrbitFraming(): {target: AABB3, minDistance?: number} | null
{
    if (gameModeObservable.peek() != "edit")
        return null;

    // A scripted step's target override outranks the selection, framed like a point.
    const targetOverride = orbitCameraTargetOverrideObservable.peek();
    if (targetOverride)
    {
        return {target: {center: targetOverride, halfSize: pointTargetHalfSize},
            minDistance: SELECTION_ORBIT_MIN_DISTANCE};
    }

    const voxelQuadSelection = voxelQuadSelectionObservable.peek();
    if (voxelQuadSelection)
    {
        return {target: WorldSpaceSelectionUtil.getVoxelQuadOrbitTarget(voxelQuadSelection.voxel,
            voxelQuadSelection.quadIndex), minDistance: SELECTION_ORBIT_MIN_DISTANCE};
    }

    const objectSelection = objectSelectionObservable.peek();
    if (objectSelection)
    {
        const gameObject = objectSelection.gameObject;
        const colliderState = PhysicsColliderStateUtil.getObjectColliderState(
            gameObject.params.objectTypeIndex, gameObject.params.transform);
        // Uses the object's live position vector so the orbit follows it. Attached objects keep a minimum
        // distance for context; free-standing ones (e.g. characters) are framed by size alone.
        const attachment = ObjectTypeConfigMap.getConfigByIndex(gameObject.params.objectTypeIndex).attachment;
        return {target: {
            // (One that stands out from its face is framed about its body, which only an edit moves.)
            center: (attachment?.standsOut && colliderState) ? colliderState.hitbox.center : gameObject.position,
            halfSize: colliderState ? colliderState.hitbox.halfSize : defaultObjectHalfSize,
        }, minDistance: attachment ? SELECTION_ORBIT_MIN_DISTANCE : 0};
    }

    // Edit mode with nothing selected (between selections, or as the mode opens): keep the current view.
    const mode = cameraModeObservable.peek();
    return (mode.type === "orbit")
        ? {target: mode.target, minDistance: mode.minDistance}
        : null;
}

voxelQuadSelectionObservable.addListener("worldSpaceSelectionUtil", () => syncCameraModeWithSelection());
objectSelectionObservable.addListener("worldSpaceSelectionUtil", () => syncCameraModeWithSelection());

// Mode changes and step overrides change framing even when the selection doesn't.
gameModeObservable.addListener("worldSpaceSelectionUtil", () => syncCameraModeWithSelection());
orbitCameraTargetOverrideObservable.addListener("worldSpaceSelectionUtil", () => syncCameraModeWithSelection());
