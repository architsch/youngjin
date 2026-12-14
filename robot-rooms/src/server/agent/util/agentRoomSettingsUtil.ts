import Room from "../../../shared/room/types/room";
import RoomPrefs from "../../../shared/room/types/roomPrefs";
import RoomPrefsUtil, { MAX_ROOM_PREFS_STEP } from "../../../shared/room/util/roomPrefsUtil";
import ColorUtil from "../../../shared/math/util/colorUtil";
import { ATMOSPHERE_COLOR_PALETTE_NAME, LIGHT_COLOR_PALETTE_NAME } from "../../../shared/system/sharedConstants";
import AgentUserContext from "../types/agentUserContext";
import AgentRoomSettings from "../types/agentRoomSettings";
import AgentRoomUtil from "./agentRoomUtil";

// A setting: a color from a palette, or a level (a step of the room's prefs, told as 0 to 100).
type Setting = {pref: keyof RoomPrefs, palette?: string};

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
};

// How a room looks, as its owner sets it in the browser's customize-room panel, by the same names.
const AgentRoomSettingsUtil =
{
    look: (ctx: AgentUserContext): object =>
    {
        const room = AgentRoomUtil.getCurrentRoom(ctx);
        if (room == undefined)
            return {error: "You aren't in a room."};
        return {settings: describe(room), note: "Levels run from 0 to 100."};
    },
}

function describe(room: Room): AgentRoomSettings
{
    const prefs = RoomPrefsUtil.decode(room.prefs);
    const settings: AgentRoomSettings = {texture_pack: room.texturePackPath};
    for (const [group, groupSettings] of Object.entries(SETTINGS))
    {
        settings[group] = Object.fromEntries(Object.entries(groupSettings).map(([name, setting]) => [name,
            setting.palette != undefined ? toHex(setting.palette, prefs[setting.pref])
                : Math.round(prefs[setting.pref] * 100 / MAX_ROOM_PREFS_STEP)]));
    }
    return settings;
}

function toHex(palette: string, index: number): string
{
    return ColorUtil.rgbToHex(ColorUtil.paletteIndexToRGB(palette, index));
}

export default AgentRoomSettingsUtil;
