import ColorUtil from "../../math/util/colorUtil";
import { ATMOSPHERE_COLOR_PALETTE_NAME } from "../../system/sharedConstants";
import { PrecipitationTypeEnumMap } from "../types/precipitationType";
import ProceduralRoomBuild from "../types/proceduralRoomBuild";
import RoomPrefs from "../types/roomPrefs";
import RoomGenerationUtil from "./roomGenerationUtil";
import { MAX_ROOM_PREFS_STEP } from "./roomPrefsUtil";

// How far apart the strongest and the weakest channel of a drawn color are at most, of a channel's whole range: farther,
// and a whole sky, fog or land of it is garish.
const MAX_COLORFULNESS = 0.36;

const ProceduralRoomPrefsUtil =
{
    // A procedural room's settings, drawn each by itself, so that one room after another shows what they do, but each from
    // the middle of what it takes: plain to see, and in nobody's way. The two lights are a new room's, by which the lamps
    // and the rest show as they do in any room, and so is how it is seen while it is edited, which suits a room this open.
    // It always rains or snows, into the holes in its ceiling (see ProceduralRoomSkylightUtil).
    draw: (build: ProceduralRoomBuild): RoomPrefs =>
    {
        const {rand} = build;
        const drawStep = (least: number, most: number) => rand.randomInt(least, most + 1);
        const {ambientColorIndex, ambientIntensityStep, headLightColorIndex, headLightPowerStep, headLightRangeStep,
            openAreaExposure, outside, outsideColorIndex, nearSelectionClearRange,
            initialJoinPriority} = RoomGenerationUtil.getPrefs();
        const skyColorIndex = drawColor(build, 0.4, 0.95);
        const groundColorIndex = drawColor(build, 0.1, 0.6);
        return {
            ambientColorIndex,
            ambientIntensityStep,
            headLightColorIndex,
            headLightPowerStep,
            headLightRangeStep,
            fogColorIndex: drawColor(build, 0.4, 0.95),
            fogNearStep: drawStep(20, 45),
            fogFarStep: drawStep(70, MAX_ROOM_PREFS_STEP),
            fogSmokeAmplitudeStep: drawStep(15, 50),
            fogSmokeScaleStep: drawStep(35, 75),
            fogSmokeSpeedStep: drawStep(10, 40),
            fogSmokeDriftStep: drawStep(0, MAX_ROOM_PREFS_STEP),
            fogSmokeRiseStep: drawStep(30, 75),
            skyColorIndex,
            cloudColorIndex: drawColor(build, 0.75, 1, skyColorIndex),
            cloudOpacityStep: drawStep(35, 85),
            cloudScaleStep: drawStep(35, 75),
            cloudSoftnessStep: drawStep(30, 80),
            cloudSpeedStep: drawStep(15, 50),
            groundColorIndex,
            groundPeakColorIndex: drawColor(build, 0.1, 0.8, groundColorIndex),
            groundScaleStep: drawStep(25, 65),
            groundSolidityStep: drawStep(40, 80),
            groundSoftnessStep: drawStep(35, 80),
            precipitationType: rand.pick([PrecipitationTypeEnumMap.Rain, PrecipitationTypeEnumMap.Snow]),
            precipitationColorIndex: drawColor(build, 0.7, 1),
            precipitationSizeStep: drawStep(55, 80),
            precipitationDensityStep: drawStep(60, 85),
            precipitationFallSpeedStep: drawStep(35, 65),
            windSpeedStep: drawStep(0, 45),
            windDirectionStep: drawStep(0, MAX_ROOM_PREFS_STEP),
            windTurbulenceStep: drawStep(10, 60),
            openAreaExposure,
            outside,
            outsideColorIndex,
            nearSelectionClearRange,
            initialJoinPriority,
        };
    },
}

// One of the atmosphere's colors that are quiet enough, and as light as asked for, of 1, but for the one it is seen
// against; any of them where none is.
function drawColor({rand}: ProceduralRoomBuild, leastLightness: number, mostLightness: number,
    seenAgainst?: number): number
{
    const all = Array.from({length: ColorUtil.getPaletteSize(ATMOSPHERE_COLOR_PALETTE_NAME)}, (_, colorIndex) => colorIndex);
    const fit = all.filter(colorIndex => {
        const {x, y, z} = ColorUtil.paletteIndexToRGB(ATMOSPHERE_COLOR_PALETTE_NAME, colorIndex);
        const lightness = (0.299 * x + 0.587 * y + 0.114 * z) / 255;
        return colorIndex != seenAgainst && Math.max(x, y, z) - Math.min(x, y, z) <= 255 * MAX_COLORFULNESS
            && lightness >= leastLightness && lightness <= mostLightness;
    });
    return rand.pick((fit.length > 0) ? fit : all);
}

export default ProceduralRoomPrefsUtil;
