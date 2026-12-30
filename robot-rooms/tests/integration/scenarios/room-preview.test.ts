/** The picture of a room file's room that is shown before the file is loaded (see RoomPreviewUtil). */
import { describe, it, expect, vi } from "vitest";

// Nothing here is added to the game's scene.
const addedToScene: unknown[] = [];
vi.mock("../../../src/client/graphics/graphicsManager", () => ({
    default: { addObjectToSceneIfNotAlreadyAdded: (obj: unknown) => { addedToScene.push(obj); }, getScene: () => ({}) },
}));

import * as THREE from "three";
import "../../../src/shared/graphics/mesh/composition/instancedMeshCompositionBuilderMapDependencies";
import LightBlockMapMaterialUtil from "../../../src/client/graphics/light/util/lightBlockMapMaterialUtil";
import RoomPreviewVoxelUtil from "../../../src/client/graphics/preview/util/roomPreviewVoxelUtil";
import { ROOM_PREVIEW_VIEW_DIR } from "../../../src/client/system/clientConstants";
import BufferState from "../../../src/shared/networking/types/bufferState";
import RoomFile from "../../../src/shared/room/types/roomFile";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import RoomGenerationUtil from "../../../src/shared/room/util/roomGenerationUtil";
import SinglePlayerModeConfigMap from "../../../src/shared/singlePlayer/maps/singlePlayerModeConfigMap";
import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, NUM_VOXEL_QUADS_PER_ROOM, ROOM_EDITOR_SINGLE_PLAYER_MODE, SANDBOX_SINGLE_PLAYER_MODE,
    STOREY_FLOOR_COLLISION_LAYER, TUTORIAL_SINGLE_PLAYER_MODE }
    from "../../../src/shared/system/sharedConstants";
import Voxel from "../../../src/shared/voxel/types/voxel";
import VoxelGrid from "../../../src/shared/voxel/types/voxelGrid";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import VoxelUpdateUtil from "../../../src/shared/voxel/util/voxelUpdateUtil";
import { readSinglePlayerRoomFileBytes } from "../helpers/roomContent";

// The levels a generated room is shown as, its ceiling left out (see RoomPreviewUtil).
const STOREYS = [
    {layerMin: COLLISION_LAYER_MIN - 1, layerMax: STOREY_FLOOR_COLLISION_LAYER - 1},
    {layerMin: STOREY_FLOOR_COLLISION_LAYER, layerMax: COLLISION_LAYER_MAX - 1},
];
const WHOLE_ROOM = [{layerMin: COLLISION_LAYER_MIN - 1, layerMax: COLLISION_LAYER_MAX - 1}];

function generateGrid(): VoxelGrid
{
    return RoomGenerationUtil.generateRoom("preview", RoomTypeEnumMap.Hub).voxelGrid;
}

// Blocks over a square of the plan, numVoxels a side, from the corner at (start, start).
function addBlocks(voxels: Voxel[], start: number, numVoxels: number, layerMin: number, layerMax: number): void
{
    for (let row = start; row < start + numVoxels; ++row)
    {
        for (let col = start; col < start + numVoxels; ++col)
        {
            for (let layer = layerMin; layer <= layerMax; ++layer)
                VoxelUpdateUtil.addVoxelBlock(undefined, voxels, VoxelQueryUtil.getVoxelQuadIndex(row, col, "x", "+", layer));
        }
    }
}

function readShippedRoom(roomPath: string): RoomFile
{
    return RoomFile.decodeWithParams(new BufferState(readSinglePlayerRoomFileBytes(roomPath)), "preview") as RoomFile;
}

// The quads of a quad mesh's positions, four corners each.
function toQuads(positions: Float32Array): THREE.Vector3[][]
{
    const quads: THREE.Vector3[][] = [];
    for (let i = 0; i < positions.length; i += 12)
        quads.push([0, 3, 6, 9].map(offset => new THREE.Vector3().fromArray(positions, i + offset)));
    return quads;
}

