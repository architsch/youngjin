/**
 * The selection stepped by a movement key (see SelectionStepUtil). Browser-bound client modules are stubbed; the room,
 * the selections and the camera's own projection run for real.
 */
import { describe, it, expect, beforeEach, vi, Mock } from "vitest";

vi.mock("../../../src/client/graphics/graphicsManager", async () => {
    const THREE = await import("three");
    const camera = new THREE.PerspectiveCamera();
    const scene = new THREE.Scene();
    // Voxel edits invalidate the light map (see LightBlockMap); a stub suffices.
    const lightBlockMap = { requestRecomputation() {}, resetForRoom(_voxels?: unknown) {},
        getNearbyLightAt(_worldPos: unknown, out: any) { return out.setRGB(0, 0, 0); } };
    return { default: { getCamera: () => camera, getScene: () => scene,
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
        static async create() { return new WorldSpaceOutlineRectStub(); }
        addToParent() {}
        setTransform() {}
        setTransformRaw() {}
        setVisible() {}
        dispose() {}
    },
}));

// Asked only for the objects the client holds, which each test says for itself.
vi.mock("../../../src/client/object/clientObjectManager", () => ({
    default: { getObjectById: vi.fn() },
}));

import * as THREE from "three";
import App from "../../../src/client/app";
import GraphicsManager from "../../../src/client/graphics/graphicsManager";
import GameObject from "../../../src/client/object/types/gameObject/gameObject";
import ObjectSelection from "../../../src/client/graphics/types/gizmo/objectSelection";
import VoxelQuadSelection from "../../../src/client/graphics/types/gizmo/voxelQuadSelection";
import ClientObjectManager from "../../../src/client/object/clientObjectManager";
import SelectionStepUtil from "../../../src/client/graphics/util/selectionStepUtil";
import ScreenDirection from "../../../src/client/graphics/types/screenDirection";
import { cameraModeObservable, clientFeatureFlagsObservable, gameModeObservable, manualSelectionObservable,
    objectSelectionObservable, orbitCameraAngleHoldRequestObservable, orbitCameraTargetOverrideObservable,
    voxelQuadSelectionObservable,
    voxelQuadSelectionRestrictionObservable } from "../../../src/client/system/clientObservables";
import { FeatureFlag } from "../../../src/shared/system/types/featureFlag";
import { COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, GENERATED_WALL_THICKNESS } from "../../../src/shared/system/sharedConstants";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
// The client's configs of the types these tests select, which register themselves on load (see
// ObjectTypeClientConfigMap): a selection reads off them whether its type is selected by its own control.
import "../../../src/client/object/types/objectTypeClientConfig/canvasObjectTypeClientConfig";
import "../../../src/client/object/types/objectTypeClientConfig/playerObjectTypeClientConfig";
import "../../../src/client/object/types/objectTypeClientConfig/volumeObjectTypeClientConfig";
import Vec3 from "../../../src/shared/math/types/vec3";
import Room from "../../../src/shared/room/types/room";
import { createEditingUser } from "../helpers/mockUser";
import { buildPillar, createRoom, floorQuadIndexOf, forceSelect,
    quadIndexOf, voxelAt } from "../helpers/selectionHarness";

// The acting user (editing utilities require one).
const actingUser = createEditingUser();

const ROOM_ID = "selection-step-room";
const DIRECTIONS: ScreenDirection[] = ["up", "down", "left", "right"];
const OPPOSITE: {[direction in ScreenDirection]: ScreenDirection} =
    {up: "down", down: "up", left: "right", right: "left"};

let room: Room;

/** Stands the camera at one point looking at another, upright as the game's own always is. */
function viewFrom(eye: Vec3, target: Vec3)
{
    const camera = GraphicsManager.getCamera();
    camera.position.set(eye.x, eye.y, eye.z);
    camera.up.set(0, 1, 0);
    camera.lookAt(target.x, target.y, target.z);
    camera.updateMatrixWorld(true);
}

/** Stands the camera so far off a point along each axis, looking at it. */
function viewFromOffset(target: Vec3, offset: Vec3)
{
    viewFrom({x: target.x + offset.x, y: target.y + offset.y, z: target.z + offset.z}, target);
}

/** The middle of a face, drawn or not. */
function middleOf(quadIndex: number): Vec3
{
    const dims = VoxelQueryUtil.getVoxelQuadTransformDimensions(room.voxelGrid.voxels, quadIndex, true);
    return {
        x: VoxelQueryUtil.getWorldXAtVoxelColCenter(VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex)) + dims.offsetX,
        y: dims.offsetY,
        z: VoxelQueryUtil.getWorldZAtVoxelRowCenter(VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex)) + dims.offsetZ,
    };
}

