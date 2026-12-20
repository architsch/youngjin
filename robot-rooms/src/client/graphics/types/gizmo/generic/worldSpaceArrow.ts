import * as THREE from "three";
import GeometryFactory from "../../../../graphics/factories/geometryFactory";
import { DIRECTION_VECTORS } from "../../../../../client/system/clientConstants";

const tempQuat = new THREE.Quaternion();

// A world-space arrow rendered as a 3D mesh (cone head + cylinder shaft).
// Uses depthTest:false to always render on top of scene geometry.
export default class WorldSpaceArrow
{
    private group: THREE.Group = new THREE.Group();
    private coneMesh: THREE.Mesh;

    private constructor(
        arrowDirection: string,
        color: string,
        coneGeometry: THREE.BufferGeometry,
        cylinderGeometry: THREE.BufferGeometry,
        scale: number,
    )
    {
        const mat = new THREE.MeshBasicMaterial({
            color: color,
            depthTest: false,
            depthWrite: false,
            transparent: true,
            opacity: 0.85,
        });

        // Cone (arrow head) — default orientation is along +Y.
        // We'll offset it so the tip sits at the end of the shaft.
        this.coneMesh = new THREE.Mesh(coneGeometry, mat);
        this.coneMesh.renderOrder = 9999;
        this.coneMesh.position.set(0, 0.095, 0); // tip of shaft

        // Cylinder (shaft)
        const cylinderMesh = new THREE.Mesh(cylinderGeometry, mat);
        cylinderMesh.renderOrder = 9999;
        cylinderMesh.position.set(0, 0, 0); // centered at group origin

        // Build a sub-group so we can rotate the whole arrow to face the desired direction.
        const arrowAssembly = new THREE.Group();
        arrowAssembly.add(cylinderMesh);
        arrowAssembly.add(this.coneMesh);

        const up = DIRECTION_VECTORS["+y"];

        // Rotate arrowAssembly from default +Y to the desired direction
        const dir = DIRECTION_VECTORS[arrowDirection] || up;
        if (dir.y < -0.99)
        {
            // Special case: pointing straight down — rotate 180° around X
            arrowAssembly.quaternion.setFromAxisAngle(DIRECTION_VECTORS["+x"], Math.PI);
        }
        else if (dir.y < 0.99)
        {
            tempQuat.setFromUnitVectors(up, dir);
            arrowAssembly.quaternion.copy(tempQuat);
        }
        // If dir is +Y, no rotation needed.

        arrowAssembly.scale.setScalar(scale);
        this.group.add(arrowAssembly);
    }

    static async create(arrowDirection: string, color: string = "#00ff00", scale: number = 1): Promise<WorldSpaceArrow>
    {
        const [coneGeometry, cylinderGeometry] = await Promise.all([
            GeometryFactory.load("ArrowCone"),
            GeometryFactory.load("ArrowCylinder"),
        ]);
        return new WorldSpaceArrow(arrowDirection, color, coneGeometry, cylinderGeometry, scale);
    }

    addToParent(parent: THREE.Object3D): void
    {
        parent.add(this.group);
    }

    setPosition(x: number, y: number, z: number): void
    {
        this.group.position.set(x, y, z);
    }

    setVisible(visible: boolean): void
    {
        this.group.visible = visible;
    }

    dispose(): void
    {
        (this.coneMesh.material as THREE.Material).dispose();
        this.group.removeFromParent();
    }
}
