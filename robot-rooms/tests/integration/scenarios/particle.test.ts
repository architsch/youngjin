/** Particles and animated sprites, without a GPU. */
import { describe, it, expect, beforeEach, afterEach, vi, Mock, MockInstance } from "vitest";
import fc from "fast-check";

vi.mock("../../../src/client/graphics/graphicsManager", async () => {
    const THREE = await import("three");
    const camera = new THREE.PerspectiveCamera();
    const scene = new THREE.Scene();
    const lightBlockMap = { requestRecomputation() {}, resetForRoom(_voxels?: unknown) {},
        getNearbyLightAt(_worldPos: unknown, out: any) { return out.setRGB(0, 0, 0); } };
    return { default: { getCamera: () => camera, getScene: () => scene,
        getLightBlockMap: () => lightBlockMap, isResolutionAtFloor: () => false,
        setViewReferenceOffset: () => {}, setPointLightSurroundings: () => {},
        setRoomLightingPrefs: () => {} } };
});

vi.mock("../../../src/client/app", () => {
    const App = {
        getCurrentRoom: vi.fn(),
        getVoxelQuads: vi.fn(),
        getUser: vi.fn(),
        getWatchedUserID: vi.fn(() => ""),
        getEnv: vi.fn(),
        // As with no room on its way.
        whenInRoom: async (roomID: string) => App.getCurrentRoom()?.id == roomID,
    };
    return { default: App };
});

vi.mock("../../../src/client/graphics/types/gizmo/generic/worldSpaceOutlineRect", () => ({
    default: class WorldSpaceOutlineRectStub
    {
        static async create() { return new WorldSpaceOutlineRectStub(); }
        addToParent() {}
        setTransform() {}
        setTransformRaw() {}
        setVisible() {}
        dispose() {}
    },
}));

import App from "../../../src/client/app";
import ParticleRingAllocator from "../../../src/client/graphics/particle/types/particleRingAllocator";
import ParticleBatch from "../../../src/client/graphics/particle/types/particleBatch";
import ParticleSpawn from "../../../src/client/graphics/particle/types/particleSpawn";
import ParticleParamTextureUtil from "../../../src/client/graphics/particle/util/particleParamTextureUtil";
import ParticleEffectConfigUtil from "../../../src/client/graphics/particle/util/particleEffectConfigUtil";
import ParticleEffectConfigMap from "../../../src/client/graphics/particle/maps/particleEffectConfigMap";
import SpriteConfigMap from "../../../src/client/graphics/particle/maps/spriteConfigMap";
import ObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/objectTypeConfig";
import ParticleSystem from "../../../src/client/graphics/particle/particleSystem";
import { PARTICLE_CURVE_SAMPLES, PARTICLE_KIND_CODE, PARTICLE_ORIENTATION_CODE, PARTICLE_PARAM_ROW_TEXELS,
    PARTICLE_PARAM_TEXEL } from "../../../src/client/graphics/shaders/particleShader";
import ClientVoxelManager from "../../../src/client/voxel/clientVoxelManager";
import { objectEditObservable, roomShapeChangedObservable,
    voxelBlockEditObservable } from "../../../src/client/system/clientObservables";
import { BREAK_SPACING } from "../../../src/client/graphics/particle/util/particleTriggerUtil";
import AdminPrefsUtil from "../../../src/shared/object/util/adminPrefsUtil";
import PhysicsColliderStateUtil from "../../../src/shared/physics/util/physicsColliderStateUtil";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import Vec3 from "../../../src/shared/math/types/vec3";
import ObjectScaleUtil from "../../../src/shared/object/util/objectScaleUtil";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import AddVoxelBlockSignal from "../../../src/shared/voxel/types/update/addVoxelBlockSignal";
import RemoveVoxelBlockSignal from "../../../src/shared/voxel/types/update/removeVoxelBlockSignal";
import SetVoxelQuadTextureSignal from "../../../src/shared/voxel/types/update/setVoxelQuadTextureSignal";
import Room from "../../../src/shared/room/types/room";
import { createEditingUser } from "../helpers/mockUser";
import { buildPillar, createRoom, quadIndexOf } from "../helpers/selectionHarness";

const FLOATS_PER_INSTANCE = 16;

// ─── Fixtures ───

function makeSpawn(overrides: Partial<ParticleSpawn> = {}): ParticleSpawn
{
    return {emitterId: 0, origin: {x: 1, y: 2, z: 3}, spawnTime: 0, velocity: {x: 0, y: 1, z: 0}, lifetime: 1,
        paramRow: 0, seed: 0.5, size: 0.2, timeScale: 1, packedTint: 0xffffff, levelAtBirth: 1, landingY: -1e6, ...overrides};
}

