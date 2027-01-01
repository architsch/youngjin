import * as THREE from "three";
import { MAX_ROOM_Y } from "../../../../shared/system/sharedConstants";
import RoomExposureUtil from "../../../voxel/util/roomExposureUtil";
import installRoomSolidShader, { ROOM_SOLID_VIEW } from "../../shaders/roomSolidShader";
import RoomCellMap from "../maps/roomCellMap";

// What shaders read of the room's grid and of what is outside it, each under its name there (see roomCellGLSL), filled in
// by RoomSolidSystem. Apart from it so that the sky and what falls can bind them without an import cycle. Holders are
// never replaced: three.js re-reads "value" each frame.
const uniforms = {
    roomCells: {value: RoomCellMap.texture},
    roomCellsTop: {value: MAX_ROOM_Y},
    roomOutsideIsPlain: {value: false},
    roomOutsideColor: {value: new THREE.Color(0, 0, 0)},
};

// The two materials' own (see roomSolidShader).
const nearUniforms = {
    roomNearCenter: {value: RoomExposureUtil.getNearRegion().center},
    roomNearHalfSize: {value: RoomExposureUtil.getNearRegion().halfSize},
};
const faceViewUniform = {value: ROOM_SOLID_VIEW.shell};

const RoomSolidMaterialUtil =
{
    uniforms,
    faceViewUniform,

    bindCellUniforms: (shader: THREE.WebGLProgramParametersWithUniforms): void =>
    {
        Object.assign(shader.uniforms, uniforms);
    },
    // Draws the faces as the room's own are drawn, by the material of those. The far ones are seen from within, behind
    // those of the room that lie in the same place, once its polygonOffset is on (see RoomSolidSystem).
    createFaceMaterial: <T extends THREE.Material>(roomMaterial: T): T =>
    {
        const material = roomMaterial.clone();
        material.side = THREE.DoubleSide;
        material.polygonOffsetFactor = 1;
        material.polygonOffsetUnits = 4;
        install(material, "RoomSolidFaces", faceViewUniform, roomMaterial);
        return material;
    },
    // Draws them in the outside's color, in front of the room's roof, which lies in the same place.
    createPlainMaterial: (): THREE.MeshBasicMaterial =>
    {
        const material = new THREE.MeshBasicMaterial({fog: false, side: THREE.DoubleSide});
        material.color = uniforms.roomOutsideColor.value;
        material.polygonOffset = true;
        material.polygonOffsetFactor = -1;
        material.polygonOffsetUnits = -4;
        install(material, "RoomSolidPlain", {value: ROOM_SOLID_VIEW.cover});
        return material;
    },
}

function install(material: THREE.Material, cacheKey: string, view: {value: number}, base?: THREE.Material): void
{
    material.onBeforeCompile = (shader, renderer) =>
    {
        base?.onBeforeCompile(shader, renderer);
        RoomSolidMaterialUtil.bindCellUniforms(shader);
        Object.assign(shader.uniforms, nearUniforms, {roomSolidView: view});
        installRoomSolidShader(shader);
    };
    // onBeforeCompile changes don't affect three.js's cache key (see MaterialFactory).
    material.customProgramCacheKey = () => cacheKey;
}

export default RoomSolidMaterialUtil;