function selectedQuadIndex(): number | undefined
{
    return voxelQuadSelectionObservable.peek()?.quadIndex;
}

/** Selects a face and steps from it, returning the face the selection is left on. */
function stepFrom(quadIndex: number, direction: ScreenDirection): number | undefined
{
    forceSelect(room, quadIndex);
    SelectionStepUtil.tryStep(direction);
    return selectedQuadIndex();
}

/** Asserts that a step from a face has nowhere to go, and so leaves the selection on it. */
function expectNoStep(quadIndex: number, direction: ScreenDirection)
{
    forceSelect(room, quadIndex);
    expect(SelectionStepUtil.tryStep(direction)).toBe(false);
    expect(selectedQuadIndex()).toBe(quadIndex);
}

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});

    for (const flag of [FeatureFlag.DisableAllSelectionChange, FeatureFlag.DisableVoxelQuadSelectionChange,
        FeatureFlag.DisableObjectSelectionChange])
    {
        clientFeatureFlagsObservable.tryRemove(flag);
    }
    voxelQuadSelectionRestrictionObservable.set(null);
    // Selections exist only in edit mode (see GameModeUtil).
    gameModeObservable.set("edit");
    voxelQuadSelectionObservable.set(null);
    objectSelectionObservable.set(null);
    // A selection made in edit mode turns the camera into an orbit that follows it (see WorldSpaceSelectionUtil).
    orbitCameraTargetOverrideObservable.set(null);
    cameraModeObservable.set({type: "firstPerson"});
    orbitCameraAngleHoldRequestObservable.set(false);

    // A hub, so anyone may build; an acting user is still required.
    (App.getUser as Mock).mockReturnValue(actingUser);
    room = createRoom(ROOM_ID);
    (App.getCurrentRoom as Mock).mockReturnValue(room);
    (App.getVoxelQuads as Mock).mockReturnValue(room.voxelQuads);
});

// ─── Faces ──────────────────────────────────────────────────────────────────

// The room's own walls along its low-x and low-z sides are several voxels thick: their inner faces, which
// look toward +x and +z, are those of their innermost voxels, and the open floor begins a voxel further in.
const WALL_COL = GENERATED_WALL_THICKNESS - 1;
const FIRST_OPEN_COL = WALL_COL + 1;
const wallFace = (row: number, layer: number) => quadIndexOf(row, WALL_COL, "x", "+", layer);

describe("a selected face stepped straight on along its surface", () => {
    it("goes along a wall sideways and up and down it, as a camera facing the wall sees them", () => {
        const start = wallFace(10, 2);
        viewFromOffset(middleOf(start), {x: 6, y: 0, z: 0});

        // Looking toward -x, the view's right runs toward -z, which is the row before.
        expect(stepFrom(start, "right")).toBe(wallFace(9, 2));
        expect(stepFrom(start, "left")).toBe(wallFace(11, 2));
        expect(stepFrom(start, "up")).toBe(wallFace(10, 3));
        expect(stepFrom(start, "down")).toBe(wallFace(10, 1));
    });

    it("goes over the room's floor away from the camera, toward it and to either side", () => {
        const start = floorQuadIndexOf(15, 15);

        // From the high-z side, looking toward -z.
        viewFromOffset(middleOf(start), {x: 0, y: 4, z: 6});
        expect(stepFrom(start, "up")).toBe(floorQuadIndexOf(14, 15));
        expect(stepFrom(start, "down")).toBe(floorQuadIndexOf(16, 15));
        expect(stepFrom(start, "right")).toBe(floorQuadIndexOf(15, 16));
        expect(stepFrom(start, "left")).toBe(floorQuadIndexOf(15, 14));

        // From the low-x side, looking toward +x: the same keys now lead a quarter-turn round.
        viewFromOffset(middleOf(start), {x: -6, y: 4, z: 0});
        expect(stepFrom(start, "up")).toBe(floorQuadIndexOf(15, 16));
        expect(stepFrom(start, "down")).toBe(floorQuadIndexOf(15, 14));
        expect(stepFrom(start, "right")).toBe(floorQuadIndexOf(16, 15));
        expect(stepFrom(start, "left")).toBe(floorQuadIndexOf(14, 15));
    });
});

