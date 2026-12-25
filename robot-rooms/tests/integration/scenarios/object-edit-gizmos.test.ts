/**
 * Moving and resizing the selected attached object by its selection outline (see ObjectAttachmentEditGizmos), driven
 * as the player drives it. Browser-bound client modules are stubbed; the room, the placement rules and the gizmo run
 * for real.
 */
import { describe, it, expect, beforeEach, afterEach, vi, Mock } from "vitest";

vi.mock("../../../src/client/graphics/graphicsManager", async () => {
    const THREE = await import("three");
    const camera = new THREE.PerspectiveCamera(60, 800 / 600, 0.1, 1000);
    const scene = new THREE.Scene();
    const canvas = {style: {cursor: ""}, clientHeight: 600,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600})};
    // Voxel edits invalidate the light map (see LightBlockMap); a stub suffices.
    const lightBlockMap = { requestRecomputation() {}, resetForRoom(_voxels?: unknown) {},
        getNearbyLightAt(_worldPos: unknown, out: any) { return out.setRGB(0, 0, 0); } };
    return { default: { getCamera: () => camera, getScene: () => scene, getGameCanvas: () => canvas,
        getGameRenderer: () => ({getSize: (out: any) => out.set(800, 600)}),
        getLightBlockMap: () => lightBlockMap,
        setViewReferenceOffset: () => {}, setPointLightSurroundings: () => {},
        setRoomLightingPrefs: () => {} } };
});

vi.mock("../../../src/client/app", () => ({
    default: {
        getCurrentRoom: vi.fn(),
        getVoxelQuads: vi.fn(),
        getUser: vi.fn(),
        getEnv: vi.fn(),
    },
}));

vi.mock("../../../src/client/graphics/types/gizmo/generic/worldSpaceOutlineRect", () => ({
    default: class WorldSpaceOutlineRectStub
    {
        // The color the selection's outline was last given.
        static lastColor: string | null = null;
        static async create() { return new WorldSpaceOutlineRectStub(); }
        // As the real one: its line runs this far outside the area it outlines.
        static getEdgeOffset(size: number) { return 0.5 * size + 0.08; }
        addToParent() {}
        setTransform() {}
        setTransformRaw() {}
        setVisible() {}
        setColor(color: string) { WorldSpaceOutlineRectStub.lastColor = color; }
        isVisible() { return true; }
        dispose() {}
    },
}));

// What the gizmo sends the server; watched to see what each gesture comes to.
vi.mock("../../../src/client/networking/client/socketsClient", () => ({
    default: {
        emitSetObjectTransformSignal: vi.fn(),
        emitSetObjectMetadataSignal: vi.fn(),
    },
}));

import * as THREE from "three";
import App from "../../../src/client/app";
import "../../../src/client/graphics/types/gizmo/objectAttachmentEditGizmos";
import GizmoDragUtil from "../../../src/client/graphics/util/gizmoDragUtil";
import ObjectSelection from "../../../src/client/graphics/types/gizmo/objectSelection";
import GameObject from "../../../src/client/object/types/gameObject/gameObject";
import ClientObjectManager from "../../../src/client/object/clientObjectManager";
import SocketsClient from "../../../src/client/networking/client/socketsClient";
import ObjectEditUtil from "../../../src/client/ui/util/objectEditUtil";
import { gameModeObservable, objectSelectionObservable, selectionEditBlockedObservable, voxelQuadSelectionObservable } from "../../../src/client/system/clientObservables";
import { COLLISION_LAYER_HEIGHT, GENERATED_WALL_THICKNESS, MAX_ROOM_Z, UNIT_VEC3,
    VOXEL_CELL_SIZE } from "../../../src/shared/system/sharedConstants";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import VoxelUpdateUtil from "../../../src/shared/voxel/util/voxelUpdateUtil";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import ObjectScaleUtil from "../../../src/shared/object/util/objectScaleUtil";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import QuarterTurnsUtil from "../../../src/shared/object/util/quarterTurnsUtil";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { ObjectMetadata } from "../../../src/shared/object/types/objectMetadata";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import PropObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/propObjectTypeConfig";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import Room from "../../../src/shared/room/types/room";
