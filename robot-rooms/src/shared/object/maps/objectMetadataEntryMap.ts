import { NPC_MESSAGE_MAX_LENGTH, OBJECT_INSTANCED_MESH_COMPOSITION_METADATA_MAX_LENGTH,
    OBJECT_LABEL_MAX_LENGTH, OBJECT_USER_NAME_MAX_LENGTH, DOCUMENT_ID_MAX_LENGTH,
    LABEL_COLOR_PALETTE_NAME } from "../../system/sharedConstants";
import StringUtil from "../../math/util/stringUtil";
import ColorUtil from "../../math/util/colorUtil";
import NumUtil from "../../math/util/numUtil";
import ObjectMetadataEntry from "../types/objectMetadataEntry";
import { ObjectMetadataKeyEnumMap } from "../types/objectMetadataKey";
import { DoorTypeEnumMap } from "../types/doorType";
import LampObjectTypeConfig from "../types/objectTypeConfig/lampObjectTypeConfig";
import FanObjectTypeConfig from "../types/objectTypeConfig/fanObjectTypeConfig";
import MirrorObjectTypeConfig from "../types/objectTypeConfig/mirrorObjectTypeConfig";
import ZoneRentObjectTypeConfig from "../types/objectTypeConfig/zoneRentObjectTypeConfig";
import LabelTextUtil from "../util/labelTextUtil";
import MessageLinkUtil from "../util/messageLinkUtil";
import AdminPrefsUtil from "../util/adminPrefsUtil";
import BehaviorPrefsUtil from "../util/behaviorPrefsUtil";
import QuarterTurnsUtil from "../util/quarterTurnsUtil";
import SpeakerActivityUtil from "../util/speakerActivityUtil";
import NpcFacingUtil from "../util/npcFacingUtil";
import ObjectTagUtil from "../util/objectTagUtil";
import CannonStateUtil from "../util/cannonStateUtil";
import PetIdentityUtil from "../util/petIdentityUtil";
import PetNeedsUtil from "../util/petNeedsUtil";
import PetRecordUtil from "../util/petRecordUtil";
import PetShownStateUtil from "../util/petShownStateUtil";
import ZoneRentStateUtil from "../util/zoneRentStateUtil";
import User from "../../user/types/user";
import RoomValidationUtil from "../../room/util/roomValidationUtil";

const doorTypeValues = Object.values(DoorTypeEnumMap);

