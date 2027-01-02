/**
 * What the orbit camera hides to see its target (see OrbitOcclusionHider), mostly with one of the room's own floor
 * tiles as the target and a prop on a wall by it. Browser-bound client modules are stubbed, and a prop is a plain mesh
 * where its picture is drawn; the room, the placement rules, the hider and its ray casts run for real.
 */
import { describe, it, expect, beforeEach, afterEach, vi, Mock } from "vitest";

// How fast the cone of sight widens (see ORBIT_SIGHT_CONE_RADIUS_PER_DISTANCE), and the cut through solid blocks with it,
// for a test to set.
const sightCone = vi.hoisted(() => ({radiusPerDistance: 0}));
vi.mock("../../../src/client/system/clientConstants", async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    get ORBIT_SIGHT_CONE_RADIUS_PER_DISTANCE() { return sightCone.radiusPerDistance; },
    get ORBIT_SOLID_CUT_RADIUS_PER_DISTANCE() { return sightCone.radiusPerDistance; },
}));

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
    default: { getCurrentRoom: vi.fn(), getVoxelQuads: vi.fn(), getUser: vi.fn(), getEnv: vi.fn() },
}));

// Who owns what: a prop by its id, and every voxel by a stand-in the orbit may hide.
vi.mock("../../../src/client/object/clientObjectManager", () => ({
    default: { getMyPlayer: vi.fn(), getObjectById: vi.fn() },
}));

// The meshes a ray is cast through: the props' pictures (the voxel mesh is never among them; see CameraUtil).
vi.mock("../../../src/client/graphics/factories/meshFactory", () => {
    const meshes: unknown[] = [];
    return { default: {
        getMeshes: () => meshes,
        getMeshesExcept: (_excludedMeshId: string, out: unknown[]) => { out.length = 0; out.push(...meshes); return out; },
        getMesh: (meshId: string) => (meshes as {name: string}[]).find(mesh => mesh.name == meshId),
    } };
});

import * as THREE from "three";
import App from "../../../src/client/app";
import MeshFactory from "../../../src/client/graphics/factories/meshFactory";
import ClientObjectManager from "../../../src/client/object/clientObjectManager";
import InstancedMeshGraphics from "../../../src/client/object/components/instancedMeshGraphics";
import OrbitOcclusionHider
    from "../../../src/client/object/components/helpers/player/orbitOcclusionHider";
import { roofShownObservable } from "../../../src/client/system/clientObservables";
import GameObject from "../../../src/client/object/types/gameObject/gameObject";
import ClientVoxelQueryUtil from "../../../src/client/voxel/util/clientVoxelQueryUtil";
import RoomExposureUtil from "../../../src/client/voxel/util/roomExposureUtil";
import VoxelQuadInstanceUtil from "../../../src/client/voxel/util/voxelQuadInstanceUtil";
import { FRAMED_PANEL_BOARD_RELIEF, FRAMED_PANEL_CONTENT_LIFT }
    from "../../../src/shared/graphics/mesh/composition/types/compositionConstants/framedPanelCompositionConstants";
import AABB3 from "../../../src/shared/math/types/aabb3";
import Vec3 from "../../../src/shared/math/types/vec3";
import Geometry3DUtil from "../../../src/shared/math/util/geometry3DUtil";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import PropObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/propObjectTypeConfig";
import ObjectScaleUtil from "../../../src/shared/object/util/objectScaleUtil";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import { OpenAreaExposureEnumMap } from "../../../src/shared/room/types/openAreaExposure";
import Room from "../../../src/shared/room/types/room";
import RoomPrefsUtil from "../../../src/shared/room/util/roomPrefsUtil";
import { COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, MAX_ROOM_Y, NUM_COLLISION_LAYERS, NUM_COLLISION_LAYERS_PER_STOREY, NUM_VOXEL_QUADS_PER_ROOM, VOXEL_CELL_SIZE } from "../../../src/shared/system/sharedConstants";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import VoxelUpdateUtil from "../../../src/shared/voxel/util/voxelUpdateUtil";
import { createEditingUser } from "../helpers/mockUser";
import { FIXTURE_PICTURES, useFixturePictures } from "../helpers/pictureFixture";
import { createRoom, quadIndexOf } from "../helpers/selectionHarness";

// The acting user (editing utilities require one).
const actingUser = createEditingUser();

const ROOM_ID = "orbit-occlusion-room";
const PROP_ID = "a-prop";
const propTypeIndex = ObjectTypeConfigMap.getIndexByType("Prop");

