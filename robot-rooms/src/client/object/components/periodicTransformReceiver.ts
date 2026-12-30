import * as THREE from "three";
import GameObjectComponent from "./gameObjectComponent";
import GameObject from "../types/gameObject/gameObject";
import ToldPath from "../types/toldPath";
import ObjectTransform from "../../../shared/object/types/objectTransform";
import Vec3 from "../../../shared/math/types/vec3";
import PlayerGazeUtil from "../../../shared/object/util/playerGazeUtil";

const tempObj = new THREE.Object3D();
tempObj.position.set(0, 0, 0);

export default class PeriodicTransformReceiver extends GameObjectComponent
{
    private path: ToldPath;

    constructor(gameObject: GameObject, componentConfig: {[key: string]: any})
    {
        super(gameObject, componentConfig);

        if (this.gameObject.isMine())
            throw new Error("User's own object is not allowed to have the PeriodicTransformReceiver component.");

        this.path = new ToldPath(this.gameObject.obj, PlayerGazeUtil.getPitch(this.gameObject.params.transform.dir));
    }

    update(deltaTime: number): void
    {
        // Settled between syncs; announcing it every frame would re-bake a still object.
        if (this.path.follow())
            this.gameObject.notifyTransformChanged();
        this.gameObject.setGazePitch(this.path.getGazePitch());
    }

    // The object stays upright: the direction's own tilt is that of its gaze.
    setObjectTransform({pos, dir}: ObjectTransform): void
    {
        tempObj.lookAt(dir.x, 0, dir.z);
        this.path.add(pos, tempObj.quaternion, PlayerGazeUtil.getPitch(dir));
    }

    // For a body that goes on without its player (see PlayerGameObject).
    getPlacesAhead(): Vec3[]
    {
        return this.path.getPlacesAhead();
    }
}
