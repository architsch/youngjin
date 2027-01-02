import Room from "../../../shared/room/types/room";
import RoomPrefs from "../../../shared/room/types/roomPrefs";
import RoomPrefsUtil, { MAX_ROOM_PREFS_STEP } from "../../../shared/room/util/roomPrefsUtil";
import { OpenAreaExposureEnumMap } from "../../../shared/room/types/openAreaExposure";
import { PrecipitationTypeEnumMap } from "../../../shared/room/types/precipitationType";
import { RoomOutsideEnumMap } from "../../../shared/room/types/roomOutside";
import ColorUtil from "../../../shared/math/util/colorUtil";
import { ATMOSPHERE_COLOR_PALETTE_NAME, LIGHT_COLOR_PALETTE_NAME, OUTSIDE_COLOR_PALETTE_NAME }
    from "../../../shared/system/sharedConstants";
import AgentUserContext from "../types/agentUserContext";
import AgentRoomSettings from "../types/agentRoomSettings";
import AgentRoomUtil from "./agentRoomUtil";

// A setting: a color from a palette, one of a few kinds (told by its name in their map, in lower case), a number of
// blocks, or a level (a step of the room's prefs, told as 0 to 100).
type Setting = {pref: keyof RoomPrefs, palette?: string, kinds?: Record<string, number>, isInBlocks?: boolean};

// The customize-room panel's sections and their settings, by the names it shows them under (the hub order and the
// description are an admin's, and left out: look gives the description).
const SETTINGS: {[group: string]: {[setting: string]: Setting}} = {
    ambient_light: {
        color: {pref: "ambientColorIndex", palette: LIGHT_COLOR_PALETTE_NAME},
        strength: {pref: "ambientIntensityStep"},
    },
    head_light: {
        color: {pref: "headLightColorIndex", palette: LIGHT_COLOR_PALETTE_NAME},
        power: {pref: "headLightPowerStep"},
        range: {pref: "headLightRangeStep"},
    },
    fog: {
        color: {pref: "fogColorIndex", palette: ATMOSPHERE_COLOR_PALETTE_NAME},
        near: {pref: "fogNearStep"},
        far: {pref: "fogFarStep"},
    },
    smoke: {
        strength: {pref: "fogSmokeAmplitudeStep"},
        scale: {pref: "fogSmokeScaleStep"},
        speed: {pref: "fogSmokeSpeedStep"},
        drift: {pref: "fogSmokeDriftStep"},
        rise: {pref: "fogSmokeRiseStep"},
    },
    sky: {
        color: {pref: "skyColorIndex", palette: ATMOSPHERE_COLOR_PALETTE_NAME},
        cloud_color: {pref: "cloudColorIndex", palette: ATMOSPHERE_COLOR_PALETTE_NAME},
        cloud_strength: {pref: "cloudOpacityStep"},
        cloud_scale: {pref: "cloudScaleStep"},
        cloud_softness: {pref: "cloudSoftnessStep"},
        cloud_speed: {pref: "cloudSpeedStep"},
    },
    ground: {
        color: {pref: "groundColorIndex", palette: ATMOSPHERE_COLOR_PALETTE_NAME},
        peaks: {pref: "groundPeakColorIndex", palette: ATMOSPHERE_COLOR_PALETTE_NAME},
        opacity: {pref: "groundSolidityStep"},
        scale: {pref: "groundScaleStep"},
        softness: {pref: "groundSoftnessStep"},
    },
    rain_snow: {
        type: {pref: "precipitationType", kinds: PrecipitationTypeEnumMap},
        color: {pref: "precipitationColorIndex", palette: ATMOSPHERE_COLOR_PALETTE_NAME},
        size: {pref: "precipitationSizeStep"},
        density: {pref: "precipitationDensityStep"},
        fall_speed: {pref: "precipitationFallSpeedStep"},
        wind_speed: {pref: "windSpeedStep"},
        wind_direction: {pref: "windDirectionStep"},
        turbulence: {pref: "windTurbulenceStep"},
    },
    edit_view: {
        open_areas: {pref: "openAreaExposure", kinds: OpenAreaExposureEnumMap},
        near_selection_clear_range: {pref: "nearSelectionClearRange", isInBlocks: true},
        outside: {pref: "outside", kinds: RoomOutsideEnumMap},
        outside_color: {pref: "outsideColorIndex", palette: OUTSIDE_COLOR_PALETTE_NAME},
    },
};

// How a room looks, as its owner sets it in the browser's customize-room panel, by the same names.
const AgentRoomSettingsUtil =
{
    look: (ctx: AgentUserContext): object =>
    {
        const room = AgentRoomUtil.getCurrentRoom(ctx);
        if (room == undefined)
            return {error: "You aren't in a room."};
        return {settings: describe(room),
            note: "Levels run from 0 to 100. near_selection_clear_range is a number of blocks."};
    },
}

function describe(room: Room): AgentRoomSettings
{
    const prefs = RoomPrefsUtil.decode(room.prefs);
    const settings: AgentRoomSettings = {texture_pack: room.texturePackPath};
    // The panel leaves out how anything would fall while nothing does, and the outside's color while nothing is drawn in
    // it, and so does this.
    const leftOut: Setting[] = [];
    if (prefs.precipitationType == PrecipitationTypeEnumMap.None)
        leftOut.push(SETTINGS.rain_snow.color, SETTINGS.rain_snow.size, SETTINGS.rain_snow.density, SETTINGS.rain_snow.fall_speed);
    if (!RoomPrefsUtil.outsideColorIsUsed(prefs))
        leftOut.push(SETTINGS.edit_view.outside_color);
    for (const [group, groupSettings] of Object.entries(SETTINGS))
    {
        settings[group] = Object.fromEntries(Object.entries(groupSettings)
            .filter(([, setting]) => !leftOut.includes(setting))
            .map(([name, setting]) => [name, tell(setting, prefs[setting.pref])]));
    }
    return settings;
}

function tell(setting: Setting, value: number): string | number
{
    if (setting.palette != undefined)
        return toHex(setting.palette, value);
    if (setting.kinds != undefined)
        return (Object.keys(setting.kinds).find(kind => setting.kinds![kind] == value) ?? "").toLowerCase();
    if (setting.isInBlocks)
        return value;
    return Math.round(value * 100 / MAX_ROOM_PREFS_STEP);
}

function toHex(palette: string, index: number): string
{
    return ColorUtil.rgbToHex(ColorUtil.paletteIndexToRGB(palette, index));
}

export default AgentRoomSettingsUtil;
