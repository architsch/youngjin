import NumUtil from "../../../shared/math/util/numUtil";
import { PrecipitationTypeEnumMap } from "../../../shared/room/types/precipitationType";
import RoomPrefs from "../../../shared/room/types/roomPrefs";
import RoomPrefsUtil, { MAX_ROOM_PREFS_STEP } from "../../../shared/room/util/roomPrefsUtil";
import WeatherSoundMix from "../types/weatherSoundMix";

// Rain is heard from drops this large on, as a share of the way from the smallest to the largest, and louder the larger
// they are.
export const SILENT_DROP_SIZE_SHARE = 0.18;
// How its loudness grows with the size of the drops that are heard: under 1, so that middling drops are well heard.
const DROP_SIZE_LOUDNESS_POWER = 0.6;
// What the lightest rain keeps of the loudness of the heaviest.
const LIGHTEST_RAIN_SHARE = 0.3;
// How loud each part of the rain is at its loudest.
const DROPS_LEVEL = 0.88;
const PATTER_LEVEL = 0.27;
const HISS_LEVEL = 0.36;
// On the way from the lightest rain to the heaviest: between which shares of it the drops heard one by one give way,
// the patter comes in and gives way in its turn, and the hiss comes in; and what is left of the first two in the
// heaviest rain, and of the hiss in the lightest.
const DROPS_FADE = [0.3, 0.8];
const HEAVY_DROPS_SHARE = 0.3;
const PATTER_RISE = [0.05, 0.5];
const PATTER_FADE = [0.7, 1];
const HEAVY_PATTER_SHARE = 0.6;
const HISS_RISE = [0.15, 0.75];
const LIGHT_HISS_SHARE = 0.1;
// The smallest drops that are heard, then the largest, which land deeper: how fast the drops play, and the pitch their
// hiss lies at.
const DROPS_RATE = [1.3, 0.75];
const HISS_HZ = [1900, 950];

// What the wind is like by what it carries: how loud at its strongest, the seconds a gust takes (as long as one that
// sways what falls, see PrecipitationSystem), and the pitch its rush lies at and how narrowly, in a light wind and in
// the strongest. Snow hushes it.
const WIND_BY_TYPE: {[precipitationType: number]: {level: number, gustSeconds: number, hz: number[],
    sharpness: number[]}} =
{
    [PrecipitationTypeEnumMap.None]: {level: 0.5, gustSeconds: 3, hz: [420, 950], sharpness: [0.5, 1.6]},
    [PrecipitationTypeEnumMap.Rain]: {level: 0.5, gustSeconds: 3, hz: [420, 950], sharpness: [0.5, 1.6]},
    [PrecipitationTypeEnumMap.Snow]: {level: 0.4, gustSeconds: 5, hz: [320, 640], sharpness: [0.45, 1.1]},
};
// How the wind's loudness grows with its strength: under 1, so that a light wind is heard already.
const WIND_LOUDNESS_POWER = 0.65;
// The share of the wind's loudness that comes and goes with its gusts, in a steady wind and in the most wavering.
const GUST_DEPTH = [0.1, 0.8];
// How many times as often gusts come in a steady wind and in the most wavering, and in a light wind and in the
// strongest.
const WAVERING_GUST_RATE = [0.6, 1.7];
const STRONG_GUST_RATE = [0.8, 1.3];

const RAIN: RoomPrefs = {...RoomPrefsUtil.decode(""), precipitationType: PrecipitationTypeEnumMap.Rain};
const LIGHTEST_RAINFALL = getRainfall({...RAIN, precipitationDensityStep: 0, precipitationFallSpeedStep: 0});
const HEAVIEST_RAINFALL = getRainfall({...RAIN, precipitationDensityStep: MAX_ROOM_PREFS_STEP,
    precipitationFallSpeedStep: MAX_ROOM_PREFS_STEP});

