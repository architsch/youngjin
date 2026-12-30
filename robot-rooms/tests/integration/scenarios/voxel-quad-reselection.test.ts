/**
 * VoxelQuad auto-reselection. When a selection is interrupted (the user's own edit, another client's edit, or the
 * selected object going away), or is to move on from an object, a nearby visible quad is selected instead.
 * Browser-bound client modules are stubbed; generation, update rules and the search run for real.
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

vi.mock("../../../src/client/app", () => {
    const App = {
        getCurrentRoom: vi.fn(),
        getVoxelQuads: vi.fn(),
        getUser: vi.fn(),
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
import GraphicsManager from "../../../src/client/graphics/graphicsManager";
import VoxelQuadSelection from "../../../src/client/graphics/types/gizmo/voxelQuadSelection";
import ClientVoxelManager from "../../../src/client/voxel/clientVoxelManager";
import { clientFeatureFlagsObservable, gameModeObservable, objectSelectionObservable, roofShownObservable,
    roomChangedObservable, voxelQuadSelectionObservable,
    voxelQuadSelectionRestrictionObservable } from "../../../src/client/system/clientObservables";
import { FeatureFlag } from "../../../src/shared/system/types/featureFlag";
import { COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, MAX_ROOM_X, MAX_ROOM_Z, NUM_VOXEL_COLS, NUM_VOXEL_ROWS,
    GENERATED_WALL_THICKNESS } from "../../../src/shared/system/sharedConstants";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import AddVoxelBlockSignal from "../../../src/shared/voxel/types/update/addVoxelBlockSignal";
import RemoveVoxelBlockSignal from "../../../src/shared/voxel/types/update/removeVoxelBlockSignal";
import Vec3 from "../../../src/shared/math/types/vec3";
import Room from "../../../src/shared/room/types/room";
import RoomRuntimeMemory from "../../../src/shared/room/types/roomRuntimeMemory";
import { createEditingUser } from "../helpers/mockUser";
import {
    buildPillar, createRoom, currentSelection, forceSelect,
    isQuadVisible, quadIndexOf, userAddsBlockAt, userRemovesBlockAt, voxelAt,
} from "../helpers/selectionHarness";

// The acting user (editing utilities require one).
const actingUser = createEditingUser();

const ROOM_ID = "reselection-room";
const WALL_TEXTURES = [1, 1, 1, 1, 1, 1];

// How many voxels thick the room's own wall is: the innermost of them show their faces to the room, and the
// open floor begins a voxel further in.
const WALL_THICKNESS = GENERATED_WALL_THICKNESS;

let room: Room;

function useRoom(newRoom: Room)
{
    room = newRoom;
    (App.getCurrentRoom as Mock).mockReturnValue(room);
    (App.getVoxelQuads as Mock).mockReturnValue(room.voxelQuads);
}

/**
 * Puts the camera somewhere inside the room, looking toward the room's -z as a camera is made, since the search
 * uses both: where it stands as a tiebreak, and which way it looks to tell the quads facing across its view.
 */
function placeCameraAt(x: number, y: number, z: number)
{
    const camera = GraphicsManager.getCamera();
    camera.position.set(x, y, z);
    camera.quaternion.identity();
    camera.updateMatrixWorld(true);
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

/** Asserts that the interruption left the user with a quad they can actually see. */
function expectSomethingVisibleIsSelected()
{
    const after = currentSelection(room);
    expect(after).not.toBeNull();
    expect(after!.visible).toBe(true);
}

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});

    clientFeatureFlagsObservable.tryRemove(FeatureFlag.DisableVoxelQuadSelectionChange);
    clientFeatureFlagsObservable.tryRemove(FeatureFlag.DisableAllSelectionChange);
    voxelQuadSelectionRestrictionObservable.set(null);
    // Selections exist only in edit mode (see GameModeUtil).
    gameModeObservable.set("edit");
    voxelQuadSelectionObservable.set(null);
    objectSelectionObservable.set(null);
    roofShownObservable.set(false);
    // A hub, so anyone may build; an acting user is still required.
    (App.getUser as Mock).mockReturnValue(actingUser);
    useRoom(createRoom(ROOM_ID));
    placeCameraAt(0.5 * MAX_ROOM_X, 2, 0.5 * MAX_ROOM_Z);
});

