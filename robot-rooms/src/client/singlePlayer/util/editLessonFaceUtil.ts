import * as THREE from "three";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import ObjectAttachmentUtil from "../../../shared/object/util/objectAttachmentUtil";
import Room from "../../../shared/room/types/room";
import { COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, NUM_VOXEL_QUADS_PER_COLLISION_LAYER,
    VOXEL_CELL_SIZE } from "../../../shared/system/sharedConstants";
import EditLessonSpotSignal from "../../../shared/voxel/types/editLessonSpotSignal";
import Voxel from "../../../shared/voxel/types/voxel";
import VoxelQuadTransformDimensions from "../../../shared/voxel/types/voxelQuadTransformDimensions";
import VoxelQueryUtil from "../../../shared/voxel/util/voxelQueryUtil";
import VoxelUpdateUtil from "../../../shared/voxel/util/voxelUpdateUtil";
import App from "../../app";
import GraphicsManager from "../../graphics/graphicsManager";
import CameraUtil from "../../graphics/util/cameraUtil";
import ClientObjectManager from "../../object/clientObjectManager";
import { EDIT_MODE_OPENING_REACH, EDIT_MODE_OPENING_TILT } from "../../system/clientConstants";
import VoxelQuadInstanceUtil from "../../voxel/util/voxelQuadInstanceUtil";
import EditLessonStepUtil from "./editLessonStepUtil";

// How far from where edit mode would have opened a face for the lesson is looked for, in world units, and how many
// layers above and below it.
const LESSON_FACE_SEARCH_REACH = 8;
const SEARCH_REACH_IN_LAYERS = 4;
// How much farther off a face turned away from the camera counts than one turned toward it.
const FACING_AWAY_PENALTY = 2;

const idealPosTemp = new THREE.Vector3();
const cameraPosTemp = new THREE.Vector3();
const quadPosTemp = new THREE.Vector3();

// Chooses the face of a multiplayer room that the editing lesson is given on (see EditLessonUtil).
const EditLessonFaceUtil =
{
    // The faces the lesson could be given on, the best first: those nearest to where edit mode would have opened, so
    // near the user and in front of them wherever that can be, and of those about as near, one turned toward the camera
    // first. Each is one the user may paint and build on, with nothing on it, and beside another to open on. No more
    // than the server is asked about at once; none where the room has no such face within reach.
    pickFaces: (): number[] =>
    {
        const room = App.getCurrentRoom();
        if (room == undefined || !setToIdealPos(idealPosTemp, room.voxelGrid.voxels))
            return [];
        const voxels = room.voxelGrid.voxels;
        GraphicsManager.getCamera().getWorldPosition(cameraPosTemp);

        const reach = Math.ceil(LESSON_FACE_SEARCH_REACH / VOXEL_CELL_SIZE);
        const idealRow = VoxelQueryUtil.getVoxelRowFromWorldZ(idealPosTemp.z);
        const idealCol = VoxelQueryUtil.getVoxelColFromWorldX(idealPosTemp.x);
        const idealLayer = VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(idealPosTemp.y);
        const minLayer = Math.max(COLLISION_LAYER_MIN, idealLayer - SEARCH_REACH_IN_LAYERS);
        const maxLayer = Math.min(COLLISION_LAYER_MAX, idealLayer + SEARCH_REACH_IN_LAYERS);

        const faces: {quadIndex: number, score: number}[] = [];
        const consider = (quadIndex: number): void =>
        {
            if (!VoxelQueryUtil.isVoxelQuadVisible(voxels, quadIndex))
                return;
            const dims = VoxelQueryUtil.getVoxelQuadTransformDimensions(voxels, quadIndex, true);
            // A face looking down is seen from underneath alone.
            if (dims.dirY < 0)
                return;
            setToQuadPos(quadPosTemp, quadIndex, dims);
            const distance = quadPosTemp.distanceTo(idealPosTemp);
            if (distance > LESSON_FACE_SEARCH_REACH)
                return;
            const facesAway = dims.dirX * (cameraPosTemp.x - quadPosTemp.x) + dims.dirY * (cameraPosTemp.y - quadPosTemp.y)
                + dims.dirZ * (cameraPosTemp.z - quadPosTemp.z) <= 0;
            faces.push({quadIndex, score: distance + 0.1 * quadPosTemp.distanceTo(cameraPosTemp)
                + (facesAway ? FACING_AWAY_PENALTY : 0)});
        };
        for (let row = idealRow - reach; row <= idealRow + reach; ++row)
        {
            for (let col = idealCol - reach; col <= idealCol + reach; ++col)
            {
                if (VoxelQueryUtil.getVoxel(voxels, row, col) == undefined)
                    continue;
                // The room's own floor lies just under the lowest layer.
                if (minLayer == COLLISION_LAYER_MIN)
                    consider(VoxelQueryUtil.getFloorVoxelQuadIndex(row, col));
                for (let collisionLayer = minLayer; collisionLayer <= maxLayer; ++collisionLayer)
                {
                    const firstQuadIndex = VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(row, col, collisionLayer);
                    for (let i = 0; i < NUM_VOXEL_QUADS_PER_COLLISION_LAYER; ++i)
                        consider(firstQuadIndex + i);
                }
            }
        }
        faces.sort((a, b) => a.score - b.score);

        const fit: number[] = [];
        for (const {quadIndex} of faces)
        {
            if (isFit(room, quadIndex) && fit.push(quadIndex) == EditLessonSpotSignal.MAX_QUADS)
                break;
        }
        return fit;
    },
}

