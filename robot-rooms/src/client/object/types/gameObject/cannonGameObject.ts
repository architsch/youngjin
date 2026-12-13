import * as THREE from "three";
import GameObject from "./gameObject";
import App from "../../../app";
import Vec3 from "../../../../shared/math/types/vec3";
import AddObjectSignal from "../../../../shared/object/types/addObjectSignal";
import CannonAim from "../../../../shared/object/types/cannonAim";
import { CannonPhaseEnumMap } from "../../../../shared/object/types/cannonPhase";
import CannonState from "../../../../shared/object/types/cannonState";
import { ObjectMetadataKey, ObjectMetadataKeyEnumMap } from "../../../../shared/object/types/objectMetadataKey";
import SetObjectMetadataSignal from "../../../../shared/object/types/setObjectMetadataSignal";
import { CANNON_TURN_RATE } from "../../../../shared/object/types/objectTypeConfig/cannonObjectTypeConfig";
import CannonAimUtil from "../../../../shared/object/util/cannonAimUtil";
import CannonStateUtil from "../../../../shared/object/util/cannonStateUtil";
import QuarterTurnsUtil from "../../../../shared/object/util/quarterTurnsUtil";
import CannonCompositionUtil from "../../../../shared/graphics/mesh/composition/util/cannonCompositionUtil";
import PhysicsColliderStateUtil from "../../../../shared/physics/util/physicsColliderStateUtil";
import InstancedMeshComposer from "../../components/instancedMeshComposer";
import ParticleEmitter from "../../components/particleEmitter";
import AudioManager from "../../../audio/audioManager";
import SpatialAudioVoice from "../../../audio/types/spatialAudioVoice";
import GraphicsManager from "../../../graphics/graphicsManager";
import { cannonFiredObservable, cannonScrappedObservable,
    cannonSwitchedObservable } from "../../../system/clientObservables";
import RoomEditUtil from "../../../system/util/roomEditUtil";

// Its gears, heard from its pivot, from farther off than it fires, while it turns to aim at someone, by more than
// this many radians, and for this long after the last frame it did, in seconds, so that a wait for the server's next
// word leaves no gap in them.
export const TURN_SOUND_VOLUME = 1.2;
export const TURN_SOUND_RANGE = 22;
const TURN_SOUND_MIN_ANGLE = 0.01;
const TURN_SOUND_HOLD_SECONDS = 0.12;
// Its barrel is never further behind where it is told to point than it can turn in this long, in seconds: more than
// the server's steps are apart, so that it turns at the server's own rate unless it has fallen behind.
const CATCH_UP_SECONDS = 0.3;
// Its counters' digits dim with the camera's distance from it, in world units: from here on, and dimmed out by here. In
// this many steps, each a redraw.
export const COUNTER_DIM_START_DISTANCE = 5;
export const COUNTER_DIM_END_DISTANCE = 20;
const COUNTER_DIM_STEPS = 32;
// With this many balls left or fewer, its counters warn of it: red, blinking, each blink this long in seconds, lit for
// its first half.
export const COUNTER_WARNING_BALLS = 3;
export const COUNTER_BLINK_SECONDS = 0.6;

const cameraPositionTemp = new THREE.Vector3();

// A cannon, which the server plays (see CannonUtil): all this does is show what its state says. The barrel turns to
// where the state has it aim, at the rate the server turns it, so that an aim told in steps shows as one turn; the
// counters show the balls left, red and blinking when few are, dimmer the farther off the camera is; a ball fewer is a
// shot, told to whatever shows and sounds one, as is its switch thrown by someone, and not its switching itself off. Its
// sleep, while switched off, is its ParticleEmitter's. Told it is scrap, it lies wrecked from then on, which is told once
// too, and shows nothing more but the turns it is given.
export default class CannonGameObject extends GameObject
{
    private instancedMeshComposer: InstancedMeshComposer;
    private particleEmitter: ParticleEmitter;
    private state: CannonState;
    private shownAim: CannonAim;
    private turnSound: SpatialAudioVoice | undefined;
    private turnSoundSecondsLeft = 0;
    // How long its counters have warned, which their blink is timed from.
    private warningSeconds = 0;

    constructor(params: AddObjectSignal)
    {
        super(params);

        this.instancedMeshComposer = this.components.instancedMeshComposer as InstancedMeshComposer;
        if (!this.instancedMeshComposer)
            throw new Error("CannonGameObject requires InstancedMeshComposer component");
        this.particleEmitter = this.components.particleEmitter as ParticleEmitter;
        if (!this.particleEmitter)
            throw new Error("CannonGameObject requires ParticleEmitter component");

        this.state = CannonStateUtil.getObjectState(params);
        this.shownAim = this.getTarget();
    }

    async onDespawn(): Promise<void>
    {
        this.setTurnSound(false);
        await super.onDespawn();
    }

    // What a click on it in play mode does (see PlayModeClickCallbackMap), whoever clicks: switches it on if it is off, and
    // off if it is on. It is played with, not edited, so no undo takes it back. Scrap, which has no switch, refuses it.
    throwSwitch(): void
    {
        const room = App.getCurrentRoom();
        if (room != undefined)
        {
            void RoomEditUtil.make(room, new SetObjectMetadataSignal(room.id, this.params.objectId,
                ObjectMetadataKeyEnumMap.CannonState, CannonStateUtil.encodeSwitch(!this.state.on)));
        }
    }

