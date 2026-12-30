import * as THREE from "three";
import NumUtil from "../../../../shared/math/util/numUtil";
import { MAX_ROOM_Y } from "../../../../shared/system/sharedConstants";
import { getLightLuminance } from "./lightBlockPropagationUtil";
import LightBlockMapMaterialUtil from "./lightBlockMapMaterialUtil";

// How much of its hue the sky keeps as light: daylight is paler than the sky it comes from.
const HUE_SHARE = 0.6;

// How much of the sky its clouds cover, on average.
const CLOUD_COVER = 0.5;

// How far over the room the head light yields to the sky in full: no higher than the eyes of whoever stands up there.
const HEAD_LIGHT_FULL_HEIGHT = 2;

const skyLight = new THREE.Color(0, 0, 0);
const greyTemp = new THREE.Color();

// The light of a room's sky, on whatever is over the room: its roof, and whoever is up there (see lightBlockMapGLSL).
const SkyLightUtil =
{
    // A face sends on 1/PI of the light that falls on it, and the sky is drawn unlit, so times PI a white face turned
    // straight up comes out as bright as the sky.
    setSky: (skyColor: THREE.Color, cloudColor: THREE.Color, cloudOpacity: number): void =>
    {
        skyLight.copy(skyColor).lerp(cloudColor, CLOUD_COVER * cloudOpacity);
        const luminance = getLightLuminance(skyLight.r, skyLight.g, skyLight.b);
        skyLight.lerp(greyTemp.setRGB(luminance, luminance, luminance, THREE.LinearSRGBColorSpace), 1 - HUE_SHARE);
        skyLight.multiplyScalar(Math.PI);
        LightBlockMapMaterialUtil.setSkyLight(skyLight);
    },
    // Adds what of it is around a height to the light the head light yields to (see PlayerCamera).
    addNearbyLight: (worldY: number, outLight: THREE.Color): void =>
    {
        const share = NumUtil.normalizeInRange(worldY, MAX_ROOM_Y, MAX_ROOM_Y + HEAD_LIGHT_FULL_HEIGHT);
        outLight.r += share * skyLight.r;
        outLight.g += share * skyLight.g;
        outLight.b += share * skyLight.b;
    },
}

export default SkyLightUtil;
