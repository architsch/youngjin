import * as THREE from "three";
import { SIGNAL_BATCH_SEND_INTERVAL } from "../../../shared/system/sharedConstants";
import Vec3 from "../../../shared/math/types/vec3";
import App from "../../app";

// How long after it is told a place is reached, in milliseconds. A move that just missed its batch comes with the next
// one: any sooner, the object would now and then stand waiting for it.
const REACH_DELAY = 1.5 * SIGNAL_BATCH_SEND_INTERVAL;
// Further behind than this (its moves were held up on the way), it goes straight to the last place told.
const MAX_REACH_DELAY = 2 * REACH_DELAY;
// The share of what the delay is off by that each move makes up for, little enough for the pace to look even.
const DELAY_CORRECTION = 0.1;

const positionTemp = new THREE.Vector3();
const quaternionTemp = new THREE.Quaternion();

// An object's way through the places it is told, one a batch of signals, drawn at an even pace a little behind them
// however unevenly they come.
export default class ToldPath
{
    private obj: THREE.Object3D;
    // How far up or down it now looks (see PlayerGazeUtil), which is told with each place.
    private gazePitch: number;
    // The place it is coming from, or stands at, and after it those it has yet to reach.
    private places: {position: THREE.Vector3, quaternion: THREE.Quaternion, gazePitch: number, reachedAt: number}[] = [];

    constructor(obj: THREE.Object3D, gazePitch: number = 0)
    {
        this.obj = obj;
        this.gazePitch = gazePitch;
        this.startFromHere();
    }

    getGazePitch(): number
    {
        return this.gazePitch;
    }

    // Moves the object to where it is at the frame being played. Whether that moved it, its gaze aside.
    follow(): boolean
    {
        const now = App.getFrameTime();
        this.dropPlacesPassed(now);

        const [from, to] = this.places;
        const progress = (to == undefined) ? 0 : Math.max(0, (now - from.reachedAt) / (to.reachedAt - from.reachedAt));
        positionTemp.lerpVectors(from.position, (to ?? from).position, progress);
        quaternionTemp.slerpQuaternions(from.quaternion, (to ?? from).quaternion, progress);
        this.gazePitch = THREE.MathUtils.lerp(from.gazePitch, (to ?? from).gazePitch, progress);
        if (positionTemp.equals(this.obj.position) && quaternionTemp.equals(this.obj.quaternion))
            return false;

        this.obj.position.copy(positionTemp);
        this.obj.quaternion.copy(quaternionTemp);
        return true;
    }

    add(position: Vec3, quaternion: THREE.Quaternion, gazePitch: number = 0): void
    {
        const now = performance.now();
        this.dropPlacesPassed(now);

        // As long after the place before it as moves are made apart, which keeps the pace they were made at.
        let reachedAt = this.places[this.places.length - 1].reachedAt + SIGNAL_BATCH_SEND_INTERVAL;
        reachedAt += DELAY_CORRECTION * (now + REACH_DELAY - reachedAt);
        if (this.places.length == 1 || reachedAt > now + MAX_REACH_DELAY)
        {
            this.startFromHere();
            reachedAt = now + REACH_DELAY;
        }
        this.places.push({position: new THREE.Vector3(position.x, position.y, position.z),
            quaternion: quaternion.clone(), gazePitch, reachedAt});
    }

    // Has the object stand where it is, wherever it was going.
    startFromHere(): void
    {
        this.places = [{position: this.obj.position.clone(), quaternion: this.obj.quaternion.clone(),
            gazePitch: this.gazePitch, reachedAt: performance.now()}];
    }

    // Those it has yet to reach.
    getPlacesAhead(): Vec3[]
    {
        return this.places.slice(1).map(({position}) => position);
    }

    // Called as places are told too, since a hidden page draws no frames.
    private dropPlacesPassed(now: number): void
    {
        while (this.places.length > 1 && this.places[1].reachedAt <= now)
            this.places.shift();
    }
}
