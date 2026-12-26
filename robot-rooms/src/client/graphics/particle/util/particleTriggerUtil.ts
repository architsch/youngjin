import * as THREE from "three";
import Vec3 from "../../../../shared/math/types/vec3";
import Geometry3DUtil from "../../../../shared/math/util/geometry3DUtil";
import Vector3DUtil from "../../../../shared/math/util/vector3DUtil";
import ObjectTypeConfigMap from "../../../../shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../../shared/object/types/addObjectSignal";
import ObjectScaleUtil from "../../../../shared/object/util/objectScaleUtil";
import PhysicsColliderStateUtil from "../../../../shared/physics/util/physicsColliderStateUtil";
import VoxelQueryUtil from "../../../../shared/voxel/util/voxelQueryUtil";
import { PetActionEnumMap } from "../../../../shared/object/types/petAction";
import { PetInjectionEnumMap } from "../../../../shared/object/types/petInjection";
import AdminPrefsUtil from "../../../../shared/object/util/adminPrefsUtil";
import PetOwnerUtil from "../../../../shared/object/util/petOwnerUtil";
import PetScrapUtil from "../../../../shared/object/util/petScrapUtil";
import PetShownStateUtil from "../../../../shared/object/util/petShownStateUtil";
import App from "../../../app";
import { cannonBallBounceObservable, cannonBallBurstObservable, cannonFiredObservable, cannonScrappedObservable,
    cannonSwitchedObservable, objectCollectedObservable, objectEditObservable, petInjectedObservable,
    petSnoreObservable, petStrikeObservable, voxelBlockEditObservable } from "../../../system/clientObservables";
import ClientVoxelQueryUtil from "../../../voxel/util/clientVoxelQueryUtil";
import GraphicsManager from "../../graphicsManager";
import ParticleSystem from "../particleSystem";

// An attached object comes apart in small breaks about this far apart across its face, in world units, and never in
// more of them than this: a larger one's are as much farther apart.
export const BREAK_SPACING = 0.5;
export const MAX_BREAKS = 24;
// The word for a cannon's switch starts this far over the cannon's middle, in world units: just clear of its top, so that
// the cursor that clicked the cannon doesn't cover it. The top of its letters gets this much higher as it rises, by the
// speed, drag and size cannonSwitchOn and cannonSwitchOff are given.
export const SWITCH_WORD_LIFT = 0.65;
export const SWITCH_WORD_RISE = 0.45;
// It plays this much nearer the camera than the cannon, so that no part of the cannon hides it, or, where a ceiling would
// hide it, as much nearer as puts it in front of that, up to this share of the way.
export const SWITCH_WORD_LEAD = 0.7;
export const SWITCH_WORD_MAX_NEARNESS = 0.5;

const PLAYER_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Player");
const cameraPositionTemp = new THREE.Vector3();
const cannonMiddleTemp = new THREE.Vector3();
const wordStartTemp = new THREE.Vector3();
const wordTopTemp = new THREE.Vector3();
const rayTemp = new THREE.Ray();

