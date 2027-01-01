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

// The two materials' own that are drawn by roomSolidShader.
const nearUniforms = {
    roomNearCenter: {value: RoomExposureUtil.getNearRegion().center},
    roomNearHalfSize: {value: RoomExposureUtil.getNearRegion().halfSize},
};
const plainViewUniform = {value: ROOM_SOLID_VIEW.cover};

const RoomSolidMaterialUtil =
{
    uniforms,

    bindCellUniforms: (shader: THREE.WebGLProgramParametersWithUniforms): void =>
    {
        Object.assign(shader.uniforms, uniforms);
    },
    // Draws the shell as the room's own faces are drawn, by the material of those.
    createSurfaceMaterial: <T extends THREE.Material>(roomMaterial: T): T =>
    {
        const material = roomMaterial.clone();
        install(material, "RoomSolidSurface", {value: ROOM_SOLID_VIEW.shell}, roomMaterial);
        return material;
    },
    // Draws the cover, or the faces seen from within, in the outside's color (see setPlainView).
    createPlainMaterial: (): THREE.MeshBasicMaterial =>
    {
        const material = createOutsideColorMaterial();
        material.side = THREE.DoubleSide;
        material.polygonOffset = true;
        install(material, "RoomSolidPlain", plainViewUniform);
        return material;
    },
    createLiningMaterial: (): THREE.MeshBasicMaterial =>
    {
        return createOutsideColorMaterial();
    },
    // Some of the room's own faces lie in the same place. The cover goes in front of its roof, and what is seen from within
    // behind its ceiling.
    setPlainView: (material: THREE.Material, cameraIsInside: boolean): void =>
    {
        plainViewUniform.value = cameraIsInside ? ROOM_SOLID_VIEW.within : ROOM_SOLID_VIEW.cover;
        material.polygonOffsetFactor = cameraIsInside ? 1 : -1;
        material.polygonOffsetUnits = cameraIsInside ? 4 : -4;
    },
}

function createOutsideColorMaterial(): THREE.MeshBasicMaterial
{
    const material = new THREE.MeshBasicMaterial({fog: false});
    material.color = uniforms.roomOutsideColor.value;
    return material;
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
