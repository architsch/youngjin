/** Room prefs: a room's atmosphere and a hub's join priority, as they are stored and as older versions stored them. */
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import RoomPrefsUtil, { MAX_NEAR_SELECTION_CLEAR_RANGE, MAX_ROOM_INITIAL_JOIN_PRIORITY, MAX_ROOM_PREFS_STEP }
    from "../../../src/shared/room/util/roomPrefsUtil";
import RoomPrefs from "../../../src/shared/room/types/roomPrefs";
import { OpenAreaExposureEnumMap } from "../../../src/shared/room/types/openAreaExposure";
import { PrecipitationTypeEnumMap } from "../../../src/shared/room/types/precipitationType";
import { RoomOutsideEnumMap } from "../../../src/shared/room/types/roomOutside";
import ColorUtil from "../../../src/shared/math/util/colorUtil";
import StringUtil from "../../../src/shared/math/util/stringUtil";
import { ColorPaletteMap } from "../../../src/shared/math/maps/colorPaletteMap";
import LightPaletteVersionMigration from "../../../src/shared/math/versionMigration/lightPaletteVersionMigration";
import AtmospherePaletteVersionMigration
    from "../../../src/shared/math/versionMigration/atmospherePaletteVersionMigration";
import RoomPrefsVersionMigration, { CLOUD_COLOR_CHAR_INDEX as CLOUD_CHAR, FOG_COLOR_CHAR_INDEX as FOG_CHAR,
    GROUND_COLOR_CHAR_INDEX as GROUND_CHAR, GROUND_PEAK_COLOR_CHAR_INDEX as GROUND_PEAK_CHAR, SKY_COLOR_CHAR_INDEX as SKY_CHAR }
    from "../../../src/shared/room/versionMigration/roomPrefsVersionMigration";
import { ATMOSPHERE_COLOR_PALETTE_NAME, LIGHT_COLOR_PALETTE_NAME, OUTSIDE_COLOR_PALETTE_NAME }
    from "../../../src/shared/system/sharedConstants";

// Every encodable character, so decoding is exercised over its whole domain.
const prefsStrings = fc.array(fc.integer({min: 33, max: 126}), {maxLength: 38})
    .map(codes => codes.map(code => String.fromCharCode(code)).join(""));

// Any string: a stored value is whatever the document holds, not what this version wrote.
const arbitraryStrings = fc.string({maxLength: 20});

const steps = fc.integer({min: 0, max: MAX_ROOM_PREFS_STEP});

function arbitraryPrefs(): fc.Arbitrary<RoomPrefs>
{
    return fc.record({
        ambientColorIndex: fc.integer({min: 0,
            max: ColorUtil.getPaletteSize(LIGHT_COLOR_PALETTE_NAME) - 1}),
        ambientIntensityStep: steps,
        headLightColorIndex: fc.integer({min: 0,
            max: ColorUtil.getPaletteSize(LIGHT_COLOR_PALETTE_NAME) - 1}),
        headLightPowerStep: steps,
        headLightRangeStep: steps,
        fogColorIndex: fc.integer({min: 0,
            max: ColorUtil.getPaletteSize(ATMOSPHERE_COLOR_PALETTE_NAME) - 1}),
        fogNearStep: steps,
        fogFarStep: steps,
        skyColorIndex: fc.integer({min: 0,
            max: ColorUtil.getPaletteSize(ATMOSPHERE_COLOR_PALETTE_NAME) - 1}),
        cloudColorIndex: fc.integer({min: 0,
            max: ColorUtil.getPaletteSize(ATMOSPHERE_COLOR_PALETTE_NAME) - 1}),
        cloudOpacityStep: steps,
        cloudScaleStep: steps,
        cloudSoftnessStep: steps,
        cloudSpeedStep: steps,
        groundColorIndex: fc.integer({min: 0,
            max: ColorUtil.getPaletteSize(ATMOSPHERE_COLOR_PALETTE_NAME) - 1}),
        groundPeakColorIndex: fc.integer({min: 0,
            max: ColorUtil.getPaletteSize(ATMOSPHERE_COLOR_PALETTE_NAME) - 1}),
        groundScaleStep: steps,
        groundSolidityStep: steps,
        groundSoftnessStep: steps,
        fogSmokeAmplitudeStep: steps,
        fogSmokeScaleStep: steps,
        fogSmokeSpeedStep: steps,
        fogSmokeDriftStep: steps,
        fogSmokeRiseStep: steps,
        precipitationType: fc.constantFrom(...Object.values(PrecipitationTypeEnumMap)),
        precipitationColorIndex: fc.integer({min: 0,
            max: ColorUtil.getPaletteSize(ATMOSPHERE_COLOR_PALETTE_NAME) - 1}),
        precipitationSizeStep: steps,
        precipitationDensityStep: steps,
        precipitationFallSpeedStep: steps,
        windSpeedStep: steps,
        windDirectionStep: steps,
        windTurbulenceStep: steps,
        openAreaExposure: fc.constantFrom(...Object.values(OpenAreaExposureEnumMap)),
        outside: fc.constantFrom(...Object.values(RoomOutsideEnumMap)),
        outsideColorIndex: fc.integer({min: 0,
            max: ColorUtil.getPaletteSize(OUTSIDE_COLOR_PALETTE_NAME) - 1}),
        nearSelectionClearRange: fc.integer({min: 0, max: MAX_NEAR_SELECTION_CLEAR_RANGE}),
        initialJoinPriority: fc.integer({min: 0, max: MAX_ROOM_INITIAL_JOIN_PRIORITY}),
    });
}

