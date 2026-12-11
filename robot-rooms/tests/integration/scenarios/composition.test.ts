/**
 * Scenario tests: player mesh composition (InstancedMeshComposition). The encoded string is relayed
 * between clients, so decoding treats it as untrusted.
 * Covers: codec round-trip and robustness, owner-only permissions, oversized truncation, relay, and
 * persistence across reconnects and room switches.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import fc from "fast-check";
import * as THREE from "three";
import { runScenario } from "../helpers/scenarioRunner";
import { getPendingSignals } from "../helpers/invariants";
import { regularRoom, namedUser, usersInRoom } from "../helpers/scenarioPresets";
import {
    encodePlayerComposition, decodePlayerComposition, playerCodecPrefix,
    decodeDoorComposition, doorCodecPrefix, generateDefaultDoorComposition, getLooks,
} from "../helpers/composition";
import { PlayerCompositionCodec } from "../../../src/shared/graphics/mesh/composition/types/compositionCodec/playerCompositionCodec";
import { DoorCompositionCodec } from "../../../src/shared/graphics/mesh/composition/types/compositionCodec/doorCompositionCodec";
import DoorObjectTypeConfig, { ENTRANCE_DOOR_OBJECT_ID } from "../../../src/shared/object/types/objectTypeConfig/doorObjectTypeConfig";

import ColorUtil from "../../../src/shared/math/util/colorUtil";
import { ColorPaletteMap } from "../../../src/shared/math/maps/colorPaletteMap";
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
import DirUtil from "../../../src/shared/math/util/dirUtil";
import Geometry3DUtil from "../../../src/shared/math/util/geometry3DUtil";
import { DIR_VEC_BY_CODE,
    OBJECT_INSTANCED_MESH_COMPOSITION_METADATA_MAX_LENGTH,
    UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";
import PlayerCompositionConstants, { SAFE_PLAYER_PART_CIRCLE_STICK_OUT_LENGTH_IN_UNITS, UNIT_PLAYER_PART_LENGTH }
    from "../../../src/shared/graphics/mesh/composition/types/compositionConstants/playerCompositionConstants";
import { PLAYER_HEIGHT, PLAYER_RADIUS_XZ } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import NpcObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/npcObjectTypeConfig";
import { NpcCompositionCodec } from "../../../src/shared/graphics/mesh/composition/types/compositionCodec/npcCompositionCodec";
import NpcCompositionConstants
    from "../../../src/shared/graphics/mesh/composition/types/compositionConstants/npcCompositionConstants";
import NpcCompositionUtil from "../../../src/shared/graphics/mesh/composition/util/npcCompositionUtil";
import FaceGlyphUtil from "../../../src/shared/graphics/mesh/composition/util/faceGlyphUtil";
import { FaceExpressionEnumMap } from "../../../src/shared/object/types/faceExpression";
import FaceExpressionUtil from "../../../src/shared/object/util/faceExpressionUtil";
import ObjectCompositionUtil from "../../../src/shared/object/util/objectCompositionUtil";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";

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

// Every two shapes of different slots, the neck and waist counting as one, since any two may meet on a body.
function forEachShapePair(check: (shapeA: string, a: PartBox[], shapeB: string, b: PartBox[]) => void): void
{
    const byShape = getPartBoxesByShape();
    const shapes = Object.keys(byShape);
    const slotOf = (shape: string) => shape.split(" ")[0];
    for (let i = 0; i < shapes.length; ++i)
        for (let j = i + 1; j < shapes.length; ++j)
            if (slotOf(shapes[i]) != slotOf(shapes[j]))
                check(shapes[i], byShape[shapes[i]], shapes[j], byShape[shapes[j]]);
}

// How deep two boxes sink into each other: the least of their overlaps along the axes (none or less where apart).
function getDepth(a: PartBox, b: PartBox): number
{
    let depth = Infinity;
    for (let axis = 0; axis < 3; ++axis)
        depth = Math.min(depth, Math.min(a.max[axis], b.max[axis]) - Math.max(a.min[axis], b.min[axis]));
    return depth;
}

// The area over which a flat face of one lies in the same plane as a face of the other turned the same way.
function getFlushArea(a: PartBox, b: PartBox): number
{
    let area = 0;
    for (const axis of a.flatAxes.filter(axis => b.flatAxes.includes(axis)))
    {
        const overlap = [0, 1, 2].filter(i => i != axis).reduce((product, i) =>
            product * Math.max(0, Math.min(a.max[i], b.max[i]) - Math.max(a.min[i], b.min[i])), 1);
        if (Math.abs(a.min[axis] - b.min[axis]) < 1e-9)
            area += overlap;
        if (Math.abs(a.max[axis] - b.max[axis]) < 1e-9)
            area += overlap;
    }
    return area;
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

    it("the same seed always yields the same composition", () => {
        const a = PlayerCompositionCodec.getRandomComposition(777, UNIT_VEC3);
        const b = PlayerCompositionCodec.getRandomComposition(777, UNIT_VEC3);
        const c = PlayerCompositionCodec.getRandomComposition(778, UNIT_VEC3);

        expect(PlayerCompositionCodec.encode(a.params, a.parts))
            .toBe(PlayerCompositionCodec.encode(b.params, b.parts));
        expect(PlayerCompositionCodec.encode(a.params, a.parts))
            .not.toBe(PlayerCompositionCodec.encode(c.params, c.parts));
    });

    it("decoding is idempotent — re-encoding a decoded composition reproduces the string", () => {
        fc.assert(fc.property(fc.integer(), (seed) => {
            const {params, parts} = PlayerCompositionCodec.getRandomComposition(seed, UNIT_VEC3);
            const encoded = playerCodecPrefix() + PlayerCompositionCodec.encode(params, parts);
            const decoded = decodePlayerComposition(encoded);
            const reEncoded = playerCodecPrefix()
                + PlayerCompositionCodec.encode(decoded.params, decoded.parts);
            expect(reEncoded).toBe(encoded);
        }), {numRuns: 100});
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

    it("part types far outside the valid range decode to a renderable body", () => {
        // "z" decodes to a raw part type of 89 — no such body-part variant exists.
        const decoded = decodePlayerComposition(playerCodecPrefix() + "zzzzzz" + "aaaaaa");
        expectRenderableBody(decoded.params, decoded.parts);
    });

    it("a truncated composition decodes to a renderable body", () => {
        for (let length = 0; length < 12; ++length)
        {
            const partial = encodePlayerComposition(42).substring(0, 2 + length);
            const decoded = decodePlayerComposition(partial);
            expectRenderableBody(decoded.params, decoded.parts);
        }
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

    it("a player rejects metadata keys outside the allowed set", async () => {
        await runScenario({
            name: "disallowed metadata key",
            rooms: [regularRoom("comp-key")],
            users: usersInRoom(1, "comp-key"),
            actions: [
                { type: "setObjectMetadata", userIndex: 0,
                    metadataKey: ObjectMetadataKeyEnumMap.ImagePath, metadataValue: "http://evil/x.webp" },
            ],
            assertions: ({ users, harness }) => {
                const obj = harness.getPlayerObject(users[0].user.id);
                expect(obj!.metadata[ObjectMetadataKeyEnumMap.ImagePath]).toBeUndefined();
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

    // ─── Relay ─────────────────────────────────────────────────────────

    it("a composition change is relayed to the other participants", async () => {
        await runScenario({
            name: "composition relay",
            rooms: [regularRoom("comp-relay")],
            users: usersInRoom(3, "comp-relay"),
            actions: [
                { type: "setPlayerComposition", userIndex: 0, seed: 3 },
            ],
            assertions: ({ users }) => {
                expect(getPendingSignals(users[1], "setObjectMetadataSignal").length).toBeGreaterThan(0);
                expect(getPendingSignals(users[2], "setObjectMetadataSignal").length).toBeGreaterThan(0);
            },
        });
    });

    it("a hostile composition is relayed but still decodes to a body on the receiving side", async () => {
        // The server relays the string verbatim, so every other client decodes whatever was sent. Its shapes are free
        // ones: what it wears is held to what its sender holds (see shape-unlock.test.ts).
        const hostile = playerCodecPrefix() + "!!!!!!" + "~~~~~~";
        await runScenario({
            name: "hostile composition relay",
            rooms: [regularRoom("comp-hostile")],
            users: usersInRoom(2, "comp-hostile"),
            actions: [
                { type: "setPlayerComposition", userIndex: 0, raw: hostile },
            ],
            assertions: ({ users, harness }) => {
                const stored = harness.getPlayerObject(users[0].user.id)!.metadata[COMPOSITION_KEY]!.str;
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

    it("a restored composition survives a room switch", async () => {
        const composition = encodePlayerComposition(6);
        await runScenario({
            name: "composition survives room switch",
            rooms: [regularRoom("comp-from"), regularRoom("comp-to")],
            users: [namedUser("switch-user", "comp-from", {
                playerMetadata: { [String(COMPOSITION_KEY)]: composition },
            })],
            actions: [
                { type: "requestRoomChange", userIndex: 0, roomID: "comp-to" },
            ],
            assertions: ({ harness }) => {
                const obj = harness.getPlayerObject("switch-user");
                expect(obj!.metadata[COMPOSITION_KEY]?.str).toBe(composition);
            },
        });
    });

    // ─── Fit ───────────────────────────────────────────────────────────

    it("places every slot's parts where the codec does, so the fit checks below see the body it draws", () => {
        for (let seed = 0; seed < 50; ++seed)
        {
            const {params, parts} = PlayerCompositionCodec.getRandomComposition(seed, UNIT_VEC3);
            expect([...buildSlot("head", params), ...buildSlot("ear", params), ...buildSlot("hat", params),
                ...buildFixed(params, NECK_Y), ...buildSlot("torso", params), ...buildSlot("arm", params),
                ...buildFixed(params, WAIST_Y), ...buildSlot("bottom", params)]).toEqual(parts);
        }
    });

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

    it("sinks no slot's parts into another's deeper than a round part sticks out, whatever their shapes", () => {
        // A round part covers its square's middle cells, so it sticks out past the square's sides, into its neighbors.
        const tolerance = SAFE_PLAYER_PART_CIRCLE_STICK_OUT_LENGTH_IN_UNITS * UNIT_PLAYER_PART_LENGTH + 1e-9;
        forEachShapePair((keyA, a, keyB, b) => {
            for (const boxA of a)
                for (const boxB of b)
                    expect(getDepth(boxA, boxB), `${keyA} in ${keyB}`).toBeLessThanOrEqual(tolerance);
        });
    });

    it("lays no two faces of a body flush, facing the same way, where they would flicker", () => {
        const expectNoneFlush = (key: string, a: PartBox[], b: PartBox[], sameShape: boolean) => {
            for (let i = 0; i < a.length; ++i)
                for (let j = sameShape ? i + 1 : 0; j < b.length; ++j)
                    expect(getFlushArea(a[i], b[j]), `${key}: parts ${i} and ${j}`).toBeLessThan(1e-9);
        };
        for (const [key, boxes] of Object.entries(getPartBoxesByShape()))
            expectNoneFlush(key, boxes, boxes, true);
        forEachShapePair((keyA, a, keyB, b) => expectNoneFlush(`${keyA} / ${keyB}`, a, b, false));
    });

    // ─── Config coherence ──────────────────────────────────────────────

    it("the player object is configured with the codec these tests encode against", () => {
        // Guards against the object config drifting away from the wire format the clients speak.
        const prefix = playerCodecPrefix();
        const encoded = encodePlayerComposition(0);
        expect(encoded.startsWith(prefix)).toBe(true);
    });
});

/**
 * A helper's body: a player's look, stored as a player's is under a codec of its own, drawn with its own head (a box with
 * a screen for a face) and torso (a short box on a long waist), whatever head and torso the look stores.
 */