// The batch's own instance data, which is what the shader reads.
function instanceData(batch: ParticleBatch): Float32Array
{
    return (batch as unknown as {data: Float32Array}).data;
}

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
});

// ─── The ring of transient particles ───

describe("ParticleRingAllocator", () => {
    it("reports what each frame wrote as at most two runs, covering exactly what was written", () => {
        fc.assert(fc.property(fc.integer({min: 1, max: 64}), fc.array(fc.integer({min: 0, max: 100}), {maxLength: 30}),
            (capacity, framesOfSpawns) => {
                const ring = new ParticleRingAllocator(capacity);
                const ranges: {start: number, count: number}[] = [];
                for (const spawns of framesOfSpawns)
                {
                    const written = new Set<number>();
                    for (let i = 0; i < spawns; ++i)
                        written.add(ring.allocate());
                    ring.takeDirtyRanges(ranges);

                    expect(ranges.length).toBeLessThanOrEqual(2);
                    const covered = new Set<number>();
                    for (const range of ranges)
                    {
                        expect(range.start).toBeGreaterThanOrEqual(0);
                        expect(range.start + range.count).toBeLessThanOrEqual(capacity);
                        for (let i = range.start; i < range.start + range.count; ++i)
                            covered.add(i);
                    }
                    expect([...covered].sort((a, b) => a - b)).toEqual([...written].sort((a, b) => a - b));
                    expect(ring.getHighWaterMark()).toBeLessThanOrEqual(capacity);
                }
            }));
    });
});

// ─── A batch: sprite slots and the ring ───

describe("ParticleBatch", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("ends at once what one emitter has in flight, and touches no other's, nor a sprite", () => {
        const batch = new ParticleBatch("blended", 1, 4);
        batch.setSpritePose(batch.rentSlot(3, 0)!, {x: 1, y: 2, z: 3}, 5, 1, 1);
        for (const emitterId of [7, 8, 7])
            batch.writeParticle(makeSpawn({emitterId, lifetime: 10}), 0);
        const expected = [...instanceData(batch)];
        batch.endParticlesOf(7, 1);
        expect(batch.getNumLiveParticles(1)).toBe(1);
        // No life left where the shader reads it, after the one sprite slot, and all else as it was.
        for (const entry of [0, 2])
            expected[(1 + entry) * FLOATS_PER_INSTANCE + 7] = 0;
        expect([...instanceData(batch)]).toEqual(expected);

        // An entry is its latest particle's emitter's, and one it ended counts as free.
        for (const emitterId of [9, 8])
            batch.writeParticle(makeSpawn({emitterId, spawnTime: 2, lifetime: 10}), 2);
        expect(batch.getNumOverwrites()).toBe(0);
        batch.endParticlesOf(7, 3);
        expect(batch.getNumLiveParticles(3)).toBe(3);
        batch.endParticlesOf(8, 3);
        expect(batch.getNumLiveParticles(3)).toBe(1);
    });

    it("forgets every particle when cleared, so none reappears under a new clock", () => {
        const batch = new ParticleBatch("blended", 0, 4);
        batch.writeParticle(makeSpawn({spawnTime: 5, lifetime: 10}), 5);
        batch.clearParticles();
        expect(batch.getNumLiveParticles(6)).toBe(0);
    });
});

// ─── Parameter rows ───

describe("ParticleParamTextureUtil", () => {
    it("lays a layer's row out as the shader reads it", () => {
        const data = new Float32Array(2 * PARTICLE_PARAM_ROW_TEXELS * 4);
        const sprite = {u: 0.25, v: 0.5, width: 0.0625, height: 0.125, frames: 4};
        ParticleParamTextureUtil.writeLayerRow(data, 1, {
            sprite: "puff", orientation: "velocity", additiveness: 0.7, lit: true,
            speed: [1, 2], lifetime: [1, 1], size: [0.1, 0.1], spin: [-1, 3], gravity: 9, drag: 2,
            turbulence: 0.1, stretch: 0.3, frameRate: 12,
            alphaCurve: [0, 1], sizeCurve: [1, 3], colorCurve: ["#ffffff"],
        }, sprite);
        const texel = (index: number) => [...data.subarray((PARTICLE_PARAM_ROW_TEXELS + index) * 4,
            (PARTICLE_PARAM_ROW_TEXELS + index) * 4 + 4)].map(v => Number(v.toFixed(5)));
        expect(texel(PARTICLE_PARAM_TEXEL.atlasRect)).toEqual([0.25, 0.5, 0.0625, 0.125]);
        expect(texel(PARTICLE_PARAM_TEXEL.animation))
            .toEqual([4, 12, PARTICLE_KIND_CODE.particle, PARTICLE_ORIENTATION_CODE.velocity]);
        expect(texel(PARTICLE_PARAM_TEXEL.motion)).toEqual([9, 2, 0.1, 0.3]);
        expect(texel(PARTICLE_PARAM_TEXEL.look)).toEqual([0.7, 1, -1, 3]);
        // Alpha rides in the color curve's fourth channel; size is packed four samples to a texel.
        expect(texel(PARTICLE_PARAM_TEXEL.colorCurve)[3]).toBe(0);
        expect(texel(PARTICLE_PARAM_TEXEL.colorCurve + PARTICLE_CURVE_SAMPLES - 1)[3]).toBe(1);
        const lastSample = PARTICLE_CURVE_SAMPLES - 1;
        expect(texel(PARTICLE_PARAM_TEXEL.sizeCurve)[0]).toBe(1);
        expect(texel(PARTICLE_PARAM_TEXEL.sizeCurve + Math.floor(lastSample / 4))[lastSample % 4]).toBe(3);
        // Nothing else is written into the neighbouring row.
        expect(data.subarray(0, PARTICLE_PARAM_ROW_TEXELS * 4).every(v => v == 0)).toBe(true);
    });
});