describe("the storeys a room is shown as", () => {
    it("suit each room the game ships", () => {
        const getUpperFloorLayer = (singlePlayerMode: string) => RoomPreviewVoxelUtil.getUpperFloorLayer(
            readShippedRoom(SinglePlayerModeConfigMap[singlePlayerMode].roomPath).voxelGrid.voxels);
        expect(getUpperFloorLayer(TUTORIAL_SINGLE_PLAYER_MODE)).toBe(-1);
        expect(getUpperFloorLayer(SANDBOX_SINGLE_PLAYER_MODE)).toBe(-1);
        // (The room editor's empty room is a generated one.)
        expect(getUpperFloorLayer(ROOM_EDITOR_SINGLE_PLAYER_MODE)).toBe(STOREY_FLOOR_COLLISION_LAYER);
    });
});

describe("the faces drawn", () => {
    // A generated room with things standing in it on both storeys.
    function buildGrid(): VoxelGrid
    {
        const grid = generateGrid();
        addBlocks(grid.voxels, 10, 3, COLLISION_LAYER_MIN, 2);
        addBlocks(grid.voxels, 40, 2, COLLISION_LAYER_MIN, STOREY_FLOOR_COLLISION_LAYER - 1);
        addBlocks(grid.voxels, 20, 4, STOREY_FLOOR_COLLISION_LAYER + 1, 11);
        return grid;
    }

    function facesCamera(quadIndex: number): boolean
    {
        const sign = (VoxelQueryUtil.getVoxelQuadOrientationFromQuadIndex(quadIndex) == "+") ? 1 : -1;
        return sign * ROOM_PREVIEW_VIEW_DIR[VoxelQueryUtil.getVoxelQuadFacingAxisFromQuadIndex(quadIndex)] > 0;
    }

    it("are the room's own quads that are turned toward the camera, each with its level", () => {
        const grid = buildGrid();
        const expected = STOREYS.map(() => 0);
        for (let quadIndex = 0; quadIndex < NUM_VOXEL_QUADS_PER_ROOM; ++quadIndex)
        {
            if (!VoxelQueryUtil.isVoxelQuadVisible(grid.voxels, quadIndex) || !facesCamera(quadIndex))
                continue;
            const blockLayer = VoxelQueryUtil.getVoxelBlockCollisionLayerFromQuadIndex(quadIndex);
            ++expected[STOREYS.findIndex(level => blockLayer >= level.layerMin && blockLayer <= level.layerMax)];
        }

        const faces = RoomPreviewVoxelUtil.getFaces(grid, STOREYS);
        expect(faces.map(level => level.positions.length / 12)).toEqual(expected);
        expect(faces.map(level => level.normals.length / 12)).toEqual(expected);
        expect(faces.map(level => level.uvs.length / 8)).toEqual(expected);
        expect(expected.every(count => count > 0)).toBe(true);

        // The lower storey reaches no higher than the slab's underside, and the upper starts at the slab.
        const slabBottom = STOREY_FLOOR_COLLISION_LAYER * COLLISION_LAYER_HEIGHT;
        expect(Math.max(...toQuads(faces[0].positions).flat().map(corner => corner.y))).toBeLessThanOrEqual(slabBottom);
        expect(Math.min(...toQuads(faces[1].positions).flat().map(corner => corner.y))).toBeGreaterThanOrEqual(slabBottom);

        // As one level, the same faces.
        const whole = RoomPreviewVoxelUtil.getFaces(grid, WHOLE_ROOM);
        expect(whole[0].positions.length / 12).toBe(expected[0] + expected[1]);
    });
});

describe("a draw the room's lamps don't light", () => {
    it("reads no lamp light while it runs, and leaves the room's as it was, even if it throws", () => {
        const shader = {uniforms: {} as {[name: string]: {value: unknown}}};
        LightBlockMapMaterialUtil.bindColorUniform(shader as unknown as THREE.WebGLProgramParametersWithUniforms);
        const uniform = shader.uniforms.lightBlockMapColor;
        const unlit = uniform.value;

        const roomColor = new THREE.Data3DTexture(new Uint8Array(4), 1, 1, 1);
        const roomFlux = new THREE.Data3DTexture(new Uint8Array(4), 1, 1, 1);
        LightBlockMapMaterialUtil.setTextures(roomColor, roomFlux);
        expect(uniform.value).toBe(roomColor);
        expect(LightBlockMapMaterialUtil.drawWithoutRoomLight(() => uniform.value)).toBe(unlit);
        expect(uniform.value).toBe(roomColor);

        expect(() => LightBlockMapMaterialUtil.drawWithoutRoomLight(() => { throw new Error("no draw"); })).toThrow("no draw");
        expect(uniform.value).toBe(roomColor);
    });
});