import Vec3 from "../../../src/shared/math/types/vec3";
import { createEditingUser } from "../helpers/mockUser";
import { FIXTURE_PICTURES, useFixturePictures } from "../helpers/pictureFixture";
import { createRoom, quadIndexOf } from "../helpers/selectionHarness";
import { stubFocus } from "../helpers/focusStub";
import { cursorAt, drag, dragThrough, placeCamera, press, release, screenPointOf } from "../helpers/gizmoHarness";

// The acting user (editing utilities require one).
const actingUser = createEditingUser();

const ROOM_ID = "object-gizmo-room";
const OBJECT_ID = "an-object";
const canvasTypeIndex = ObjectTypeConfigMap.getIndexByType("Canvas");
const propTypeIndex = ObjectTypeConfigMap.getIndexByType("Prop");

// A free-standing wall running east-west, five units long, one thick and two high, whose south face (at
// z = WALL_Z) the canvas hangs on.
const WALL_X_MIN = 8, WALL_X_MAX = 13, WALL_THICKNESS = 1;
const WALL_Z = 11;
const WALL_TOP_Y = 2;
const SOUTH = {x: 0, y: 0, z: 1};
const UP = {x: 0, y: 1, z: 0};

// Blocks stood on the room's floor south of the wall, one layer high, in groups clear of one another: their
// tops are faces a unit across at most, lying in one plane, with their north edges along z = BLOCKS_Z. An
// object lying on one is as wide as its scale's x along the room's x, and as tall as its scale's y along z.
const BLOCKS_Z = 14;
const BLOCK_TOP_Y = COLLISION_LAYER_HEIGHT;

// How far outside the outlined area the outline's line runs (see WorldSpaceOutlineRect).
const OUTLINE_OUTSET = 0.08;

let room: Room;

// Attaches an object to a face, centred at a point of it, and selects it.
function attach(objectTypeIndex: number, pos: Vec3, dir: Vec3, scale: Vec3, metadata: ObjectMetadata = {}): void
{
    const signal = new AddObjectSignal(room.id, actingUser.id, actingUser.userName, objectTypeIndex, OBJECT_ID,
        new ObjectTransform({...pos}, {...dir}, {...scale}), metadata);
    expect(ObjectUpdateUtil.addObject(actingUser, room, signal)).toBe(true);

    // The game object the client would have made of it, as far as the gizmo and the tools look at one.
    const position = new THREE.Vector3(pos.x, pos.y, pos.z);
    const gameObject = {
        params: room.objectById[OBJECT_ID],
        position,
        quaternion: new THREE.Quaternion(),
        obj: {scale: new THREE.Vector3(1, 1, 1)},
        components: {},
        setObjectTransform: (to: Vec3) => { position.set(to.x, to.y, to.z); },
        onSetMetadata: () => {},
    } as unknown as GameObject;
    vi.spyOn(ClientObjectManager, "getObjectById").mockImplementation(
        (objectId: string) => (objectId == OBJECT_ID) ? gameObject : undefined);
    objectSelectionObservable.set(new ObjectSelection(gameObject));
}

// Hangs a canvas of the given size on the wall's south face, centred there, and selects it.
function hangCanvas(x: number, y: number, width: number = 1, height: number = 1): void
{
    attach(canvasTypeIndex, {x, y, z: WALL_Z}, SOUTH, {x: width, y: height, z: 1});
}

// Attaches a prop showing an image, at that image's own size, and selects it.
function attachProp(imagePath: string, pos: Vec3, dir: Vec3): void
{
    attach(propTypeIndex, pos, dir, PropObjectTypeConfig.util.getImageScale(imagePath, 0)!,
        {[ObjectMetadataKeyEnumMap.ImagePath]: new EncodableByteString(imagePath)});
}

// Fills a box of the room with blocks: given in world units, with its sides on block boundaries.
function fillWithBlocks(min: Vec3, max: Vec3): void
{
    const {getVoxelRowFromWorldZ: rowAt, getVoxelColFromWorldX: colAt,
        getVoxelCollisionLayerFromWorldY: layerAt} = VoxelQueryUtil;
    for (let row = rowAt(min.z); row < rowAt(max.z); ++row)
    {
        for (let col = colAt(min.x); col < colAt(max.x); ++col)
        {
            for (let layer = layerAt(min.y); layer < layerAt(max.y); ++layer)
            {
                VoxelUpdateUtil.addVoxelBlock(undefined, room.voxelGrid.voxels,
                    quadIndexOf(row, col, "y", "+", layer), [1, 1, 1, 1, 1, 1]);
            }
        }
    }
}

