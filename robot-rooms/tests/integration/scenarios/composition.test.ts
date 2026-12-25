/**
 * The strings that say how a player, a door and other things of many parts look. They are relayed between clients, so
 * decoding treats them as untrusted.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import fc from "fast-check";
import * as THREE from "three";
import { runScenario } from "../helpers/scenarioRunner";
import { getPendingSignals } from "../helpers/invariants";
import { regularRoom, namedUser, usersInRoom } from "../helpers/scenarioPresets";
import {
    encodePlayerComposition, decodePlayerComposition, playerCodecPrefix,
    decodeDoorComposition, doorCodecPrefix, getLooks,
} from "../helpers/composition";
import { PlayerCompositionCodec } from "../../../src/shared/graphics/mesh/composition/types/compositionCodec/playerCompositionCodec";
import { DoorCompositionCodec } from "../../../src/shared/graphics/mesh/composition/types/compositionCodec/doorCompositionCodec";
import InstancedPartUtil from "../../../src/client/graphics/util/instancedPartUtil";
import DoorObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/doorObjectTypeConfig";

import ColorUtil from "../../../src/shared/math/util/colorUtil";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { InstancedMeshCompositionBuilderMap } from "../../../src/shared/graphics/mesh/composition/maps/instancedMeshCompositionBuilderMap";
import { InstancedMeshCompositionCodecMap } from "../../../src/shared/graphics/mesh/composition/maps/instancedMeshCompositionCodecMap";
import { InstancedMeshCompositionCodecTypeEnumMap } from "../../../src/shared/graphics/mesh/composition/types/instancedMeshCompositionCodecType";
import PreEncodedCompositionStringMap from "../../../src/shared/graphics/mesh/composition/maps/preEncodedCompositionStringMap";
import InstancedMeshCapacityMap from "../../../src/shared/graphics/mesh/composition/maps/instancedMeshCapacityMap";
import InstancedMeshIdMap from "../../../src/shared/graphics/mesh/maps/instancedMeshIdMap";
import StringUtil from "../../../src/shared/math/util/stringUtil";
import InstancedMeshCompositionPart from "../../../src/shared/graphics/mesh/composition/types/instancedMeshCompositionPart";
import { InstancedMeshCompositionParams } from "../../../src/shared/graphics/mesh/composition/types/compositionParams/instancedMeshCompositionParams";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import { DIR_VEC_BY_CODE,
    OBJECT_INSTANCED_MESH_COMPOSITION_METADATA_MAX_LENGTH,
    UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";
import PlayerCompositionConstants
    from "../../../src/shared/graphics/mesh/composition/types/compositionConstants/playerCompositionConstants";
import { PLAYER_HEIGHT, PLAYER_RADIUS_XZ } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";

const COMPOSITION_KEY = ObjectMetadataKeyEnumMap.InstancedMeshComposition;

// Asserts a decoded composition is drawable (the part count varies with variants, so isn't checked).
function expectRenderableBody(
    params: InstancedMeshCompositionParams, parts: InstancedMeshCompositionPart[]): void
{
    expect(parts.length).toBeGreaterThan(0);

    // Every part must name a mesh that was sized for it, or it goes undrawn.
    for (const part of parts)
    {
        expect(InstancedMeshCapacityMap).toHaveProperty(
            InstancedMeshIdMap.getInstancedMeshId(part.geometryId, part.materialId));
        for (const vec of [part.offset, part.dir, part.scale])
        {
            expect(Number.isFinite(vec.x)).toBe(true);
            expect(Number.isFinite(vec.y)).toBe(true);
            expect(Number.isFinite(vec.z)).toBe(true);
        }
    }
}

// Maps each entry of the composition's `types` to the body-part builder it selects a variant of.
const BUILDER_TYPE_BY_PART: {[part: string]: string} = {
    head: "PlayerHead",
    ear: "PlayerEar",
    hat: "PlayerHat",
    torso: "PlayerTorso",
    arm: "PlayerArm",
    bottom: "PlayerBottom",
};

// Where the codec places each slot, in grid units, the left ear and arm mirrored; and the heights of the neck and the
// waist every body has. A test holds these to the codec (see PlayerCompositionCodec).
const SLOT_PLACEMENTS: {[part: string]: {x: number, y: number, z: number, mirrored: boolean}[]} = {
    head: [{x: 0, y: 6, z: 0, mirrored: false}],
    ear: [{x: 2.5, y: 6, z: 0, mirrored: false}, {x: -2.5, y: 6, z: 0, mirrored: true}],
    hat: [{x: 0, y: 9, z: 0, mirrored: false}],
    torso: [{x: 0, y: -1, z: 0, mirrored: false}],
    arm: [{x: 2.5, y: -1, z: 0, mirrored: false}, {x: -2.5, y: -1, z: 0, mirrored: true}],
    bottom: [{x: 0, y: -8, z: 0, mirrored: false}],
};
const NECK_Y = 3.5;
const WAIST_Y = -5.5;

function buildSlot(part: string, params: InstancedMeshCompositionParams): InstancedMeshCompositionPart[]
{
    const parts: InstancedMeshCompositionPart[] = [];
    for (const {x, y, z, mirrored} of SLOT_PLACEMENTS[part])
    {
        const builder = InstancedMeshCompositionBuilderMap[`${BUILDER_TYPE_BY_PART[part]}_${params.types[part]}`](
            params, parts).offset(x, y, z);
        (mirrored ? builder.mirrored() : builder).run();
    }
    return parts;
}

function buildFixed(params: InstancedMeshCompositionParams, y: number): InstancedMeshCompositionPart[]
{
    const parts: InstancedMeshCompositionPart[] = [];
    InstancedMeshCompositionBuilderMap["PlayerNeckAndWaist"](params, parts).offset(0, y, 0).run();
    return parts;
}

// A part's extent as a box, a cylinder's by its axis and diameter, and the axes across which it has flat faces: a box's
// three, a cylinder's own (its ends), and none of a square's, which lies over another face on purpose (the eyes).
interface PartBox
{
    min: number[];
    max: number[];
    flatAxes: number[];
}

function toPartBox(part: InstancedMeshCompositionPart): PartBox
{
    const center = [part.offset.x, part.offset.y, part.offset.z];
    const dir = [part.dir.x, part.dir.y, part.dir.z].map(Math.abs);
    const axis = dir.indexOf(Math.max(...dir));
    let half = [0.5 * part.scale.x, 0.5 * part.scale.y, 0.5 * part.scale.z];
    let flatAxes = [0, 1, 2];
    if (part.geometryId == "Cylinder")
    {
        const radius = 0.25 * (part.scale.x + part.scale.y);
        half = [radius, radius, radius];
        half[axis] = 0.5 * part.scale.z;
        flatAxes = [axis];
    }
    else if (part.geometryId == "Square")
    {
        half[axis] = 0;
        flatAxes = [];
    }
    return {min: center.map((c, i) => c - half[i]), max: center.map((c, i) => c + half[i]), flatAxes};
}

// Every shape of every slot ("head 3", numbered from 1 as agents number them), and the neck and waist, as boxes.
function getPartBoxesByShape(): {[shape: string]: PartBox[]}
{
    const {params} = PlayerCompositionCodec.getRandomComposition(0, UNIT_VEC3);
    const byShape: {[shape: string]: PartBox[]} = {
        "neck and waist": [...buildFixed(params, NECK_Y), ...buildFixed(params, WAIST_Y)].map(toPartBox),
    };
    for (const part of Object.keys(SLOT_PLACEMENTS))
    {
        for (let type = 0; type < PlayerCompositionConstants.numTypes[part]; ++type)
        {
            byShape[`${part} ${type + 1}`] = buildSlot(part, {...params, types: {...params.types, [part]: type}})
                .map(toPartBox);
        }
    }
    return byShape;
}

describe("player mesh composition", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    // ─── Codec: round-trip & determinism ───────────────────────────────

    it("a composition survives an encode/decode round-trip", () => {
        const {params, parts} = PlayerCompositionCodec.getRandomComposition(12345, UNIT_VEC3);
        const encoded = playerCodecPrefix() + PlayerCompositionCodec.encode(params, parts);

        const decoded = decodePlayerComposition(encoded);

        expect(decoded.params.types).toEqual(params.types);
        expect(decoded.params.colors).toEqual(params.colors);
        expect(decoded.parts.length).toBe(parts.length);
    });

    // ─── Codec: robustness against untrusted input ─────────────────────

    it("decoding an arbitrary string never throws and still yields a full body", () => {
        fc.assert(fc.property(fc.string(), (garbage) => {
            const decoded = decodePlayerComposition(playerCodecPrefix() + garbage);
            expectRenderableBody(decoded.params, decoded.parts);
        }), {numRuns: 500});
    });

    it("decoded params are canonical, so a hostile string cannot smuggle an out-of-range part type", () => {
        fc.assert(fc.property(fc.string(), (garbage) => {
            const decoded = decodePlayerComposition(playerCodecPrefix() + garbage);
            const types = decoded.params.types as {[part: string]: number};
            for (const part of Object.keys(types))
            {
                // A decoded part type must name an existing body-part variant.
                const builderType = `${BUILDER_TYPE_BY_PART[part]}_${types[part]}`;
                expect(InstancedMeshCompositionBuilderMap[builderType],
                    `no builder registered for "${builderType}"`).toBeDefined();
            }
        }), {numRuns: 500});
    });

    // ─── Permissions ───────────────────────────────────────────────────

    it("a user can set his/her own player's composition", async () => {
        const composition = encodePlayerComposition(1);
        await runScenario({
            name: "own composition",
            rooms: [regularRoom("comp-room")],
            users: usersInRoom(2, "comp-room"),
            actions: [
                { type: "setPlayerComposition", userIndex: 0, seed: 1 },
            ],
            assertions: ({ users, harness }) => {
                const obj = harness.getPlayerObject(users[0].user.id);
                expect(obj!.metadata[COMPOSITION_KEY]?.str).toBe(composition);
            },
        });
    });

    it("a user cannot set another player's composition", async () => {
        await runScenario({
            name: "foreign composition rejected",
            rooms: [regularRoom("comp-perm")],
            users: usersInRoom(2, "comp-perm"),
            actions: [
                // User 0 tries to rewrite user 1's appearance.
                { type: "setObjectMetadata", userIndex: 0, targetUserIndex: 1,
                    metadataKey: COMPOSITION_KEY, metadataValue: encodePlayerComposition(2) },
            ],
            assertions: ({ users, harness }) => {
                const victim = harness.getPlayerObject(users[1].user.id);
                expect(victim!.metadata[COMPOSITION_KEY]).toBeUndefined();
                // The rejection is corrected back to the sender.
                const reverts = getPendingSignals(users[0], "setObjectMetadataSignal");
                expect(reverts.length).toBeGreaterThan(0);
            },
        });
    });

    // ─── Preprocessing ─────────────────────────────────────────────────

    it("an oversized composition is truncated by the server", async () => {
        const oversized = playerCodecPrefix()
            + "!".repeat(OBJECT_INSTANCED_MESH_COMPOSITION_METADATA_MAX_LENGTH * 2);
        await runScenario({
            name: "oversized composition",
            rooms: [regularRoom("comp-size")],
            users: usersInRoom(1, "comp-size"),
            actions: [
                { type: "setPlayerComposition", userIndex: 0, raw: oversized },
            ],
            assertions: ({ users, harness }) => {
                const stored = harness.getPlayerObject(users[0].user.id)!.metadata[COMPOSITION_KEY]!.str;
                expect(stored.length).toBe(OBJECT_INSTANCED_MESH_COMPOSITION_METADATA_MAX_LENGTH);
                // Whatever survives truncation must still decode into a renderable body.
                const decoded = decodePlayerComposition(stored);
                expectRenderableBody(decoded.params, decoded.parts);
            },
        });
    });

    // ─── Persistence ───────────────────────────────────────────────────

    it("a composition set in-session survives reconnection", async () => {
        const composition = encodePlayerComposition(5);
        await runScenario({
            name: "composition survives reconnect",
            rooms: [regularRoom("comp-recon")],
            users: [namedUser("comp-user", "comp-recon")],
            actions: [
                { type: "setPlayerComposition", userIndex: 0, seed: 5 },
                { type: "reconnectCaseA", userIndex: 0 },
            ],
            assertions: ({ harness }) => {
                const obj = harness.getPlayerObject("comp-user");
                expect(obj!.metadata[COMPOSITION_KEY]?.str).toBe(composition);
            },
        });
    });

    // ─── Fit ───────────────────────────────────────────────────────────

    it("keeps every part of every shape inside the player's collider", () => {
        for (const [key, boxes] of Object.entries(getPartBoxesByShape()))
        {
            for (const box of boxes)
            {
                expect(box.min[0], key).toBeGreaterThanOrEqual(-PLAYER_RADIUS_XZ - 1e-9);
                expect(box.max[0], key).toBeLessThanOrEqual(PLAYER_RADIUS_XZ + 1e-9);
                expect(box.min[2], key).toBeGreaterThanOrEqual(-PLAYER_RADIUS_XZ - 1e-9);
                expect(box.max[2], key).toBeLessThanOrEqual(PLAYER_RADIUS_XZ + 1e-9);
                expect(box.min[1], key).toBeGreaterThanOrEqual(-0.5 * PLAYER_HEIGHT - 1e-9);
                expect(box.max[1], key).toBeLessThanOrEqual(0.5 * PLAYER_HEIGHT + 1e-9);
            }
        }
    });
});

/**
 * Door appearance: one of the door's pre-encoded finishes, each a door codec string over the single design.
 * A door storing none is given one derived for the door, so it's identical for every player and every session.
 */