// Which gameplay event plays which effect: the one place gameplay and particles meet, so gameplay code
// never calls the particle system. A block's removal plays one, as does someone else collecting a dollar bill, the
// only thing there is to collect; the user's own collecting is a bill flying to their count, not an effect (see
// DollarBillGameObject.onCollected). A cannon's shot, its ball's bounce and its ball's burst play one each, its turning
// to scrap a puff, and its switch, thrown by anyone, the word for what it is now. A pet plays one as something is put
// into it, as it rams another, at each breath it draws asleep, and as it goes, and a player as they leave but by a door,
// which their body walks into instead (see PlayerGameObject). An attached object taken away, by anyone or anything, comes
// apart all over its face, but for the scrap a pet comes back to life from, which goes in a burst of light that has the
// pet shining for a while; other object edits are left unbound.
const ParticleTriggerUtil =
{
    onVoxelBlockEdit: (edit: {kind: "add" | "remove" | "move" | "retexture", quadIndex: number}): void =>
    {
        if (edit.kind === "remove")
            ParticleSystem.play("blockRemoved", getBlockCenter(edit.quadIndex));
    },
    onObjectCollected: (object: AddObjectSignal): void =>
    {
        ParticleSystem.play("dollarCollected", object.transform.pos);
    },
    onCannonFired: (shot: {position: Vec3, direction: Vec3}): void =>
    {
        ParticleSystem.play("cannonFire", shot.position, {direction: shot.direction});
    },
    onCannonBallBounce: (bounce: {position: Vec3, normal: Vec3}): void =>
    {
        ParticleSystem.play("cannonBallBounce", bounce.position, {direction: bounce.normal});
    },
    onCannonBallBurst: (burst: {position: Vec3}): void =>
    {
        ParticleSystem.play("cannonBallBurst", burst.position);
    },
    onCannonScrapped: (wreck: {position: Vec3}): void =>
    {
        ParticleSystem.play("cannonPuff", wreck.position);
    },
    onCannonSwitched: (cannon: {position: Vec3, on: boolean}): void =>
    {
        const camera = GraphicsManager.getCamera().getWorldPosition(cameraPositionTemp);
        const middle = cannonMiddleTemp.set(cannon.position.x, cannon.position.y, cannon.position.z);
        const start = wordStartTemp.copy(middle).setY(middle.y + SWITCH_WORD_LIFT);
        const nearness = getSwitchWordNearness(camera, middle, start);
        // As much smaller as it is nearer, it looks just as it would over the cannon.
        ParticleSystem.play(cannon.on ? "cannonSwitchOn" : "cannonSwitchOff", start.lerp(camera, nearness),
            {scale: 1 - nearness});
    },
    onPetInjected: (given: {injection: number, position: Vec3}): void =>
    {
        ParticleSystem.play((given.injection == PetInjectionEnumMap.Battery) ? "petCharged" : "petRepaired", given.position);
    },
    onPetStrike: (strike: {position: Vec3}): void =>
    {
        ParticleSystem.play("petStrike", strike.position);
    },
    onPetSnore: (breath: {position: Vec3}): void =>
    {
        ParticleSystem.play("petSnore", breath.position);
    },
    // A pet taken away is beamed out, or, out of health, breaks down where it stood, and a player leaving the room other
    // than by a door is beamed out as a pet is. An NPC, which steps off a block rather than going with it, is nothing that
    // comes apart.
    onObjectEdit: (edit: {kind: "add" | "remove" | "change", object: AddObjectSignal, throughDoor?: boolean}): void =>
    {
        const {kind, object} = edit;
        if (kind == "remove" && PetOwnerUtil.isPet(object))
        {
            const dead = PetShownStateUtil.getObjectState(object).action == PetActionEnumMap.Dead;
            ParticleSystem.play(dead ? "petDeath" : "petVanish", object.transform.pos);
            return;
        }
        if (kind == "remove" && object.objectTypeIndex == PLAYER_TYPE_INDEX)
        {
            if (!edit.throughDoor && isSeenLeaving(object))
                ParticleSystem.play("playerVanish", object.transform.pos);
            return;
        }
        const attachment = ObjectTypeConfigMap.getConfigByIndex(object.objectTypeIndex).attachment;
        if (kind != "remove" || attachment == undefined || attachment.stepsAside)
            return;
        const middle = PhysicsColliderStateUtil.getObjectColliderState(object.objectTypeIndex, object.transform)?.hitbox.center
            ?? object.transform.pos;
        if (PetScrapUtil.isReviving(object))
        {
            ParticleSystem.play("petRevived", middle);
            return;
        }
        const {normal} = Geometry3DUtil.getAxisFacingBasis(object.transform.dir);
        for (const point of getBreakPoints(object, middle))
            ParticleSystem.play("objectDestroyed", point, {direction: normal});
    },
}

// The middle of the block that a quad belongs to.
function getBlockCenter(quadIndex: number): Vec3
{
    return VoxelQueryUtil.getVoxelBlockBox(VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex),
        VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex),
        VoxelQueryUtil.getVoxelQuadCollisionLayerFromQuadIndex(quadIndex)).center;
}

// Not a ghost, whom nobody sees, nor the player whose eyes the camera is at (see PlayerGameObject.isSeenThrough), whose
// going would light up the whole view.
function isSeenLeaving(player: AddObjectSignal): boolean
{
    return !AdminPrefsUtil.getObjectPrefs(player).ghostMode && player.sourceUserID != App.getUser().id
        && player.sourceUserID != App.getWatchedUserID();
}

