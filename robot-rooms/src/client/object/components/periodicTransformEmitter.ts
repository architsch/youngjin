import * as THREE from "three";
import SetObjectTransformSignal from "../../../shared/object/types/setObjectTransformSignal";
import SocketsClient from "../../networking/client/socketsClient";
import GameObjectComponent from "./gameObjectComponent";
import ObjectTransform from "../../../shared/object/types/objectTransform";
import GameObject from "../types/gameObject/gameObject";
import { SIGNAL_BATCH_SEND_INTERVAL } from "../../../shared/system/sharedConstants";
import App from "../../app";
import { roomResumedObservable } from "../../system/clientObservables";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import Vec3 from "../../../shared/math/types/vec3";
import PlayerGazeUtil from "../../../shared/object/util/playerGazeUtil";

const syncIntervalInMillis = SIGNAL_BATCH_SEND_INTERVAL;

const minSyncDistSqr = 0.0001;
const minSyncAngle = 0.01;

const vec3Temp = new THREE.Vector3();

export default class PeriodicTransformEmitter extends GameObjectComponent
{
    private ignorePhysics: boolean;
    private lastSyncTime: number = 0;
    private lastSyncedPosition: THREE.Vector3 = new THREE.Vector3();
    private lastSyncedDirection: THREE.Vector3 = new THREE.Vector3();
    private roomID: string;
    private updateEnabled: boolean = false;

    constructor(gameObject: GameObject, componentConfig: {[key: string]: any})
    {
        super(gameObject, componentConfig);

        if (!this.gameObject.isMine())
            throw new Error("Only the user's own object is allowed to have the PeriodicTransformEmitter component.");

        this.ignorePhysics = this.gameObject.config.components.spawnedByMe?.rigidbody == undefined;

        this.lastSyncTime = performance.now();
        this.lastSyncedPosition.copy(this.gameObject.position);
        this.lastSyncedDirection.copy(this.gameObject.params.transform.dir);

        this.roomID = App.getCurrentRoom()!.id;
        // Known before the object's components have spawned, as syncNow may be called while they do.
        this.updateEnabled = App.getCurrentRoom()!.roomType != RoomTypeEnumMap.SinglePlayer;
    }

    // A dropped connection may have lost the last move made, with no other to follow it.
    async onSpawn(): Promise<void>
    {
        roomResumedObservable.addListener(this.getListenerKey(), () => this.syncNow());
    }

    async onDespawn(): Promise<void>
    {
        roomResumedObservable.removeListener(this.getListenerKey());
    }

    update(deltaTime: number)
    {
        if (!this.updateEnabled)
            return;

        const currTime = performance.now();
        const elapsed = currTime - this.lastSyncTime;
        if (elapsed > syncIntervalInMillis)
        {
            if (this.isChanged())
                this.syncNow();
            // What a frame runs over counts toward the next one, so that moves come as often as the server's batches go.
            this.lastSyncTime = currTime - elapsed % syncIntervalInMillis;
        }
    }

    // Sends where the object is, changed or not. Between updates too, which a page running no frames has none of (see
    // PlayerController).
    syncNow(): void
    {
        if (!this.updateEnabled)
            return;

        this.lastSyncTime = performance.now();
        this.lastSyncedPosition.copy(this.gameObject.position);
        const dir = this.getDirectionToTell();
        this.lastSyncedDirection.copy(dir);

        const params = new SetObjectTransformSignal(
            this.roomID,
            this.gameObject.params.objectId,
            new ObjectTransform(
                {x: this.lastSyncedPosition.x, y: this.lastSyncedPosition.y, z: this.lastSyncedPosition.z},
                dir,
                this.gameObject.params.transform.scale
            ),
            this.ignorePhysics
        );
        SocketsClient.emitSetObjectTransformSignal(params);
    }

    private isChanged(): boolean
    {
        return Math.abs(this.gameObject.position.distanceToSquared(this.lastSyncedPosition)) > minSyncDistSqr ||
            this.lastSyncedDirection.angleTo(vec3Temp.copy(this.getDirectionToTell())) > minSyncAngle;
    }

    // The way the object faces, and how far up or down it looks.
    private getDirectionToTell(): Vec3
    {
        return PlayerGazeUtil.withPitch(this.gameObject.direction, this.gameObject.getGazePitch());
    }

    private getListenerKey(): string
    {
        return `${this.gameObject.params.objectId}.PeriodicTransformEmitter`;
    }
}