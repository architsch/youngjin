/**
 * Integration tests: procedural rooms (see @docs/geometry/room_generation.md). The table that says what such a room
 * holds of every type of object (see ProceduralRoomObjectMap, and @.claude/rules/procedural-rooms.md), and a room built
 * from any seed: something of each type the table places and nothing of the others, its cannons switched off, the open
 * plaza the entrance leads into and the centrepiece that lights it, every floor walked to from the entrance, the storey
 * above and its balconies among them, the same room from the same seed, and all of it kept by a room file.
 */
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import Vector3DUtil from "../../../src/shared/math/util/vector3DUtil";
import BufferState from "../../../src/shared/networking/types/bufferState";
import EncodingUtil from "../../../src/shared/networking/util/encodingUtil";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ObjectGroup from "../../../src/shared/object/types/objectGroup";
import { ENTRANCE_DOOR_OBJECT_ID } from "../../../src/shared/object/types/objectTypeConfig/doorObjectTypeConfig";
import CannonStateUtil from "../../../src/shared/object/util/cannonStateUtil";
import DoorEntranceUtil from "../../../src/shared/object/util/doorEntranceUtil";
import ObjectObstacleUtil from "../../../src/shared/object/util/objectObstacleUtil";
import ObjectScaleUtil from "../../../src/shared/object/util/objectScaleUtil";
import ProceduralRoomObjectMap from "../../../src/shared/room/maps/proceduralRoomObjectMap";
import ProceduralRoomBuild from "../../../src/shared/room/types/proceduralRoomBuild";
import ProceduralRoomPlan from "../../../src/shared/room/types/proceduralRoomPlan";
import Room from "../../../src/shared/room/types/room";
import RoomFile from "../../../src/shared/room/types/roomFile";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import RoomVolume from "../../../src/shared/room/types/roomVolume";
import ProceduralRoomCenterpieceUtil, { CENTERPIECE_WAY_ROUND } from "../../../src/shared/room/util/proceduralRoomCenterpieceUtil";
import ProceduralRoomLayoutUtil from "../../../src/shared/room/util/proceduralRoomLayoutUtil";
import { COLUMN_LAMPS } from "../../../src/shared/room/util/proceduralRoomObjectUtil";
import ProceduralRoomUtil from "../../../src/shared/room/util/proceduralRoomUtil";
import RoomGenerationUtil from "../../../src/shared/room/util/roomGenerationUtil";
import RoomVolumeUtil from "../../../src/shared/room/util/roomVolumeUtil";
import { GENERATED_WALL_THICKNESS, NUM_VOXEL_COLS, NUM_VOXEL_ROWS, VOXEL_CELL_SIZE } from "../../../src/shared/system/sharedConstants";
import VoxelVertex from "../../../src/shared/voxel/types/voxelVertex";
import VoxelPathUtil from "../../../src/shared/voxel/util/voxelPathUtil";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";

// A room takes a tenth of a second to build, so each run tries a handful of seeds, new ones every time, and builds the
// room of each once for all the tests. A failure names its seed.
const NUM_SEEDS = 6;
const SEEDS = fc.sample(fc.uniqueArray(fc.integer({min: 0, max: 999999999}), {minLength: NUM_SEEDS, maxLength: NUM_SEEDS}),
    1)[0];

// The layers people stand on in each storey, and the highest one of the storey above.
const [GROUND_FLOOR_LAYER, UPPER_FLOOR_LAYER] = RoomGenerationUtil.getStoreys().map(storey => storey.collisionLayerMin);
const TOP_LAYER = RoomGenerationUtil.getStoreys()[1].collisionLayerMax;
// Longer than any walk in a room.
const ANY_DISTANCE = 1e6;
// How far apart two readings of one place or one facing may be: far finer than anything is placed by, and coarser than
// what a stored transform is rounded to.
const SAME_PLACE = VOXEL_CELL_SIZE / 100;

function generate(seed: number, furnished: boolean = true): Room
{
    return ProceduralRoomUtil.generateRoom("Room", RoomTypeEnumMap.Hub,
        {...ProceduralRoomUtil.getDefaultParams(seed), furnished});
}

const furnishedRooms = new Map<number, Room>();
const bareRooms = new Map<number, Room>();
const plans = new Map<number, ProceduralRoomPlan>();

// Built the first time it is asked for, and never changed by a test.
function roomOf(seed: number, furnished: boolean = true): Room
{
    const rooms = furnished ? furnishedRooms : bareRooms;
    if (!rooms.has(seed))
        rooms.set(seed, generate(seed, furnished));
    return rooms.get(seed)!;
}

