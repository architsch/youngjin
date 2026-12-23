import LampLight from "../../../graphics/light/types/lampLight";
import { FRAMED_PANEL_CONTENT_LIFT,
    FRAMED_PANEL_GLOW_RELIEF } from "../../../graphics/mesh/composition/types/compositionConstants/framedPanelCompositionConstants";
import EmissiveGlyph from "../../../graphics/mesh/composition/types/emissiveGlyph";
import { InstancedMeshCompositionCodecTypeEnumMap } from "../../../graphics/mesh/composition/types/instancedMeshCompositionCodecType";
import InstancedMeshCompositionPart from "../../../graphics/mesh/composition/types/instancedMeshCompositionPart";
import CompositionMetadataUtil from "../../../graphics/mesh/composition/util/compositionMetadataUtil";
import ColorUtil from "../../../math/util/colorUtil";
import NumUtil from "../../../math/util/numUtil";
import StringUtil from "../../../math/util/stringUtil";
import Vector3DUtil from "../../../math/util/vector3DUtil";
import Room from "../../../room/types/room";
import RoomValidationUtil from "../../../room/util/roomValidationUtil";
import { ATTACHMENT_HITBOX_INSET, BACKWARD_DIR, INSTANCED_EMISSIVE_MATERIAL_ID, LIGHT_COLOR_PALETTE_NAME, UNIT_VEC3,
    WALL_DIRECTIONS } from "../../../system/sharedConstants";
import User from "../../../user/types/user";
import AddObjectSignal from "../addObjectSignal";
import { ObjectCategoryEnumMap } from "../objectCategory";
import { ObjectMetadataKeyEnumMap } from "../objectMetadataKey";
import SetObjectMetadataSignal from "../setObjectMetadataSignal";
import SetObjectTransformSignal from "../setObjectTransformSignal";
import ObjectScaleUtil from "../../util/objectScaleUtil";
import ZoneRentStateUtil from "../../util/zoneRentStateUtil";
import ObjectTypeConfigMap from "../../maps/objectTypeConfigMap";
import ObjectTypeConfig from "./objectTypeConfig";

const COMPOSITION_CODEC_VERSION = 0;

// How far across the floor from a rent kiosk its button shows, in a bubble under it (see ZoneRentGameObject): farther
// than a door's prompt, so that nobody who walks up to read it misses it.
export const KIOSK_BUTTON_DISTANCE = 5;
// Where that bubble hangs from, under the kiosk's middle: the bottom edge of a board of the default size, below all a
// board of any size says (see HomeKioskLayoutUtil).
const KIOSK_BUBBLE_Y_OFFSET = -0.5;

// The pane of rough rolled glass a kiosk's light is behind, rougher than a lamp's (see LampObjectTypeConfig).
const GLASS: EmissiveGlyph = {kind: "glass", frequency: 20, amplitude: 1.4};

// The light the glow casts, on a lamp's dials (see LampLightUtil), the same for every kiosk.
const LIGHT_INTENSITY = 2;
const LIGHT_RANGE = 3;

// Character positions in the stored colors; never reorder.
const VACANT_COLOR_CHAR_INDEX = 0;
const RENTED_COLOR_CHAR_INDEX = 1;
// Pale, so that the default ink shows on either: green for a home there to be rented, and a lit window's warm light for
// one somebody lives in.
const DEFAULT_VACANT_COLOR_INDEX = 5;
const DEFAULT_RENTED_COLOR_INDEX = 1;

