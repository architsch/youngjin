/**
 * Canvas frames: the looks a canvas shows one of, and what rooms stored of frames before there were any. (The pictures
 * a canvas shows are picture.test.ts's.)
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import fc from "fast-check";

import { DefaultCompositionCodec }
    from "../../../src/shared/graphics/mesh/composition/types/compositionCodec/defaultCompositionCodec";
import { FramedPanelCompositionCodec } from "../../../src/shared/graphics/mesh/composition/types/compositionCodec/framedPanelCompositionCodec";
import MouldingCompositionConstants from "../../../src/shared/graphics/mesh/composition/types/compositionConstants/mouldingCompositionConstants";
import { InstancedMeshCompositionCodecTypeEnumMap } from "../../../src/shared/graphics/mesh/composition/types/instancedMeshCompositionCodecType";
import PreEncodedCompositionStringMap from "../../../src/shared/graphics/mesh/composition/maps/preEncodedCompositionStringMap";
import PreEncodedCompositionIndexMap from "../../../src/shared/graphics/mesh/composition/maps/preEncodedCompositionIndexMap";
import CompositionMetadataUtil from "../../../src/shared/graphics/mesh/composition/util/compositionMetadataUtil";
import InstancedMeshCompositionPart from "../../../src/shared/graphics/mesh/composition/types/instancedMeshCompositionPart";
import { InstancedMeshCompositionParams } from "../../../src/shared/graphics/mesh/composition/types/compositionParams/instancedMeshCompositionParams";
import ColorUtil from "../../../src/shared/math/util/colorUtil";
import StringUtil from "../../../src/shared/math/util/stringUtil";
import Vec3 from "../../../src/shared/math/types/vec3";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import CanvasObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/canvasObjectTypeConfig";
import ObjectScaleUtil from "../../../src/shared/object/util/objectScaleUtil";
import { writeLegacyObjectGroup } from "../helpers/legacyObjectGroup";
import { getLooks } from "../helpers/composition";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import ObjectGroup from "../../../src/shared/object/types/objectGroup";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import BufferState from "../../../src/shared/networking/types/bufferState";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import { FIXTURE_PICTURES, useFixturePictures } from "../helpers/pictureFixture";
import QuarterTurnsUtil from "../../../src/shared/object/util/quarterTurnsUtil";
import ObjectMetadataEntryMap from "../../../src/shared/object/maps/objectMetadataEntryMap";
import { GEOMETRY_CODE_BY_ID, INSTANCED_EMISSIVE_MATERIAL_ID, INSTANCED_WOOD_MATERIAL_ID, MATERIAL_CODE_BY_ID,
    UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";

const COMPOSITION_KEY = ObjectMetadataKeyEnumMap.InstancedMeshComposition;
const FRAME_COORDS_KEY = ObjectMetadataKeyEnumMap.CanvasFrameCoords;
const ROOM_ID = "canvas-frame-room";
const CANVAS_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Canvas");

const CANVAS_CONFIG = CanvasObjectTypeConfig.components.spawnedByAny;
const CANVAS_COMPOSER = CANVAS_CONFIG.instancedMeshComposer;

// The types that show a framed panel: a canvas's picture or a label's text inside the band.
const FRAMED_PANEL_TYPES = ["Canvas", "Label"];

// A canvas nobody has resized, which is what every case here but the resize ones is about.
function canvasBaseSize()
{
    return ObjectScaleUtil.getObjectSize(CANVAS_TYPE_INDEX, UNIT_VEC3);
}

const DEFAULT_CODEC_VERSION = 1;
const DEFAULT_PREFIX = StringUtil.convertRawNumberToVisibleASCII(InstancedMeshCompositionCodecTypeEnumMap.Default)
    + StringUtil.convertRawNumberToVisibleASCII(DEFAULT_CODEC_VERSION);
const FRAMED_PANEL_PREFIX = CompositionMetadataUtil.getCodecPrefix(InstancedMeshCompositionCodecTypeEnumMap.FramedPanel, 0);

// Authored the way the codec stores parts: colors from the material's palette, band width on a
// thickness step, offset and scale on the quantization grid.
function woodPart(overrides: Partial<InstancedMeshCompositionPart> = {}): InstancedMeshCompositionPart
{
    return {
        geometryId: "Square",
        materialId: INSTANCED_WOOD_MATERIAL_ID,
        dir: {x: 0, y: 0, z: 1},
        offset: {x: 0, y: 0, z: 0},
        scale: {x: 1, y: 1, z: 1},
        color: ColorUtil.paletteIndexToRGB("Timber", 12),
        mouldingColor: ColorUtil.paletteIndexToRGB("Timber", 30),
        mouldingThickness: MouldingCompositionConstants.fromThicknessStep(5),
        mouldingIsConvex: true,
        ...overrides,
    };
}

function decodeDefault(encoded: string): InstancedMeshCompositionPart[]
{
    const parts: InstancedMeshCompositionPart[] = [];
    DefaultCompositionCodec.decode(encoded, UNIT_VEC3, {}, parts);
    return parts;
}

function decodePanel(encoded: string, objectSize: Vec3 = canvasBaseSize()):
    {params: InstancedMeshCompositionParams, parts: InstancedMeshCompositionPart[]}
{
    const params: InstancedMeshCompositionParams = {};
    const parts: InstancedMeshCompositionPart[] = [];
    FramedPanelCompositionCodec.decode(encoded, objectSize, params, parts);
    return {params, parts};
}

function encodePanel(params: InstancedMeshCompositionParams): string
{
    return FRAMED_PANEL_PREFIX + FramedPanelCompositionCodec.encode(params, []);
}

function canvas(objectId: string, metadata: {[key: number]: string} = {}): AddObjectSignal
{
    return objectOfType(CANVAS_TYPE_INDEX, objectId, metadata);
}

function objectOfType(objectTypeIndex: number, objectId: string, metadata: {[key: number]: string} = {}): AddObjectSignal
{
    const encodableMetadata: {[key: number]: EncodableByteString} = {};
    for (const key of Object.keys(metadata))
        encodableMetadata[Number(key)] = new EncodableByteString(metadata[Number(key)]);
    return new AddObjectSignal(ROOM_ID, "user-1", "User One", objectTypeIndex, objectId,
        new ObjectTransform({x: 10.5, y: 2, z: 4.5}, {x: 0, y: 0, z: 1}, {...UNIT_VEC3}),
        encodableMetadata);
}

// Every part must carry finite, in-range moulding inputs the wood material reads.
function expectMoulded(part: InstancedMeshCompositionPart): void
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

// A drawable panel: one moulded board, with room inside its band for the picture, or none when there is no frame, and
// over it one glow, when it is lit.
function expectDrawablePanel(params: InstancedMeshCompositionParams, parts: InstancedMeshCompositionPart[]): void
{
    expect(params.mouldingThickness).toBeGreaterThanOrEqual(MouldingCompositionConstants.minMouldingThickness);
    expect(parts.map(part => part.materialId)).toEqual([...(params.framed ? [INSTANCED_WOOD_MATERIAL_ID] : []),
        ...(params.lit ? [INSTANCED_EMISSIVE_MATERIAL_ID] : [])]);
    for (const part of parts)
    {
        expect(part.geometryId).toBe("Square");
        for (const vec of [part.offset, part.dir, part.scale])
            for (const axis of ["x", "y", "z"] as const)
                expect(Number.isFinite(vec[axis])).toBe(true);
    }
    if (!params.framed)
        return;
    const [board] = parts;
    expectMoulded(board);
    expect(board.mouldingThickness).toBeGreaterThanOrEqual(MouldingCompositionConstants.minMouldingThickness);
    expect(board.mouldingThickness).toBeLessThanOrEqual(MouldingCompositionConstants.maxMouldingThickness);
    // The picture covers the surface inside the band (see CanvasGameObject).
    const pictureSize = Math.min(board.scale.x, board.scale.y) - 2 * board.mouldingThickness;
    expect(pictureSize).toBeGreaterThan(0);
}

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("Default composition codec", () => {
    it("a wood part keeps its geometry, material and moulding through the round trip", () => {
        const part = woodPart();
        const [decoded] = decodeDefault(DEFAULT_PREFIX + DefaultCompositionCodec.encode({}, [part]));

        expect(decoded.geometryId).toBe("Square");
        expect(decoded.materialId).toBe(INSTANCED_WOOD_MATERIAL_ID);
        expect(decoded.mouldingIsConvex).toBe(true);
        expect(decoded.mouldingThickness).toBe(part.mouldingThickness);
        // Palette colors are stored as a position, so they come back exactly.
        expect(decoded.color).toEqual(part.color);
        expect(decoded.mouldingColor).toEqual(part.mouldingColor);
    });

    it("a damaged composition never throws and every part it yields is drawable", () => {
        fc.assert(fc.property(fc.string({unit: "binary-ascii"}), (garbage) => {
            for (const part of decodeDefault(DEFAULT_PREFIX + garbage))
            {
                expect(GEOMETRY_CODE_BY_ID[part.geometryId]).toBeDefined();
                expect(MATERIAL_CODE_BY_ID[part.materialId]).toBeDefined();
                for (const vec of [part.offset, part.dir, part.scale])
                    for (const axis of ["x", "y", "z"] as const)
                        expect(Number.isFinite(vec[axis])).toBe(true);
                if (part.materialId == INSTANCED_WOOD_MATERIAL_ID)
                    expectMoulded(part);
            }
        }), {numRuns: 300});
    });
});

describe("framed panel composition", () => {
    const paletteSize = ColorUtil.getPaletteSize("Timber");

    // Any finish the codec can store.
    const anyFinish = fc.record({
        frame: fc.integer({min: 0, max: paletteSize - 1}),
        inner: fc.integer({min: 0, max: paletteSize - 1}),
        thicknessStep: fc.integer({min: 0, max: MouldingCompositionConstants.numThicknessSteps - 1}),
        convex: fc.boolean(),
        lit: fc.boolean(),
    }).map(({frame, inner, thicknessStep, convex, lit}) => ({
        colors: {frame: ColorUtil.paletteIndexToRGB("Timber", frame), inner: ColorUtil.paletteIndexToRGB("Timber", inner)},
        mouldingThickness: MouldingCompositionConstants.fromThicknessStep(thicknessStep),
        mouldingIsConvex: convex,
        framed: true,
        lit,
    }));

    // ─── Codec: round-trip ─────────────────────────────────────────────

    it("any finish survives the round trip, and re-encodes to the same string", () => {
        fc.assert(fc.property(anyFinish, (finish) => {
            const encoded = encodePanel(finish);
            const {params, parts} = decodePanel(encoded);

            expect(params).toEqual(finish);
            expect(encodePanel(params)).toBe(encoded);

            // The board carries exactly these inputs: the band is the frame, inside it the inner color.
            expect(parts[0].mouldingColor).toEqual(finish.colors.frame);
            expect(parts[0].color).toEqual(finish.colors.inner);
            expect(parts[0].mouldingThickness).toBe(params.mouldingThickness);
            expect(parts[0].mouldingIsConvex).toBe(finish.mouldingIsConvex);
        }), {numRuns: 200});
    });
});

describe("a canvas's looks", () => {
    const looks = getLooks("Canvas");

    // ─── The appearance a canvas falls back on ─────────────────────────

    it("a canvas's default frame depends on where it hangs, is a framed look, and varies across canvases", () => {
        const a = CANVAS_COMPOSER.generateDefaultParts(canvas("same"));
        const b = CANVAS_COMPOSER.generateDefaultParts(canvas("same"));
        expect(b.params.compositionIndex).toBe(a.params.compositionIndex);

        const framedIndices = looks.slice(1).map(look => look.compositionIndex);
        const chosen = new Set<number>();
        for (let i = 0; i < 40; ++i)
        {
            const {params, parts} = CANVAS_COMPOSER.generateDefaultParts(canvas(`canvas-${i}`));
            expect(framedIndices).toContain(params.compositionIndex);
            expectDrawablePanel(params, parts);
            chosen.add(params.compositionIndex);
        }
        expect(chosen.size).toBeGreaterThan(1);
    });

    // ─── Permissions ───────────────────────────────────────────────────

    describe("with a painting to show", () => {
        useFixturePictures();

        it("a user may change a canvas's painting, frame and quarter-turns, and nothing else", () => {
            const setMetadata = (metadataKey: number, metadataValue: string) =>
                CanvasObjectTypeConfig.canUserSetObjectMetadata({id: "user-1"} as any, {objectById: {}} as any,
                    canvas("c") as any, {metadataKey, metadataValue} as any);

            expect(setMetadata(ObjectMetadataKeyEnumMap.ImagePath, FIXTURE_PICTURES.painting)).toBe(true);
            expect(setMetadata(ObjectMetadataKeyEnumMap.ImagePath, FIXTURE_PICTURES.square)).toBe(false);
            expect(setMetadata(ObjectMetadataKeyEnumMap.ImagePath, "no/such/image")).toBe(false);
            expect(setMetadata(ObjectMetadataKeyEnumMap.QuarterTurns, QuarterTurnsUtil.encode(1))).toBe(true);
            expect(setMetadata(FRAME_COORDS_KEY, "0,0")).toBe(false);
            expect(setMetadata(ObjectMetadataKeyEnumMap.Label, "hello")).toBe(false);

            // A frame only as one of its own looks: another type's builds parts a canvas can't place, and a
            // spelled-out finish skips the list.
            for (const look of looks)
                expect(setMetadata(COMPOSITION_KEY, look.stored)).toBe(true);
            expect(setMetadata(COMPOSITION_KEY, getLooks("Label")[1].stored)).toBe(false);
            expect(setMetadata(COMPOSITION_KEY, PreEncodedCompositionStringMap[looks[1].compositionIndex])).toBe(false);
            expect(setMetadata(COMPOSITION_KEY, "abc")).toBe(false);
        });
    });
});

describe("a canvas's quarter-turns", () => {
    it("any stored value reads as one of four turns, and is kept as one character that reads the same", () => {
        fc.assert(fc.property(fc.string(), (str) => {
            const turns = QuarterTurnsUtil.decode(str);
            expect([0, 1, 2, 3]).toContain(turns);
            const kept = ObjectMetadataEntryMap.preprocess(ObjectMetadataKeyEnumMap.QuarterTurns, str);
            expect(kept).toHaveLength(1);
            expect(QuarterTurnsUtil.decode(kept)).toBe(turns);
            expect(QuarterTurnsUtil.canonicalize(kept)).toBe(kept);
        }));
    });
});

// Objects written as the given version wrote them, then read back.
function decodeAsVersion(objects: AddObjectSignal[], version: number): ObjectGroup
{
    const view = new Uint8Array(64 * 1024);
    const writeState = new BufferState(view);
    // Older versions are written in their own layout, not stamped onto a current one.
    if (version == ObjectGroup.latestFormatVersion)
        new ObjectGroup(objects).encodeWithParams(writeState, {});
    else
        writeLegacyObjectGroup(writeState, objects, version);
    return ObjectGroup.decodeWithParams(new BufferState(view.subarray(0, writeState.byteIndex)), ROOM_ID) as ObjectGroup;
}

describe("bitmap frame migration", () => {
    function lookOf(stored: string)
    {
        return getLooks("Canvas").find(look => look.stored == stored);
    }

    it("a framed canvas gets a wood frame in place of its bitmap one, and keeps its picture", () => {
        const group = decodeAsVersion([canvas("framed", {
            [FRAME_COORDS_KEY]: "2,1",
            [ObjectMetadataKeyEnumMap.ImagePath]: "1/1",
        })], 2);
        const migrated = group.objectById["framed"];

        expect(migrated.metadata[FRAME_COORDS_KEY]).toBeUndefined();
        expect(migrated.metadata[ObjectMetadataKeyEnumMap.ImagePath]?.str).toBe("1/1");
        expect(lookOf(migrated.metadata[COMPOSITION_KEY]!.str)?.params.framed).toBe(true);
        expect(group.sourceFormatVersion).toBe(2);
    });

    it("an unreadable frame is dropped, leaving the canvas its default frame", () => {
        const invalid = ["", "4,0", "0,4", "a,b", "1", "-1,0", "1,1,1"];
        const group = decodeAsVersion(invalid.map((coords, i) => canvas(`bad-${i}`, {[FRAME_COORDS_KEY]: coords})), 2);
        for (let i = 0; i < invalid.length; ++i)
        {
            const object = group.objectById[`bad-${i}`];
            expect(object.metadata[FRAME_COORDS_KEY]).toBeUndefined();
            expect(object.metadata[COMPOSITION_KEY]).toBeUndefined();
        }
    });
});

/**
 * Before their looks were a list, canvases, labels and doors each stored a finish of their own in a codec of
 * their own (canvas 4, label 6, door 2, all at version 0). Each becomes the look nearest it.
 */
