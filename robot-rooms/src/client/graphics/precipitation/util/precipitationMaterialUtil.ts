import * as THREE from "three";
import LightBlockMapMaterialUtil from "../../light/util/lightBlockMapMaterialUtil";
import RoomSolidMaterialUtil from "../../solid/util/roomSolidMaterialUtil";
import AtmosphereMaterialUtil from "../../util/atmosphereMaterialUtil";
import { MAX_PRECIPITATION_STREAMS } from "../../shaders/precipitationShader";

// The precipitation material's uniforms, each under its name in the shader (see precipitationShader, which says what
// each holds), filled in by PrecipitationSystem. Apart from it so MaterialConstructorMap can bind them without an
// import cycle. Holders are never replaced: three.js re-reads "value" each frame.
const uniforms = {
    precipitationCycle: {value: new THREE.Vector4(0, 0, 1, 0)},
    precipitationFall: {value: new THREE.Vector4(0, 0, 1, 0)},
    precipitationLook: {value: new THREE.Vector3()},
    precipitationColor: {value: new THREE.Color()},
    precipitationSway: {value: new THREE.Vector4()},
    precipitationSwayRate: {value: new THREE.Vector4()},
    precipitationSwayReach: {value: new THREE.Vector2()},
    precipitationView: {value: new THREE.Vector3(1, 1, 1)},
    precipitationCover: {value: null as THREE.Texture | null},
    precipitationRoofShown: {value: false},
    precipitationStreamCount: {value: 0},
    precipitationStreamMin: {value: new Float32Array(4 * MAX_PRECIPITATION_STREAMS)},
    precipitationStreamMax: {value: new Float32Array(4 * MAX_PRECIPITATION_STREAMS)},
    precipitationStreamFace: {value: new Float32Array(4 * MAX_PRECIPITATION_STREAMS)},
    precipitationStreamWay: {value: new Float32Array(4 * MAX_PRECIPITATION_STREAMS)},
};

const PrecipitationMaterialUtil =
{
    uniforms,
    bindUniforms: (shader: THREE.WebGLProgramParametersWithUniforms): void =>
    {
        Object.assign(shader.uniforms, uniforms);
        // What falls reads the lamp field in the vertex stage, where fog thins it as well.
        LightBlockMapMaterialUtil.bindColorUniform(shader);
        AtmosphereMaterialUtil.bindAirUniform(shader);
        RoomSolidMaterialUtil.bindCellUniforms(shader);
    },
}

export default PrecipitationMaterialUtil;