    onSetMetadata(key: ObjectMetadataKey, value: string)
    {
        super.onSetMetadata(key, value);
        if (key === ObjectMetadataKeyEnumMap.QuarterTurns && this.isScrap())
            this.pose();
        if (key !== ObjectMetadataKeyEnumMap.CannonState)
            return;

        const {on: wasOn, ballsLeft: ballsBefore} = this.state;
        const wasScrap = this.isScrap();
        this.state = CannonStateUtil.getObjectState(this.params);
        if (this.isScrap())
        {
            if (!wasScrap)
                this.turnToScrap();
            return;
        }
        // Awake, it has none of its sleep left in the air, which the word for its switch would show over.
        if (this.state.on && !wasOn)
            this.particleEmitter.clear();
        if (this.state.on != wasOn && CannonStateUtil.isSwitchThrow(value))
            cannonSwitchedObservable.set({position: this.getMiddle(), on: this.state.on});
        if (this.state.ballsLeft == ballsBefore)
            return;
        // It fires the way the server has it aimed, wherever its barrel had got to here.
        if (this.state.ballsLeft < ballsBefore)
            this.shownAim = this.getTarget();
        this.pose();
        if (this.state.ballsLeft < ballsBefore)
        {
            const {pos, dir} = this.params.transform;
            cannonFiredObservable.set({position: CannonAimUtil.getMuzzle(pos, dir, this.state.aim),
                direction: CannonAimUtil.getDirection(dir, this.state.aim)});
        }
    }

    // On another face its counters may be elsewhere, their digits running another way (see CannonCompositionUtil.pose).
    onTransformChanged(resized: boolean)
    {
        this.pose();
        super.onTransformChanged(resized);
        this.turnSound?.setPosition(this.getPivot());
    }

    update(deltaTime: number)
    {
        if (this.isScrap())
            return;
        const target = this.getTarget();
        const left = CannonAimUtil.getAngleBetween(this.shownAim, target);
        const turning = left > TURN_SOUND_MIN_ANGLE;
        if (target.yaw != this.shownAim.yaw || target.pitch != this.shownAim.pitch)
        {
            // At the server's rate, or faster where it has fallen behind what the server tells in a step.
            const rate = Math.max(CANNON_TURN_RATE, left / CATCH_UP_SECONDS);
            this.shownAim = CannonAimUtil.turnToward(this.shownAim, target, rate * deltaTime);
            this.pose();
        }

        const {on, phase} = this.state;
        const aiming = on && (phase == CannonPhaseEnumMap.Aiming || phase == CannonPhaseEnumMap.Ready);
        this.turnSoundSecondsLeft = (turning && aiming) ? TURN_SOUND_HOLD_SECONDS
            : Math.max(0, this.turnSoundSecondsLeft - deltaTime);
        this.setTurnSound(this.turnSoundSecondsLeft > 0);

        const warning = this.state.ballsLeft <= COUNTER_WARNING_BALLS;
        this.warningSeconds = warning ? this.warningSeconds + deltaTime : 0;
        const lit = !warning || this.warningSeconds % COUNTER_BLINK_SECONDS < 0.5 * COUNTER_BLINK_SECONDS;
        // Set on the parts as they stand, which a recomposing gives their full green again.
        const parts = this.instancedMeshComposer.getParts();
        if (CannonCompositionUtil.setCounterLight(parts, this.getCounterGlow(), warning, lit))
            this.instancedMeshComposer.redrawParts();
    }

    // How much of their glow its counters' digits show from where the camera is.
    private getCounterGlow(): number
    {
        const pivot = this.getPivot();
        const camera = GraphicsManager.getCamera().getWorldPosition(cameraPositionTemp);
        const distance = Math.hypot(camera.x - pivot.x, camera.y - pivot.y, camera.z - pivot.z);
        const glow = (COUNTER_DIM_END_DISTANCE - distance) / (COUNTER_DIM_END_DISTANCE - COUNTER_DIM_START_DISTANCE);
        return Math.round(Math.max(0, Math.min(1, glow)) * COUNTER_DIM_STEPS) / COUNTER_DIM_STEPS;
    }

    private getTarget(): CannonAim
    {
        return CannonStateUtil.getShownAim(this.state, this.params.transform.dir, QuarterTurnsUtil.getQuarterTurns(this.params));
    }

    private isScrap(): boolean
    {
        return this.state.phase == CannonPhaseEnumMap.Scrap;
    }

    private turnToScrap(): void
    {
        this.setTurnSound(false);
        this.turnSoundSecondsLeft = 0;
        this.pose();
        cannonScrappedObservable.set({position: this.getMiddle()});
    }

    private pose(): void
    {
        const parts = this.instancedMeshComposer.getParts();
        // Scrap lies at once the way it would hang on the face it is on, with no turning there.
        if (this.isScrap())
            CannonCompositionUtil.poseScrap(parts, CannonAimUtil.getLocalDirection(this.getTarget()));
        else
        {
            CannonCompositionUtil.pose(parts, this.params.transform.dir, CannonAimUtil.getLocalDirection(this.shownAim),
                this.state.ballsLeft);
        }
        this.instancedMeshComposer.redrawParts();
    }

    private setTurnSound(playing: boolean): void
    {
        if (playing == (this.turnSound != undefined))
            return;
        if (playing)
        {
            this.turnSound = AudioManager.playLoopAt("cannon/turn", this.getPivot(),
                {volume: TURN_SOUND_VOLUME, range: TURN_SOUND_RANGE});
        }
        else
        {
            this.turnSound!.stop();
            this.turnSound = undefined;
        }
    }

    private getPivot()
    {
        return CannonAimUtil.getPivot(this.params.transform.pos, this.params.transform.dir);
    }

    // The middle of the box it is solid as.
    private getMiddle(): Vec3
    {
        const {objectTypeIndex, transform} = this.params;
        return PhysicsColliderStateUtil.getObjectColliderState(objectTypeIndex, transform)?.hitbox.center ?? transform.pos;
    }
}