// The voxel whose floor tile is selected, out on the open floor of the lower storey.
const ROW = 24, COL = 24;
// The orbit's target for that tile, as WorldSpaceSelectionUtil frames the room's own floor, and the
// distance it keeps from a selection.
const TILE: AABB3 = {
    center: {x: VoxelQueryUtil.getWorldXAtVoxelColCenter(COL), y: 0, z: VoxelQueryUtil.getWorldZAtVoxelRowCenter(ROW)},
    halfSize: {x: 0.5 * VOXEL_CELL_SIZE, y: 0, z: 0.5 * VOXEL_CELL_SIZE},
};
const ORBIT_DISTANCE = 5;

// Where a voxel row or col begins in the world (along z or x), which is where its lower side's face lies.
const lowerSideOf = (rowOrCol: number) => rowOrCol * VOXEL_CELL_SIZE;

// How fast the cone of sight widens in these scenarios: its radius per unit of distance from the orbit's pivot.
const SIGHT_CONE_RADIUS_PER_DISTANCE = 0.3;
// How many blocks from the target it takes nothing, unless a scenario sets another range.
const CLEAR_RANGE = 2;
// How far up its target's height the orbit's pivot lies from the middle (see OrbitCameraPose).
const PIVOT_HEIGHT_PER_HALF_HEIGHT = 0.2;

const WEST = {x: -1, y: 0, z: 0}, EAST = {x: 1, y: 0, z: 0}, UP = {x: 0, y: 1, z: 0};

// What every voxel belongs to, as far as the orbit asks: room fabric it may hide.
const voxelOwner = {components: {orbitOccluder: {}}} as unknown as GameObject;

let room: Room;
let hider: OrbitOcclusionHider;
let prop: GameObject | undefined;
let propMesh: THREE.Mesh;
const camera = new THREE.PerspectiveCamera();
// The quad each voxel mesh instance draws, and the instances the hider has hidden.
let quadIndexByInstanceId: number[] = [];
const hiddenInstanceIds = new Set<number>();

function standBlocks(row: number, col: number, numLayers: number): void
{
    for (let layer = COLLISION_LAYER_MIN; layer < COLLISION_LAYER_MIN + numLayers; ++layer)
    {
        expect(VoxelUpdateUtil.addVoxelBlock(undefined, room.voxelGrid.voxels,
            quadIndexOf(row, col, "y", "+", layer), [1, 1, 1, 1, 1, 1])).toBe(true);
    }
}

// Gives every drawn quad an instance of the voxel mesh, as the voxels' own objects do once the room is built.
function drawRoom(): void
{
    for (let instanceId = 0; instanceId < quadIndexByInstanceId.length; ++instanceId)
        VoxelQuadInstanceUtil.unbind(quadIndexByInstanceId[instanceId], instanceId);
    quadIndexByInstanceId = [];
    for (let quadIndex = 0; quadIndex < NUM_VOXEL_QUADS_PER_ROOM; ++quadIndex)
    {
        if (!VoxelQueryUtil.isVoxelQuadVisible(room.voxelGrid.voxels, quadIndex))
            continue;
        VoxelQuadInstanceUtil.bind(quadIndex, quadIndexByInstanceId.length);
        quadIndexByInstanceId.push(quadIndex);
    }
}

// Attaches a prop showing an image, at that image's own size, with a mesh where its picture is drawn (see
// PictureGameObject).
function attachProp(imagePath: string, pos: Vec3, dir: Vec3): void
{
    const signal = new AddObjectSignal(room.id, actingUser.id, actingUser.userName, propTypeIndex, PROP_ID,
        new ObjectTransform({...pos}, {...dir}, PropObjectTypeConfig.util.getImageScale(imagePath, 0)!),
        {[ObjectMetadataKeyEnumMap.ImagePath]: new EncodableByteString(imagePath)});
    expect(ObjectUpdateUtil.addObject(actingUser, room, signal)).toBe(true);

    const params = room.objectById[PROP_ID];
    const size = ObjectScaleUtil.getObjectSize(propTypeIndex, params.transform.scale);
    const {normal, right, up} = Geometry3DUtil.getAxisFacingBasis(params.transform.dir);
    const lift = FRAMED_PANEL_BOARD_RELIEF + FRAMED_PANEL_CONTENT_LIFT;

    propMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial());
    propMesh.name = PROP_ID;
    propMesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(right.x, right.y, right.z),
        new THREE.Vector3(up.x, up.y, up.z), new THREE.Vector3(normal.x, normal.y, normal.z)));
    propMesh.position.set(params.transform.pos.x + lift * normal.x, params.transform.pos.y + lift * normal.y,
        params.transform.pos.z + lift * normal.z);
    propMesh.scale.set(size.x, size.y, 1);
    propMesh.updateMatrixWorld(true);
    MeshFactory.getMeshes().push(propMesh);

    // The game object the client would have made of it, as far as the hider looks at one.
    prop = {params, config: ObjectTypeConfigMap.getConfigByIndex(propTypeIndex),
        components: {orbitOccluder: {}}, forEachOwnedInstance: () => {}} as unknown as GameObject;
}