// Stands blocks on the room's floor by themselves, south of the wall and one layer high: from x eastward and
// from BLOCKS_Z southward, as far as given.
function standBlocks(x: number, width: number = 1, depth: number = 1): void
{
    fillWithBlocks({x, y: 0, z: BLOCKS_Z}, {x: x + width, y: BLOCK_TOP_Y, z: BLOCKS_Z + depth});
}

function objectTransform(): {pos: number[], dir: number[], scale: number[]}
{
    const {pos, dir, scale} = room.objectById[OBJECT_ID].transform;
    const rounded = (v: Vec3) => [v.x, v.y, v.z].map(n => Math.round(n * 1000) / 1000);
    return {pos: rounded(pos), dir: rounded(dir), scale: rounded(scale)};
}

function quarterTurns(): number
{
    return QuarterTurnsUtil.getQuarterTurns(room.objectById[OBJECT_ID]);
}

// A point of the wall's south face.
const onWall = (x: number, y: number) => screenPointOf({x, y, z: WALL_Z});

// A point of the plane the blocks' tops lie in.
const onTops = (x: number, z: number) => screenPointOf({x, y: BLOCK_TOP_Y, z});

// From the south and above, so that the blocks' tops show before the wall.
function lookDownOnTheBlocks(): void
{
    placeCamera({x: 11.5, y: 3.5, z: 19}, {x: 11.5, y: BLOCK_TOP_Y, z: BLOCKS_Z + 0.5});
}

// Whether the drag under way is asking for what the object can't do, which shows red.
const blocked = () => selectionEditBlockedObservable.peek();

// The signals sent since the last time this was asked, as [kind, ...what they say].
function sentSignals(): unknown[][]
{
    const sent: unknown[][] = [];
    const rounded = (v: Vec3) => [v.x, v.y, v.z].map(n => Math.round(n * 1000) / 1000);
    for (const [signal] of (SocketsClient.emitSetObjectTransformSignal as Mock).mock.calls)
        sent.push(["transform", signal.objectId, rounded(signal.transform.pos), rounded(signal.transform.scale)]);
    for (const [signal] of (SocketsClient.emitSetObjectMetadataSignal as Mock).mock.calls)
    {
        // (A value that changes the object's size comes with the transform it needs.)
        sent.push(["metadata", signal.objectId, signal.metadataKey, ...(signal.transform
            ? [rounded(signal.transform.pos), rounded(signal.transform.scale)] : [])]);
    }
    (SocketsClient.emitSetObjectTransformSignal as Mock).mockClear();
    (SocketsClient.emitSetObjectMetadataSignal as Mock).mockClear();
    return sent;
}

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    // (A tool's edit asks whether it is being typed; see ObjectEditUtil.)
    stubFocus();

    gameModeObservable.set("edit");
    voxelQuadSelectionObservable.set(null);
    objectSelectionObservable.set(null);

    (App.getUser as Mock).mockReturnValue(actingUser);
    room = createRoom(ROOM_ID);
    (App.getCurrentRoom as Mock).mockReturnValue(room);
    (App.getVoxelQuads as Mock).mockReturnValue(room.voxelQuads);
    fillWithBlocks({x: WALL_X_MIN, y: 0, z: WALL_Z - WALL_THICKNESS}, {x: WALL_X_MAX, y: WALL_TOP_Y, z: WALL_Z});
    // South of the wall and level with its middle, under the slab between the room's two storeys.
    placeCamera({x: 10.5, y: 1.2, z: WALL_Z + 6}, {x: 10.5, y: 1, z: WALL_Z});
    sentSignals();
});