// ─── Interruption by the user's own edit ────────────────────────────────────

describe("reselection after the user's own voxel edit", () => {
    it("keeps a selection after adding a block against the selected wall face", () => {
        buildPillar(room, 10, 5);
        const quadIndex = quadIndexOf(10, 5, "x", "+", 2);
        expect(isQuadVisible(room, quadIndex)).toBe(true);

        expect(userAddsBlockAt(room, forceSelect(room, quadIndex))).toBe(true);

        // The new block stands in the neighbouring voxel, and its own outward face takes over.
        const after = currentSelection(room)!;
        expect(after.col).toBe(6);
        expect(after.visible).toBe(true);
    });

    it("keeps a selection after removing the block whose wall face was selected", () => {
        buildPillar(room, 10, 5);
        const quadIndex = quadIndexOf(10, 5, "x", "+", 2);

        expect(userRemovesBlockAt(room, forceSelect(room, quadIndex))).toBe(true);
        expectSomethingVisibleIsSelected();
    });

    // (On the floor below, the next removal would go unseen.)
    it("stays at the ceiling after removing a block of it", () => {
        expect(userRemovesBlockAt(room, forceSelect(room, quadIndexOf(10, 10, "y", "-", COLLISION_LAYER_MAX)))).toBe(true);
        expect(currentSelection(room)).toMatchObject({visible: true, layer: COLLISION_LAYER_MAX});
    });

    it("opens the room's roof for whoever is over it, a block after another", () => {
        const tile = VoxelQueryUtil.getRoofVoxelQuadIndex(10, 10);
        expect(VoxelQuadSelection.trySelect(voxelAt(room, 10, 10), tile)).toBe(false);
        roofShownObservable.set(true);
        expect(VoxelQuadSelection.trySelect(voxelAt(room, 10, 10), tile)).toBe(true);
        expect(userRemovesBlockAt(room, voxelQuadSelectionObservable.peek()!)).toBe(true);
        expect(VoxelQueryUtil.isVoxelBlockPresentAt(room.voxelGrid.voxels, 10, 10, COLLISION_LAYER_MAX)).toBe(false);
        expect(currentSelection(room)?.layer).toBe(COLLISION_LAYER_MAX);
    });
});

// ─── The whole wall surface, swept ──────────────────────────────────────────

describe("reselection after removing any wall block in the room", () => {
    // Walks every visible, removable room-facing quad of all four boundary walls and digs on from it to the
    // grid's edge (where the neighbour lies outside the grid), since sampling isn't enough.
    it("never leaves the user with nothing selected, on any of the four walls", () => {
        const [midRow, midCol] = [NUM_VOXEL_ROWS >> 1, NUM_VOXEL_COLS >> 1];
        for (const [row, col, axis, orientation] of [[WALL_THICKNESS - 1, midCol, "z", "+"],
            [NUM_VOXEL_ROWS - WALL_THICKNESS, midCol, "z", "-"], [midRow, WALL_THICKNESS - 1, "x", "+"],
            [midRow, NUM_VOXEL_COLS - WALL_THICKNESS, "x", "-"]] as const)
        {
            for (let layer = COLLISION_LAYER_MIN; layer <= COLLISION_LAYER_MAX; ++layer)
            {
                const face = quadIndexOf(row, col, axis, orientation, layer);
                if (!isQuadVisible(room, face))
                    continue;
                voxelQuadSelectionObservable.set(null);
                userRemovesBlockAt(room, forceSelect(room, face));
                expect(currentSelection(room)?.visible, `(${row},${col}) layer ${layer} ${orientation}${axis}`).toBe(true);
            }
        }
    });
});

// ─── Interruption by another client's edit ──────────────────────────────────

