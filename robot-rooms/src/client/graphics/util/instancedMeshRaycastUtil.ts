import * as THREE from "three";

// How far past its bounding sphere an instance is still handed to three.js, as a share of the lengths compared: far more
// than the two ways of working them out can differ by, so no instance three.js would test is passed over.
const CLEARANCE = 1e-6;

const instanceMesh = new THREE.Mesh();
const instanceMatrix = new THREE.Matrix4();
const instanceWorldMatrix = new THREE.Matrix4();
const instanceHits: THREE.Intersection[] = [];
const meshSphere = new THREE.Sphere();

const InstancedMeshRaycastUtil =
{
    // InstancedMesh.raycast step for step, with the same hits in the same order, but that an instance whose bounding
    // sphere the ray plainly misses is passed over by a few multiplications, where three.js builds its world matrix
    // first. The sphere around the whole mesh is remade here as there: the renderer sorts by it.
    raycast: (mesh: THREE.InstancedMesh, raycaster: THREE.Raycaster, intersects: THREE.Intersection[]): void =>
    {
        const geometry = mesh.geometry;
        if (mesh.material === undefined)
            return;
        if (mesh.boundingSphere === null)
            mesh.computeBoundingSphere();
        meshSphere.copy(mesh.boundingSphere!).applyMatrix4(mesh.matrixWorld);
        if (!raycaster.ray.intersectsSphere(meshSphere))
            return;
        if (geometry.boundingSphere === null)
            geometry.computeBoundingSphere();
        const sphere = geometry.boundingSphere!;
        const radiusSq = sphere.radius * sphere.radius;
        const {x: centerX, y: centerY, z: centerZ} = sphere.center;

        const {origin, direction} = raycaster.ray;
        const dirX = direction.x;
        const dirY = direction.y;
        const dirZ = direction.z;
        const originX = origin.x + raycaster.near * dirX;
        const originY = origin.y + raycaster.near * dirY;
        const originZ = origin.z + raycaster.near * dirZ;
        const reach = raycaster.far - raycaster.near;
        // The shortcut reads an instance's matrix as its world matrix, and distances along the ray as lengths.
        const shortcut = matrixIsIdentity(mesh.matrixWorld)
            && Math.abs(dirX * dirX + dirY * dirY + dirZ * dirZ - 1) <= CLEARANCE;

        instanceMesh.geometry = geometry;
        instanceMesh.material = mesh.material;
        const matrices = mesh.instanceMatrix.array;
        const count = mesh.count;
        for (let instanceId = 0, m = 0; instanceId < count; ++instanceId, m += 16)
        {
            // Affine, as every matrix the game writes is: any other is three.js's to judge.
            if (shortcut && matrices[m + 3] === 0 && matrices[m + 7] === 0 && matrices[m + 11] === 0
                && matrices[m + 15] === 1)
            {
                const m0 = matrices[m], m1 = matrices[m + 1], m2 = matrices[m + 2];
                const m4 = matrices[m + 4], m5 = matrices[m + 5], m6 = matrices[m + 6];
                const m8 = matrices[m + 8], m9 = matrices[m + 9], m10 = matrices[m + 10];
                const toCenterX = m0 * centerX + m4 * centerY + m8 * centerZ + matrices[m + 12] - originX;
                const toCenterY = m1 * centerX + m5 * centerY + m9 * centerZ + matrices[m + 13] - originY;
                const toCenterZ = m2 * centerX + m6 * centerY + m10 * centerZ + matrices[m + 14] - originZ;
                const scaleSq = Math.max(m0 * m0 + m1 * m1 + m2 * m2, m4 * m4 + m5 * m5 + m6 * m6,
                    m8 * m8 + m9 * m9 + m10 * m10);
                const distSq = toCenterX * toCenterX + toCenterY * toCenterY + toCenterZ * toCenterZ;
                const reachSq = radiusSq * scaleSq + CLEARANCE * (distSq + radiusSq * scaleSq + 1);
                // Written so that a number that isn't one passes none of these, and the instance is left to three.js.
                if (distSq > reachSq)
                {
                    const along = toCenterX * dirX + toCenterY * dirY + toCenterZ * dirZ;
                    const offRaySq = distSq - along * along;
                    // The likeliest first: the other is a coin's toss, which a processor guesses badly.
                    if (offRaySq > reachSq || along < 0)
                        continue;
                    if (along - Math.sqrt(reachSq - offRaySq) > reach + CLEARANCE * (reach + 1))
                        continue;
                }
            }

            mesh.getMatrixAt(instanceId, instanceMatrix);
            instanceWorldMatrix.multiplyMatrices(mesh.matrixWorld, instanceMatrix);
            instanceMesh.matrixWorld = instanceWorldMatrix;
            instanceMesh.raycast(raycaster, instanceHits);
            for (const hit of instanceHits)
            {
                hit.instanceId = instanceId;
                hit.object = mesh;
                intersects.push(hit);
            }
            instanceHits.length = 0;
        }
    },
}

function matrixIsIdentity(matrix: THREE.Matrix4): boolean
{
    const e = matrix.elements;
    return e[0] === 1 && e[1] === 0 && e[2] === 0 && e[3] === 0
        && e[4] === 0 && e[5] === 1 && e[6] === 0 && e[7] === 0
        && e[8] === 0 && e[9] === 0 && e[10] === 1 && e[11] === 0
        && e[12] === 0 && e[13] === 0 && e[14] === 0 && e[15] === 1;
}

export default InstancedMeshRaycastUtil;