describe("room prefs encoding", () => {
    it("brings a room's settings back exactly as they were stored", () => {
        fc.assert(fc.property(arbitraryPrefs(), (prefs) => {
            expect(RoomPrefsUtil.decode(RoomPrefsUtil.encode(prefs))).toEqual(prefs);
        }));
    });

    it("reads a room back from any string at all", () => {
        fc.assert(fc.property(arbitraryStrings, (raw) => {
            const prefs = RoomPrefsUtil.decode(raw);
            expect(Number.isInteger(prefs.headLightPowerStep)).toBe(true);
            expect(prefs.headLightPowerStep).toBeGreaterThanOrEqual(0);
            expect(prefs.headLightPowerStep).toBeLessThanOrEqual(MAX_ROOM_PREFS_STEP);
            expect(prefs.ambientColorIndex).toBeLessThan(
                ColorUtil.getPaletteSize(LIGHT_COLOR_PALETTE_NAME));
            expect(prefs.headLightColorIndex).toBeLessThan(
                ColorUtil.getPaletteSize(LIGHT_COLOR_PALETTE_NAME));
            expect(prefs.fogColorIndex).toBeLessThan(
                ColorUtil.getPaletteSize(ATMOSPHERE_COLOR_PALETTE_NAME));
            expect(prefs.skyColorIndex).toBeLessThan(
                ColorUtil.getPaletteSize(ATMOSPHERE_COLOR_PALETTE_NAME));
        }));
    });
});

describe("a room that has said nothing", () => {
    // An empty string (every room before prefs existed) must decode to exactly how those rooms looked.
    const defaults = RoomPrefsUtil.decode("");

    it("is what a shorter string from some other version decodes to as well", () => {
        // Missing trailing fields fall back to defaults, so the format extends without versioning.
        const partial = RoomPrefsUtil.decode(RoomPrefsUtil.encode(defaults).substring(0, 2));
        expect(partial).toEqual(defaults);
    });
});

const defaultPrefs = RoomPrefsUtil.decode("");

describe("the palettes a room's lighting is drawn from", () => {
    it("carries a light chosen when each hue came at six saturations to the nearest color left", () => {
        const carried = (legacyIndex: number) =>
            ColorPaletteMap[LIGHT_COLOR_PALETTE_NAME][LightPaletteVersionMigration.convertColorIndex(legacyIndex)];
        // Colors still on offer come through exactly.
        expect(carried(0)).toBe("#ffffff");
        expect(carried(9)).toBe("#ffd5aa");
        expect(carried(33)).toBe("#ffffc2");
        expect(carried(63)).toBe("#6b6bff");
        expect(carried(87)).toBe("#0000ff");
        // A dropped one keeps its hue wherever the palette still has it, at another saturation (an
        // unweighted distance would turn a mid yellow yellow-green and a mid cyan sky blue).
        expect(carried(57)).toBe("#ffffc2");
        expect(carried(61)).toBe("#c2ffff");
        expect(carried(65)).toBe("#ff93ff");
        expect(carried(47)).toBe("#c2ffc2");
        expect(carried(75)).toBe("#6b6bff");
        expect(carried(82)).toBe("#ccff7b");
        expect(carried(62)).toBe("#74c9ff");
        // A dropped temperature goes to the nearest one left, or the hue it all but was.
        expect(carried(7)).toBe("#ffb56b");
        expect(carried(11)).toBe("#fff2e5");
        // A faint tint was all but white, and stays so.
        expect(carried(23)).toBe("#ffffff");
    });
});