describe("door mesh composition", () => {
    const looks = getLooks("Door");

    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    // ─── Codec: round-trip ─────────────────────────────────────────────

    it("any finish survives the door codec's round trip, and re-encodes to the same string", () => {
        const paletteIndex = fc.integer({min: 0, max: ColorUtil.getPaletteSize("Timber") - 1})
            .map(index => ColorUtil.paletteIndexToRGB("Timber", index));
        fc.assert(fc.property(paletteIndex, paletteIndex, paletteIndex, (panel, label, knob) => {
            const encoded = doorCodecPrefix() + DoorCompositionCodec.encode({colors: {panel, label, knob}}, []);
            const decoded = decodeDoorComposition(encoded);
            expect(decoded.params.colors).toEqual({panel, label, knob});
            expect(doorCodecPrefix() + DoorCompositionCodec.encode(decoded.params, decoded.parts)).toBe(encoded);
        }), {numRuns: 100});
    });

    // ─── Permissions ───────────────────────────────────────────────────

    it("a door is finished by the room's superuser, and by nobody else", () => {
        // Door appearance is world-building: an admin's in a hub, the owner's in a Regular room.
        const canReskin = (userType: number, roomType: number, ownedRoomID: string = "") =>
            DoorObjectTypeConfig.canUserSetObjectMetadata(
                {id: "u", userType, ownedRoomID} as any, {id: "room", roomType} as any, {} as any,
                {metadataKey: COMPOSITION_KEY, metadataValue: looks[1].stored} as any);

        expect(canReskin(UserTypeEnumMap.Admin, RoomTypeEnumMap.Hub)).toBe(true);
        expect(canReskin(UserTypeEnumMap.Member, RoomTypeEnumMap.Hub)).toBe(false);
        expect(canReskin(UserTypeEnumMap.Guest, RoomTypeEnumMap.Hub)).toBe(false);
        expect(canReskin(UserTypeEnumMap.Member, RoomTypeEnumMap.Regular, "room")).toBe(true);
        expect(canReskin(UserTypeEnumMap.Admin, RoomTypeEnumMap.Regular)).toBe(false);
    });

    it("a door takes only one of its own finishes", () => {
        // Another type's look builds parts a door can't place, and a spelled-out finish skips the list.
        const canSet = (metadataValue: string) => DoorObjectTypeConfig.canUserSetObjectMetadata(
            {id: "u", userType: UserTypeEnumMap.Admin} as any, {id: "room", roomType: RoomTypeEnumMap.Hub} as any,
            {} as any, {metadataKey: COMPOSITION_KEY, metadataValue} as any);

        for (const look of looks)
            expect(canSet(look.stored)).toBe(true);
        expect(canSet(getLooks("Canvas")[1].stored)).toBe(false);
        expect(canSet(PreEncodedCompositionStringMap[looks[0].compositionIndex])).toBe(false);
        expect(canSet(looks[0].stored + "!")).toBe(false);
        expect(canSet("abc")).toBe(false);
    });
});