describe("helper mesh composition", () => {
    const composer = NpcObjectTypeConfig.components.spawnedByAny.instancedMeshComposer;
    const prefix = playerCodecPrefix(composer.codecType, composer.codecVersion);
    const SHAPED_SLOTS = ["ear", "hat", "arm", "bottom"];
    const decodeNpc = (str: string) => {
        const params: InstancedMeshCompositionParams = {};
        const parts: InstancedMeshCompositionPart[] = [];
        NpcCompositionCodec.decode(str, UNIT_VEC3, params, parts);
        return {params, parts};
    };
    // Its own parts, where the codec places them (a test holds these to it): its head, its neck, and its torso on its
    // waist.
    const buildOwn = (params: InstancedMeshCompositionParams) => {
        const head: InstancedMeshCompositionPart[] = [];
        InstancedMeshCompositionBuilderMap["NpcHead"](params, head).offset(0, 6, 0).run();
        const torso: InstancedMeshCompositionPart[] = [];
        InstancedMeshCompositionBuilderMap["NpcTorso"](params, torso).run();
        return {head, neck: buildFixed(params, NECK_Y), torso};
    };
    // Its own parts and every shape of the slots it shares with a player, as boxes, by name, its own by theirs.
    const getHelperBoxesByShape = (): {[shape: string]: PartBox[]} => {
        const {params} = NpcCompositionCodec.getRandomComposition(0, UNIT_VEC3);
        const own = buildOwn(params);
        const byShape: {[shape: string]: PartBox[]} = {"head": own.head.map(toPartBox), "neck": own.neck.map(toPartBox),
            "torso": own.torso.map(toPartBox)};
        for (const part of SHAPED_SLOTS)
        {
            for (let type = 0; type < PlayerCompositionConstants.numTypes[part]; ++type)
            {
                byShape[`${part} ${type + 1}`] = buildSlot(part, {...params, types: {...params.types, [part]: type}})
                    .map(toPartBox);
            }
        }
        return byShape;
    };
    // Every two of those that belong to different slots, at least one of them the helper's own.
    const forEachOwnPair = (check: (shapeA: string, a: PartBox[], shapeB: string, b: PartBox[]) => void) => {
        const byShape = getHelperBoxesByShape();
        const shapes = Object.keys(byShape);
        const slotOf = (shape: string) => shape.split(" ")[0];
        const isOwn = (shape: string) => !shape.includes(" ");
        for (let i = 0; i < shapes.length; ++i)
            for (let j = i + 1; j < shapes.length; ++j)
                if (slotOf(shapes[i]) != slotOf(shapes[j]) && (isOwn(shapes[i]) || isOwn(shapes[j])))
                    check(shapes[i], byShape[shapes[i]], shapes[j], byShape[shapes[j]]);
    };

    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("the NPC object is configured with the helper's codec, which its codec map holds", () => {
        expect(composer.codecType).toBe(InstancedMeshCompositionCodecTypeEnumMap.Npc);
        expect(InstancedMeshCompositionCodecMap[composer.codecType]).toBe(NpcCompositionCodec);
    });

    it("a helper's look survives the round trip, and re-encodes to the same string", () => {
        fc.assert(fc.property(fc.integer(), (seed) => {
            const {params, parts} = NpcCompositionCodec.getRandomComposition(seed, UNIT_VEC3);
            const encoded = prefix + NpcCompositionCodec.encode(params, parts);
            const decoded = decodeNpc(encoded);
            expect(decoded.params).toEqual(params);
            expect(decoded.parts).toEqual(parts);
            expect(prefix + NpcCompositionCodec.encode(decoded.params, decoded.parts)).toBe(encoded);
        }), {numRuns: 100});
    });

    it("reads a player's look as a helper's: the same colors and shapes, but for a head and torso of its own", () => {
        fc.assert(fc.property(fc.integer(), (seed) => {
            const {params, parts} = PlayerCompositionCodec.getRandomComposition(seed, UNIT_VEC3);
            const decoded = decodeNpc(prefix + PlayerCompositionCodec.encode(params, parts));
            const types = params.types as {[part: string]: number};
            expect(decoded.params.colors).toEqual(params.colors);
            expect(decoded.params.types).toEqual({...types, head: 0, torso: 0});
        }), {numRuns: 100});
    });

    it("decoding an arbitrary string never throws and still yields a full body, with a screen for a face", () => {
        fc.assert(fc.property(fc.string(), (garbage) => {
            const decoded = decodeNpc(prefix + garbage);
            expectRenderableBody(decoded.params, decoded.parts);
            expect(decoded.parts.filter(part => part.glyph?.kind == "face")).toHaveLength(1);
        }), {numRuns: 500});
    });

    it("places its own parts, and every slot's it shares with a player, where the codec does", () => {
        for (let seed = 0; seed < 50; ++seed)
        {
            const {params, parts} = NpcCompositionCodec.getRandomComposition(seed, UNIT_VEC3);
            const own = buildOwn(params);
            expect([...own.head, ...buildSlot("ear", params), ...buildSlot("hat", params), ...own.neck, ...own.torso,
                ...buildSlot("arm", params), ...buildSlot("bottom", params)]).toEqual(parts);
        }
    });

    it("keeps every part of every shape inside its collider", () => {
        for (const [key, boxes] of Object.entries(getHelperBoxesByShape()))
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

    it("sinks none of its own parts into another slot's deeper than a round part sticks out, whatever the shapes", () => {
        const tolerance = SAFE_PLAYER_PART_CIRCLE_STICK_OUT_LENGTH_IN_UNITS * UNIT_PLAYER_PART_LENGTH + 1e-9;
        forEachOwnPair((keyA, a, keyB, b) => {
            for (const boxA of a)
                for (const boxB of b)
                    expect(getDepth(boxA, boxB), `${keyA} in ${keyB}`).toBeLessThanOrEqual(tolerance);
        });
    });

    it("lays none of its own faces flush with another, facing the same way, where they would flicker", () => {
        const byShape = getHelperBoxesByShape();
        for (const key of ["head", "neck", "torso"])
        {
            const boxes = byShape[key];
            for (let i = 0; i < boxes.length; ++i)
                for (let j = i + 1; j < boxes.length; ++j)
                    expect(getFlushArea(boxes[i], boxes[j]), `${key}: parts ${i} and ${j}`).toBeLessThan(1e-9);
        }
        forEachOwnPair((keyA, a, keyB, b) => {
            for (let i = 0; i < a.length; ++i)
                for (let j = 0; j < b.length; ++j)
                    expect(getFlushArea(a[i], b[j]), `${keyA} / ${keyB}: parts ${i} and ${j}`).toBeLessThan(1e-9);
        });
    });

    // A scene where the print has room on the torso's faces below its margin.
    const {printTopMargin, printSize, torsoSize} = NpcCompositionConstants;
    it.skipIf(printTopMargin < 0 || printTopMargin + printSize.y > torsoSize.y || printSize.x > torsoSize.x)(
        "prints on the front and back of its torso, its margin below the torso's top, within its faces, just off them",
        () => {
        const {params} = NpcCompositionCodec.getRandomComposition(0, UNIT_VEC3);
        const [torso] = buildOwn(params).torso.map(toPartBox);
        const unit = UNIT_PLAYER_PART_LENGTH;
        const prints = NpcCompositionUtil.getPrints();
        expect(prints.map(print => Math.sign(print.dir.z)).sort()).toEqual([-1, 1]);
        for (const {offset, dir, size} of prints)
        {
            const face = (dir.z > 0) ? torso.max[2] : torso.min[2];
            expect(Math.sign(offset.z - face)).toBe(Math.sign(dir.z));
            expect(Math.abs(offset.z - face)).toBeLessThanOrEqual(NpcCompositionConstants.relief * unit + 1e-9);
            expect(offset.x - 0.5 * size.x).toBeGreaterThanOrEqual(torso.min[0] - 1e-9);
            expect(offset.x + 0.5 * size.x).toBeLessThanOrEqual(torso.max[0] + 1e-9);
            expect(offset.y - 0.5 * size.y).toBeGreaterThanOrEqual(torso.min[1] - 1e-9);
            expect(torso.max[1] - (offset.y + 0.5 * size.y)).toBeCloseTo(printTopMargin * unit, 9);
        }
    });

    it("shows on its screen the face its Expression names, and a neutral one without", () => {
        const signal = (expression?: number) => new AddObjectSignal("room", "admin", "Admin",
            ObjectTypeConfigMap.getIndexByType("Npc"), "npc", new ObjectTransform({x: 0, y: 0, z: 0}, {x: 0, y: 1, z: 0},
                UNIT_VEC3), (expression == undefined) ? {} : {[ObjectMetadataKeyEnumMap.Expression]:
                new EncodableByteString(FaceExpressionUtil.encode(expression))});
        const faceOf = (expression?: number) => {
            const params: InstancedMeshCompositionParams = {};
            const parts: InstancedMeshCompositionPart[] = [];
            ObjectCompositionUtil.decode(signal(expression), params, parts);
            const glyph = parts.find(part => part.glyph?.kind == "face")!.glyph!;
            return {...glyph, blinks: undefined};
        };
        for (const expression of Object.values(FaceExpressionEnumMap))
            expect(faceOf(expression)).toEqual({...FaceGlyphUtil.getFace(expression), blinks: undefined});
        expect(faceOf()).toEqual(faceOf(FaceExpressionEnumMap.Neutral));
    });
});

/**
 * Door appearance: one of the door's pre-encoded finishes, each a door codec string over the single design.
 * A door storing none is given one derived for the door, so it's identical for every player and every session.
 */
describe("door mesh composition", () => {
    const looks = getLooks("Door");
    const composer = DoorObjectTypeConfig.components.spawnedByAny.instancedMeshComposer;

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

    it("every palette round-trips its own colors, and none outgrows what can name it", () => {
        // Each palette must fit the one-visible-ASCII-char encoding and round-trip every color.
        for (const paletteName of Object.keys(ColorPaletteMap))
        {
            const paletteSize = ColorUtil.getPaletteSize(paletteName);
            expect(paletteSize).toBeGreaterThan(0);
            expect(paletteSize).toBeLessThanOrEqual(94);

            for (let index = 0; index < paletteSize; ++index)
            {
                const color = ColorUtil.paletteIndexToRGB(paletteName, index);
                expect(ColorUtil.rgbToPaletteIndex(paletteName, color)).toBe(index);
            }
        }
    });

    // ─── Codec: robustness against untrusted input ─────────────────────

    it("decoding an arbitrary string never throws and still yields a drawable door", () => {
        fc.assert(fc.property(fc.string(), (garbage) => {
            const decoded = decodeDoorComposition(doorCodecPrefix() + garbage);
            expectRenderableBody(decoded.params, decoded.parts);
            expectMouldedParts(decoded.parts);
        }), {numRuns: 500});
    });

    it("a truncated composition decodes to a drawable door", () => {
        const finish = PreEncodedCompositionStringMap[looks[0].compositionIndex];
        for (let length = 0; length < 6; ++length)
        {
            const decoded = decodeDoorComposition(finish.substring(0, 2 + length));
            expectRenderableBody(decoded.params, decoded.parts);
            expectMouldedParts(decoded.parts);
        }
    });

    // ─── The finishes on offer ─────────────────────────────────────────

    it("every finish on offer is a drawable door in a finish of its own", () => {
        expect(looks.length).toBeGreaterThan(1);
        for (const look of looks)
        {
            expectRenderableBody(look.params, look.parts);
            expectMouldedParts(look.parts);
        }
        expect(new Set(looks.map(look => JSON.stringify(look.params.colors))).size).toBe(looks.length);
    });

    // ─── The appearance a door falls back on ───────────────────────────

    it("a door's default appearance depends on where it stands, not on who is looking at it", () => {
        // Derived from the room and object only (not the viewing user), so everyone sees the same door.
        const a = generateDefaultDoorComposition("room-a", ENTRANCE_DOOR_OBJECT_ID);
        const b = generateDefaultDoorComposition("room-a", ENTRANCE_DOOR_OBJECT_ID);
        expect(b.params.compositionIndex).toBe(a.params.compositionIndex);

        // Across a spread of rooms, the doors must not all come out the same.
        const finishes = new Set<number>();
        for (let i = 0; i < 40; ++i)
            finishes.add(generateDefaultDoorComposition(`room-${i}`, ENTRANCE_DOOR_OBJECT_ID).params.compositionIndex);
        expect(finishes.size).toBeGreaterThan(1);
    });

    it("a door's default appearance is one of its finishes", () => {
        const compositionIndices = looks.map(look => look.compositionIndex);
        for (let i = 0; i < 40; ++i)
        {
            const {params, parts} = generateDefaultDoorComposition(`room-${i}`, ENTRANCE_DOOR_OBJECT_ID);
            expect(compositionIndices).toContain(params.compositionIndex);
            expectRenderableBody(params, parts);
        }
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

    // ─── Config coherence ──────────────────────────────────────────────

    it("a door stores an index to one of its finishes, each written by the door codec", () => {
        expect(composer.codecType).toBe(InstancedMeshCompositionCodecTypeEnumMap.Indexed);
        for (const look of looks)
            expect(PreEncodedCompositionStringMap[look.compositionIndex].startsWith(doorCodecPrefix())).toBe(true);
    });

    it("every part of a door is drawn by a mesh that was sized for it", () => {
        const {params, parts} = looks[0];
        // Regions are layered back to front to avoid z-fighting (see DoorCompositionConstants).
        expectRenderableBody(params, parts);
        expectMouldedParts(parts);
        const reliefs = parts.map((part) => Math.abs(part.offset.z));
        expect(Math.min(...reliefs)).toBeGreaterThan(0);
        expect(new Set(reliefs).size).toBeGreaterThan(1);
    });
});

// Every part must carry the moulding inputs the wood material reads.
function expectMouldedParts(parts: InstancedMeshCompositionPart[]): void
{
    for (const part of parts)
    {
        expect(part.mouldingThickness).toBeGreaterThan(0);
        expect(typeof part.mouldingIsConvex).toBe("boolean");
        for (const channel of [part.mouldingColor.x, part.mouldingColor.y, part.mouldingColor.z])
        {
            expect(Number.isFinite(channel)).toBe(true);
            expect(channel).toBeGreaterThanOrEqual(0);
            expect(channel).toBeLessThanOrEqual(255);
        }
    }
}

/**
 * An indexed composition names a build-time entry in PreEncodedCompositionStringMap and decodes as that
 * entry's codec. Decoding must be total: an index naming nothing still leaves the object drawable.
 * Reached through the codec map, as in production, to avoid an import cycle.
 */
describe("indexed mesh composition", () => {
    const IndexedCodec = InstancedMeshCompositionCodecMap[
        InstancedMeshCompositionCodecTypeEnumMap.Indexed];

    // The index is written as two base-94 digits, so this is the last position one can name.
    const MAX_COMPOSITION_INDEX = 94 * 94 - 1;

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

    // ─── What it stores ────────────────────────────────────────────────

    it("costs the same whatever it names, and whatever it is handed", () => {
        // Its size matters: the string is stored once per look-alike object.
        const first = IndexedCodec.encode({compositionIndex: 0}, []);
        const last = IndexedCodec.encode({compositionIndex: MAX_COMPOSITION_INDEX}, []);
        expect(last.length).toBe(first.length);

        // Parts belong to the table, so passing some doesn't change the encoding.
        const {parts} = PlayerCompositionCodec.getRandomComposition(1, UNIT_VEC3);
        expect(IndexedCodec.encode({compositionIndex: 0}, parts).length).toBe(first.length);
    });

    it("an index survives the round trip", () => {
        fc.assert(fc.property(fc.integer({min: 0, max: MAX_COMPOSITION_INDEX}), (index) => {
            const encoded = indexedPrefix() + IndexedCodec.encode({compositionIndex: index}, []);
            expect(decodeIndexed(encoded).params.compositionIndex).toBe(index);
        }), {numRuns: 200});
    });

    // ─── Robustness against untrusted input ────────────────────────────

    it("decoding an arbitrary string never throws", () => {
        fc.assert(fc.property(fc.string(), (garbage) => {
            expect(() => decodeIndexed(indexedPrefix() + garbage)).not.toThrow();
        }), {numRuns: 500});
    });

    it("an index naming no composition degrades rather than throwing", () => {
        // Nothing guarantees the table still holds the position an old object was stored against.
        const encoded = indexedPrefix()
            + IndexedCodec.encode({compositionIndex: MAX_COMPOSITION_INDEX}, []);
        const decoded = decodeIndexed(encoded);
        expect(decoded.params.compositionIndex).toBe(MAX_COMPOSITION_INDEX);
        expect(Array.isArray(decoded.parts)).toBe(true);
    });

    it("no pre-encoded composition names the indexed codec itself", () => {
        // Such an entry would send the router back through itself without end.
        for (const preEncoded of PreEncodedCompositionStringMap)
        {
            expect(StringUtil.convertVisibleASCIIToRawNumber(preEncoded, 0))
                .not.toBe(InstancedMeshCompositionCodecTypeEnumMap.Indexed);
        }
    });

    // ─── The generated table ───────────────────────────────────────────

    it("every pre-encoded composition decodes to parts the renderer can draw, and only a frameless one to none", () => {
        // An empty (not yet built) table would make every indexed object draw nothing.
        expect(PreEncodedCompositionStringMap.length).toBeGreaterThan(0);
        for (let index = 0; index < PreEncodedCompositionStringMap.length; ++index)
        {
            const encoded = indexedPrefix() + IndexedCodec.encode({compositionIndex: index}, []);
            const {params, parts} = decodeIndexed(encoded);
            if (params.framed === false)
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
    it("every axis direction survives being stored as a code", () => {
        for (let code = 0; code < DIR_VEC_BY_CODE.length; ++code)
            expect(DirUtil.dirVecToCode(DIR_VEC_BY_CODE[code])).toBe(code);
    });

    it("a direction a little off an axis snaps to that axis rather than failing", () => {
        for (let code = 0; code < DIR_VEC_BY_CODE.length; ++code)
        {
            const dirVec = DIR_VEC_BY_CODE[code];
            const nudged = {x: dirVec.x + 0.01, y: dirVec.y - 0.02, z: dirVec.z + 0.015};
            expect(DirUtil.dirVecToCode(nudged)).toBe(code);
        }
    });

    // The overlap test that gives stacked squares their relief has to agree with the basis three.js
    // turns a part to, or it would compare footprints the renderer never draws (see InstancedPartUtil).
    it("the facing basis matches the one three.js orients a part with", () => {
        for (const dir of DIR_VEC_BY_CODE)
        {
            const basis = Geometry3DUtil.getFacingBasis(dir);

            const obj = new THREE.Object3D();
            obj.lookAt(new THREE.Vector3(dir.x, dir.y, dir.z));
            obj.updateMatrixWorld();
            const right = new THREE.Vector3().setFromMatrixColumn(obj.matrixWorld, 0);
            const up = new THREE.Vector3().setFromMatrixColumn(obj.matrixWorld, 1);

            for (const [ours, theirs] of [[basis.right, right], [basis.up, up]] as const)
            {
                expect(ours.x).toBeCloseTo(theirs.x, 3);
                expect(ours.y).toBeCloseTo(theirs.y, 3);
                expect(ours.z).toBeCloseTo(theirs.z, 3);
            }
        }
    });
});
