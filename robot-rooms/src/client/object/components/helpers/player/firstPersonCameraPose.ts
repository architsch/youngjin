import * as THREE from "three";
import App from "../../../../app";
import GameObject from "../../../types/gameObject/gameObject";
import Vec3 from "../../../../../shared/math/types/vec3";
import PhysicsManager from "../../../../../shared/physics/physicsManager";
import PlayerGazeUtil, { MAX_PITCH_DOWN } from "../../../../../shared/object/util/playerGazeUtil";
import { DIRECTION_VECTORS } from "../../../../system/clientConstants";
import { PLAYER_EYE_HEIGHT } from "../../../../../shared/object/types/objectTypeConfig/playerObjectTypeConfig";

// "firstPerson" pose: camera at the player's eye, pitched by the room ahead, toward where a play-mode click
// pointed, or down to MAX_PITCH_DOWN while falling. The pitch is followed in every camera mode, since the player's head
// shows it (see PlayerGameObject), so it goes by where the player stands and never by where the camera is.

// How fast the user may walk, per second, before the look a click took ends. Only their own steering
// counts: a push or a step climbed doesn't, and turning in place keeps the look.
export const lookMaxSpeed = 4;

// Easing rate of the gaze, and of the camera toward this pose, per second (see PlayerCamera): where the user moves on
// their own, and where a force of the room's has a part in it (a fan lifting them), when the gaze follows more gently.
export const easingRate = 8;
const easingRateUnderForce = 0.5 * easingRate;

// Easing rate of the pitch the gaze turns through under a force (per second, like easingRate). The gaze eases
// after that pitch in turn, so it sets off from rest rather than at full speed.
const pitchUnderForceRate = easingRate;

// Easing rate of the pitch the gaze turns through toward a clicked spot, and back once the look ends (per
// second, like easingRate). The gaze eases after that pitch in turn, so each turn sets off gently
// rather than at full speed.
const lookEasingRate = 4;

// How close the turn back from a look must come to the pose's own pitch before handing over to it, in
// radians.
const lookSettledAngle = 0.01;

// Easing rate of the pitch the gaze rises back through after a fall (per second, like easingRate). The
// gaze eases after that pitch in turn, so the rise starts gently and landing doesn't jerk the view up.
const lookUpAfterFallRate = 8;

// How close to the room's pitch the rise after a fall ends, in radians.
const lookUpAfterFallTolerance = 0.1;

const walkedStep = new THREE.Vector3();
const imposedStep = new THREE.Vector3();
const playerForwardDir = new THREE.Vector3();

export default class FirstPersonCameraPose
{
    // The camera's position in the player's local frame (at the eye).
    static readonly restPosition = new THREE.Vector3(0, PLAYER_EYE_HEIGHT, 0);

    // The pitch the camera has in this pose, or would have while in another's, and the pitch both ease toward.
    private gazePitch: number = 0;
    private targetPitch: number = 0;
    // Where the gaze is going, before anything makes its way there gentler.
    private aimedPitch: number = 0;

    // Where the gaze has got to on its way back up after a fall (while still falling, as far down as it
    // has got), or undefined once there is no rise to make.
    private pitchAfterFall: number | undefined;

    // The spot a click's look is fixed on, from the click until the user walks faster than lookMaxSpeed or
    // falls; undefined otherwise.
    private lookSpot: THREE.Vector3 | undefined;

    // Where the player stood last frame, which the walking speed is measured from.
    private lastPlayerPos = new THREE.Vector3();

    // The pitch the gaze turns through, from a click until it has turned back after the look ends (see
    // lookEasingRate); undefined otherwise.
    private lookTurnPitch: number | undefined;

    // The pitch the gaze turns through while a force has a part in the player's move, and after it until the pose's
    // own pitch is caught up with (see pitchUnderForceRate); undefined otherwise.
    private pitchUnderForce: number | undefined;