describe("a selected face stepped round a corner onto a face turned toward the camera", () => {
    it("climbs from the floor onto the wall standing in its way, and comes back down onto the floor", () => {
        const tile = floorQuadIndexOf(10, FIRST_OPEN_COL);
        const wallFoot = wallFace(10, COLLISION_LAYER_MIN);
        // From inside the room, looking down toward the wall: away from the camera is toward it.
        viewFromOffset(middleOf(tile), {x: 4.5, y: 4, z: 0});

        expect(stepFrom(tile, "up")).toBe(wallFoot);
        expect(stepFrom(wallFoot, "up")).toBe(wallFace(10, COLLISION_LAYER_MIN + 1));
        expect(stepFrom(wallFoot, "down")).toBe(tile);
        expect(stepFrom(tile, "down")).toBe(floorQuadIndexOf(10, FIRST_OPEN_COL + 1));
    });

    it("climbs a flight of steps tread by riser, and comes down it the same way", () => {
        // Three steps rising toward +x, a layer each.
        for (const step of [0, 1, 2])
            buildPillar(room, 10, 5 + step, COLLISION_LAYER_MIN, COLLISION_LAYER_MIN + step);
        const tread = (step: number) => quadIndexOf(10, 5 + step, "y", "+", COLLISION_LAYER_MIN + step);
        const riser = (step: number) => quadIndexOf(10, 5 + step, "x", "-", COLLISION_LAYER_MIN + step);
        const flight = [tread(0), riser(1), tread(1), riser(2), tread(2)];

        // From the foot of the flight and above it, looking up it at its middle tread.
        viewFromOffset(middleOf(tread(1)), {x: -6.5, y: 4, z: 0});
        forceSelect(room, flight[0]);
        for (let i = 1; i < flight.length; ++i)
        {
            expect(SelectionStepUtil.tryStep("up"), `up to ${i}`).toBe(true);
            expect(selectedQuadIndex(), `up to ${i}`).toBe(flight[i]);
        }
        for (let i = flight.length - 2; i >= 0; --i)
        {
            expect(SelectionStepUtil.tryStep("down"), `down to ${i}`).toBe(true);
            expect(selectedQuadIndex(), `down to ${i}`).toBe(flight[i]);
        }
    });
});

describe("a selected face never stepped onto a face turned away from the camera", () => {
    it("stays where it is at the end and at the top of a wall seen squarely, which show edge-on", () => {
        for (const row of [9, 10, 11])
            buildPillar(room, row, 5, COLLISION_LAYER_MIN, 3);
        const face = (row: number, layer: number) => quadIndexOf(row, 5, "x", "+", layer);
        viewFromOffset(middleOf(face(10, 2)), {x: 6, y: 0, z: 0});

        expectNoStep(face(9, 2), "right");
        expectNoStep(face(11, 2), "left");
        expectNoStep(face(10, 3), "up");
    });
});

// ─── Objects ────────────────────────────────────────────────────────────────

const canvasTypeIndex = ObjectTypeConfigMap.getIndexByType("Canvas");

// A selection's outline is made on first use, and it takes over from the other kind only once made.
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