// Where each color of the legacy "Fog" and "Scenery" palettes goes, as a position in the "Atmosphere" palette.
// Pinned, since a room is converted only when it is next loaded, which may be long after the palettes changed.
const FOG_TO_ATMOSPHERE = [0, 0, 1, 1, 1, 1, 6, 2, 2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 30, 30,
    1, 0, 1, 1, 1, 7, 8, 24, 24, 24, 30, 30, 1, 36, 36, 42, 12, 12, 8, 11, 24, 24, 26, 30, 39, 36, 42, 45, 12, 13,
    6, 11, 26, 26, 26, 31, 39, 39, 45, 45, 45, 2, 5, 5, 5, 28, 29, 31, 40, 40, 41, 41, 41];
const SCENERY_TO_ATMOSPHERE = [0, 1, 1, 1, 6, 2, 2, 2, 3, 3, 3, 7, 8, 24, 24, 24, 24, 30, 1, 36, 36, 42, 12, 12, 9,
    11, 25, 25, 26, 31, 39, 42, 42, 45, 45, 14, 10, 20, 23, 27, 28, 32, 38, 37, 43, 46, 62, 15, 57, 4, 28, 28, 28,
    32, 34, 40, 44, 47, 17, 16, 49, 51, 52, 52, 53, 53, 54, 55, 41, 56, 16];

describe("a room's air carried over to the palette it is painted from now", () => {
    const convertPair = AtmospherePaletteVersionMigration.convertSceneryColorPair;
    // A stored legacy position, read as the legacy decode read it: past the palette is its last color.
    const fogIndexIn = (prefs: string, charIndex: number) =>
        Math.min(StringUtil.convertVisibleASCIIToRawNumber(prefs, charIndex), FOG_TO_ATMOSPHERE.length - 1);
    const sceneryIndexIn = (prefs: string, charIndex: number) =>
        Math.min(StringUtil.convertVisibleASCIIToRawNumber(prefs, charIndex), SCENERY_TO_ATMOSPHERE.length - 1);

    it("carries each legacy color to the one that looks nearest it", () => {
        for (let i = 0; i < FOG_TO_ATMOSPHERE.length; ++i)
            expect(AtmospherePaletteVersionMigration.convertFogColorIndex(i), `fog ${i}`).toBe(FOG_TO_ATMOSPHERE[i]);
        for (let i = 0; i < SCENERY_TO_ATMOSPHERE.length; ++i)
        {
            expect(AtmospherePaletteVersionMigration.convertSceneryColorIndex(i), `scenery ${i}`)
                .toBe(SCENERY_TO_ATMOSPHERE[i]);
        }
        // A position past either palette read as its last color, and still does.
        expect(AtmospherePaletteVersionMigration.convertFogColorIndex(93)).toBe(FOG_TO_ATMOSPHERE[81]);
        expect(AtmospherePaletteVersionMigration.convertSceneryColorIndex(93)).toBe(SCENERY_TO_ATMOSPHERE[70]);
    });

    it("carries a stored room's air over and leaves the rest of its settings as they were", () => {
        const colorChars = [FOG_CHAR, CLOUD_CHAR, GROUND_CHAR, GROUND_PEAK_CHAR, SKY_CHAR];
        fc.assert(fc.property(prefsStrings, (prefs) => {
            const converted = RoomPrefsVersionMigration.convertToAtmospherePalette(prefs);
            expect(converted).toHaveLength(prefs.length);
            for (let i = 0; i < prefs.length; ++i)
            {
                if (!colorChars.includes(i))
                    expect(converted[i]).toBe(prefs[i]);
            }

            const decoded = RoomPrefsUtil.decode(converted);
            if (prefs.length > FOG_CHAR)
                expect(decoded.fogColorIndex).toBe(FOG_TO_ATMOSPHERE[fogIndexIn(prefs, FOG_CHAR)]);
            // A sky never chosen still follows the fog.
            expect(decoded.skyColorIndex).toBe((prefs.length > SKY_CHAR)
                ? FOG_TO_ATMOSPHERE[fogIndexIn(prefs, SKY_CHAR)] : decoded.fogColorIndex);
            if (prefs.length > CLOUD_CHAR)
                expect(decoded.cloudColorIndex).toBe(SCENERY_TO_ATMOSPHERE[sceneryIndexIn(prefs, CLOUD_CHAR)]);
            if (prefs.length > GROUND_PEAK_CHAR)
            {
                expect([decoded.groundColorIndex, decoded.groundPeakColorIndex]).toEqual(convertPair(
                    sceneryIndexIn(prefs, GROUND_CHAR), sceneryIndexIn(prefs, GROUND_PEAK_CHAR)));
            }
        }));
    });
});

