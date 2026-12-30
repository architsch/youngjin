/**
 * Object groups stored by earlier versions, read back with their objects where they stood. Positions are stored as
 * fractions of ranges, which have changed.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import fs from "fs";
import path from "path";

import BufferState from "../../../src/shared/networking/types/bufferState";
import { LAST_TWO_STOREY_HEIGHTS_OBJECT_GROUP_VERSION, LAST_UNSCALED_OBJECT_GROUP_VERSION, TWO_STOREY_Y_RANGE_MAX,
    writeLegacyObjectGroup } from "../helpers/legacyObjectGroup";
import ObjectScaleUtil from "../../../src/shared/object/util/objectScaleUtil";
import CanvasObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/canvasObjectTypeConfig";
import VoxelGrid from "../../../src/shared/voxel/types/voxelGrid";
import ObjectGroup from "../../../src/shared/object/types/objectGroup";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { MAX_ENCODED_VOXEL_GRID_BYTES, UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";

const FIXTURE_DIR = path.join(__dirname, "../fixtures/legacyVoxelGrids");
const ROOM_ID = "object-migration-room";
// Room for the largest grid there is, and the few objects a test stores after it.
const SCRATCH_BUFFER_BYTES = MAX_ENCODED_VOXEL_GRID_BYTES + 64 * 1024;

// Room height before the second storey (the fixtures' original range).
const LEGACY_MAX_ROOM_Y = 4;

// Where the flat ceiling of rooms was, and where the undersides are of the blocks that took its place.
const FLAT_CEILING_Y = 8;
const FIRST_CEILING_BLOCKS_Y = 7.5;

const CANVAS_OBJECT_TYPE_INDEX = 2;

// Heights a painting was actually hung at in a one-storey room: eye level, and a little above it.
const LEGACY_PLACED_HEIGHTS = [1.5, 2.0];

function canvas(objectId: string, y: number): AddObjectSignal
{
    return new AddObjectSignal(ROOM_ID, "user-1", "User One", CANVAS_OBJECT_TYPE_INDEX, objectId,
        new ObjectTransform({x: 10.5, y, z: 4.5}, {x: 0, y: 0, z: 1}, {...UNIT_VEC3}), {});
}

// A legacy painting at a placed height, scaled by the range ratio into the fraction the old encoder
// wrote (a painting hung at 1.5 reads back uncorrected at 3.0).
function legacyCanvas(objectId: string, placedHeight: number): AddObjectSignal
{
    return canvas(objectId, placedHeight * (TWO_STOREY_Y_RANGE_MAX / LEGACY_MAX_ROOM_Y));
}

// A stored room blob: a real legacy voxel grid, then its objects. Writing an older version writes that
// version's own layout (see writeLegacyObjectGroup), not just its version byte.
function buildRoomBlob(voxelGridBytes: Uint8Array, objects: AddObjectSignal[],
    stampObjectVersion?: number): Uint8Array
{
    const view = new Uint8Array(SCRATCH_BUFFER_BYTES);
    view.set(voxelGridBytes, 0);

    const writeState = new BufferState(view, voxelGridBytes.length);
    if (stampObjectVersion == undefined || stampObjectVersion == ObjectGroup.latestFormatVersion)
        new ObjectGroup(objects).encodeWithParams(writeState, {});
    else
        writeLegacyObjectGroup(writeState, objects, stampObjectVersion);

    return view.subarray(0, writeState.byteIndex);
}

// Reads a blob back the way the room loader does: the grid first, then the objects dated by it.
function decodeRoomBlob(bytes: Uint8Array): {voxelGrid: VoxelGrid, objectGroup: ObjectGroup}
{
    const readState = new BufferState(bytes);
    const voxelGrid = VoxelGrid.decode(readState) as VoxelGrid;
    const objectGroup = ObjectGroup.decodeWithParams(readState, ROOM_ID, voxelGrid) as ObjectGroup;
    return {voxelGrid, objectGroup};
}

function heightsOf(objectGroup: ObjectGroup): number[]
{
    return Object.values(objectGroup.objectById).map(object => object.transform.pos.y);
}

function legacyVoxelGridBytes(): Uint8Array
{
    return new Uint8Array(fs.readFileSync(path.join(FIXTURE_DIR, "procedural_1.bin")));
}

describe("object transform ranges and migration", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("puts back the height of objects placed before the room gained a storey", () => {
        const blob = buildRoomBlob(legacyVoxelGridBytes(),
            LEGACY_PLACED_HEIGHTS.map((y, i) => legacyCanvas(`legacy-${i}`, y)), 0);

        const {voxelGrid, objectGroup} = decodeRoomBlob(blob);

        expect(voxelGrid.sourceFormatVersion).toBe(1);
        for (const [i, placedHeight] of LEGACY_PLACED_HEIGHTS.entries())
            expect(heightsOf(objectGroup)[i]).toBeCloseTo(placedHeight, 3);
    });

    it("leaves objects placed after the change exactly where they are", () => {
        // A current grid must not trigger rescaling (it would halve present-day heights).
        const currentGridBytes = encodeCurrentVoxelGrid();
        const heights = [2.0, 5.5];
        const blob = buildRoomBlob(currentGridBytes,
            heights.map((y, i) => canvas(`current-${i}`, y)), 0);

        const {voxelGrid, objectGroup} = decodeRoomBlob(blob);

        expect(voxelGrid.sourceFormatVersion).toBe(VoxelGrid.latestFormatVersion);
        for (const [i, height] of heights.entries())
            expect(heightsOf(objectGroup)[i]).toBeCloseTo(height, 3);
    });

    it("keeps a painting off the storey floor that the migration lays", () => {
        // The original symptom: a mid-wall painting ended up inside the new storey floor. The slab sits at
        // the migrated room's full height.
        const storeyFloorY = LEGACY_MAX_ROOM_Y;
        const midWallOfOneStoreyRoom = LEGACY_MAX_ROOM_Y / 2;
        expect(midWallOfOneStoreyRoom * 2).toBeCloseTo(storeyFloorY, 6); // what used to happen

        const blob = buildRoomBlob(legacyVoxelGridBytes(),
            [legacyCanvas("mid-wall", midWallOfOneStoreyRoom)], 0);

        const [height] = heightsOf(decodeRoomBlob(blob).objectGroup);
        expect(height).toBeCloseTo(midWallOfOneStoreyRoom, 3);
        expect(height).toBeLessThan(storeyFloorY);
    });

    it("hangs what hung on the flat ceiling under the blocks that took its place, and moves nothing else", () => {
        const facing = (object: AddObjectSignal, dir: {x: number, y: number, z: number}) => {
            object.transform.dir = dir;
            return object;
        };
        const DOWN = {x: 0, y: -1, z: 0};
        const underASlab = 3.5, onAWallUpThere = 7.75;
        const blob = buildRoomBlob(encodeCurrentVoxelGrid(), [facing(canvas("on-the-ceiling", FLAT_CEILING_Y), DOWN),
            facing(canvas("under-a-slab", underASlab), DOWN), canvas("on-a-wall", onAWallUpThere)], 10);

        const heights = heightsOf(decodeRoomBlob(blob).objectGroup);
        for (const [i, height] of [FIRST_CEILING_BLOCKS_Y, underASlab, onAWallUpThere].entries())
            expect(heights[i]).toBeCloseTo(height, 3);
    });

    it("moves nothing in a group stored before heights went on past the room's blocks, or in one stored since", () => {
        const inTheRoom = [0.5, 2.0, 4.5, 7.5];
        for (const [version, heights] of [[LAST_TWO_STOREY_HEIGHTS_OBJECT_GROUP_VERSION, inTheRoom],
            [ObjectGroup.latestFormatVersion, [...inTheRoom, 11.25]]] as [number, number[]][])
        {
            const blob = buildRoomBlob(encodeCurrentVoxelGrid(), heights.map((y, i) => canvas(`rt-${i}`, y)), version);

            const {objectGroup} = decodeRoomBlob(blob);
            for (const [i, height] of heights.entries())
                expect(heightsOf(objectGroup)[i], `version ${version}`).toBeCloseTo(height, 3);
        }
    });

    it("gives every object of a group stored before scale existed its type's base size", () => {
        const blob = buildRoomBlob(encodeCurrentVoxelGrid(),
            [canvas("a", 2.0), canvas("b", 3.0)], LAST_UNSCALED_OBJECT_GROUP_VERSION);

        const {objectGroup} = decodeRoomBlob(blob);

        expect(objectGroup.sourceFormatVersion).toBe(LAST_UNSCALED_OBJECT_GROUP_VERSION);
        for (const object of Object.values(objectGroup.objectById))
            expect(object.transform.scale).toEqual(UNIT_VEC3);
    });

    it("brings a resized object back at the size it was stored at, off the wire's coarser grid", () => {
        // The scale byte decodes slightly below what was written, so what comes back is only right
        // once it is snapped to the type's own step (see ObjectScaleUtil).
        const scaling = CanvasObjectTypeConfig.scaling;
        for (let scale = scaling.minScale.x; scale <= scaling.maxScale.x; scale += scaling.scaleStep.x)
        {
            const resized = canvas("resized", 2.0);
            resized.transform.scale = {x: scale, y: scale, z: 1};
            const blob = buildRoomBlob(encodeCurrentVoxelGrid(), [resized]);

            const stored = decodeRoomBlob(blob).objectGroup.objectById["resized"];
            expect(ObjectScaleUtil.sanitize(CANVAS_OBJECT_TYPE_INDEX, stored.transform.scale))
                .toEqual({x: scale, y: scale, z: 1});
        }
    });

    it("keeps every object of a legacy group, not just their heights", () => {
        // The old converters returned an empty group; a bare version bump would have emptied legacy rooms.
        const blob = buildRoomBlob(legacyVoxelGridBytes(),
            [legacyCanvas("a", 1.5), legacyCanvas("b", 2.0), legacyCanvas("c", 1.0)], 0);

        const {objectGroup} = decodeRoomBlob(blob);
        // Legacy rooms also gain their entrance door (see ObjectGroupVersionMigration); only canvases matter here.
        const objects = Object.values(objectGroup.objectById)
            .filter(object => object.objectTypeIndex === CANVAS_OBJECT_TYPE_INDEX);

        expect(objects).toHaveLength(3);
        expect(objects.map(o => o.objectId).sort()).toEqual(["a", "b", "c"]);
        for (const object of objects)
        {
            expect(object.objectTypeIndex).toBe(CANVAS_OBJECT_TYPE_INDEX);
            expect(object.transform.pos.x).toBeCloseTo(10.5, 2);
            expect(object.transform.pos.z).toBeCloseTo(4.5, 2);
            expect(object.transform.dir.z).toBeCloseTo(1, 2);
        }
    });
});

function encodeCurrentVoxelGrid(): Uint8Array
{
    const view = new Uint8Array(SCRATCH_BUFFER_BYTES);
    const writeState = new BufferState(view);
    VoxelGrid.createBaseGrid().encode(writeState);
    return view.slice(0, writeState.byteIndex);
}