function setEditView(openAreaExposure: number, nearSelectionClearRange: number): void
{
    RoomExposureUtil.setRoomPrefs({...RoomPrefsUtil.decode(""), openAreaExposure, nearSelectionClearRange});
}

// Clears the view of a target from a place on its orbit: azimuth from the room's +x round towards +z, and
// elevation above the pivot, both in degrees.
function lookAt(target: AABB3, azimuth: number, elevation: number, distance: number = ORBIT_DISTANCE): void
{
    const a = THREE.MathUtils.degToRad(azimuth), e = THREE.MathUtils.degToRad(elevation);
    const pivotY = target.center.y + PIVOT_HEIGHT_PER_HALF_HEIGHT * target.halfSize.y;
    camera.position.set(target.center.x + distance * Math.cos(e) * Math.cos(a),
        pivotY + distance * Math.sin(e), target.center.z + distance * Math.cos(e) * Math.sin(a));
    camera.lookAt(target.center.x, pivotY, target.center.z);
    camera.updateMatrixWorld(true);
    hider.update(1, camera, target); // Long enough since the last sweep for another.
}

function lookAtTileFrom(azimuth: number, elevation: number, distance: number = ORBIT_DISTANCE): void
{
    lookAt(TILE, azimuth, elevation, distance);
}

// The hidden quads whose place in the room a filter picks out.
function hiddenQuadsWhere(picks: (row: number, col: number, layer: number, quadIndex: number) => boolean): number[]
{
    const quadIndices: number[] = [];
    for (const instanceId of hiddenInstanceIds)
    {
        const quadIndex = quadIndexByInstanceId[instanceId];
        if (picks(VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex), VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex),
            VoxelQueryUtil.getVoxelQuadCollisionLayerFromQuadIndex(quadIndex), quadIndex))
        {
            quadIndices.push(quadIndex);
        }
    }
    return quadIndices;
}

const sorted = (values: Iterable<number>) => [...new Set(values)].sort((a, b) => a - b);

// The layers of a cell whose blocks are hidden.
function hiddenLayersOf(row: number, col: number): number[]
{
    return sorted(hiddenQuadsWhere((r, c, layer) => r == row && c == col && layer <= COLLISION_LAYER_MAX)
        .map(quadIndex => VoxelQueryUtil.getVoxelQuadCollisionLayerFromQuadIndex(quadIndex)));
}

// The rows of a column of cells whose blocks in a layer are hidden.
function hiddenRowsOf(col: number, layer: number): number[]
{
    return sorted(hiddenQuadsWhere((_row, c, l) => c == col && l == layer)
        .map(quadIndex => VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex)));
}

// The cells whose tile of the room's own floor is hidden, as "row/col".
function hiddenFloorTiles(): string[]
{
    return hiddenQuadsWhere((row, col, _layer, quadIndex) => quadIndex == VoxelQueryUtil.getFloorVoxelQuadIndex(row, col))
        .map(quadIndex => `${VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex)}/${VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex)}`);
}

// A wall across the room along its z, one block thick and as tall as a storey is high.
function standWall(col: number, firstRow: number = ROW - 16, lastRow: number = ROW + 16): void
{
    for (let row = firstRow; row <= lastRow; ++row)
        standBlocks(row, col, NUM_COLLISION_LAYERS_PER_STOREY);
}

const propIsHidden = () => !propMesh.visible;

useFixturePictures();

