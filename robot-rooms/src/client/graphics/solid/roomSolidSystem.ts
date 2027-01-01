import * as THREE from "three";
import ColorUtil from "../../../shared/math/util/colorUtil";
import RoomPrefs from "../../../shared/room/types/roomPrefs";
import Voxel from "../../../shared/voxel/types/voxel";
import VoxelQueryUtil from "../../../shared/voxel/util/voxelQueryUtil";
import { ATMOSPHERE_COLOR_PALETTE_NAME, COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, NUM_COLLISION_LAYERS, NUM_VOXEL_COLS,
    NUM_VOXEL_ROWS, VOXEL_QUAD_GEOMETRY_ID } from "../../../shared/system/sharedConstants";
import VoxelGameObject from "../../object/types/gameObject/voxelGameObject";
import { roomShapeChangedObservable, voxelBlockEditObservable } from "../../system/clientObservables";
import RoomExposureUtil from "../../voxel/util/roomExposureUtil";
import MeshFactory from "../factories/meshFactory";
import GraphicsManager from "../graphicsManager";
import { ROOM_SOLID_VIEW } from "../shaders/roomSolidShader";
import RoomCellMap from "./maps/roomCellMap";
import RoomSolidFaceUtil from "./util/roomSolidFaceUtil";
import RoomSolidMaterialUtil from "./util/roomSolidMaterialUtil";

// How many faces the carved cells can be lined with: more than a sight line through all of a room takes.
const MAX_LINING_FACES = 8192;
// The far faces are drawn after everything, so that only what shows of them is shaded, and before the sky, which they cover
// (see AtmosphereMaterialUtil).
const WITHIN_RENDER_ORDER = 998;
// First of all, so that nothing it covers is shaded.
const COVER_RENDER_ORDER = -1;
const LISTENER_KEY = "RoomSolidSystem";
// A block's six sides, in the order of its quads: the way to the cell each looks at.
const SIDES = [
    {row: 0, col: 0, layer: -1}, {row: 0, col: 0, layer: 1},
    {row: 0, col: -1, layer: 0}, {row: 0, col: 1, layer: 0},
    {row: -1, col: 0, layer: 0}, {row: 1, col: 0, layer: 0},
];

type FaceMesh = THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshPhongMaterial>;
type PlainMesh = THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

const {uniforms, faceViewUniform} = RoomSolidMaterialUtil;

let buildPromise: Promise<void> | undefined;
// Set once their shaders are compiled: the frame that first drew them would otherwise stall on that. The plain one has the
// surface's faces.
let meshes: {group: THREE.Group, surface: FaceMesh, plain: PlainMesh, lining: FaceMesh} | undefined;
// The quad each of the surface's faces shows, and the texture it was last given.
let surfaceQuads: number[] = [];
let surfaceTextures: number[] = [];

let voxels: Voxel[] | undefined;
// What has to be written again.
let cellsAreStale = false;
let surfaceIsStale = false;
let liningIsStale = false;
let writtenCarvingVersion = -1;

const cameraPosTemp = new THREE.Vector3();

// The room's solid blocks where they stand in the orbit view, but for the cells carved out of the camera's way (see
// RoomExposureUtil, @docs/graphics/camera_control.md): the room's own mesh has only the faces that look into the open.
const RoomSolidSystem =
{
    load: (roomVoxels: Voxel[]): void =>
    {
        voxels = roomVoxels;
        markAllStale();
        roomShapeChangedObservable.addListener(LISTENER_KEY, markAllStale);
        voxelBlockEditObservable.addListener(LISTENER_KEY, markAllStale);
    },
    unload: (): void =>
    {
        roomShapeChangedObservable.removeListener(LISTENER_KEY);
        voxelBlockEditObservable.removeListener(LISTENER_KEY);
        voxels = undefined;
    },
    // How the room is shown, whenever that is set (see RoomLightingUtil).
    setRoomPrefs: (prefs: RoomPrefs): void =>
    {
        RoomExposureUtil.setRoomPrefs(prefs);
        uniforms.roomOutsideColor.value.set(ColorUtil.rgbToHex(
            ColorUtil.paletteIndexToRGB(ATMOSPHERE_COLOR_PALETTE_NAME, prefs.outsideColorIndex)));
    },
    // Before the frame renders, once the camera is where it is drawn from. What the solid is drawn with is made the first
    // time it stands in the view.
    update: (): void =>
    {
        const solidStands = voxels != undefined && RoomExposureUtil.solidStandsInView();
        const outsideIsPlain = voxels != undefined && RoomExposureUtil.outsideIsPlain();
        uniforms.roomOutsideIsPlain.value = outsideIsPlain;
        if (meshes != undefined)
            meshes.group.visible = solidStands;
        if (!solidStands && !outsideIsPlain)
            return;

        // (Where the outside is plain, the sky and what falls go by the cells too.)
        uniforms.roomCellsTop.value = RoomExposureUtil.getRoomTopInView();
        refreshCells(voxels!);
        if (!solidStands)
            return;
        buildPromise ??= build().catch(err => console.error("RoomSolidSystem :: Failed to build:", err));
        if (meshes == undefined)
            return;

        const {surface, plain, lining} = meshes;
        // (A texture pack is swapped on the room's own material, which the lining has.)
        surface.material.map = lining.material.map;
        refreshSurface(surface, voxels!);
        refreshLining(lining, voxels!);

        const cameraIsInside = RoomExposureUtil.pointIsInRoomInView(
            GraphicsManager.getCamera().getWorldPosition(cameraPosTemp));
        faceViewUniform.value = cameraIsInside ? ROOM_SOLID_VIEW.within : ROOM_SOLID_VIEW.shell;
        surface.renderOrder = cameraIsInside ? WITHIN_RENDER_ORDER : 0;
        surface.material.polygonOffset = cameraIsInside;
        plain.visible = outsideIsPlain && !cameraIsInside;
    },
}

