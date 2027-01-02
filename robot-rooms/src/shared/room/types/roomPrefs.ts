// A room's stored settings: its atmosphere (lamps themselves are contents), plus the hub balancer's
// ordering. All fields are small integer steps or palette indices, so the whole thing encodes to a
// short string on the room (see RoomPrefsUtil and @docs/graphics/lighting.md).
export default interface RoomPrefs
{
    // Ambient color ("Light" palette) and strength step.
    ambientColorIndex: number;
    ambientIntensityStep: number;

    // Head light color ("Light" palette), power, and range (reach and falloff together; see HeadLightUtil).
    headLightColorIndex: number;
    headLightPowerStep: number;
    headLightRangeStep: number;

    // Fog color ("Atmosphere" palette) and near/far distance steps. Also layered over the sky (see the sky shader).
    fogColorIndex: number;
    fogNearStep: number;
    fogFarStep: number;

    // Smoke (uneven fog density in 3D): strength (0 = plain fog), scale, speed (world units, independent
    // of scale), drift bearing and rise.
    fogSmokeAmplitudeStep: number;
    fogSmokeScaleStep: number;
    fogSmokeSpeedStep: number;
    fogSmokeDriftStep: number;
    fogSmokeRiseStep: number;

    // Sky color ("Atmosphere" palette), separate from the fog color. Missing values fall back to the fog color
    // (see RoomPrefsUtil).
    skyColorIndex: number;

    // Clouds: color ("Atmosphere" palette), opacity (0 = clear), scale, edge softness, and angular speed
    // (independent of scale).
    cloudColorIndex: number;
    cloudOpacityStep: number;
    cloudScaleStep: number;
    cloudSoftnessStep: number;
    cloudSpeedStep: number;

    // Ground below the horizon (sky only): low and peak colors ("Atmosphere" palette), scale, solidity (how
    // slowly it fades into the air; never opaque at the horizon), and slope softness.
    groundColorIndex: number;
    groundPeakColorIndex: number;
    groundScaleStep: number;
    groundSolidityStep: number;
    groundSoftnessStep: number;

    // Rain or snow (see PrecipitationTypeEnumMap; none by default): its color ("Atmosphere" palette), a drop's or a
    // flake's size, how many fill the air, and how fast they fall. Each step is read on the scale of what falls (see
    // RoomPrefsUtil).
    precipitationType: number;
    precipitationColorIndex: number;
    precipitationSizeStep: number;
    precipitationDensityStep: number;
    precipitationFallSpeedStep: number;

    // The room's wind, whether or not anything falls (none by default): its speed, its bearing, and how much it
    // wavers. It is heard (see WeatherSoundSystem), and carries what falls across the ground.
    windSpeedStep: number;
    windDirectionStep: number;
    windTurbulenceStep: number;

    // How the room is seen while it is edited: which of its open areas (see OpenAreaExposureEnumMap), what is outside it
    // (see RoomOutsideEnumMap), the color of an outside that is one and of whatever blocks are cut through to see the
    // selection ("Outside" palette), and how many blocks from the selection nothing is hidden for being near the line
    // of sight (see OrbitOcclusionHider).
    openAreaExposure: number;
    outside: number;
    outsideColorIndex: number;
    nearSelectionClearRange: number;

    // Hubs only: where this one stands in the order the balancer fills hubs, smallest first (see
    // RoomPickerUtil). Other room types carry it and never have it read.
    initialJoinPriority: number;
}