// The plan a seed's room is carved from: laid out before anything else is drawn, so a build of its own lays out the same.
function planOf(seed: number): ProceduralRoomPlan
{
    if (!plans.has(seed))
    {
        const build = new ProceduralRoomBuild(generate(seed, false), ProceduralRoomUtil.getDefaultParams(seed));
        ProceduralRoomLayoutUtil.plan(build);
        plans.set(seed, build.plan);
    }
    return plans.get(seed)!;
}

function holds(volume: RoomVolume, row: number, col: number, layer: number): boolean
{
    return row >= volume.rowMin && row <= volume.rowMax && col >= volume.colMin && col <= volume.colMax
        && layer >= volume.collisionLayerMin && layer <= volume.collisionLayerMax;
}

// Whether the least of centrepieces, with the way it keeps round it, stands in a plan's plaza clear of all that is
// kept clear there.
function hasRoomForCenterpiece(plan: ProceduralRoomPlan): boolean
{
    const plaza = plan.plaza!;
    const width = GENERATED_WALL_THICKNESS * (ProceduralRoomCenterpieceUtil.getLeastSpan() + 2 * CENTERPIECE_WAY_ROUND);
    const rowMin = plaza.rowMin + Math.floor(0.5 * (plaza.rowMax - plaza.rowMin + 1 - width));
    const colMin = plaza.colMin + Math.floor(0.5 * (plaza.colMax - plaza.colMin + 1 - width));
    const kept = new RoomVolume(rowMin, rowMin + width - 1, colMin, colMin + width - 1, GROUND_FLOOR_LAYER, GROUND_FLOOR_LAYER);
    return width <= Math.min(plaza.rowMax - plaza.rowMin, plaza.colMax - plaza.colMin) + 1
        && !plan.reserved.some(reserved => RoomVolumeUtil.volumesIntersect(reserved, kept));
}

function objectsOf(room: Room, objectType: string): AddObjectSignal[]
{
    const typeIndex = ObjectTypeConfigMap.getIndexByType(objectType);
    return Object.values(room.objectById).filter(obj => obj.objectTypeIndex == typeIndex);
}

function countByType(room: Room): {[objectType: string]: number}
{
    const counts: {[objectType: string]: number} = {};
    for (const obj of Object.values(room.objectById))
    {
        const objectType = ObjectTypeConfigMap.getConfigByIndex(obj.objectTypeIndex).objectType;
        counts[objectType] = (counts[objectType] ?? 0) + 1;
    }
    return counts;
}

