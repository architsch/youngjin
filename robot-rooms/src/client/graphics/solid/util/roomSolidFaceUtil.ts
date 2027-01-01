import * as THREE from "three";
import VoxelQuadTransformDimensions from "../../../../shared/voxel/types/voxelQuadTransformDimensions";
import VoxelQueryUtil from "../../../../shared/voxel/util/voxelQueryUtil";
import { NUM_VOXEL_QUADS_PER_VOXEL } from "../../../../shared/system/sharedConstants";
import InstancedTexturePackMaterialParams from "../../../../shared/graphics/material/types/instancedTexturePackMaterialParams";
import VoxelQuadTextureUtil from "../../../voxel/util/voxelQuadTextureUtil";
import TexelRect from "../../types/texture/texelRect";
import InstancedPartUtil from "../../util/instancedPartUtil";

// A quad's measures and its matrix by its place within its voxel, the same for every voxel but for where that stands, so
// each is worked out once.
const shapes: {dims: VoxelQuadTransformDimensions, matrix: Float32Array}[] = [];

const room = new THREE.Object3D();
room.updateMatrixWorld();
const matrixTemp = new THREE.Matrix4();
const texelsTemp: TexelRect = {x: 0, y: 0, width: 0, height: 0};

// Quads of the voxel grid as instances of a mesh other than the room's own (see RoomSolidSystem): each where that would
// draw it, and as it would, whether or not the quad looks into the open.
const RoomSolidFaceUtil =
{
    place: (mesh: THREE.InstancedMesh, instanceId: number, quadIndex: number): void =>
    {
        const matrices = mesh.instanceMatrix.array;
        const offset = 16 * instanceId;
        matrices.set(getShape(quadIndex).matrix, offset);
        matrices[offset + 12] += VoxelQueryUtil.getWorldXAtVoxelColCenter(VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex));
        matrices[offset + 14] += VoxelQueryUtil.getWorldZAtVoxelRowCenter(VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex));
    },
    setTexture: (mesh: THREE.InstancedMesh, instanceId: number, quadIndex: number, textureIndex: number,
        params: InstancedTexturePackMaterialParams): void =>
    {
        const {dims} = getShape(quadIndex);
        const worldX = VoxelQueryUtil.getWorldXAtVoxelColCenter(VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex)) + dims.offsetX;
        const worldZ = VoxelQueryUtil.getWorldZAtVoxelRowCenter(VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex)) + dims.offsetZ;
        const {x, y, width, height} = VoxelQuadTextureUtil.getTexelRect(quadIndex, textureIndex, dims, worldX, worldZ, texelsTemp);
        const {uvStart, uvSampleSize} = mesh.geometry.attributes;
        InstancedPartUtil.setInstanceTextureRect(uvStart as THREE.BufferAttribute, uvSampleSize as THREE.BufferAttribute,
            instanceId, params, x, y, width, height);
    },
    // Each sends the first so many instances to the GPU, as they were written.
    uploadPlaces: (mesh: THREE.InstancedMesh, numInstances: number): void =>
    {
        upload(mesh.instanceMatrix, numInstances);
    },
    uploadTextures: (mesh: THREE.InstancedMesh, numInstances: number): void =>
    {
        const {uvStart, uvSampleSize} = mesh.geometry.attributes;
        upload(uvStart as THREE.BufferAttribute, numInstances);
        upload(uvSampleSize as THREE.BufferAttribute, numInstances);
    },
}

function upload(attrib: THREE.BufferAttribute, numInstances: number): void
{
    attrib.clearUpdateRanges();
    attrib.addUpdateRange(0, numInstances * attrib.itemSize);
    attrib.needsUpdate = true;
}

function getShape(quadIndex: number): {dims: VoxelQuadTransformDimensions, matrix: Float32Array}
{
    const indexWithinVoxel = quadIndex % NUM_VOXEL_QUADS_PER_VOXEL;
    let shape = shapes[indexWithinVoxel];
    if (shape == undefined)
    {
        // (Of no grid, as it isn't asked whether the quad shows.)
        const dims = VoxelQueryUtil.getVoxelQuadTransformDimensions([], quadIndex, true);
        InstancedPartUtil.bakePartMatrix(room, dims.offsetX, dims.offsetY, dims.offsetZ, dims.dirX, dims.dirY, dims.dirZ,
            dims.scaleX, dims.scaleY, dims.scaleZ, matrixTemp);
        shape = {dims, matrix: new Float32Array(matrixTemp.elements)};
        shapes[indexWithinVoxel] = shape;
    }
    return shape;
}

export default RoomSolidFaceUtil;
