import Vec3 from "../../../shared/math/types/vec3";
import Waveform from "../../../shared/math/types/waveform";
import WaveformUtil from "../../../shared/math/util/waveformUtil";
import Geometry3DUtil from "../../../shared/math/util/geometry3DUtil";
import ObjectScaleUtil from "../../../shared/object/util/objectScaleUtil";
import VoxelQueryUtil from "../../../shared/voxel/util/voxelQueryUtil";
import { ObjectMetadata } from "../../../shared/object/types/objectMetadata";
import ParticleEmitterDescriptor from "../../../shared/graphics/particle/types/particleEmitterDescriptor";
import ParticleSystem from "../../graphics/particle/particleSystem";
import ParticleEmitterHandle from "../../graphics/particle/types/particleEmitterHandle";
import ParticleSpawnUtil from "../../graphics/particle/util/particleSpawnUtil";
import { roomShapeChangedObservable } from "../../system/clientObservables";
import App from "../../app";
import GameObjectComponent from "./gameObjectComponent";
import PhysicsColliderStateUtil from "../../../shared/physics/util/physicsColliderStateUtil";

// No stream reaches farther than this before a wall stops it.
const MAX_STOP_DISTANCE = 32;
const WORLD_UP: Vec3 = {x: 0, y: 1, z: 0};

// A stream of particles out of its object's face (see ParticleSystem.createEmitter), resolved like
// AnimatedSprite's: its type's baseline, changed by what getOverride makes of the object's metadata. Sized
// to the object's footprint. One that walls stop is re-measured whenever the room's blocks change, and one
// given a reach ends there if no wall stops it sooner.
export default class ParticleEmitter extends GameObjectComponent
{
    private handle: ParticleEmitterHandle | undefined;
    private level: Waveform | undefined;
    private listeningForRoomShape = false;
    private hidden = false;

    async onSpawn(): Promise<void>
    {
        this.refresh();
    }

    async onDespawn(): Promise<void>
    {
        this.handle?.stop();
        this.handle = undefined;
        this.setListeningForRoomShape(false);
    }

    // Whatever the key: only the type's own getOverride knows which ones matter.
    onSetMetadata(): void
    {
        this.refresh();
    }

    onTransformChanged(_resized: boolean): void
    {
        this.refresh();
    }

    // Takes what it has let out so far out of the air (see ParticleSystem.clearEmitter).
    clear(): void
    {
        if (this.handle != undefined)
            ParticleSystem.clearEmitter(this.handle);
    }

    // As its object is hidden or shown (see OrbitOcclusionHider): the whole stream goes, and comes back, at once.
    setHidden(hidden: boolean): void
    {
        if (hidden == this.hidden)
            return;
        this.hidden = hidden;
        if (hidden)
        {
            this.clear();
            this.handle?.stop();
            this.handle = undefined;
        }
        this.refresh();
    }

    private refresh(): void
    {
        if (this.hidden)
            return;
        const descriptor = this.resolveDescriptor();
        if (this.handle != undefined && this.handle.effect !== descriptor.effect)
        {
            this.handle.stop();
            this.handle = undefined;
        }
        if (this.handle == undefined)
        {
            this.handle = ParticleSystem.createEmitter(descriptor.effect);
            this.level = undefined;
        }
        if (this.handle == undefined)
            return;

        const params = this.gameObject.params;
        const size = ObjectScaleUtil.getObjectSize(params.objectTypeIndex, params.transform.scale);
        const sizeScale = Math.max(size.x, size.y);
        // Thickened by as much as its reach speeds it up, so a longer stream is no thinner along its way.
        const reachBoost = this.getReachBoost(descriptor, sizeScale);
        this.handle.setPose(this.getOrigin(descriptor), descriptor.upright ? WORLD_UP : this.getNormal());
        this.handle.setScales((descriptor.rateScale ?? 1) * reachBoost, (descriptor.speedScale ?? 1) * reachBoost,
            sizeScale);
        this.handle.setParticleTimeScale(descriptor.particleTimeScale ?? 1);
        this.handle.setTint(descriptor.tint ?? "#ffffff");
        // Only a real change, so the level's phase carries on (see ParticleSystem's clock rebase).
        const level = descriptor.level ?? WaveformUtil.constant(1);
        if (this.level == undefined || !WaveformUtil.equals(level, this.level))
        {
            this.level = {...level};
            this.handle.setLevel(level);
        }
        this.setListeningForRoomShape(descriptor.stopAtBlocks ?? false);
        this.refreshStopDistance(descriptor);
    }

    private refreshStopDistance(descriptor: ParticleEmitterDescriptor): void
    {
        const voxels = App.getCurrentRoom()?.voxelGrid.voxels;
        const blockDistance = (descriptor.stopAtBlocks && voxels != undefined)
            ? VoxelQueryUtil.getDistanceToOccupiedBlock(voxels, this.getOrigin(descriptor),
                descriptor.upright ? WORLD_UP : this.getNormal(), MAX_STOP_DISTANCE)
            : Infinity;
        this.handle?.setStopDistance(Math.min(blockDistance, this.getReach(descriptor)));
    }

    // How far from where it emits its particles may carry (see ParticleEmitterDescriptor.reach).
    private getReach(descriptor: ParticleEmitterDescriptor): number
    {
        return (descriptor.reach == undefined) ? Infinity : Math.max(0, descriptor.reach - (descriptor.faceOffset ?? 0));
    }

    // How many times faster its particles must go for the slowest of them to carry to its reach; never slower.
    private getReachBoost(descriptor: ParticleEmitterDescriptor, sizeScale: number): number
    {
        const carry = ParticleSpawnUtil.getShortestCarry(this.handle!.config) * sizeScale * (descriptor.speedScale ?? 1);
        const reach = this.getReach(descriptor);
        return (reach < Infinity && carry > 0) ? Math.max(1, reach / carry) : 1;
    }

    private resolveDescriptor(): ParticleEmitterDescriptor
    {
        const config = this.componentConfig as {baseline: ParticleEmitterDescriptor,
            getOverride?: (metadata: ObjectMetadata) => Partial<ParticleEmitterDescriptor> | undefined};
        return {...config.baseline, ...(config.getOverride?.(this.gameObject.params.metadata) ?? {})};
    }

    private getNormal(): Vec3
    {
        return Geometry3DUtil.getAxisFacingBasis(this.gameObject.params.transform.dir).normal;
    }

    private getOrigin(descriptor: ParticleEmitterDescriptor): Vec3
    {
        const {objectTypeIndex, transform} = this.gameObject.params;
        const offset = descriptor.faceOffset ?? 0;
        // Over the middle of the object's box (see ParticleEmitterDescriptor.upright), or its position where it has none.
        if (descriptor.upright)
        {
            const middle = PhysicsColliderStateUtil.getObjectColliderState(objectTypeIndex, transform)?.hitbox.center
                ?? transform.pos;
            return {x: middle.x, y: middle.y + offset, z: middle.z};
        }
        const pos = transform.pos;
        const normal = this.getNormal();
        return {x: pos.x + normal.x * offset, y: pos.y + normal.y * offset, z: pos.z + normal.z * offset};
    }

    private setListeningForRoomShape(listen: boolean): void
    {
        if (listen === this.listeningForRoomShape)
            return;
        const key = `${this.gameObject.params.objectId}.ParticleEmitter`;
        if (listen)
            roomShapeChangedObservable.addListener(key, () => this.refreshStopDistance(this.resolveDescriptor()));
        else
            roomShapeChangedObservable.removeListener(key);
        this.listeningForRoomShape = listen;
    }
}