    // Moves the gaze on by a frame, in any camera mode. clickedPoint: where a play-mode click pointed.
    // imposedDisplacement: physics' part of the player's move this frame, and underForce: whether a force of
    // the room's had a part in it (see Rigidbody).
    updateGaze(deltaTime: number, player: GameObject, clickedPoint: THREE.Vector3 | undefined,
        imposedDisplacement: Vec3, underForce: boolean): void
    {
        const room = App.getCurrentRoom();
        if (room == undefined)
            return;

        if (clickedPoint != undefined)
            this.takeLook(clickedPoint);

        // What the user walked since last frame: the move, less physics' part of it.
        walkedStep.subVectors(player.position, this.lastPlayerPos)
            .sub(imposedStep.set(imposedDisplacement.x, imposedDisplacement.y, imposedDisplacement.z));
        this.lastPlayerPos.copy(player.position);
        if (walkedStep.length() > lookMaxSpeed * deltaTime)
            this.lookSpot = undefined;

        // Held up by a force (a fan's wind), the player isn't falling: the room ahead, below wherever they are, sets
        // the pitch, which follows their height with no jump.
        const falling = !underForce
            && PlayerGazeUtil.isFalling(PhysicsManager.physicsRooms[room.id], player.position);
        if (falling)
        {
            // The drop ahead shrinks as the ground nears, which would lift the gaze on the way down.
            this.aimedPitch = -MAX_PITCH_DOWN;
            // The rise starts from as far down as the gaze actually got.
            this.pitchAfterFall = this.gazePitch;
            // A fall is physics' move rather than walking, so it ends the look here instead.
            this.lookSpot = undefined;
        }
        else if (this.lookSpot != undefined)
            this.aimedPitch = PlayerGazeUtil.getPitchToward(player.position, this.lookSpot);
        else
        {
            player.obj.getWorldDirection(playerForwardDir);
            playerForwardDir.negate(); // Player-camera's "forward" direction is the opposite of the player-gameObject's forward direction.
            this.aimedPitch = PlayerGazeUtil.getPitchForRoomAhead(room.voxelGrid.voxels, player.position,
                playerForwardDir);
        }

        let pitch = this.aimedPitch;
        // Only rising is held back: once the room asks to look as far down, the rise is over.
        if (!falling && this.pitchAfterFall != undefined)
        {
            this.pitchAfterFall += (pitch - this.pitchAfterFall) * Math.min(1, lookUpAfterFallRate * deltaTime);
            if (this.pitchAfterFall < pitch - lookUpAfterFallTolerance)
                pitch = this.pitchAfterFall;
            else
                this.pitchAfterFall = undefined;
        }

        if (this.lookTurnPitch != undefined)
        {
            this.lookTurnPitch += (pitch - this.lookTurnPitch) * Math.min(1, lookEasingRate * deltaTime);
            if (this.lookSpot == undefined && Math.abs(pitch - this.lookTurnPitch) < lookSettledAngle)
                this.lookTurnPitch = undefined;
            else
                pitch = this.lookTurnPitch;
        }

        // From where the gaze is when the force begins, and on after it ends until the gaze has caught up (its
        // pace picks up when handed back), so neither jolts it.
        if (underForce || this.pitchUnderForce != undefined)
        {
            if (this.pitchUnderForce == undefined)
                this.pitchUnderForce = this.gazePitch;
            this.pitchUnderForce += (pitch - this.pitchUnderForce) * Math.min(1, pitchUnderForceRate * deltaTime);
            if (!underForce && Math.abs(pitch - this.gazePitch) < lookSettledAngle)
                this.pitchUnderForce = undefined;
            else
                pitch = this.pitchUnderForce;
        }

        // As the camera eases toward the pose (see PlayerCamera), so that in first person the two are one.
        this.targetPitch = pitch;
        this.gazePitch += (pitch - this.gazePitch) * Math.min(1, this.getEasingRate() * deltaTime);
    }

    // Takes the gaze as it is told, for a player this page only watches (see WatchedPlayerCameraUtil).
    followGaze(pitch: number): void
    {
        this.aimedPitch = pitch;
        this.targetPitch = pitch;
        this.gazePitch = pitch;
    }

    getGazePitch(): number
    {
        return this.gazePitch;
    }

    getAimedPitch(): number
    {
        return this.aimedPitch;
    }

    // Returns the desired camera interpolation rate.
    updatePose(outPos: THREE.Vector3, outQuat: THREE.Quaternion): number
    {
        outPos.copy(FirstPersonCameraPose.restPosition);
        outQuat.setFromAxisAngle(DIRECTION_VECTORS["+x"], this.targetPitch);
        return this.getEasingRate();
    }

    // Ends a click's look, the gaze turning back to rest as gently as it turned to it (a play-mode selection let go,
    // another camera mode begun).
    endLook(): void
    {
        this.lookSpot = undefined;
    }

    private getEasingRate(): number
    {
        return (this.pitchUnderForce != undefined) ? easingRateUnderForce : easingRate;
    }

    // Fixes the look on a clicked spot. The turn toward it sets off from wherever the gaze is, or carries
    // on from where a turn under way has got.
    private takeLook(point: THREE.Vector3): void
    {
        this.lookSpot = point.clone();
        if (this.lookTurnPitch == undefined)
            this.lookTurnPitch = this.gazePitch;

        // A rise the look cut short would otherwise resume from its stale pitch once the look ends.
        this.pitchAfterFall = undefined;
    }
}