/**
 * An indexed composition names a build-time entry in PreEncodedCompositionStringMap and decodes as that
 * entry's codec. Decoding must be total: an index naming nothing still leaves the object drawable.
 * Reached through the codec map, as in production, to avoid an import cycle.
 */
describe("indexed mesh composition", () => {
    const IndexedCodec = InstancedMeshCompositionCodecMap[
        InstancedMeshCompositionCodecTypeEnumMap.Indexed];

    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    function indexedPrefix(codecVersion: number = 0): string
    {
        return StringUtil.convertRawNumberToVisibleASCII(
            InstancedMeshCompositionCodecTypeEnumMap.Indexed)
            + StringUtil.convertRawNumberToVisibleASCII(codecVersion);
    }

    function decodeIndexed(str: string):
        {params: InstancedMeshCompositionParams, parts: InstancedMeshCompositionPart[]}
    {
        const params: InstancedMeshCompositionParams = {};
        const parts: InstancedMeshCompositionPart[] = [];
        IndexedCodec.decode(str, UNIT_VEC3, params, parts);
        return {params, parts};
    }

    // ─── The generated table ───────────────────────────────────────────

    it("every pre-encoded composition decodes to parts the renderer can draw, and only a frameless one that isn't lit to "
        + "none", () => {
        // An empty (not yet built) table would make every indexed object draw nothing.
        expect(PreEncodedCompositionStringMap.length).toBeGreaterThan(0);
        for (let index = 0; index < PreEncodedCompositionStringMap.length; ++index)
        {
            const encoded = indexedPrefix() + IndexedCodec.encode({compositionIndex: index}, []);
            const {params, parts} = decodeIndexed(encoded);
            if (params.framed === false && !params.lit)
                expect(parts, `index ${index}`).toHaveLength(0);
            else
                expect(parts.length, `index ${index}`).toBeGreaterThan(0);
            for (const part of parts)
            {
                expect(typeof part.geometryId).toBe("string");
                expect(typeof part.materialId).toBe("string");
                for (const vec of [part.offset, part.dir, part.scale])
                {
                    expect(Number.isFinite(vec.x)).toBe(true);
                    expect(Number.isFinite(vec.y)).toBe(true);
                    expect(Number.isFinite(vec.z)).toBe(true);
                }
            }
        }
    });
});