// A rent kiosk on a wall: a plaque as a label's, which says whose home the restricted zones it names are and how long
// for, with a button under it, in a bubble to whoever comes near, that rents them or extends the rent (see HomeUtil).
// Inside its frame it glows, and lights the room as a lamp does, in one color while nobody rents the home and another
// while somebody does. What it says is worked out from how the home stands, never written by anyone, so all there is to
// set of it is its look, its ink, those two colors, and the home it rents out. Only an admin puts one up, moves, edits
// or removes it.
const ZoneRentObjectTypeConfig =
{
    objectType: "ZoneRent",
    persistent: true,
    autoUnload: true,
    category: ObjectCategoryEnumMap.ZoneRent,
    // Resized in a label's steps (see LabelObjectTypeConfig): from what its words can be read on, up to what the label
    // atlas holds a room's worth of.
    scaling: {
        scaleStep: {x: 0.5, y: 0.5, z: 0},
        minScale: {x: 1, y: 1, z: 1},
        maxScale: {x: 2, y: 1.5, z: 1},
        getDefaultScale: () => ({x: 1.5, y: 1, z: 1}),
    },
    attachment: {
        allowedDirections: WALL_DIRECTIONS,
    },
    canUserAddObject: (user: User, room: Room, obj: AddObjectSignal) => {
        if (!RoomValidationUtil.userIsAdmin(user))
            return false;

        // Block spoofing attempts
        if (obj.sourceUserID != user.id)
            return false;

        return true;
    },
    canUserRemoveObject: (user: User, room: Room, obj: AddObjectSignal) => {
        return RoomValidationUtil.userIsAdmin(user);
    },
    canUserSetObjectTransform: (user: User, room: Room, obj: AddObjectSignal, signal: SetObjectTransformSignal) => {
        if (!RoomValidationUtil.userIsAdmin(user))
            return false;

        // It is dragged along the wall by a gizmo, or resized, which are placements rather than motions.
        if (!signal.ignorePhysics)
            return false;

        return true;
    },
    canUserSetObjectMetadata: (user: User, room: Room, obj: AddObjectSignal, signal: SetObjectMetadataSignal) => {
        if (!RoomValidationUtil.userIsAdmin(user))
            return false;
        switch (signal.metadataKey)
        {
            case ObjectMetadataKeyEnumMap.InstancedMeshComposition:
                return CompositionMetadataUtil.isIndexedLookOf("ZoneRent", COMPOSITION_CODEC_VERSION, signal.metadataValue);
            case ObjectMetadataKeyEnumMap.LabelColor:
            case ObjectMetadataKeyEnumMap.ZoneRentColors:
                return true;
            // Who rents the home is the server's to say, but for a kiosk that comes with it, as one put back by an undo
            // does.
            case ObjectMetadataKeyEnumMap.ZoneRent:
                return ZoneRentStateUtil.isTerms(signal.metadataValue) || room.objectById[obj.objectId] == undefined;
            default:
                return false;
        }
    },
    components: {
        spawnedByAny: {
            collider: {
                baseHitboxSize: {
                    sizeX: 1,
                    sizeY: 1,
                    sizeZ: 0.5 * ATTACHMENT_HITBOX_INSET
                },
                applyHardCollisionToOthers: false, // pass-through: the wall behind already blocks the player
                outgoingSoftCollisionForceMultiplier: 0,
                incomingSoftCollisionForceMultiplier: 0,
                maxClimbableHeight: 0,
            },
            // As a door's (see DoorObjectTypeConfig): only for whoever looks its way, from in front of it, in sight of it.
            playerProximityDetector: {
                maxDist: KIOSK_BUTTON_DISTANCE,
                maxLookAngle: 0.45*Math.PI,
                maxFaceAngle: 0.45*Math.PI,
                checkLineOfSight: true,
            },
            speechBubble: {
                yOffset: KIOSK_BUBBLE_Y_OFFSET,
                hangs: true,
                checkLineOfSight: false,
                prependUserNameToMessage: false,
            },
            instancedMeshGraphics: {},
            // One of its pre-encoded looks, the first of which is frameless (see pre_encoding_source.json).
            instancedMeshComposer: {
                codecType: InstancedMeshCompositionCodecTypeEnumMap.Indexed,
                codecVersion: COMPOSITION_CODEC_VERSION,
                generateDefaultParts: (obj: AddObjectSignal) => {
                    // Seeded from room and kiosk id, as a label's is, and never frameless either.
                    const hashCode = StringUtil.getHashCode(`${obj.roomID}/${obj.objectId}`);
                    return CompositionMetadataUtil.decodeSeededIndexed("ZoneRent", 1, hashCode,
                        COMPOSITION_CODEC_VERSION, ObjectScaleUtil.getObjectSize(obj.objectTypeIndex, obj.transform.scale));
                },
                deriveParts: (obj: AddObjectSignal, parts: InstancedMeshCompositionPart[]) => {
                    colorGlow(parts, getOwnColorIndex(obj));
                },
                // Straight on, as it hangs.
                thumbnailView: {yawDeg: 0, pitchDeg: 0},
            },
            lightSource: {
                getLight: (obj: AddObjectSignal): LampLight =>
                    ({colorIndex: getOwnColorIndex(obj), intensity: LIGHT_INTENSITY, range: LIGHT_RANGE}),
            },
            // As a label's (see LabelObjectTypeConfig), saying what ZoneRentGameObject gives it to, as far in front of the
            // glow as that is in front of its board.
            labelText: {
                localTransform: {
                    pos: {x: 0, y: 0, z: FRAMED_PANEL_GLOW_RELIEF + FRAMED_PANEL_CONTENT_LIFT},
                    dir: BACKWARD_DIR,
                    scale: {...UNIT_VEC3},
                },
                defaultFontColorHex: "#33302c",
            },
            orbitOccluder: {}, // In the orbit camera's way as the wall it hangs on is.
        },
    },
    util: {
        isKiosk: (obj: AddObjectSignal): boolean =>
        {
            return isKiosk(obj);
        },
        // Every kiosk of a room. (Most rooms have none, and edits ask often; see RestrictedZoneUtil.)
        getKiosks: (room: Room): AddObjectSignal[] =>
        {
            return (room.objectGroup.getCategoryCount(ObjectCategoryEnumMap.ZoneRent) == 0) ? []
                : Object.values(room.objectById).filter(isKiosk);
        },
        // The color a kiosk glows in while somebody rents its home, or while nobody does: a position in the light
        // palette. Decoding is total: a missing character defaults, and one past the palette clamps.
        getColorIndex: (obj: AddObjectSignal, rented: boolean): number =>
        {
            return readColorIndex(getColors(obj), rented);
        },
        encodeColors,
        // Decode + encode round trip is the whole validation (see ObjectMetadataEntryMap).
        canonicalizeColors: (rawColors: string): string =>
        {
            return encodeColors(readColorIndex(rawColors, false), readColorIndex(rawColors, true));
        },
        colorGlow,
    },
} satisfies ObjectTypeConfig;