// ─── Effect definitions ───

describe("effect definitions", () => {
    it("are all sound, since the JSON map is never type-checked", () => {
        for (const effect of ParticleEffectConfigMap.getEffects())
        {
            const problems = ParticleEffectConfigUtil.getProblems(ParticleEffectConfigMap.getConfig(effect)!);
            expect({effect, problems}).toEqual({effect, problems: []});
        }
    });

    it("include every effect the gameplay events play, whatever the editor renamed", () => {
        for (const effect of ["blockRemoved", "dollarCollected", "cannonFire", "cannonBallBounce", "cannonBallBurst",
            "cannonPuff", "cannonSwitchOn", "cannonSwitchOff", "objectDestroyed", "playerVanish"])
            expect(ParticleEffectConfigMap.getConfig(effect), effect).toBeDefined();
    });

    it("include every effect and sprite an object type shows, which it names from shared code", () => {
        const typesShowingOne: string[] = [];
        for (const config of ObjectTypeConfigMap.getAllConfigs())
        {
            const components: ObjectTypeConfig["components"]["spawnedByAny"] = config.components.spawnedByAny;
            const effect = components?.particleEmitter?.baseline.effect;
            const sprite = components?.animatedSprite?.baseline.sprite;
            if (effect != undefined)
                expect(ParticleEffectConfigMap.getConfig(effect), `${config.objectType}: ${effect}`).toBeDefined();
            if (sprite != undefined)
                expect(SpriteConfigMap.getConfig(sprite), `${config.objectType}: ${sprite}`).toBeDefined();
            if (effect != undefined || sprite != undefined)
                typesShowingOne.push(config.objectType);
        }
        expect(typesShowingOne).toContain("Fan");
    });
});

// ─── Gameplay events ───

describe("voxel block events", () => {
    const ROOM_ID = "particle-room";
    const TEXTURES = [1, 1, 1, 1, 1, 1];
    let room: Room;
    let blockEdits: {kind: string, quadIndex: number}[];
    let shapeChanges: string[];

    beforeEach(() => {
        room = createRoom(ROOM_ID);
        (App.getCurrentRoom as Mock).mockReturnValue(room);
        (App.getVoxelQuads as Mock).mockReturnValue(room.voxelQuads);
        (App.getUser as Mock).mockReturnValue(createEditingUser());
        blockEdits = [];
        shapeChanges = [];
        voxelBlockEditObservable.addListener("particleTest", (edit) => { blockEdits.push({...edit}); });
        roomShapeChangedObservable.addListener("particleTest", (roomId) => { shapeChanges.push(roomId); });
        return () => {
            voxelBlockEditObservable.removeListener("particleTest");
            roomShapeChangedObservable.removeListener("particleTest");
        };
    });

    it("fires once per edit, with what the edit did", async () => {
        buildPillar(room, 10, 5);
        blockEdits.length = 0;
        const added = quadIndexOf(10, 6, "x", "+", 2);
        await ClientVoxelManager.onAddVoxelBlockSignalReceived(new AddVoxelBlockSignal(ROOM_ID, added, TEXTURES));
        await ClientVoxelManager.onSetVoxelQuadTextureSignalReceived(
            new SetVoxelQuadTextureSignal(ROOM_ID, added, 2));
        await ClientVoxelManager.onRemoveVoxelBlockSignalReceived(new RemoveVoxelBlockSignal(ROOM_ID, added));

        expect(blockEdits).toEqual([
            {kind: "add", quadIndex: added, own: false},
            {kind: "retexture", quadIndex: added, own: false},
            {kind: "remove", quadIndex: added, own: false},
        ]);
        // Retexturing leaves the room's shape alone.
        expect(shapeChanges).toEqual([ROOM_ID, ROOM_ID]);
    });
});

