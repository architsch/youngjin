import * as THREE from "three";
import GameObjectComponent from "./gameObjectComponent";
import GameObject from "../types/gameObject/gameObject";
import { SIGNAL_BATCH_SEND_INTERVAL } from "../../../shared/system/sharedConstants";
import ObjectTransform from "../../../shared/object/types/objectTransform";
import Vec3 from "../../../shared/math/types/vec3";

// How long after it is told a place is reached, in milliseconds. A move that just missed its batch comes with the next
// one: any sooner, the object would now and then stand waiting for it.
const REACH_DELAY = 1.5 * SIGNAL_BATCH_SEND_INTERVAL;
// Further behind than this (its moves were held up on the way), it goes straight to the last place told.
const MAX_REACH_DELAY = 2 * REACH_DELAY;
// The share of what the delay is off by that each move makes up for, little enough for the pace to look even.
const DELAY_CORRECTION = 0.1;

const vec3Temp = new THREE.Vector3();
const quaternionTemp = new THREE.Quaternion();

const tempObj = new THREE.Object3D();
tempObj.position.set(0, 0, 0);

export default class PeriodicTransformReceiver extends GameObjectComponent
{
    // The place it is coming from, or stands at, and after it those it has yet to reach.
    private path: {position: THREE.Vector3, quaternion: THREE.Quaternion, reachedAt: number}[] = [];

    constructor(gameObject: GameObject, componentConfig: {[key: string]: any})
    {
        super(gameObject, componentConfig);

        if (this.gameObject.isMine())
            throw new Error("User's own object is not allowed to have the PeriodicTransformReceiver component.");

        this.startPathFromHere(performance.now());
    }

    update(deltaTime: number): void
    {
        const now = performance.now();
        this.dropPlacesPassed(now);

        const [from, to] = this.path;
        const progress = (to == undefined) ? 0 : (now - from.reachedAt) / (to.reachedAt - from.reachedAt);
        vec3Temp.lerpVectors(from.position, (to ?? from).position, progress);
        quaternionTemp.slerpQuaternions(from.quaternion, (to ?? from).quaternion, progress);

        // Settled between syncs; announcing it every frame would re-bake a still object.
        if (vec3Temp.equals(this.gameObject.position) && quaternionTemp.equals(this.gameObject.quaternion))
            return;

        this.gameObject.position.copy(vec3Temp);
        this.gameObject.quaternion.copy(quaternionTemp);
        this.gameObject.notifyTransformChanged();
    }

    setObjectTransform(transform: ObjectTransform): void
    {
        const now = performance.now();
        this.dropPlacesPassed(now);

        // As long after the place before it as moves are made apart, which keeps the pace they were made at.
        let reachedAt = this.path[this.path.length - 1].reachedAt + SIGNAL_BATCH_SEND_INTERVAL;
        reachedAt += DELAY_CORRECTION * (now + REACH_DELAY - reachedAt);
        if (this.path.length == 1 || reachedAt > now + MAX_REACH_DELAY)
        {
            this.startPathFromHere(now);
            reachedAt = now + REACH_DELAY;
        }

        vec3Temp.set(transform.dir.x, transform.dir.y, transform.dir.z);
        tempObj.lookAt(vec3Temp);
        this.path.push({
            position: new THREE.Vector3(transform.pos.x, transform.pos.y, transform.pos.z),
            quaternion: tempObj.quaternion.clone(),
            reachedAt,
        });
    }

    // Those it has yet to reach, for a body that goes on without its player (see PlayerGameObject).
    getPlacesAhead(): Vec3[]
    {
        return this.path.slice(1).map(({position}) => position);
    }

    private startPathFromHere(now: number): void
    {
        this.path = [{
            position: this.gameObject.position.clone(),
            quaternion: this.gameObject.quaternion.clone(),
            reachedAt: now,
        }];
    }

    // Called as places are told too, since a hidden page draws no frames.
    private dropPlacesPassed(now: number): void
    {
        while (this.path.length > 1 && this.path[1].reachedAt <= now)
            this.path.shift();
    }
}