function toFileBytes(roomFile: RoomFile): Uint8Array
{
    const bufferState = EncodingUtil.startEncoding();
    roomFile.encode(bufferState);
    return new Uint8Array(EncodingUtil.endEncoding(bufferState)).slice();
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean
{
    return Buffer.from(a).equals(Buffer.from(b));
}

// The file's blocks and settings alone.
function withoutObjects(roomFile: RoomFile): RoomFile
{
    return new RoomFile(roomFile.voxelGrid, new ObjectGroup([]), roomFile.texturePackPath, roomFile.prefs, roomFile.roomDesc);
}

function textsOf(obj: AddObjectSignal): {[metadataKey: string]: string}
{
    return Object.fromEntries(Object.entries(obj.metadata).map(([metadataKey, value]) => [metadataKey, value.str]));
}

const keyOf = (vertex: VoxelVertex): string => `${vertex.row},${vertex.col},${vertex.layer}`;

// Where someone coming in by the entrance stands.
function arrivalOf(room: Room): VoxelVertex | undefined
{
    const arrival = DoorEntranceUtil.getArrivalTransform(room, room.objectById[ENTRANCE_DOOR_OBJECT_ID]);
    return VoxelPathUtil.findStandingVertexNear(room.voxelGrid.voxels, VoxelPathUtil.feetOf(arrival.pos), undefined,
        ObjectObstacleUtil.getClearance(room.objectById));
}

// Whether no block is in the four cells round a place, on any layer from its own up to the one given.
function isFreeUpTo(room: Room, vertex: VoxelVertex, topLayer: number): boolean
{
    for (let layer = vertex.layer; layer <= topLayer; ++layer)
    {
        for (const [row, col] of [[vertex.row - 1, vertex.col - 1], [vertex.row - 1, vertex.col], [vertex.row, vertex.col - 1],
            [vertex.row, vertex.col]])
        {
            if (VoxelQueryUtil.isVoxelBlockPresentAt(room.voxelGrid.voxels, row, col, layer))
                return false;
        }
    }
    return true;
}

// Every place on a storey's floor a body can stand clear of the room's things, and those of them walked to from where
// someone coming in by the entrance stands.
function surveyFloors(room: Room): {standable: VoxelVertex[], reached: Set<string>}
{
    const voxels = room.voxelGrid.voxels;
    const isOpen = ObjectObstacleUtil.getClearance(room.objectById);
    const start = arrivalOf(room);
    const reach = (start == undefined) ? [] : VoxelPathUtil.findReach(voxels, start, ANY_DISTANCE, undefined, isOpen).vertices;
    const standable: VoxelVertex[] = [];
    for (const layer of [GROUND_FLOOR_LAYER, UPPER_FLOOR_LAYER])
    {
        for (let row = 0; row <= NUM_VOXEL_ROWS; ++row)
        {
            for (let col = 0; col <= NUM_VOXEL_COLS; ++col)
            {
                if (VoxelPathUtil.isStandable(voxels, {row, col, layer}) && isOpen({row, col, layer}))
                    standable.push({row, col, layer});
            }
        }
    }
    return {standable, reached: new Set(reach.map(keyOf))};
}

describe("what a procedural room holds", () => {
    it("is said of every type of object there is, and of no other", () => {
        const objectTypes = ObjectTypeConfigMap.getAllConfigs().map(config => config.objectType);
        expect(Object.keys(ProceduralRoomObjectMap).sort()).toEqual([...objectTypes].sort());
    });

    it("is something of each type its table places, put there by the furnishing, and nothing of the others", () => {
        for (const seed of SEEDS)
        {
            const furnished = countByType(roomOf(seed));
            const bare = countByType(roomOf(seed, false));
            for (const [objectType, entry] of Object.entries(ProceduralRoomObjectMap))
            {
                if ("absent" in entry)
                    expect(furnished[objectType] ?? 0, `${objectType}, seed ${seed}`).toBe(0);
                else
                    expect(furnished[objectType] ?? 0, `${objectType}, seed ${seed}`).toBeGreaterThan(bare[objectType] ?? 0);
            }
        }
    });

    it("is the entrance door alone where the room is left unfurnished, in the same blocks", () => {
        for (const seed of SEEDS)
        {
            const bare = roomOf(seed, false);
            const furnished = roomOf(seed);
            expect(Object.keys(bare.objectById), `seed ${seed}`).toEqual([ENTRANCE_DOOR_OBJECT_ID]);
            const unfurnished = new RoomFile(furnished.voxelGrid, bare.objectGroup, furnished.texturePackPath,
                furnished.prefs, furnished.roomDesc);
            expect(sameBytes(toFileBytes(unfurnished), toFileBytes(RoomFile.fromRoom(bare))), `seed ${seed}`).toBe(true);
        }
    });

    it("has every cannon in it switched off", () => {
        for (const seed of SEEDS)
        {
            expect(objectsOf(roomOf(seed), "Cannon").filter(cannon => CannonStateUtil.getObjectState(cannon).on),
                `seed ${seed}`).toEqual([]);
        }
    });
});

describe("a procedural room", () => {
    it("opens from its entrance onto a plaza as high as both storeys, where nothing solid stands but its flights of "
        + "steps and its centrepiece", () => {
        for (const seed of SEEDS)
        {
            const room = roomOf(seed);
            const voxels = room.voxelGrid.voxels;
            const isOpen = ObjectObstacleUtil.getClearance(room.objectById);
            const plan = planOf(seed);
            const plaza = plan.plaza!;
            expect([plaza.collisionLayerMin, plaza.collisionLayerMax], `seed ${seed}`).toEqual([GROUND_FLOOR_LAYER, TOP_LAYER]);
            // Straight in from the entrance, onto the plaza's floor.
            const arrival = arrivalOf(room)!;
            expect(VoxelPathUtil.canWalkStraight(voxels, VoxelPathUtil.toWorld(arrival),
                VoxelPathUtil.toWorld({row: plaza.rowMax, col: arrival.col, layer: GROUND_FLOOR_LAYER}), GROUND_FLOOR_LAYER,
                isOpen), `seed ${seed}`).toBe(true);

            const blockWork = [...plan.steps, ...((plan.basin == undefined) ? [] : [plan.basin]), ...plan.column]
                .map(space => space.volume);
            const strays: string[] = [];
            const blocked: VoxelVertex[] = [];
            for (let row = plaza.rowMin; row <= plaza.rowMax; ++row)
            {
                for (let col = plaza.colMin; col <= plaza.colMax; ++col)
                {
                    for (let layer = plaza.collisionLayerMin; layer <= plaza.collisionLayerMax; ++layer)
                    {
                        if (VoxelQueryUtil.isVoxelBlockPresentAt(voxels, row, col, layer)
                            && !blockWork.some(volume => holds(volume, row, col, layer)))
                        {
                            strays.push(`${row},${col},${layer}`);
                        }
                    }
                    // A place on the plaza's own floor: nothing as solid as a block is in the way there.
                    const vertex = {row, col, layer: GROUND_FLOOR_LAYER};
                    if (row > plaza.rowMin && col > plaza.colMin && VoxelPathUtil.isStandable(voxels, vertex) && !isOpen(vertex))
                        blocked.push(vertex);
                }
            }
            expect(strays, `seed ${seed}`).toEqual([]);
            expect(blocked, `seed ${seed}`).toEqual([]);
        }
    });

    it.skipIf(Math.floor(ProceduralRoomUtil.getDefaultParams(0).centerpieceSpan) < ProceduralRoomCenterpieceUtil.getLeastSpan()
        || CENTERPIECE_WAY_ROUND < 1 || COLUMN_LAMPS <= 0 || !("count" in ProceduralRoomObjectMap.Lamp)
        || ProceduralRoomObjectMap.Lamp.count < 1)(
        "has a centrepiece in the very middle of its plaza, wherever the least of them has room there, with floor to walk "
        + "on all round it: a basin, and standing in it a column with a lamp on it", () => {
        for (const seed of SEEDS)
        {
            const room = roomOf(seed);
            const voxels = room.voxelGrid.voxels;
            const plan = planOf(seed);
            const {basin, pool, column} = plan;
            const plaza = plan.plaza!;
            expect(basin != undefined, `seed ${seed}`).toBe(hasRoomForCenterpiece(plan));
            if (basin == undefined)
                continue;
            const around = basin.volume;
            // As near the middle as whole voxels come.
            expect(Math.abs((around.rowMin - plaza.rowMin) - (plaza.rowMax - around.rowMax)), `seed ${seed}`).toBeLessThanOrEqual(1);
            expect(Math.abs((around.colMin - plaza.colMin) - (plaza.colMax - around.colMax)), `seed ${seed}`).toBeLessThanOrEqual(1);

            // Built as planned, from the plaza's floor to its top: the basin but for its pool, and the column.
            const amiss: string[] = [];
            for (let row = around.rowMin; row <= around.rowMax; ++row)
            {
                for (let col = around.colMin; col <= around.colMax; ++col)
                {
                    for (let layer = plaza.collisionLayerMin; layer <= plaza.collisionLayerMax; ++layer)
                    {
                        const planned = column.some(piece => holds(piece.volume, row, col, layer))
                            || (holds(around, row, col, layer) && !holds(pool!.volume, row, col, layer));
                        if (planned != VoxelQueryUtil.isVoxelBlockPresentAt(voxels, row, col, layer))
                            amiss.push(`${row},${col},${layer}`);
                    }
                }
            }
            expect(amiss, `seed ${seed}`).toEqual([]);

            // The places just clear of the basin, all the way round it.
            const {reached} = surveyFloors(room);
            const ring: VoxelVertex[] = [];
            for (let row = around.rowMin - 1; row <= around.rowMax + 2; ++row)
            {
                for (let col = around.colMin - 1; col <= around.colMax + 2; ++col)
                {
                    if (row == around.rowMin - 1 || row == around.rowMax + 2 || col == around.colMin - 1 || col == around.colMax + 2)
                        ring.push({row, col, layer: GROUND_FLOOR_LAYER});
                }
            }
            expect(ring.filter(vertex => !reached.has(keyOf(vertex))), `seed ${seed}`).toEqual([]);

            // A lamp on the column has one of its blocks right behind it.
            const onColumn = objectsOf(room, "Lamp").filter(lamp => {
                const behind = Vector3DUtil.subtract(lamp.transform.pos, Vector3DUtil.scale(lamp.transform.dir, 0.5 * VOXEL_CELL_SIZE));
                return column.some(piece => holds(piece.volume, VoxelQueryUtil.getVoxelRowFromWorldZ(behind.z),
                    VoxelQueryUtil.getVoxelColFromWorldX(behind.x), VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(behind.y)));
            });
            expect(onColumn.length, `seed ${seed}`).toBeGreaterThan(0);
        }
    });

    it("lets someone coming in by the entrance walk to every place on its floors", () => {
        for (const seed of SEEDS)
        {
            const {standable, reached} = surveyFloors(roomOf(seed));
            expect(standable.length, `seed ${seed}`).toBeGreaterThan(0);
            expect(standable.filter(vertex => !reached.has(keyOf(vertex))), `seed ${seed}`).toEqual([]);
        }
    });

    it.skipIf(ProceduralRoomUtil.getDefaultParams(0).numStaircases < 1)(
        "has a storey above, which its stairs lead up to, and which looks down on the plaza from every side but the entrance's", () => {
        for (const seed of SEEDS)
        {
            const room = roomOf(seed);
            const {standable, reached} = surveyFloors(room);
            const above = standable.filter(vertex => vertex.layer == UPPER_FLOOR_LAYER);
            expect(above.filter(vertex => reached.has(keyOf(vertex))).length, `seed ${seed}`).toBeGreaterThan(0);

            // All along the plaza's north, west and east sides: the edge of a balcony to stand on, and past it the air
            // over the plaza, with no wall between.
            const plaza = planOf(seed).plaza!;
            const edges: {edge: VoxelVertex, past: VoxelVertex}[] = [];
            const at = (row: number, col: number): VoxelVertex => ({row, col, layer: UPPER_FLOOR_LAYER});
            for (let col = plaza.colMin; col <= plaza.colMax + 1; ++col)
                edges.push({edge: at(plaza.rowMin - 1, col), past: at(plaza.rowMin + 1, col)});
            for (let row = plaza.rowMin; row <= plaza.rowMax + 1; ++row)
            {
                edges.push({edge: at(row, plaza.colMin - 1), past: at(row, plaza.colMin + 1)});
                edges.push({edge: at(row, plaza.colMax + 2), past: at(row, plaza.colMax)});
            }
            expect(edges.filter(({edge}) => !reached.has(keyOf(edge))).map(({edge}) => keyOf(edge)), `seed ${seed}`).toEqual([]);
            expect(edges.filter(({past}) => !isFreeUpTo(room, past, UPPER_FLOOR_LAYER)).map(({past}) => keyOf(past)),
                `seed ${seed}`).toEqual([]);
        }
    });

    it("is the same room from the same seed, and another from another", () => {
        const bytesOf = SEEDS.map(seed => toFileBytes(RoomFile.fromRoom(roomOf(seed))));
        SEEDS.forEach((seed, i) => {
            expect(sameBytes(toFileBytes(RoomFile.fromRoom(generate(seed))), bytesOf[i]), `seed ${seed}`).toBe(true);
            const next = (i + 1) % SEEDS.length;
            expect(sameBytes(bytesOf[next], bytesOf[i]), `seeds ${seed}, ${SEEDS[next]}`).toBe(false);
        });
    });

    it("is kept by a room file: its blocks, and everything in it as it was and where it was", () => {
        for (const seed of SEEDS)
        {
            const room = roomOf(seed);
            const read = RoomFile.decodeWithParams(new BufferState(toFileBytes(RoomFile.fromRoom(room))),
                "another-room") as RoomFile;
            expect(sameBytes(toFileBytes(withoutObjects(read)), toFileBytes(withoutObjects(RoomFile.fromRoom(room)))),
                `seed ${seed}`).toBe(true);
            expect(Object.keys(read.objectGroup.objectById).sort(), `seed ${seed}`).toEqual(Object.keys(room.objectById).sort());
            for (const [objectId, obj] of Object.entries(room.objectById))
            {
                const kept = read.objectGroup.objectById[objectId];
                const which = `${objectId}, seed ${seed}`;
                expect(kept.objectTypeIndex, which).toBe(obj.objectTypeIndex);
                expect(textsOf(kept), which).toEqual(textsOf(obj));
                expect(Vector3DUtil.distSqr(kept.transform.pos, obj.transform.pos), which).toBeLessThan(SAME_PLACE ** 2);
                expect(Vector3DUtil.distSqr(kept.transform.dir, obj.transform.dir), which).toBeLessThan(SAME_PLACE ** 2);
                expect(ObjectScaleUtil.sanitize(kept.objectTypeIndex, kept.transform.scale), which)
                    .toEqual(ObjectScaleUtil.sanitize(obj.objectTypeIndex, obj.transform.scale));
            }
        }
    });
});
