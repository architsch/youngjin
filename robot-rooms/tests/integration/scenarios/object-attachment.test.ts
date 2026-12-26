/**
 * Attached objects: the faces they may hang on, and where and at what size (see @docs/geometry/object_attachment.md).
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { runScenario, VoxelPlacement } from "../helpers/scenarioRunner";
import { EMPTY_HUB, userAtCenter } from "../helpers/scenarioPresets";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import ObjectAttachmentUtil from "../../../src/shared/object/util/objectAttachmentUtil";
import ObjectScaleUtil from "../../../src/shared/object/util/objectScaleUtil";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import RemoveObjectSignal from "../../../src/shared/object/types/removeObjectSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import CanvasObjectTypeConfig
    from "../../../src/shared/object/types/objectTypeConfig/canvasObjectTypeConfig";
import SetObjectTransformSignal from "../../../src/shared/object/types/setObjectTransformSignal";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import { FIXTURE_PICTURES, useFixturePictures } from "../helpers/pictureFixture";
import PropObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/propObjectTypeConfig";
import Geometry3DUtil from "../../../src/shared/math/util/geometry3DUtil";
import QuarterTurnsUtil from "../../../src/shared/object/util/quarterTurnsUtil";
import Vector3DUtil from "../../../src/shared/math/util/vector3DUtil";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import Room from "../../../src/shared/room/types/room";
import User from "../../../src/shared/user/types/user";
import Vec3 from "../../../src/shared/math/types/vec3";
import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MAX, MAX_ROOM_Y,
    STOREY_FLOOR_COLLISION_LAYER, UNIT_VEC3, VOXEL_CELL_SIZE } from "../../../src/shared/system/sharedConstants";

const canvasTypeIndex = ObjectTypeConfigMap.getIndexByType("Canvas");
const propTypeIndex = ObjectTypeConfigMap.getIndexByType("Prop");
const doorTypeIndex = ObjectTypeConfigMap.getIndexByType("Door");
const lampTypeIndex = ObjectTypeConfigMap.getIndexByType("Lamp");
const scaling = CanvasObjectTypeConfig.scaling;

// A wall facing -z (its face at z = WALL_Z), wide and tall enough for the largest canvas grown from any
// corner of one hung in its middle. It is exactly that tall: the canvas can grow by the difference in size
// both up and down. Two blocks deep, so that either depth can be taken from it.
const CANVAS_HEIGHT = ObjectScaleUtil.getObjectSize(canvasTypeIndex, UNIT_VEC3).y;
const WALL_HEIGHT = 2 * ObjectScaleUtil.getMaxObjectSize(canvasTypeIndex).y - CANVAS_HEIGHT;
const WALL_Z = 8;
const WALL_X_MIN = 6;
const WALL_X_MAX = 18;
const WALL_DEPTH = 2 * VOXEL_CELL_SIZE;
const WALL_LAYERS = Math.ceil(WALL_HEIGHT / COLLISION_LAYER_HEIGHT);
const FACING: Vec3 = {x: 0, y: 0, z: -1};
const MIDDLE: Vec3 = {x: 12, y: 0.5 * WALL_HEIGHT, z: WALL_Z};

// The storey slab the fixture room has everywhere (see buildBareMultiplayerRoomContent): its top is the
// upper storey's floor, its underside the lower storey's ceiling.
const SLAB_TOP_Y = (STOREY_FLOOR_COLLISION_LAYER + 1) * COLLISION_LAYER_HEIGHT;
const SLAB_BOTTOM_Y = STOREY_FLOOR_COLLISION_LAYER * COLLISION_LAYER_HEIGHT;
// The underside of the room's ceiling, the blocks of its top layer.
const CEILING_Y = COLLISION_LAYER_MAX * COLLISION_LAYER_HEIGHT;

// A platform floating in the lower storey, a world unit square and one layer thick: a floor and a ceiling
// as wide as a unit object, and sides as wide but one layer tall.
const PLATFORM_MIN: Vec3 = {x: 20, y: 2, z: 20};
const PLATFORM_MAX: Vec3 = {x: 21, y: 2 + COLLISION_LAYER_HEIGHT, z: 21};
const PLATFORM_CENTRE: Vec3 = Vector3DUtil.scale(Vector3DUtil.add(PLATFORM_MIN, PLATFORM_MAX), 0.5);

// A lone block floating beside it, whose faces are the smallest there are: one block across.
const BLOCK = {row: 40, col: 48, layer: 4};
const BLOCK_BOX = VoxelQueryUtil.getVoxelBlockBox(BLOCK.row, BLOCK.col, BLOCK.layer);
const BLOCK_CENTRE: Vec3 = BLOCK_BOX.center;
const BLOCK_MIN: Vec3 = Vector3DUtil.subtract(BLOCK_BOX.center, BLOCK_BOX.halfSize);
const BLOCK_MAX: Vec3 = Vector3DUtil.add(BLOCK_BOX.center, BLOCK_BOX.halfSize);
// The scale of an object as large as a face of it.
const BLOCK_SIZED: Vec3 = {x: VOXEL_CELL_SIZE, y: COLLISION_LAYER_HEIGHT, z: 1};

const CORNERS = [{x: -1, y: -1}, {x: 1, y: -1}, {x: 1, y: 1}, {x: -1, y: 1}];

const WALL = blocksIn({x: WALL_X_MIN, y: 0, z: WALL_Z},
    {x: WALL_X_MAX, y: WALL_LAYERS * COLLISION_LAYER_HEIGHT, z: WALL_Z + WALL_DEPTH});
const PLATFORM = blocksIn(PLATFORM_MIN, PLATFORM_MAX);

const UP: Vec3 = {x: 0, y: 1, z: 0};
const DOWN: Vec3 = {x: 0, y: -1, z: 0};

// The blocks a box of the room reaches into, given in world units. (A side lying on a block boundary doesn't
// reach into the block beyond it.)
function blocksIn(min: Vec3, max: Vec3): VoxelPlacement[]
{
    const {getVoxelRowFromWorldZ: rowAt, getVoxelColFromWorldX: colAt,
        getVoxelCollisionLayerFromWorldY: layerAt} = VoxelQueryUtil;
    const blocks: VoxelPlacement[] = [];
    for (let row = rowAt(min.z); row < Math.ceil(max.z / VOXEL_CELL_SIZE); ++row)
    {
        for (let col = colAt(min.x); col < Math.ceil(max.x / VOXEL_CELL_SIZE); ++col)
        {
            for (let layer = layerAt(min.y); layer < Math.ceil(max.y / COLLISION_LAYER_HEIGHT); ++layer)
                blocks.push({row, col, layer});
        }
    }
    return blocks;
}

function attachment(user: User, room: Room, objectTypeIndex: number, objectId: string,
    pos: Vec3, dir: Vec3 = FACING, scale: Vec3 = UNIT_VEC3): AddObjectSignal
{
    return new AddObjectSignal(room.id, user.id, user.userName, objectTypeIndex, objectId,
        new ObjectTransform({...pos}, {...dir}, {...scale}), {});
}

function fits(room: Room, objectTypeIndex: number, pos: Vec3, dir: Vec3, scale: Vec3 = UNIT_VEC3): boolean
{
    return ObjectAttachmentUtil.canPlaceObject(room, "candidate", objectTypeIndex,
        new ObjectTransform({...pos}, {...dir}, {...scale}));
}

// Where the corner opposite the dragged one is, for an object as it stands.
function fixedCornerOf(tr: ObjectTransform, objectTypeIndex: number, corner: {x: number, y: number}): Vec3
{
    const size = ObjectScaleUtil.getObjectSize(objectTypeIndex, tr.scale);
    const {right, up} = Geometry3DUtil.getAxisFacingBasis(tr.dir);
    return Vector3DUtil.subtract(tr.pos, Vector3DUtil.add(
        Vector3DUtil.scale(right, corner.x * 0.5 * size.x), Vector3DUtil.scale(up, corner.y * 0.5 * size.y)));
}

// The dragged corner of an object `width` by `height`, grown out of `fixed` toward `corner`.
function draggedTo(fixed: Vec3, dir: Vec3, corner: {x: number, y: number}, width: number, height: number): Vec3
{
    const {right, up} = Geometry3DUtil.getAxisFacingBasis(dir);
    return Vector3DUtil.add(fixed, Vector3DUtil.add(
        Vector3DUtil.scale(right, corner.x * width), Vector3DUtil.scale(up, corner.y * height)));
}

async function inTheRoom(assertions: (user: User, room: Room) => void)
{
    await runScenario({
        name: "a wall, a floating platform and a lone block to attach things to",
        rooms: [{...EMPTY_HUB, voxels: [...WALL, ...PLATFORM, BLOCK]}],
        users: [userAtCenter("hub")],
        assertions: ({users}) => assertions(users[0].user, ServerRoomManager.roomRuntimeMemories["hub"].room),
    });
}

describe("where an attached object may go", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("takes a lamp on any face that holds it: the room's floor and ceiling, a wall, the slab and a platform", async () => {
        await inTheRoom((user, room) => {
            const onPlatform = {x: PLATFORM_CENTRE.x, z: PLATFORM_CENTRE.z};
            expect(fits(room, lampTypeIndex, {x: 3.5, y: 0, z: 3.5}, UP)).toBe(true);
            expect(fits(room, lampTypeIndex, {x: 3.5, y: CEILING_Y, z: 3.5}, DOWN)).toBe(true);
            expect(fits(room, lampTypeIndex, MIDDLE, FACING)).toBe(true);
            expect(fits(room, lampTypeIndex, {x: 3.5, y: SLAB_TOP_Y, z: 3.5}, UP)).toBe(true);
            expect(fits(room, lampTypeIndex, {x: 3.5, y: SLAB_BOTTOM_Y, z: 3.5}, DOWN)).toBe(true);
            expect(fits(room, lampTypeIndex, {...onPlatform, y: PLATFORM_MAX.y}, UP)).toBe(true);
            expect(fits(room, lampTypeIndex, {...onPlatform, y: PLATFORM_MIN.y}, DOWN)).toBe(true);

            // Facing into the platform, or off it into the air past its edge, holds nothing.
            expect(fits(room, lampTypeIndex, {...onPlatform, y: PLATFORM_MAX.y}, DOWN)).toBe(false);
            expect(fits(room, lampTypeIndex, {...onPlatform, y: PLATFORM_MIN.y}, UP)).toBe(false);
            expect(fits(room, lampTypeIndex, {...onPlatform, x: PLATFORM_MAX.x, y: PLATFORM_MAX.y}, UP)).toBe(false);
            // Nor does a floor looking down out of the room, or the top of its ceiling.
            expect(fits(room, lampTypeIndex, {x: 3.5, y: 0, z: 3.5}, DOWN)).toBe(false);
            expect(fits(room, lampTypeIndex, {x: 3.5, y: MAX_ROOM_Y, z: 3.5}, UP)).toBe(false);
        });
    });

    it("keeps doors on walls, even where a floor would hold them", async () => {
        await inTheRoom((user, room) => {
            expect(fits(room, doorTypeIndex, {x: 3.5, y: 0, z: 3.5}, UP)).toBe(false);
            expect(fits(room, doorTypeIndex, {x: 3.5, y: CEILING_Y, z: 3.5}, DOWN)).toBe(false);

            const onTheFloor = attachment(user, room, doorTypeIndex, "on-the-floor", {x: 3.5, y: 0, z: 3.5}, UP);
            expect(ObjectUpdateUtil.canAddObject(user, room, onTheFloor)).toBe(false);
        });
    });
});

describe("what a lone block holds", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    const PLUS_X: Vec3 = {x: 1, y: 0, z: 0}, MINUS_X: Vec3 = {x: -1, y: 0, z: 0}, PLUS_Z: Vec3 = {x: 0, y: 0, z: 1};

    it("is what lies on a face of it", async () => {
        await inTheRoom((user, room) => {
            const onSide = {x: BLOCK_MAX.x, y: BLOCK_CENTRE.y, z: BLOCK_CENTRE.z};

            expect(fits(room, canvasTypeIndex, onSide, PLUS_X, BLOCK_SIZED)).toBe(true);
            expect(ObjectUpdateUtil.canAddObject(user, room, attachment(user, room, canvasTypeIndex, "side",
                onSide, PLUS_X, BLOCK_SIZED))).toBe(true);
            // Not on the same plane looking the other way, with open air behind it...
            expect(fits(room, canvasTypeIndex, onSide, MINUS_X, BLOCK_SIZED)).toBe(false);
            // ...nor a block further out, where none stands.
            expect(fits(room, canvasTypeIndex, {...onSide, x: BLOCK_MAX.x + VOXEL_CELL_SIZE}, PLUS_X, BLOCK_SIZED))
                .toBe(false);
            // Its other side holds one the same.
            expect(fits(room, canvasTypeIndex, {...onSide, x: BLOCK_MIN.x}, MINUS_X, BLOCK_SIZED)).toBe(true);
        });
    });

    it("is nothing that reaches past it", async () => {
        await inTheRoom((user, room) => {
            // Centred so many blocks along x from the block's own side.
            const onEnd = (blocks: number) =>
                ({x: BLOCK_MIN.x + blocks * VOXEL_CELL_SIZE, y: BLOCK_CENTRE.y, z: BLOCK_MAX.z});
            const onTop = (blocks: number) =>
                ({x: BLOCK_MIN.x + blocks * VOXEL_CELL_SIZE, y: BLOCK_MAX.y, z: BLOCK_CENTRE.z});

            // Its end: over the block, not beside it, nor astride its edge, however wide.
            expect(fits(room, canvasTypeIndex, onEnd(0.5), PLUS_Z, BLOCK_SIZED)).toBe(true);
            expect(fits(room, canvasTypeIndex, onEnd(1.5), PLUS_Z, BLOCK_SIZED)).toBe(false);
            expect(fits(room, canvasTypeIndex, onEnd(1), PLUS_Z, BLOCK_SIZED)).toBe(false);
            expect(fits(room, canvasTypeIndex, onEnd(1), PLUS_Z, {x: 1, y: 0.5, z: 1})).toBe(false);

            // Its top, likewise.
            expect(fits(room, canvasTypeIndex, onTop(0.5), UP, BLOCK_SIZED)).toBe(true);
            expect(fits(room, canvasTypeIndex, onTop(1.5), UP, BLOCK_SIZED)).toBe(false);
            expect(fits(room, canvasTypeIndex, onTop(1), UP, BLOCK_SIZED)).toBe(false);
        });
    });
});

describe("resizing an attached object by a corner", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("takes each size in turn from every corner, holding the opposite corner still", async () => {
        await inTheRoom((user, room) => {
            const canvas = attachment(user, room, canvasTypeIndex, "canvas", MIDDLE);

            for (const corner of CORNERS)
            {
                const fixed = fixedCornerOf(canvas.transform, canvasTypeIndex, corner);
                for (let scale = scaling.minScale.x; scale <= scaling.maxScale.x; scale += scaling.scaleStep.x)
                {
                    const label = `corner (${corner.x}, ${corner.y}) at ${scale}x`;
                    const resized = ObjectAttachmentUtil.getResizeResult(room, canvas, canvas.transform,
                        corner.x, corner.y, draggedTo(fixed, FACING, corner, scale, scale));
                    expect(resized, label).toBeDefined();
                    expect(resized!.scale, label).toEqual({x: scale, y: scale, z: 1});

                    const nowFixed = fixedCornerOf(resized!, canvasTypeIndex, corner);
                    for (const axis of ["x", "y", "z"] as const)
                        expect(nowFixed[axis], label).toBeCloseTo(fixed[axis], 6);
                }
            }
        });
    });

    it("grows up to a neighbour's edge, and refuses a size that runs into it", async () => {
        await inTheRoom((user, room) => {
            const canvas = attachment(user, room, canvasTypeIndex, "canvas", MIDDLE);
            const {right} = Geometry3DUtil.getAxisFacingBasis(FACING);
            const fixed = fixedCornerOf(canvas.transform, canvasTypeIndex, {x: 1, y: -1});

            // A neighbour whose near edge sits exactly where a 2.5-wide canvas reaches from the held corner.
            const touching = attachment(user, room, canvasTypeIndex, "touching",
                {...Vector3DUtil.add(fixed, Vector3DUtil.scale(right, 3)), y: MIDDLE.y});
            expect(ObjectUpdateUtil.addObject(user, room, touching)).toBe(true);

            const widest = ObjectAttachmentUtil.getResizeResult(room, canvas, canvas.transform, 1, -1,
                draggedTo(fixed, FACING, {x: 1, y: -1}, 2.5, 1))!;
            expect(widest?.scale.x).toBe(2.5);
            expect(Vector3DUtil.distSqr(fixedCornerOf(widest, canvasTypeIndex, {x: 1, y: -1}), fixed)).toBeCloseTo(0, 6);

            // A neighbour one block nearer leaves 2.5 no room.
            expect(ObjectUpdateUtil.removeObject(user, room, new RemoveObjectSignal(room.id, "touching"))).toBe(true);
            const blocking = attachment(user, room, canvasTypeIndex, "blocking",
                {...Vector3DUtil.add(fixed, Vector3DUtil.scale(right, 2.5)), y: MIDDLE.y});
            expect(ObjectUpdateUtil.addObject(user, room, blocking)).toBe(true);
            expect(ObjectAttachmentUtil.getResizeResult(room, canvas, canvas.transform, 1, -1,
                draggedTo(fixed, FACING, {x: 1, y: -1}, 2.5, 1))).toBeUndefined();
        });
    });
});

describe("a prop", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    // Everyday objects of each size (the wide one isn't square, so a turn changes the size it needs), and a
    // painting, which only a canvas shows, and at any size.
    useFixturePictures();
    const square = {path: FIXTURE_PICTURES.square}, wide = {path: FIXTURE_PICTURES.wide};
    const painting = {path: FIXTURE_PICTURES.painting};
    const scaleOf = (image: {path: string}, quarterTurns: number = 0) =>
        PropObjectTypeConfig.util.getImageScale(image.path, quarterTurns)!;

    function showing(user: User, room: Room, objectTypeIndex: number, objectId: string, imagePath: string, scale: Vec3,
        quarterTurns: number = 0): AddObjectSignal
    {
        const shown = attachment(user, room, objectTypeIndex, objectId, MIDDLE, FACING, scale);
        shown.metadata[ObjectMetadataKeyEnumMap.ImagePath] = new EncodableByteString(imagePath);
        shown.metadata[ObjectMetadataKeyEnumMap.QuarterTurns] = new EncodableByteString(
            QuarterTurnsUtil.encode(quarterTurns));
        return shown;
    }

    it("is added only at its image's size, turned with it, while a painting's canvas takes any", async () => {
        await inTheRoom((user, room) => {
            const canAdd = (shown: AddObjectSignal) => ObjectUpdateUtil.canAddObject(user, room, shown);
            expect(canAdd(showing(user, room, propTypeIndex, "a", wide.path, scaleOf(wide, 0)))).toBe(true);
            expect(canAdd(showing(user, room, propTypeIndex, "b", wide.path, scaleOf(wide, 1), 1))).toBe(true);
            expect(canAdd(showing(user, room, propTypeIndex, "c", wide.path, scaleOf(wide, 1)))).toBe(false);
            expect(canAdd(showing(user, room, propTypeIndex, "d", wide.path, UNIT_VEC3))).toBe(false);

            // Down to one block across.
            expect(canAdd(showing(user, room, canvasTypeIndex, "e", painting.path, {x: 0.5, y: 0.5, z: 1}))).toBe(true);
            expect(canAdd(showing(user, room, canvasTypeIndex, "f", painting.path, {x: 3.5, y: 2, z: 1}))).toBe(true);
        });
    });

    it("moves, but is never resized", async () => {
        await inTheRoom((user, room) => {
            const prop = showing(user, room, propTypeIndex, "prop", wide.path, scaleOf(wide, 0));
            expect(ObjectUpdateUtil.addObject(user, room, prop)).toBe(true);
            const canMoveTo = (transform: ObjectTransform) => ObjectUpdateUtil.canSetObjectTransform(user, room,
                new SetObjectTransformSignal(room.id, prop.objectId, transform, true));

            const moved = new ObjectTransform({...MIDDLE, x: MIDDLE.x + 1}, {...FACING}, scaleOf(wide, 0));
            expect(canMoveTo(moved)).toBe(true);
            for (const scale of [scaleOf(wide, 1), UNIT_VEC3, {x: 0.5, y: 0.5, z: 1}])
                expect(canMoveTo(ObjectAttachmentUtil.getResizedInPlace(propTypeIndex, prop.transform, scale)))
                    .toBe(false);
        });
    });

    it("changes image or turn only together with the size that needs, as one edit", async () => {
        await inTheRoom((user, room) => {
            const prop = showing(user, room, propTypeIndex, "prop", square.path, scaleOf(square));
            expect(ObjectUpdateUtil.addObject(user, room, prop)).toBe(true);
            const signal = (key: number, value: string, transform?: ObjectTransform) =>
                new SetObjectMetadataSignal(room.id, prop.objectId, key, value, transform);
            const stored = () => room.objectById[prop.objectId];

            // To the wide object: its size comes with it.
            expect(ObjectUpdateUtil.canSetObjectMetadata(user, room,
                signal(ObjectMetadataKeyEnumMap.ImagePath, wide.path))).toBe(false);
            const resized = ObjectAttachmentUtil.getResizedInPlace(propTypeIndex, stored().transform, scaleOf(wide, 0));
            expect(ObjectUpdateUtil.setObjectMetadata(user, room,
                signal(ObjectMetadataKeyEnumMap.ImagePath, wide.path, resized))).toBe(true);
            expect(stored().transform.scale).toEqual(ObjectScaleUtil.sanitize(propTypeIndex, scaleOf(wide, 0)));

            // A quarter-turn swaps its size, since it isn't square.
            const turn = QuarterTurnsUtil.encode(1);
            expect(ObjectUpdateUtil.canSetObjectMetadata(user, room,
                signal(ObjectMetadataKeyEnumMap.QuarterTurns, turn))).toBe(false);
            const turned = ObjectAttachmentUtil.getResizedInPlace(propTypeIndex, stored().transform, scaleOf(wide, 1));
            expect(ObjectUpdateUtil.setObjectMetadata(user, room,
                signal(ObjectMetadataKeyEnumMap.QuarterTurns, turn, turned))).toBe(true);
            expect(stored().transform.scale).toEqual(ObjectScaleUtil.sanitize(propTypeIndex, scaleOf(wide, 1)));
        });
    });
});
