/**
 * The game's own cast through an instanced mesh (see InstancedMeshRaycastUtil), which every mesh the game makes uses
 * in place of three.js's.
 */
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import InstancedMeshRaycastUtil from "../../../src/client/graphics/util/instancedMeshRaycastUtil";
import { seedRandom } from "../helpers/randomDraws";

const between = (min: number, max: number): number => min + (max - min) * Math.random();

const anywhere = (reach: number): THREE.Vector3 =>
    new THREE.Vector3(between(-reach, reach), between(-reach, reach), between(-reach, reach));

function makeMesh(geometry: THREE.BufferGeometry, side: THREE.Side, count: number,
    place: (instanceId: number) => THREE.Matrix4): THREE.InstancedMesh
{
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({side}), count);
    for (let instanceId = 0; instanceId < count; ++instanceId)
        mesh.setMatrixAt(instanceId, place(instanceId));
    mesh.updateMatrixWorld();
    return mesh;
}

// An instance as the game writes one: placed, turned and scaled, at times mirrored, flattened to nothing, or parked far
// under the room (see InstancedMeshBinding).
function anyInstance(): THREE.Matrix4
{
    const kind = Math.random();
    if (kind < 0.15)
        return new THREE.Matrix4().makeTranslation(0, -9999, 0);
    const scale = new THREE.Vector3(between(0.2, 3), between(0.2, 3), between(0.2, 3));
    if (kind < 0.25)
        scale.x = -scale.x;
    else if (kind < 0.3)
        scale.y = 0;
    const turn = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(between(0, 2 * Math.PI), between(0, 2 * Math.PI), between(0, 2 * Math.PI)));
    return new THREE.Matrix4().compose(anywhere(8), turn, scale);
}

function anyMeshes(): THREE.InstancedMesh[]
{
    // Off its own middle, so that an instance's bounding sphere is not around where the instance is placed.
    const offCentre = new THREE.BoxGeometry(1, 0.4, 2).translate(0.6, -0.3, 0.9);
    return [
        makeMesh(new THREE.BoxGeometry(1, 1, 1), THREE.FrontSide, 40, anyInstance),
        makeMesh(new THREE.PlaneGeometry(1, 1), THREE.DoubleSide, 40, anyInstance),
        makeMesh(offCentre, THREE.DoubleSide, 40, anyInstance),
        makeMesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 8), THREE.BackSide, 40, anyInstance),
    ];
}

function anyInstancePlace(mesh: THREE.InstancedMesh): THREE.Vector3
{
    const matrix = new THREE.Matrix4();
    mesh.getMatrixAt(Math.floor(Math.random() * mesh.count), matrix);
    return new THREE.Vector3().setFromMatrixPosition(matrix);
}

// A ray at one of the mesh's instances, or a little beside it, from far off or from right beside an instance (in it,
// at times, and at times that very one), reaching as far as its target, short of it, past it or without end, and at
// times starting a way along itself.
function anyRay(mesh: THREE.InstancedMesh): THREE.Raycaster
{
    const beside = anyInstancePlace(mesh);
    const fromBeside = Math.random() < 0.5;
    const target = ((fromBeside && Math.random() < 0.5) ? beside.clone() : anyInstancePlace(mesh))
        .add(anywhere(Math.random() < 0.5 ? 0 : 1.5));
    const origin = fromBeside ? beside.add(anywhere(2.5)) : anywhere(12);
    const distance = origin.distanceTo(target);
    const raycaster = new THREE.Raycaster(origin, target.sub(origin).normalize());
    const reach = Math.random();
    raycaster.far = (reach < 0.25) ? Infinity : (reach < 0.5) ? distance : distance * between(0.3, 1.6);
    raycaster.near = (Math.random() < 0.2) ? between(0, 0.8) * distance : 0;
    return raycaster;
}

const describeHits = (mesh: THREE.InstancedMesh, hits: THREE.Intersection[]) => hits.map(hit => ({
    distance: hit.distance, instanceId: hit.instanceId, faceIndex: hit.faceIndex, point: hit.point.toArray(),
    uv: hit.uv?.toArray(), ofThisMesh: hit.object === mesh,
}));

const describeSphere = (mesh: THREE.InstancedMesh) =>
    (mesh.boundingSphere == null) ? null : [...mesh.boundingSphere.center.toArray(), mesh.boundingSphere.radius];

// Casts three.js's way and the game's from the same state of the mesh, and expects the same of both: the hits, and the
// sphere around the mesh, which the renderer sorts by. Returns the hits.
function expectSameCast(mesh: THREE.InstancedMesh, raycaster: THREE.Raycaster): THREE.Intersection[]
{
    const sphereBefore = mesh.boundingSphere?.clone() ?? null;
    const theirs: THREE.Intersection[] = [];
    THREE.InstancedMesh.prototype.raycast.call(mesh, raycaster, theirs);
    const theirSphere = describeSphere(mesh);

    mesh.boundingSphere = sphereBefore;
    const ours: THREE.Intersection[] = [];
    InstancedMeshRaycastUtil.raycast(mesh, raycaster, ours);

    expect(describeHits(mesh, ours)).toEqual(describeHits(mesh, theirs));
    expect(describeSphere(mesh)).toEqual(theirSphere);
    return ours;
}

describe("A cast through an instanced mesh", () =>
{
    it("finds what three.js finds among instances placed, turned and scaled at random", () =>
    {
        seedRandom(20261220);
        for (const mesh of anyMeshes())
        {
            for (let i = 0; i < 400; ++i)
                expectSameCast(mesh, anyRay(mesh));
        }
    });

    it("remakes the sphere around the mesh when an instance has moved, and trusts the one it has", () =>
    {
        seedRandom(7);
        for (const mesh of anyMeshes())
        {
            // Unset, as the game leaves it on moving an instance.
            for (let i = 0; i < 40; ++i)
            {
                mesh.setMatrixAt(Math.floor(Math.random() * mesh.count), anyInstance());
                mesh.boundingSphere = null;
                expectSameCast(mesh, anyRay(mesh));
                expect(mesh.boundingSphere).not.toBeNull();
            }
        }

        // Left from before an instance moved out of it: three.js looks no further than it, and neither does the game.
        const mesh = makeMesh(new THREE.BoxGeometry(1, 1, 1), THREE.DoubleSide, 3,
            instanceId => new THREE.Matrix4().makeTranslation(instanceId, 0, 0));
        const down = new THREE.Raycaster(new THREE.Vector3(60.1, 30, 0.2), new THREE.Vector3(0, -1, 0));
        mesh.computeBoundingSphere();
        mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(60, 0, 0));
        expect(expectSameCast(mesh, down)).toEqual([]);
        mesh.boundingSphere = null;
        expect(expectSameCast(mesh, down).map(hit => hit.instanceId)).toEqual([0, 0]);
    });
});