beforeEach(() => {
    room = createRoom(ROOM_ID);
    (App.getCurrentRoom as Mock).mockReturnValue(room);
    prop = undefined;
    MeshFactory.getMeshes().length = 0;
    // The room's other objects (its entrance door) are never spawned here.
    (ClientObjectManager.getObjectById as Mock).mockImplementation((objectId: string) =>
        (objectId == PROP_ID) ? prop : (objectId in room.objectById) ? undefined : voxelOwner);

    sightCone.radiusPerDistance = SIGHT_CONE_RADIUS_PER_DISTANCE;
    roofShownObservable.set(false);
    setEditView(OpenAreaExposureEnumMap.All, CLEAR_RANGE);
    RoomExposureUtil.setOrbitViewOn(true);
    hiddenInstanceIds.clear();
    vi.spyOn(InstancedMeshGraphics, "setInstanceHidden").mockImplementation((instancedMeshId, instanceId, hidden) => {
        expect(instancedMeshId).toBe(ClientVoxelQueryUtil.getVoxelInstancedMeshId());
        if (hidden)
            hiddenInstanceIds.add(instanceId);
        else
            hiddenInstanceIds.delete(instanceId);
    });
    hider = new OrbitOcclusionHider();
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe("a prop on a wall that is left standing", () => {
    it("stays, however the floor at the wall's foot is looked at", () => {
        // A wall along the tile's east side, and a prop standing on the floor against it in line with the tile,
        // on the wall's lowest two layers: the tile's edge lies a hair from the picture, behind where it is drawn.
        const WALL_COL = COL + 1, WALL_ROWS = [ROW - 1, ROW, ROW + 1];
        for (const row of WALL_ROWS)
            standBlocks(row, WALL_COL, 4);
        drawRoom();
        attachProp(FIXTURE_PICTURES.square, {x: lowerSideOf(WALL_COL), y: 0.5, z: TILE.center.z}, WEST);

        const viewsThatHideIt: string[] = [];
        for (let elevation = 10; elevation <= 80; elevation += 5)
        {
            for (let azimuth = 95; azimuth <= 265; ++azimuth) // from the room's side of the wall
            {
                lookAtTileFrom(azimuth, elevation);
                // The cone of sight takes the wall's top from steeply above, never the blocks behind the prop.
                for (const row of WALL_ROWS)
                {
                    const hiddenLayers = hiddenLayersOf(row, WALL_COL);
                    expect(hiddenLayers, `row ${row} from ${azimuth}/${elevation}`).not.toContain(0);
                    expect(hiddenLayers, `row ${row} from ${azimuth}/${elevation}`).not.toContain(1);
                }
                if (propIsHidden())
                    viewsThatHideIt.push(`${azimuth}/${elevation}`);
            }
        }
        expect(viewsThatHideIt).toEqual([]);
    });
});

describe("a prop on a wall that is in the way", () => {
    // A wall a world unit thick between the tile and a camera east of it, with the prop on the wall's far face,
    // towards the camera and in line with the tile, on the wall's second and third layers. It rests on the
    // wall's far blocks, over the three rows its width takes it across.
    const NEAR_COL = COL + 1, FAR_COL = COL + 2;
    const PROP_ROWS = [ROW - 1, ROW, ROW + 1];

    beforeEach(() => {
        for (let row = ROW - 4; row <= ROW + 4; ++row)
        {
            standBlocks(row, NEAR_COL, 6);
            standBlocks(row, FAR_COL, 6);
        }
        drawRoom();
        attachProp(FIXTURE_PICTURES.square, {x: lowerSideOf(FAR_COL + 1), y: 1, z: TILE.center.z}, EAST);
    });

    it("comes back with them once the camera is round on the tile's own side", () => {
        lookAtTileFrom(0, 30);
        lookAtTileFrom(180, 30);
        for (const row of PROP_ROWS)
        {
            expect(hiddenLayersOf(row, NEAR_COL), `row ${row}`).toEqual([]);
            expect(hiddenLayersOf(row, FAR_COL), `row ${row}`).toEqual([]);
        }
        expect(propIsHidden()).toBe(false);
    });
});

describe("a prop on the room's roof", () => {
    it("goes while the camera looks down into the room, and is back once the roof is shown", () => {
        drawRoom();
        // Off to the side of the view, where nothing is in the way of anything.
        attachProp(FIXTURE_PICTURES.square, {x: 4, y: MAX_ROOM_Y, z: 4}, UP);
        const isHiddenFromAbove = () => {
            lookAtTileFrom(0, 80, 2 * MAX_ROOM_Y);
            return propIsHidden();
        };
        expect(isHiddenFromAbove()).toBe(true);
        roofShownObservable.set(true);
        expect(isHiddenFromAbove()).toBe(false);
    });
});

describe("the cone of sight", () => {
    // Two walls across the view of the tile from low in the east: one a few blocks from the tile, one just
    // before the camera. The line of sight passes the first in its lowest layer and the second in the next.
    const NEAR_TARGET_COL = COL + 4, NEAR_TARGET_LAYER = 0;
    const NEAR_CAMERA_COL = COL + 10, NEAR_CAMERA_LAYER = 1;
    const lookFromTheEast = () => lookAtTileFrom(0, 10, 6);

    function standBothWalls(): void
    {
        standWall(NEAR_TARGET_COL);
        standWall(NEAR_CAMERA_COL);
        drawRoom();
    }

    it("opens a wall up the wider, the nearer the camera it stands", () => {
        standBothWalls();
        lookFromTheEast();
        // The cone is some one and a third blocks in radius by the first wall's far side, and over three by
        // the second's; the rows to either side of the tile's own begin half a block from its axis.
        expect(hiddenRowsOf(NEAR_TARGET_COL, NEAR_TARGET_LAYER)).toEqual([ROW - 1, ROW, ROW + 1]);
        expect(hiddenRowsOf(NEAR_CAMERA_COL, NEAR_CAMERA_LAYER)).toEqual(
            [ROW - 3, ROW - 2, ROW - 1, ROW, ROW + 1, ROW + 2, ROW + 3]);
    });

    it("takes nothing within the clear range, and no more where solid blocks stand in the view", () => {
        standWall(COL);
        standBothWalls();
        const lookAtWallWith = (openAreaExposure: number, clearRange: number) => {
            setEditView(openAreaExposure, clearRange);
            lookAt(VoxelQueryUtil.getVoxelBlockBox(ROW, COL, 1), 0, 10, 6);
        };
        const opensWall = (wallCol: number) => hiddenQuadsWhere((_row, col) => col == wallCol).length > 0;

        const reachesFirstWall = NEAR_TARGET_COL - COL;
        for (const clearRange of [reachesFirstWall - 1, reachesFirstWall])
        {
            lookAtWallWith(OpenAreaExposureEnumMap.All, clearRange);
            expect([opensWall(NEAR_TARGET_COL), opensWall(NEAR_CAMERA_COL)]).toEqual([clearRange < reachesFirstWall, true]);
            const hidden = sorted(hiddenInstanceIds);
            lookAtWallWith(OpenAreaExposureEnumMap.Near, clearRange);
            expect(sorted(hiddenInstanceIds)).toEqual(hidden);
        }
    });

    describe("and the room's own floor", () => {
        // Something standing on the floor over the tile, the size of a character.
        const figure: AABB3 = {center: {x: TILE.center.x, y: 0.9, z: TILE.center.z},
            halfSize: {x: 0.3, y: 0.9, z: 0.3}};

        beforeEach(() => drawRoom());

        it("is opened under a camera beneath it, to either side of what the samples open", () => {
            lookAt(figure, 0, -10, 8);
            const withCone = hiddenFloorTiles();
            expect(withCone).toContain(`${ROW + 4}/${COL + 14}`);
            expect(withCone).toContain(`${ROW - 4}/${COL + 14}`);

            sightCone.radiusPerDistance = 0;
            lookAt(figure, 0, -10, 8);
            const tiles = hiddenFloorTiles();
            expect(tiles.length).toBeGreaterThan(0);
            expect(tiles.filter(tile => !tile.startsWith(`${ROW}/`))).toEqual([]);

            // By the cone's tip it opens nothing the samples don't.
            expect(withCone.filter(tile => !tiles.includes(tile))).not.toContain(`${ROW}/${COL + 2}`);
        });
    });
});

describe("solid blocks that stand in the view", () => {
    it("are cut away before the target and what is near it, and hide what else is open among them", () => {
        // Two chambers side by side in a room otherwise solid, the tile in the middle of one's floor.
        const OTHER_ROW = ROW + 8, ALL_LAYERS = 2 ** NUM_COLLISION_LAYERS - 1, CHAMBER_LAYERS = 0b111111;
        for (const voxel of room.voxelGrid.voxels)
        {
            const isInChamber = Math.abs(voxel.col - COL) <= 1 &&
                (Math.abs(voxel.row - ROW) <= 1 || Math.abs(voxel.row - OTHER_ROW) <= 1);
            voxel.blockLayerMask = isInChamber ? ALL_LAYERS & ~CHAMBER_LAYERS : ALL_LAYERS;
        }
        drawRoom();
        const floorsSeenWith = (openAreaExposure: number, clearRange: number) => {
            setEditView(openAreaExposure, clearRange);
            lookAtTileFrom(0, 60);
            return [ROW, OTHER_ROW].map(row => !ClientVoxelQueryUtil.lineSegmentIsBlockedByDrawnVoxelBlock(
                camera.position, new THREE.Vector3(TILE.center.x, 0, VoxelQueryUtil.getWorldZAtVoxelRowCenter(row))));
        };

        expect(floorsSeenWith(OpenAreaExposureEnumMap.All, 1)).toEqual([true, true]);
        expect(floorsSeenWith(OpenAreaExposureEnumMap.Near, 1)).toEqual([true, false]);
        expect(floorsSeenWith(OpenAreaExposureEnumMap.Near, OTHER_ROW - ROW)).toEqual([true, true]);
    });
});