// String length before the sky had its own color (through the head lamp's range).
const PRE_SKY_PREFS_LENGTH = 23;

describe("a sky with a color of its own", () => {
    it("gives a room stored before it could choose a sky the sky it already had", () => {
        // Such strings end before the sky field, and their sky was the fog color; reading them otherwise
        // would repaint every such room's sky.
        const fogColors = fc.integer({min: 0,
            max: ColorUtil.getPaletteSize(ATMOSPHERE_COLOR_PALETTE_NAME) - 1});
        fc.assert(fc.property(fogColors, (fogColorIndex) => {
            const stored = RoomPrefsUtil.encode({...defaultPrefs, fogColorIndex, skyColorIndex: 0})
                .substring(0, PRE_SKY_PREFS_LENGTH);
            expect(RoomPrefsUtil.decode(stored).skyColorIndex).toBe(fogColorIndex);
        }));
    });
});

// String length before hubs could be ordered (through the sky color).
const PRE_JOIN_PRIORITY_PREFS_LENGTH = 24;

describe("a hub's place in the order visitors fill hubs in", () => {
    it("puts a hub stored before there was an order in the middle of it", () => {
        // Every hub predates the setting, so they must all read back as one undecided group rather
        // than as hubs their admins put first.
        const stored = RoomPrefsUtil.encode(defaultPrefs)
            .substring(0, PRE_JOIN_PRIORITY_PREFS_LENGTH);
        expect(RoomPrefsUtil.decode(stored).initialJoinPriority)
            .toBe(RoomPrefsUtil.decode("").initialJoinPriority);
    });
});

// String length before a room could have rain or snow (through a hub's place in the order).
const PRE_PRECIPITATION_PREFS_LENGTH = 25;

describe("a room's rain or snow", () => {
    it("has nothing fall in a room stored before anything could", () => {
        // Every room predates the setting: read any other way, it would start to rain or snow in all of them.
        const stored = RoomPrefsUtil.encode({...defaultPrefs, precipitationType: PrecipitationTypeEnumMap.Snow})
            .substring(0, PRE_PRECIPITATION_PREFS_LENGTH);
        expect(RoomPrefsUtil.decode(stored).precipitationType).toBe(PrecipitationTypeEnumMap.None);
    });
});

describe("a room's wind", () => {
    it("is stilled in a room stored with nothing falling, and left as it was where it rained or snowed", () => {
        // Such a room held a wind with nothing to show it by: read as it was, it would begin to sound of one.
        fc.assert(fc.property(arbitraryPrefs(), (prefs) => {
            const stilled = RoomPrefsVersionMigration.stillWindWhereNothingFalls(RoomPrefsUtil.encode(prefs));
            const falls = prefs.precipitationType != PrecipitationTypeEnumMap.None;
            expect(RoomPrefsUtil.decode(stilled)).toEqual({...prefs, windSpeedStep: falls ? prefs.windSpeedStep : 0});
        }));
        // One stored before a room could have rain or snow holds no wind, and is left as it is.
        const stored = RoomPrefsUtil.encode(defaultPrefs).substring(0, PRE_PRECIPITATION_PREFS_LENGTH);
        expect(RoomPrefsVersionMigration.stillWindWhereNothingFalls(stored)).toBe(stored);
    });
});

// String length before a room could say how it is seen while it is edited (through its wind).
const PRE_EXPOSURE_PREFS_LENGTH = 33;

describe("how a room is seen while it is edited", () => {
    it("shows all its open areas under the sky in a room stored before that could be set", () => {
        // Every room predates the setting: read any other way, each would turn into a cave in the dark.
        const stored = RoomPrefsUtil.encode({...defaultPrefs, openAreaExposure: OpenAreaExposureEnumMap.Near,
            outside: RoomOutsideEnumMap.Color}).substring(0, PRE_EXPOSURE_PREFS_LENGTH);
        const {openAreaExposure, outside} = RoomPrefsUtil.decode(stored);
        expect({openAreaExposure, outside}).toEqual(
            {openAreaExposure: OpenAreaExposureEnumMap.All, outside: RoomOutsideEnumMap.Sky});
    });
});