describe("a selected object stepped to the nearest object lying that way", () => {
    let held: GameObject[];

    beforeEach(() => {
        held = [];
        (ClientObjectManager.getObjectById as Mock).mockImplementation(
            (objectId: string) => held.find(gameObject => gameObject.params.objectId == objectId));
    });

    /** The object as the client holds it: only what selecting one reads of it. */
    function hold(object: AddObjectSignal, selectable: boolean = true): GameObject
    {
        const pos = object.transform.pos;
        const gameObject = {
            params: object,
            position: new THREE.Vector3(pos.x, pos.y, pos.z),
            quaternion: new THREE.Quaternion(),
            canBeSelected: () => selectable,
        } as unknown as GameObject;
        held.push(gameObject);
        return gameObject;
    }

    /** A canvas (a world unit across and as tall unless given a size), added the way a user's own is. */
    function addCanvas(objectId: string, pos: Vec3, dir: Vec3, scale: Vec3 = {x: 1, y: 1, z: 1},
        selectable: boolean = true): GameObject
    {
        const canvas = new AddObjectSignal(room.id, actingUser.id, actingUser.userName, canvasTypeIndex, objectId,
            new ObjectTransform(pos, dir, scale), {});
        expect(ObjectUpdateUtil.addObject(actingUser, room, canvas), `canvas ${objectId} has a place`).toBe(true);
        return hold(canvas, selectable);
    }

    /** On the inner face of the room's own wall along its low-x side, which looks toward +x. */
    function hangOnWall(objectId: string, z: number, y: number = 1.5, scale?: Vec3, selectable?: boolean): GameObject
    {
        return addCanvas(objectId, {x: 1, y, z}, {x: 1, y: 0, z: 0}, scale, selectable);
    }

    /** Stands the camera inside the room, facing its low-x wall squarely at a point along it. */
    function faceWallAt(z: number, y: number = 1.5)
    {
        viewFrom({x: 8, y, z}, {x: 1, y, z});
    }

    async function select(gameObject: GameObject)
    {
        expect(ObjectSelection.trySelect(gameObject)).toBe(true);
        await settle();
    }

    function selectedObjectId(): string | undefined
    {
        return objectSelectionObservable.peek()?.gameObject.params.objectId;
    }

    /** Asserts that a step has nowhere to go, and so leaves the selection on the object it was on. */
    function expectNoStep(direction: ScreenDirection)
    {
        const before = selectedObjectId();
        expect(SelectionStepUtil.tryStep(direction)).toBe(false);
        expect(selectedObjectId()).toBe(before);
    }

    it("goes along a wall to the object beside it, and up and down the wall", async () => {
        // Looking toward -x, the view's right runs toward -z.
        const middle = hangOnWall("middle", 10.5);
        hangOnWall("right", 8.5);
        hangOnWall("left", 12.5);
        hangOnWall("above", 10.5, 3);
        faceWallAt(10.5);
        await select(middle);

        for (const direction of ["right", "left", "up"] as ScreenDirection[])
        {
            expect(SelectionStepUtil.tryStep(direction)).toBe(true);
            expect(selectedObjectId()).toBe((direction == "up") ? "above" : direction);

            // And back the way it came.
            expect(SelectionStepUtil.tryStep(OPPOSITE[direction])).toBe(true);
            expect(selectedObjectId()).toBe("middle");
        }
        expectNoStep("down");
    });

    it("passes over an object the user may not select for the next one that way", async () => {
        const start = hangOnWall("start", 10.5);
        hangOnWall("refusing", 8.5, 1.5, undefined, false);
        hangOnWall("next", 7);
        faceWallAt(10.5);
        await select(start);

        expect(SelectionStepUtil.tryStep("right")).toBe(true);
        expect(selectedObjectId()).toBe("next");
    });

    it("never leaves an object for a face, or a face for an object", async () => {
        // A canvas alone on the wall, and the faces right beside it.
        const alone = hangOnWall("alone", 10.5);
        faceWallAt(10.5);
        await select(alone);
        for (const direction of DIRECTIONS)
            expectNoStep(direction);
        expect(VoxelQuadSelection.isSelected()).toBe(false);

        // The first row clear of the canvas, whose edge lies at z = 11, and the one after it.
        const besideRow = VoxelQueryUtil.getVoxelRowFromWorldZ(11);
        const face = wallFace(besideRow + 1, 2);
        expect(VoxelQuadSelection.trySelect(voxelAt(room, besideRow + 1, WALL_COL), face)).toBe(true);
        await settle();
        expect(SelectionStepUtil.tryStep("right")).toBe(true);
        expect(selectedQuadIndex()).toBe(wallFace(besideRow, 2));
        expect(ObjectSelection.isSelected()).toBe(false);
    });
});

describe("a step of a face, as a selection the user made by hand", () => {
    it("is announced with the face it left and the face it took, and not at all where it went nowhere", () => {
        const announced: (number | undefined)[][] = [];
        manualSelectionObservable.addListener("selection-step.test", ({before, after}) => {
            announced.push([(before as VoxelQuadSelection | null)?.quadIndex, (after as VoxelQuadSelection).quadIndex]);
        });
        try
        {
            const start = wallFace(10, 2);
            viewFromOffset(middleOf(start), {x: 6, y: 0, z: 0});
            forceSelect(room, start);
            expect(announced).toEqual([]);

            // Looking toward -x, the view's right runs toward -z, which is the row before.
            expect(SelectionStepUtil.tryStep("right")).toBe(true);
            expect(SelectionStepUtil.tryStep("up")).toBe(true);
            expect(announced).toEqual([[start, wallFace(9, 2)], [wallFace(9, 2), wallFace(9, 3)]]);

            // Up from the wall's top layer there is only the ceiling, seen from above it: turned away.
            const wallTop = wallFace(10, COLLISION_LAYER_MAX);
            viewFromOffset(middleOf(wallTop), {x: 5, y: 1.75, z: 0});
            expectNoStep(wallTop, "up");
            expect(announced.length).toBe(2);
        }
        finally
        {
            manualSelectionObservable.removeListener("selection-step.test");
        }
    });
});