function markAllStale(): void
{
    cellsAreStale = true;
    surfaceIsStale = true;
    liningIsStale = true;
}

function refreshCells(roomVoxels: Voxel[]): void
{
    const carvingVersion = RoomExposureUtil.getCarvingVersion();
    if (!cellsAreStale && carvingVersion == writtenCarvingVersion)
        return;
    if (cellsAreStale)
        RoomCellMap.setBlocks(roomVoxels);
    RoomCellMap.update();
    cellsAreStale = false;
    liningIsStale = true;
    writtenCarvingVersion = carvingVersion;
}

// Gives each of the surface's faces the texture of what it shows.
function refreshSurface(surface: FaceMesh, roomVoxels: Voxel[]): void
{
    if (!surfaceIsStale)
        return;
    surfaceIsStale = false;

    const quads = roomVoxels[0].quadsMem.quads; // (A grid's voxels share one quad memory.)
    let changed = false;
    surfaceQuads.forEach((quadIndex, i) => {
        const textureIndex = quads[getQuadIndexToShow(roomVoxels, quadIndex)] & 0b01111111;
        if (textureIndex == surfaceTextures[i])
            return;
        surfaceTextures[i] = textureIndex;
        RoomSolidFaceUtil.setTexture(surface, i, quadIndex, textureIndex, VoxelGameObject.materialParams!);
        changed = true;
    });
    if (changed)
        RoomSolidFaceUtil.upload(surface, surfaceQuads.length);
}

// A block's own quad. An open cell shows the room's own floor from below, and from within the underside of the highest
// block over it.
function getQuadIndexToShow(roomVoxels: Voxel[], quadIndex: number): number
{
    const row = VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex);
    const col = VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex);
    const layer = VoxelQueryUtil.getVoxelQuadCollisionLayerFromQuadIndex(quadIndex);
    if (VoxelQueryUtil.isVoxelBlockPresentAt(roomVoxels, row, col, layer))
        return quadIndex;
    return (layer == COLLISION_LAYER_MIN) ? VoxelQueryUtil.getFloorVoxelQuadIndex(row, col)
        : VoxelQueryUtil.getVoxelQuadIndex(row, col, "y", "-", COLLISION_LAYER_MAX);
}