afterEach(() => {
    GizmoDragUtil.cancel();
    objectSelectionObservable.set(null);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe("dragging the selected object by the inside of its outline", () => {
    it("is offered inside the outline, and nowhere else", () => {
        hangCanvas(10.5, 1);
        expect(cursorAt(onWall(10.5, 1))).toBe("move");
        expect(cursorAt(onWall(10.9, 0.6))).toBe("move");
        expect(cursorAt(onWall(11.4, 1))).toBe("");
        expect(press(onWall(11.4, 1))).toBe(false);
    });

    it("carries the object along its wall, keeping under the pointer the spot it was taken hold of", () => {
        hangCanvas(10.5, 1);
        expect(press(onWall(10.7, 1.2))).toBe(true);
        dragThrough(onWall(11, 1.2), onWall(11.7, 1.2));

        // A whole unit to the east: shown at once, and not yet sent.
        expect(objectTransform()).toEqual({pos: [11.5, 1, WALL_Z], dir: [0, 0, 1], scale: [1, 1, 1]});
        expect(sentSignals()).toEqual([]);

        release();
        expect(sentSignals()).toEqual([["transform", OBJECT_ID, [11.5, 1, WALL_Z], [1, 1, 1]]]);
    });

    it("lays the object on another face the pointer goes to", () => {
        hangCanvas(10.5, 1);
        // Onto the floor before the wall.
        expect(drag(onWall(10.5, 1), onWall(10.5, 0.7), screenPointOf({x: 10.5, y: 0, z: WALL_Z + 2.5}))).toBe(true);

        const laid = objectTransform();
        expect(laid.dir).toEqual([0, 1, 0]);
        expect(laid.pos[1]).toBe(0);
        expect(sentSignals().length).toBe(1);
    });

    it("puts the object back when the drag is abandoned", () => {
        hangCanvas(10.5, 1);
        expect(press(onWall(10.5, 1))).toBe(true);
        dragThrough(onWall(11, 1), onWall(11.5, 1));
        expect(objectTransform().pos).toEqual([11.5, 1, WALL_Z]);

        GizmoDragUtil.cancel(); // a second finger, or the canvas losing focus
        expect(objectTransform()).toEqual({pos: [10.5, 1, WALL_Z], dir: [0, 0, 1], scale: [1, 1, 1]});
        expect(sentSignals()).toEqual([]);
    });

    it("is dropped, and the object put back, when the selection goes elsewhere", () => {
        hangCanvas(10.5, 1);
        expect(press(onWall(10.5, 1))).toBe(true);
        dragThrough(onWall(11, 1), onWall(11.5, 1));

        objectSelectionObservable.set(null);
        expect(GizmoDragUtil.isActive()).toBe(false);
        expect(objectTransform().pos).toEqual([10.5, 1, WALL_Z]);
        expect(sentSignals()).toEqual([]);
    });
});

describe("dragging a corner of the selected object's outline", () => {
    // The outline's corner towards the given side of the canvas, which is where its handle sits.
    const corner = (x: number, y: number, width: number, height: number, towardEast: number, towardUp: number) =>
        onWall(x + towardEast * (0.5 * width + OUTLINE_OUTSET), y + towardUp * (0.5 * height + OUTLINE_OUTSET));

    it("resizes the object about the corner across from it, in steps of its size", () => {
        hangCanvas(10.5, 1);
        const grip = corner(10.5, 1, 1, 1, 1, 1); // the corner up and to the east
        expect(press(grip)).toBe(true);
        dragThrough(corner(10.5, 1, 1.4, 1.2, 1, 1), corner(10.5, 1, 2, 2, 1, 1));

        // Half a unit wider and taller, with the corner down and to the west where it was.
        const resized = objectTransform();
        expect(resized.scale).toEqual([1.5, 1.5, 1]);
        expect(resized.pos).toEqual([10.75, 1.25, WALL_Z]);
        expect(sentSignals()).toEqual([]);

        release();
        expect(sentSignals()).toEqual([["transform", OBJECT_ID, [10.75, 1.25, WALL_Z], [1.5, 1.5, 1]]]);
    });
});

describe("a door dragged from its wall onto another", () => {
    const doorTypeIndex = ObjectTypeConfigMap.getIndexByType("Door");
    const doorSize = ObjectScaleUtil.getObjectSize(doorTypeIndex, UNIT_VEC3);
    const DOOR_Y = 0.5 * doorSize.y;
    // The face the room's boundary wall turns to it on the north side, which the door hangs on, and the west
    // face of a wall built in the room: a block thick and as tall as the door, running south from the boundary.
    const BOUNDARY_Z = MAX_ROOM_Z - GENERATED_WALL_THICKNESS * VOXEL_CELL_SIZE;
    const BUILT_WALL_X = 5;

    it("goes onto a wall built one block thick, as one edit", () => {
        fillWithBlocks({x: BUILT_WALL_X, y: 0, z: BOUNDARY_Z - 7},
            {x: BUILT_WALL_X + VOXEL_CELL_SIZE, y: doorSize.y, z: BOUNDARY_Z});
        attach(doorTypeIndex, {x: 3, y: DOOR_Y, z: BOUNDARY_Z}, {x: 0, y: 0, z: -1}, UNIT_VEC3);
        // From the south-west, so that both walls show.
        placeCamera({x: 1.5, y: DOOR_Y, z: BOUNDARY_Z - 7.5}, {x: 4.5, y: DOOR_Y, z: BOUNDARY_Z - 2});
        const onBoundary = (x: number) => screenPointOf({x, y: DOOR_Y, z: BOUNDARY_Z});
        const onBuiltWall = (z: number) => screenPointOf({x: BUILT_WALL_X, y: DOOR_Y, z});

        expect(press(onBoundary(3))).toBe(true);
        dragThrough(onBoundary(3.5), onBuiltWall(BOUNDARY_Z - 3), onBuiltWall(BOUNDARY_Z - 4));
        expect(objectTransform()).toEqual(
            {pos: [BUILT_WALL_X, DOOR_Y, BOUNDARY_Z - 4], dir: [-1, 0, 0], scale: [1, 1, 1]});
        expect(blocked()).toBe(false);

        release();
        expect(sentSignals()).toEqual([["transform", OBJECT_ID, [BUILT_WALL_X, DOOR_Y, BOUNDARY_Z - 4], [1, 1, 1]]]);
    });
});

describe("a prop dragged to a spot that takes it only turned", () => {
    useFixturePictures();
    // An everyday object a unit wide and half a unit tall, and one the other way about.
    const wide = FIXTURE_PICTURES.wide;

    // Three tops in one plane, each clear of the next: one a unit square, one half as wide (the west half of
    // such a square), and one half as deep (the north half of one).
    const ON_WHOLE = {x: 9.5, y: BLOCK_TOP_Y, z: BLOCKS_Z + 0.75};
    const NARROW = {x: 11.25, y: BLOCK_TOP_Y, z: BLOCKS_Z + 0.5};

    beforeEach(() => {
        standBlocks(9);
        standBlocks(11, 0.5, 1);
        standBlocks(13, 1, 0.5);
        lookDownOnTheBlocks();
    });

    it("turns a quarter onto a top too narrow for it as it lies, as one edit", () => {
        attachProp(wide, ON_WHOLE, UP);
        expect(press(screenPointOf(ON_WHOLE))).toBe(true);
        dragThrough(onTops(9.6, BLOCKS_Z + 0.7), screenPointOf(NARROW));

        expect(objectTransform()).toEqual({pos: [NARROW.x, NARROW.y, NARROW.z], dir: [0, 1, 0], scale: [0.5, 1, 1]});
        expect(quarterTurns()).toBe(1);
        expect(blocked()).toBe(false);
        expect(sentSignals()).toEqual([]);

        release();
        expect(sentSignals()).toEqual([["metadata", OBJECT_ID, ObjectMetadataKeyEnumMap.QuarterTurns,
            [NARROW.x, NARROW.y, NARROW.z], [0.5, 1, 1]]]);
    });
});

describe("the rotate tool of the selected object", () => {
    useFixturePictures();
    const selection = () => objectSelectionObservable.peek()!;

    it("turns the object where it stands, where it fits there turned", () => {
        hangCanvas(10.5, 0.75, 1, 0.5);
        expect(ObjectEditUtil.canQuarterTurn(selection())).toBe(true);
        ObjectEditUtil.tryQuarterTurn(selection());

        // As wide as it was tall, its bottom edge where it was.
        expect(objectTransform()).toEqual({pos: [10.5, 1, WALL_Z], dir: [0, 0, 1], scale: [0.5, 1, 1]});
        expect(quarterTurns()).toBe(1);
        expect(sentSignals()).toEqual([["metadata", OBJECT_ID, ObjectMetadataKeyEnumMap.QuarterTurns,
            [10.5, 1, WALL_Z], [0.5, 1, 1]]]);
    });
});