// The color of a kiosk that knows of its home only what it keeps itself. Another kiosk may keep the rent (see HomeUtil),
// which ZoneRentGameObject goes by.
function getOwnColorIndex(obj: AddObjectSignal): number
{
    return readColorIndex(getColors(obj), ZoneRentStateUtil.getObjectState(obj).renterUserName.length > 0);
}

// Lights the glow among a kiosk's parts in a color of the light palette. Whether that changed its color.
function colorGlow(parts: InstancedMeshCompositionPart[], colorIndex: number): boolean
{
    const color = ColorUtil.paletteIndexToRGB(LIGHT_COLOR_PALETTE_NAME, colorIndex);
    let changed = false;
    for (const part of parts)
    {
        if (part.materialId != INSTANCED_EMISSIVE_MATERIAL_ID)
            continue;
        changed ||= !Vector3DUtil.equal(part.color, color);
        part.color = {...color};
        part.glyph = GLASS;
    }
    return changed;
}

function encodeColors(vacantColorIndex: number, rentedColorIndex: number): string
{
    const chars: string[] = [];
    chars[VACANT_COLOR_CHAR_INDEX] = StringUtil.convertRawNumberToVisibleASCII(clampToPalette(vacantColorIndex));
    chars[RENTED_COLOR_CHAR_INDEX] = StringUtil.convertRawNumberToVisibleASCII(clampToPalette(rentedColorIndex));
    return chars.join("");
}

function getColors(obj: AddObjectSignal): string
{
    return obj.metadata[ObjectMetadataKeyEnumMap.ZoneRentColors]?.str ?? "";
}

function readColorIndex(colors: string, rented: boolean): number
{
    return clampToPalette(rented
        ? StringUtil.convertVisibleASCIIToRawNumber(colors, RENTED_COLOR_CHAR_INDEX, DEFAULT_RENTED_COLOR_INDEX)
        : StringUtil.convertVisibleASCIIToRawNumber(colors, VACANT_COLOR_CHAR_INDEX, DEFAULT_VACANT_COLOR_INDEX));
}

// NaN becomes the first color (clamping alone keeps NaN).
function clampToPalette(colorIndex: number): number
{
    if (!Number.isFinite(colorIndex))
        return 0;
    return Math.round(NumUtil.clampInRange(colorIndex, 0, ColorUtil.getPaletteSize(LIGHT_COLOR_PALETTE_NAME) - 1));
}

function isKiosk(obj: AddObjectSignal): boolean
{
    return obj.objectTypeIndex == ObjectTypeConfigMap.getIndexByType(ZoneRentObjectTypeConfig.objectType);
}

export default ZoneRentObjectTypeConfig;