const entries: {[key: number]: ObjectMetadataEntry} = {
    // As long as anything may say: an NPC. A player says less (see PlayerObjectTypeConfig). Its web addresses as links
    // (see MessageLinkUtil).
    [ObjectMetadataKeyEnumMap.SentMessage]: {
        preprocessingMethod: (rawValue: string) => MessageLinkUtil.canonicalize(rawValue, NPC_MESSAGE_MAX_LENGTH),
    },
    [ObjectMetadataKeyEnumMap.ImagePath]: {
        preprocessingMethod: (rawValue: string) => rawValue,
    },
    [ObjectMetadataKeyEnumMap.InstancedMeshComposition]: {
        preprocessingMethod: (rawValue: string) => StringUtil.truncateByCodePoints(rawValue, OBJECT_INSTANCED_MESH_COMPOSITION_METADATA_MAX_LENGTH),
    },
    // Trimmed, since labels are matched by name when routing arrivals.
    [ObjectMetadataKeyEnumMap.Label]: {
        preprocessingMethod: (rawValue: string) => StringUtil.truncateByCodePoints(rawValue.trim(), OBJECT_LABEL_MAX_LENGTH),
    },
    [ObjectMetadataKeyEnumMap.DestinationRoomId]: {
        preprocessingMethod: (rawValue: string) => StringUtil.truncateByCodePoints(rawValue.trim(), DOCUMENT_ID_MAX_LENGTH),
    },
    // Matched against another door's Label, so it is trimmed and bounded the same way that is.
    [ObjectMetadataKeyEnumMap.DestinationDoorLabel]: {
        preprocessingMethod: (rawValue: string) => StringUtil.truncateByCodePoints(rawValue.trim(), OBJECT_LABEL_MAX_LENGTH),
    },
    // An admin's alone, since it takes whoever enters the door out of the game. Anything but a web page's address
    // clears it.
    [ObjectMetadataKeyEnumMap.DestinationUrl]: {
        preprocessingMethod: (rawValue: string) => MessageLinkUtil.toWebAddress(rawValue) ?? "",
        canUserSet: (user: User) => RoomValidationUtil.userIsAdmin(user),
    },
    // Snapped to a valid enum value.
    [ObjectMetadataKeyEnumMap.DoorType]: {
        preprocessingMethod: (rawValue: string) => {
            const doorType = parseInt(rawValue.trim());
            return `${doorTypeValues.includes(doorType) ? doorType : DoorTypeEnumMap.CustomEntrance}`;
        },
    },
    // A lettering palette position; non-numeric input falls back to index 0 (a visible, fixable result).
    [ObjectMetadataKeyEnumMap.LabelColor]: {
        preprocessingMethod: (rawValue: string) => {
            const index = parseInt(rawValue.trim());
            if (isNaN(index))
                return "0";
            return `${NumUtil.clampInRange(index, 0,
                ColorUtil.getPaletteSize(LABEL_COLOR_PALETTE_NAME) - 1)}`;
        },
    },
    // Round-tripped through LampObjectTypeConfig's util, which clamps both values and fills
    // defaults, so any input becomes a valid fixed-width pair (see ObjectMetadataEntryMap.preprocess).
    [ObjectMetadataKeyEnumMap.LightProperties]: {
        preprocessingMethod: (rawValue: string) => LampObjectTypeConfig.util.canonicalize(rawValue),
    },
    // Round-tripped the same way, through LabelTextUtil.
    [ObjectMetadataKeyEnumMap.LabelFont]: {
        preprocessingMethod: (rawValue: string) => LabelTextUtil.canonicalizeFont(rawValue),
    },
    // Likewise, through AdminPrefsUtil.
    [ObjectMetadataKeyEnumMap.AdminPrefs]: {
        preprocessingMethod: (rawValue: string) => AdminPrefsUtil.canonicalize(rawValue),
        canUserSet: (user: User) => RoomValidationUtil.userIsAdmin(user),
    },
    // Likewise, through QuarterTurnsUtil.
    [ObjectMetadataKeyEnumMap.QuarterTurns]: {
        preprocessingMethod: (rawValue: string) => QuarterTurnsUtil.canonicalize(rawValue),
    },
    // An admin's to give, to an object of any type (see ObjectTagUtil).
    [ObjectMetadataKeyEnumMap.Tags]: {
        preprocessingMethod: (rawValue: string) => ObjectTagUtil.canonicalize(rawValue),
        canUserSet: (user: User) => RoomValidationUtil.userIsAdmin(user),
        appliesToAnyType: true,
    },
    // Trimmed, since it is matched against a user's name as it stands.
    [ObjectMetadataKeyEnumMap.ZoneUserName]: {
        preprocessingMethod: (rawValue: string) => StringUtil.truncateByCodePoints(rawValue.trim(), OBJECT_USER_NAME_MAX_LENGTH),
    },
    // Round-tripped as LightProperties is, through FanObjectTypeConfig's util.
    [ObjectMetadataKeyEnumMap.ForceProperties]: {
        preprocessingMethod: (rawValue: string) => FanObjectTypeConfig.util.canonicalizeForceProperties(rawValue),
    },
    // Likewise.
    [ObjectMetadataKeyEnumMap.FanColor]: {
        preprocessingMethod: (rawValue: string) => FanObjectTypeConfig.util.canonicalizeColor(rawValue),
    },
    // Round-tripped as LightProperties is, through MirrorObjectTypeConfig's util.
    [ObjectMetadataKeyEnumMap.MirrorProperties]: {
        preprocessingMethod: (rawValue: string) => MirrorObjectTypeConfig.util.canonicalize(rawValue),
    },
    // The server's alone, so a stored copy is never restored either (see ServerUserManager.addUserToRoom).
    [ObjectMetadataKeyEnumMap.AgentMark]: {
        preprocessingMethod: (rawValue: string) => (rawValue.trim() == "1") ? "1" : "",
        canUserSet: (_user: User) => false,
    },
    // Likewise the server's alone (see HelperAgentUtil).
    [ObjectMetadataKeyEnumMap.Facing]: {
        preprocessingMethod: (rawValue: string) => NpcFacingUtil.canonicalize(rawValue),
        canUserSet: (_user: User) => false,
    },
    // Likewise.
    [ObjectMetadataKeyEnumMap.AnswerTo]: {
        preprocessingMethod: (rawValue: string) => StringUtil.truncateByCodePoints(rawValue, DOCUMENT_ID_MAX_LENGTH),
        canUserSet: (_user: User) => false,
    },
    // Likewise. As long as its room's players make it, since the server alone writes it.
    [ObjectMetadataKeyEnumMap.SpokenTo]: {
        preprocessingMethod: (rawValue: string) => rawValue,
        canUserSet: (_user: User) => false,
    },
    // A player's own user's to set (see PlayerObjectTypeConfig), and no user's on a helper (see NpcObjectTypeConfig).
    [ObjectMetadataKeyEnumMap.Activity]: {
        preprocessingMethod: (rawValue: string) => SpeakerActivityUtil.canonicalize(rawValue),
    },
    // Round-tripped as AdminPrefs is, through BehaviorPrefsUtil.
    [ObjectMetadataKeyEnumMap.BehaviorPrefs]: {
        preprocessingMethod: (rawValue: string) => BehaviorPrefsUtil.canonicalize(rawValue),
    },
    // Set in two parts, of which a user may set the first alone (see CannonStateUtil.merge): its switch, which anyone
    // throws by a click in play mode.
    [ObjectMetadataKeyEnumMap.CannonState]: {
        preprocessingMethod: (rawValue: string, currentValue?: string) => CannonStateUtil.merge(rawValue, currentValue),
        allowedInRestrictedZones: true,
    },
    // Round-tripped as AdminPrefs is, through PetIdentityUtil, and likewise the two below.
    [ObjectMetadataKeyEnumMap.PetIdentity]: {
        preprocessingMethod: (rawValue: string) => PetIdentityUtil.canonicalize(rawValue),
    },
    [ObjectMetadataKeyEnumMap.PetState]: {
        preprocessingMethod: (rawValue: string) => PetShownStateUtil.canonicalize(rawValue),
    },
    // The server's alone (see PetServerUtil).
    [ObjectMetadataKeyEnumMap.PetNeeds]: {
        preprocessingMethod: (rawValue: string) => PetNeedsUtil.encode(PetNeedsUtil.decode(rawValue)),
        canUserSet: (_user: User) => false,
    },
    // A user sets only how the pets it lists are (see PetRecordUtil.merge). Theirs to set otherwise, so that it is
    // restored with their player as they arrive (see ServerUserManager.addUserToRoom).
    [ObjectMetadataKeyEnumMap.Pets]: {
        preprocessingMethod: (rawValue: string, currentValue?: string) => PetRecordUtil.merge(rawValue, currentValue),
    },
    // Set in two parts as well, of which a user may set the terms alone (see ZoneRentStateUtil.merge).
    [ObjectMetadataKeyEnumMap.ZoneRent]: {
        preprocessingMethod: (rawValue: string, currentValue?: string) => ZoneRentStateUtil.merge(rawValue, currentValue),
    },
    // Round-tripped as LightProperties is, through ZoneRentObjectTypeConfig's util.
    [ObjectMetadataKeyEnumMap.ZoneRentColors]: {
        preprocessingMethod: (rawValue: string) => ZoneRentObjectTypeConfig.util.canonicalizeColors(rawValue),
    },
};

const ObjectMetadataEntryMap =
{
    // currentValue: what the object holds under the key as the value is set; absent as it is added.
    preprocess: (metadataKey: number, rawValue: string, currentValue?: string): string =>
    {
        const entry = entries[metadataKey];
        if (entry)
            return entry.preprocessingMethod(rawValue, currentValue);
        return rawValue;
    },
    canUserSet: (metadataKey: number, user: User): boolean =>
    {
        const entry = entries[metadataKey];
        if (entry && entry.canUserSet)
            return entry.canUserSet(user);
        return true;
    },
    appliesToAnyType: (metadataKey: number): boolean =>
    {
        return entries[metadataKey]?.appliesToAnyType === true;
    },
    allowedInRestrictedZones: (metadataKey: number): boolean =>
    {
        return entries[metadataKey]?.allowedInRestrictedZones === true;
    },
}

export default ObjectMetadataEntryMap;