// What the blocks left standing show to the carved ones among them, and the floor under those.
function refreshLining(lining: FaceMesh, roomVoxels: Voxel[]): void
{
    if (!liningIsStale)
        return;
    liningIsStale = false;

    const quads = roomVoxels[0].quadsMem.quads;
    let count = 0;
    for (const cellIndex of RoomExposureUtil.getCarvedCells())
    {
        const layer = cellIndex % NUM_COLLISION_LAYERS;
        const voxelIndex = (cellIndex - layer) / NUM_COLLISION_LAYERS;
        // (The blocks round an open cell show it their faces already.)
        if (!VoxelQueryUtil.isVoxelBlockPresent(roomVoxels[voxelIndex], layer))
            continue;
        const {row, col} = roomVoxels[voxelIndex];
        for (let side = 0; side < SIDES.length && count < MAX_LINING_FACES; ++side)
        {
            const sideRow = row + SIDES[side].row, sideCol = col + SIDES[side].col, sideLayer = layer + SIDES[side].layer;
            let quadIndex: number;
            if (sideLayer < COLLISION_LAYER_MIN)
                quadIndex = VoxelQueryUtil.getFloorVoxelQuadIndex(row, col);
            else if (!VoxelQueryUtil.isVoxelBlockWithinBound(sideRow, sideCol, sideLayer)
                || RoomExposureUtil.cellIsCarved(sideRow, sideCol, sideLayer)
                || !VoxelQueryUtil.isVoxelBlockPresentAt(roomVoxels, sideRow, sideCol, sideLayer))
                continue;
            else // (Opposite sides are next to each other.)
                quadIndex = VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(sideRow, sideCol, sideLayer) + (side ^ 1);
            RoomSolidFaceUtil.place(lining, count, quadIndex);
            RoomSolidFaceUtil.setTexture(lining, count, quadIndex, quads[quadIndex] & 0b01111111,
                VoxelGameObject.materialParams!);
            ++count;
        }
    }
    lining.count = count;
    RoomSolidFaceUtil.upload(lining, count);
}

async function build(): Promise<void>
{
    surfaceQuads = collectSurfaceQuads();
    surfaceTextures = new Array<number>(surfaceQuads.length).fill(-1);
    const params = VoxelGameObject.materialParams!;
    const surface = await MeshFactory.createDetachedInstancedMesh(VOXEL_QUAD_GEOMETRY_ID, params, surfaceQuads.length) as FaceMesh;
    const lining = await MeshFactory.createDetachedInstancedMesh(VOXEL_QUAD_GEOMETRY_ID, params, MAX_LINING_FACES) as FaceMesh;
    surface.material = RoomSolidMaterialUtil.createFaceMaterial(lining.material);
    surfaceQuads.forEach((quadIndex, i) => RoomSolidFaceUtil.place(surface, i, quadIndex));
    lining.count = 0;
    const plain = new THREE.InstancedMesh(surface.geometry, RoomSolidMaterialUtil.createPlainMaterial(), 0);
    plain.instanceMatrix = surface.instanceMatrix;
    plain.count = surfaceQuads.length;
    plain.renderOrder = COVER_RENDER_ORDER;

    const group = new THREE.Group();
    group.name = "RoomSolid";
    group.visible = false;
    for (const mesh of [surface, plain, lining])
    {
        mesh.frustumCulled = false;
        // Whatever is clicked is the room's own, or nothing (see ClientVoxelQueryUtil).
        mesh.raycast = () => {};
        group.add(mesh);
    }
    GraphicsManager.addObjectToSceneIfNotAlreadyAdded(group);
    try
    {
        await GraphicsManager.getGameRenderer().compileAsync(group, GraphicsManager.getCamera(), GraphicsManager.getScene());
    }
    catch (err)
    {
        console.warn("RoomSolidSystem :: Its shaders are left to the first frame that draws them:", err);
    }
    meshes = {group, surface, plain, lining};
}

// Every quad on the sides of the grid, which is all that shows of its blocks from outside: those of its four walls and its
// underside, and the tops of the layer under the highest, which is what shows where the highest is left out.
function collectSurfaceQuads(): number[]
{
    const quadIndices: number[] = [];
    for (let layer = COLLISION_LAYER_MIN; layer <= COLLISION_LAYER_MAX; ++layer)
    {
        for (let row = 0; row < NUM_VOXEL_ROWS; ++row)
        {
            quadIndices.push(VoxelQueryUtil.getVoxelQuadIndex(row, 0, "x", "-", layer),
                VoxelQueryUtil.getVoxelQuadIndex(row, NUM_VOXEL_COLS - 1, "x", "+", layer));
        }
        for (let col = 0; col < NUM_VOXEL_COLS; ++col)
        {
            quadIndices.push(VoxelQueryUtil.getVoxelQuadIndex(0, col, "z", "-", layer),
                VoxelQueryUtil.getVoxelQuadIndex(NUM_VOXEL_ROWS - 1, col, "z", "+", layer));
        }
    }
    for (let row = 0; row < NUM_VOXEL_ROWS; ++row)
    {
        for (let col = 0; col < NUM_VOXEL_COLS; ++col)
        {
            quadIndices.push(VoxelQueryUtil.getVoxelQuadIndex(row, col, "y", "-", COLLISION_LAYER_MIN),
                VoxelQueryUtil.getVoxelQuadIndex(row, col, "y", "+", COLLISION_LAYER_MAX - 1));
        }
    }
    return quadIndices;
}

export default RoomSolidSystem;