describe("object and cannon events", () => {
    const AT = {x: 6, y: 1.5, z: 9};
    const WALL_FACING = {x: 0, y: 0, z: 1};
    let play: MockInstance<typeof ParticleSystem.play>;

    function makeObject(objectType: string, scale = {x: 1, y: 1, z: 1}, metadata: {[key: number]: string} = {},
        facing = WALL_FACING): AddObjectSignal
    {
        const signal = new AddObjectSignal("room", "someone", "Someone", ObjectTypeConfigMap.getIndexByType(objectType),
            `${objectType}-1`, new ObjectTransform({...AT}, {...facing}, {...scale}));
        for (const [key, value] of Object.entries(metadata))
            signal.metadata[Number(key)] = new EncodableByteString(value);
        return signal;
    }

    function played(effect: string): {position: Vec3, options: {direction?: Vec3} | undefined}[]
    {
        return play.mock.calls.filter(call => call[0] == effect).map(call => ({position: call[1] as Vec3,
            options: call[2] as {direction?: Vec3} | undefined}));
    }

    beforeEach(() => {
        play = vi.spyOn(ParticleSystem, "play").mockImplementation(() => {});
        return () => play.mockRestore();
    });

    it("breaks an attached object taken away all over its face, whoever took it, each break out of the face", () => {
        for (const own of [false, true])
        {
            play.mockClear();
            const lamp = makeObject("Lamp");
            objectEditObservable.set({kind: "remove", object: lamp, own});
            const breaks = played("objectDestroyed");
            const {hitbox} = PhysicsColliderStateUtil.getObjectColliderState(lamp.objectTypeIndex, lamp.transform)!;
            const size = ObjectScaleUtil.getObjectSize(lamp.objectTypeIndex, lamp.transform.scale);
            expect(breaks.length).toBe(Math.max(1, Math.floor(size.x / BREAK_SPACING)) * Math.max(1, Math.floor(size.y / BREAK_SPACING)));
            for (const {position, options} of breaks)
            {
                expect(Math.abs(position.x - hitbox.center.x)).toBeLessThanOrEqual(0.5 * size.x);
                expect(Math.abs(position.y - hitbox.center.y)).toBeLessThanOrEqual(0.5 * size.y);
                expect(position.z).toBeCloseTo(hitbox.center.z, 9);
                expect(options?.direction).toEqual(WALL_FACING);
            }
            // Spread over it, about its middle.
            const mean = (axis: "x" | "y") => breaks.reduce((sum, {position}) => sum + position[axis], 0) / breaks.length;
            expect(mean("x")).toBeCloseTo(hitbox.center.x, 9);
            expect(mean("y")).toBeCloseTo(hitbox.center.y, 9);
            expect(new Set(breaks.map(({position}) => `${position.x},${position.y}`)).size).toBe(breaks.length);
        }
    });

    it("beams a player out where they stood as they leave, but neither one who goes by a door, whose body walks into " +
        "it, nor a ghost, nor the one whose eyes the camera is at", () => {
        const me = createEditingUser();
        (App.getUser as Mock).mockReturnValue(me);
        (App.getWatchedUserID as Mock).mockReturnValue("watched");
        const player = (userID: string, metadata: {[key: number]: string} = {}): AddObjectSignal =>
            Object.assign(makeObject("Player", undefined, metadata), {sourceUserID: userID});

        objectEditObservable.set({kind: "add", object: player("someone"), own: false});
        objectEditObservable.set({kind: "change", object: player("someone"), own: false});
        expect(play).not.toHaveBeenCalled();
        objectEditObservable.set({kind: "remove", object: player("someone"), own: false});
        expect(play.mock.calls).toEqual([["playerVanish", AT]]);

        play.mockClear();
        objectEditObservable.set({kind: "remove", object: player("someone"), own: false, throughDoor: true});
        objectEditObservable.set({kind: "remove", object: player(me.id), own: false});
        objectEditObservable.set({kind: "remove", object: player("watched"), own: false});
        objectEditObservable.set({kind: "remove", object: player("admin",
            {[ObjectMetadataKeyEnumMap.AdminPrefs]: AdminPrefsUtil.encode({ghostMode: true})}), own: false});
        expect(play).not.toHaveBeenCalled();
        (App.getWatchedUserID as Mock).mockReturnValue("");
    });
});