describe("finish migration", () => {
    const LAST_OWN_FINISH_VERSION = 5;
    const LEGACY_CODEC_TYPE_BY_OBJECT_TYPE: {[objectType: string]: number} = {Door: 2, Canvas: 4, Label: 6};
    const MIN_BAND = 0.04;
    const BAND_STEP = 0.02;
    const CONVEX_FLAG = 1;
    const FRAMED_FLAG = 2;

    const char = (raw: number) => StringUtil.convertRawNumberToVisibleASCII(raw);
    const paletteIndex = (color: Vec3) => ColorUtil.rgbToPaletteIndex("Timber", color);

    // Frame and inner colors, the band step, and the flags, then (for later panels) the margin step.
    function legacyPanel(objectType: string, finish: InstancedMeshCompositionParams, marginStep?: number): string
    {
        return char(LEGACY_CODEC_TYPE_BY_OBJECT_TYPE[objectType]) + char(0)
            + char(paletteIndex(finish.colors.frame)) + char(paletteIndex(finish.colors.inner))
            + char(Math.round((finish.mouldingThickness - MIN_BAND) / BAND_STEP))
            + char((finish.mouldingIsConvex ? CONVEX_FLAG : 0) | (finish.framed ? FRAMED_FLAG : 0))
            + (marginStep == undefined ? "" : char(marginStep));
    }

    // Timber, plate and knob.
    function legacyDoor(colors: InstancedMeshCompositionParams["colors"]): string
    {
        return char(LEGACY_CODEC_TYPE_BY_OBJECT_TYPE.Door) + char(0)
            + char(paletteIndex(colors.panel)) + char(paletteIndex(colors.label)) + char(paletteIndex(colors.knob));
    }

    function migrated(objectType: string, stored: string | undefined): string | undefined
    {
        const object = objectOfType(ObjectTypeConfigMap.getIndexByType(objectType), "object",
            stored == undefined ? {} : {[COMPOSITION_KEY]: stored});
        return decodeAsVersion([object], LAST_OWN_FINISH_VERSION).objectById["object"].metadata[COMPOSITION_KEY]?.str;
    }

    it("a finish that is one of the looks on offer becomes that very look", () => {
        for (const objectType of FRAMED_PANEL_TYPES)
        {
            for (const look of getLooks(objectType).filter(look => look.params.framed))
                expect(migrated(objectType, legacyPanel(objectType, look.params)), objectType).toBe(look.stored);
        }
        for (const look of getLooks("Door"))
            expect(migrated("Door", legacyDoor(look.params.colors))).toBe(look.stored);
    });
});

describe("pre-encoded compositions by object type", () => {
    it("every object type in the table exists and renders through the indexed codec", () => {
        for (const objectType of Object.keys(PreEncodedCompositionIndexMap))
        {
            expect(ObjectTypeConfigMap.hasType(objectType)).toBe(true);
            const config = ObjectTypeConfigMap.getConfigByIndex(ObjectTypeConfigMap.getIndexByType(objectType));
            expect(config.components.spawnedByAny?.instancedMeshComposer?.codecType)
                .toBe(InstancedMeshCompositionCodecTypeEnumMap.Indexed);
        }
    });

    it("every type that renders through the indexed codec has its appearance in the table", () => {
        for (const config of ObjectTypeConfigMap.getAllConfigs())
        {
            if (config.components.spawnedByAny?.instancedMeshComposer?.codecType
                === InstancedMeshCompositionCodecTypeEnumMap.Indexed)
            {
                expect(PreEncodedCompositionIndexMap[config.objectType]?.length, config.objectType)
                    .toBeGreaterThan(0);
            }
        }
    });
});