// How a room's settings sound: its wind, whatever falls, and its rain. Snow lands without a sound.
const WeatherSoundMixUtil =
{
    // Undefined for a room with nothing to hear: no wind, and no rain of drops large enough.
    get: (prefs: RoomPrefs): WeatherSoundMix | undefined =>
    {
        const strength = RoomPrefsUtil.getWindStrength(prefs);
        const waver = RoomPrefsUtil.getWindWaver(prefs);
        const wind = WIND_BY_TYPE[prefs.precipitationType] ?? WIND_BY_TYPE[PrecipitationTypeEnumMap.None];
        const sizeShare = NumUtil.normalizeInRange(prefs.precipitationSizeStep, 0, MAX_ROOM_PREFS_STEP);
        // Of the drops that are heard, how large these are.
        const heardSize = NumUtil.clampInRange((sizeShare - SILENT_DROP_SIZE_SHARE) / (1 - SILENT_DROP_SIZE_SHARE), 0, 1);
        const rains = prefs.precipitationType == PrecipitationTypeEnumMap.Rain && heardSize > 0;
        if (strength <= 0 && !rains)
            return undefined;

        const heaviness = NumUtil.clampInRange(
            Math.log(getRainfall(prefs) / LIGHTEST_RAINFALL) / Math.log(HEAVIEST_RAINFALL / LIGHTEST_RAINFALL), 0, 1);
        const rainLevel = rains
            ? Math.pow(heardSize, DROP_SIZE_LOUDNESS_POWER) * between([LIGHTEST_RAIN_SHARE, 1], heaviness) : 0;
        const windSharpness = between(wind.sharpness, strength);
        return {
            // A narrower rush lets less of the noise through, which is made up for.
            windLevel: wind.level * Math.pow(strength, WIND_LOUDNESS_POWER) * Math.sqrt(windSharpness / wind.sharpness[0]),
            windHz: betweenPitches(wind.hz, strength),
            windSharpness,
            gustDepth: between(GUST_DEPTH, waver),
            gustHz: between(WAVERING_GUST_RATE, waver) * between(STRONG_GUST_RATE, strength) / wind.gustSeconds,
            dropsLevel: DROPS_LEVEL * rainLevel * between([1, HEAVY_DROPS_SHARE], easeBetween(DROPS_FADE, heaviness)),
            patterLevel: PATTER_LEVEL * rainLevel * easeBetween(PATTER_RISE, heaviness)
                * between([1, HEAVY_PATTER_SHARE], easeBetween(PATTER_FADE, heaviness)),
            hissLevel: HISS_LEVEL * rainLevel * between([LIGHT_HISS_SHARE, 1], easeBetween(HISS_RISE, heaviness)),
            dropsRate: between(DROPS_RATE, heardSize),
            hissHz: betweenPitches(HISS_HZ, heardSize),
        };
    },
    hasWind: (mix: WeatherSoundMix): boolean =>
    {
        return mix.windLevel > 0;
    },
    hasRain: (mix: WeatherSoundMix): boolean =>
    {
        return mix.dropsLevel > 0 || mix.patterLevel > 0 || mix.hissLevel > 0;
    },
}

// Drops coming down on a unit of ground each second.
function getRainfall(prefs: RoomPrefs): number
{
    return RoomPrefsUtil.getPrecipitationDensity(prefs) * RoomPrefsUtil.getPrecipitationFallSpeed(prefs);
}

function between([from, to]: number[], share: number): number
{
    return from + (to - from) * share;
}

// Pitches are judged in ratios.
function betweenPitches([from, to]: number[], share: number): number
{
    return from * Math.pow(to / from, share);
}

// From 0 at the first share to 1 at the second, eased at both ends.
function easeBetween([from, to]: number[], share: number): number
{
    const t = NumUtil.clampInRange((share - from) / (to - from), 0, 1);
    return t * t * (3 - 2 * t);
}

export default WeatherSoundMixUtil;