// Where edit mode would have opened: on the first face the camera's line of sight meets within reach, straight ahead
// or tilted toward the ground (see GameModeUtil.enterEditMode). Failing both, where the user's character stands.
function setToIdealPos(out: THREE.Vector3, voxels: Voxel[]): boolean
{
    const voxelTypeIndex = ObjectTypeConfigMap.getIndexByType("Voxel");
    for (const tilt of [0, EDIT_MODE_OPENING_TILT])
    {
        for (const {gameObject, instanceId} of CameraUtil.getObjectsAlongLineOfSight(EDIT_MODE_OPENING_REACH, tilt))
        {
            const quadIndex = (gameObject.params.objectTypeIndex == voxelTypeIndex)
                ? VoxelQuadInstanceUtil.getQuadIndex(instanceId) : -1;
            if (quadIndex >= 0)
            {
                setToQuadPos(out, quadIndex, VoxelQueryUtil.getVoxelQuadTransformDimensions(voxels, quadIndex, true));
                return true;
            }
        }
    }
    const myPlayer = ClientObjectManager.getMyPlayer();
    if (myPlayer == undefined)
        return false;
    out.copy(myPlayer.position);
    return true;
}

// Whether the lesson can be given on a face: its steps paint it, build a block on it and take that block out again,
// after opening on a face beside it.
function isFit(room: Room, quadIndex: number): boolean
{
    const user = App.getUser();
    const builtQuadIndex = VoxelQueryUtil.getVoxelBlockAddTargetQuadIndex(quadIndex);
    return builtQuadIndex >= 0
        && VoxelUpdateUtil.canSetVoxelQuadTexture(user, room, quadIndex)
        && VoxelUpdateUtil.canAddVoxelBlock(user, room, builtQuadIndex)
        && EditLessonStepUtil.pickQuadBeside(quadIndex) != quadIndex
        && ObjectAttachmentUtil.getVoxelQuadCoverage(room, quadIndex) == 0;
}

// Where a quad lies in the world: by its voxel's middle, as its dimensions give it.
function setToQuadPos(out: THREE.Vector3, quadIndex: number, dims: VoxelQuadTransformDimensions): THREE.Vector3
{
    return out.set(
        VoxelQueryUtil.getWorldXAtVoxelColCenter(VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex)) + dims.offsetX,
        dims.offsetY,
        VoxelQueryUtil.getWorldZAtVoxelRowCenter(VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex)) + dims.offsetZ);
}

export default EditLessonFaceUtil;