// How much of the way to the camera the word for a cannon's switch plays (see SWITCH_WORD_LEAD), from its start over the
// cannon's middle.
function getSwitchWordNearness(camera: THREE.Vector3, middle: THREE.Vector3, start: THREE.Vector3): number
{
    const lead = SWITCH_WORD_LEAD / start.distanceTo(camera);
    // Where the cannon itself is out of sight, so is its word: it comes in front of nothing that hides both.
    if (ClientVoxelQueryUtil.lineSegmentIsBlockedByDrawnVoxelBlock(camera, middle))
        return Math.min(SWITCH_WORD_MAX_NEARNESS, lead);

    const top = wordTopTemp.copy(start).setY(start.y + SWITCH_WORD_RISE);
    rayTemp.origin.copy(camera);
    rayTemp.direction.subVectors(top, camera).normalize();
    const ceiling = ClientVoxelQueryUtil.getFirstDrawnFaceAlongRay(rayTemp);
    const clearOfCeiling = (ceiling == undefined) ? 0 : 1 - camera.distanceTo(ceiling.point) / camera.distanceTo(top);
    return Math.min(SWITCH_WORD_MAX_NEARNESS, Math.max(lead, clearOfCeiling));
}

// Where an attached object's breaks are: a grid over its footprint, through its middle.
function getBreakPoints(object: AddObjectSignal, middle: Vec3): Vec3[]
{
    const {right, up} = Geometry3DUtil.getAxisFacingBasis(object.transform.dir);
    const size = ObjectScaleUtil.getObjectSize(object.objectTypeIndex, object.transform.scale);
    const spacing = Math.max(BREAK_SPACING, Math.sqrt(size.x * size.y / MAX_BREAKS));
    const numAcross = Math.max(1, Math.floor(size.x / spacing));
    const numUp = Math.max(1, Math.floor(size.y / spacing));

    const points: Vec3[] = [];
    for (let i = 0; i < numAcross; ++i)
    {
        for (let j = 0; j < numUp; ++j)
        {
            points.push(Vector3DUtil.add(middle, Vector3DUtil.add(
                Vector3DUtil.scale(right, ((i + 0.5) / numAcross - 0.5) * size.x),
                Vector3DUtil.scale(up, ((j + 0.5) / numUp - 0.5) * size.y))));
        }
    }
    return points;
}

// Observable dispatch has no try/catch, so an effect that fails must not stop the listeners after it.
function guarded<T>(handle: (event: T) => void): (event: T) => void
{
    return (event: T) =>
    {
        try
        {
            handle(event);
        }
        catch (err)
        {
            console.error("ParticleTriggerUtil :: Failed to play an effect", err);
        }
    };
}

// Registered on import (see app.ts); events before the particle system loads play nothing.
voxelBlockEditObservable.addListener("particleTriggerUtil", guarded(ParticleTriggerUtil.onVoxelBlockEdit));
objectCollectedObservable.addListener("particleTriggerUtil", guarded(ParticleTriggerUtil.onObjectCollected));
cannonFiredObservable.addListener("particleTriggerUtil", guarded(ParticleTriggerUtil.onCannonFired));
cannonBallBounceObservable.addListener("particleTriggerUtil", guarded(ParticleTriggerUtil.onCannonBallBounce));
cannonBallBurstObservable.addListener("particleTriggerUtil", guarded(ParticleTriggerUtil.onCannonBallBurst));
cannonScrappedObservable.addListener("particleTriggerUtil", guarded(ParticleTriggerUtil.onCannonScrapped));
cannonSwitchedObservable.addListener("particleTriggerUtil", guarded(ParticleTriggerUtil.onCannonSwitched));
petInjectedObservable.addListener("particleTriggerUtil", guarded(ParticleTriggerUtil.onPetInjected));
petStrikeObservable.addListener("particleTriggerUtil", guarded(ParticleTriggerUtil.onPetStrike));
petSnoreObservable.addListener("particleTriggerUtil", guarded(ParticleTriggerUtil.onPetSnore));
objectEditObservable.addListener("particleTriggerUtil", guarded(ParticleTriggerUtil.onObjectEdit));

export default ParticleTriggerUtil;