// ─── How a part is placed ──────────────────────────────────────────────

describe("composition part placement", () => {
    it("a part is drawn where three.js has a child of its object, turned to the part's direction", () => {
        const placements: [THREE.Vector3, THREE.Euler, number][] = [
            [new THREE.Vector3(0, 0, 0), new THREE.Euler(0, 0, 0), 1],
            [new THREE.Vector3(12.5, 3, -7), new THREE.Euler(0, Math.PI / 2, 0), 1],
            [new THREE.Vector3(-4, 0.5, 20), new THREE.Euler(0, 2.1, 0), 0.4],
            [new THREE.Vector3(31, 6, 8), new THREE.Euler(0.4, -1.3, 0.25), 1.7],
        ];
        for (const [position, rotation, scale] of placements)
        {
            const object = new THREE.Object3D();
            object.position.copy(position);
            object.rotation.copy(rotation);
            object.scale.setScalar(scale);
            object.updateMatrixWorld();

            for (const dir of DIR_VEC_BY_CODE)
            {
                const child = new THREE.Object3D();
                object.add(child);
                child.lookAt(object.localToWorld(new THREE.Vector3(dir.x, dir.y, dir.z)));
                child.position.set(0.3, -0.7, 1.2);
                child.scale.set(0.5, 2, 1.5);
                child.updateMatrixWorld();

                const drawn = InstancedPartUtil.bakePartMatrix(object, 0.3, -0.7, 1.2, dir.x, dir.y, dir.z, 0.5, 2, 1.5,
                    new THREE.Matrix4());
                drawn.elements.forEach((element, i) => expect(element).toBeCloseTo(child.matrixWorld.elements[i], 4));
                object.remove(child);
            }
        }
    });
});