describe("reselection after another client's voxel edit", () => {
    it("keeps a selection when a remote block buries the selected face", async () => {
        buildPillar(room, 10, 5);
        const quadIndex = quadIndexOf(10, 5, "x", "+", 2);
        forceSelect(room, quadIndex);

        // Another client stacks a block right against the face this client had selected.
        await ClientVoxelManager.onAddVoxelBlockSignalReceived(new AddVoxelBlockSignal(
            ROOM_ID, quadIndexOf(10, 6, "x", "+", 2), WALL_TEXTURES));

        expect(isQuadVisible(room, quadIndex)).toBe(false);
        expectSomethingVisibleIsSelected();
    });

    it("keeps a selection when a remote client removes the selected block", async () => {
        buildPillar(room, 10, 5);
        const quadIndex = quadIndexOf(10, 5, "x", "+", 2);
        forceSelect(room, quadIndex);

        await ClientVoxelManager.onRemoveVoxelBlockSignalReceived(
            new RemoveVoxelBlockSignal(ROOM_ID, quadIndex));

        expect(isQuadVisible(room, quadIndex)).toBe(false);
        expectSomethingVisibleIsSelected();
    });
});

// ─── Interruption by the selected object going away ─────────────────────────

describe("reselection after the selected object goes away", () => {
    it("selects a nearby quad when a canvas on a free-standing wall is removed", () => {
        buildPillar(room, 10, 5);
        // A canvas hung on the +x face of that wall, about the middle of its layer 2.
        expect(VoxelQuadSelection.trySelectBestQuadNearby(middleOf(quadIndexOf(10, 5, "x", "+", 2)))).toBe(true);
        expectSomethingVisibleIsSelected();
    });
});

// ─── Interruptions that are meant to end the selection ──────────────────────

describe("interruptions that are meant to leave nothing selected", () => {
    it("drops the selection when the room changes", () => {
        buildPillar(room, 10, 5);
        forceSelect(room, quadIndexOf(10, 5, "x", "+", 2));

        roomChangedObservable.set(new RoomRuntimeMemory(room, {}));

        expect(voxelQuadSelectionObservable.peek()).toBeNull();
    });
});

// ─── Interruptions while selection changes are held back ────────────────────
// The tutorial's freeze also blocks auto-reselection, so the outline stays on a buried or destroyed quad
// until the step moves it (via its own "select_voxel_quad" action).

describe("interruptions while selection changes are disabled", () => {
    it("holds the selection in place when the user's own edit destroys the quad", () => {
        buildPillar(room, 10, 5);
        const quadIndex = quadIndexOf(10, 5, "x", "+", 2);
        const selection = forceSelect(room, quadIndex);
        clientFeatureFlagsObservable.tryAdd(FeatureFlag.DisableVoxelQuadSelectionChange);

        expect(userRemovesBlockAt(room, selection)).toBe(true);

        expect(isQuadVisible(room, quadIndex)).toBe(false);
        expect(currentSelection(room)!.quadIndex).toBe(quadIndex);
    });
});

// ─── Selection narrowed to a single quad ────────────────────────────────────
// A scripted step can ask the user to pick out one face and have the room refuse the rest (see
// voxelQuadSelectionRestrictionObservable), which is narrower than freezing the selection outright.

describe("selection restricted to one quad", () => {
    it("takes the allowed quad and refuses every other", () => {
        buildPillar(room, 10, 5);
        const allowed = quadIndexOf(10, 5, "x", "+", 2);
        const other = quadIndexOf(10, 5, "z", "+", 2);
        voxelQuadSelectionRestrictionObservable.set(allowed);

        expect(VoxelQuadSelection.trySelect(voxelAt(room, 10, 5), other)).toBe(false);
        expect(voxelQuadSelectionObservable.peek()).toBeNull();

        expect(VoxelQuadSelection.trySelect(voxelAt(room, 10, 5), allowed)).toBe(true);
        expect(currentSelection(room)!.quadIndex).toBe(allowed);
    });
});
