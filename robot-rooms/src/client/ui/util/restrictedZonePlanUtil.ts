import App from "../../app";
import RoomEditUtil from "../../system/util/roomEditUtil";
import ZonePlanUtil from "./zonePlanUtil";
import EncodableByteString from "../../../shared/networking/types/encodableByteString";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import VolumeObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/volumeObjectTypeConfig";
import RemoveObjectSignal from "../../../shared/object/types/removeObjectSignal";
import SetObjectMetadataSignal from "../../../shared/object/types/setObjectMetadataSignal";
import SetObjectTransformSignal from "../../../shared/object/types/setObjectTransformSignal";
import ObjectIdUtil from "../../../shared/object/util/objectIdUtil";
import ObjectUpdateUtil from "../../../shared/object/util/objectUpdateUtil";
import Room from "../../../shared/room/types/room";
import RoomVolume from "../../../shared/room/types/roomVolume";
import { ZONE_USER_NAME_FOR_NOBODY } from "../../../shared/system/sharedConstants";
import RestrictedZoneUtil from "../../../shared/voxel/util/restrictedZoneUtil";

const volumeTypeIndex = ObjectTypeConfigMap.getIndexByType(VolumeObjectTypeConfig.objectType);

// The edits of the room settings' plan of restricted zones (see RestrictedZonesPanel,
// @docs/gameplay/restricted_zone.md). A zone is a volume (see RestrictedZoneUtil), so each is an object's edit,
// made as any of the user's own is but kept out of the history (see RoomEditUtil.make), as the room's other
// settings are. The plan looks down on the room: it sets a zone's rows and columns and its name, and leaves it the
// layers and the user it has.
const RestrictedZonePlanUtil =
{
    // Whether the room takes another zone: it holds only so many volumes.
    canAddZone: (room: Room): boolean =>
    {
        return ObjectUpdateUtil.canAddObject(App.getUser(), room, makeNewZone(room));
    },

    // Adds a zone where the plan puts a new one (see ZonePlanUtil), kept for nobody (see ZONE_USER_NAME_FOR_NOBODY).
    // Resolves to its object's id, or null if the room refused it.
    addZone: async (room: Room): Promise<string | null> =>
    {
        const zone = makeNewZone(room);
        return await RoomEditUtil.make(room, zone) ? zone.objectId : null;
    },

    removeZone: async (room: Room, objectId: string): Promise<boolean> =>
    {
        return isZone(room, objectId) && RoomEditUtil.make(room, new RemoveObjectSignal(room.id, objectId));
    },

    // Lays a zone over other blocks. Resolves to whether it lies there now.
    setZoneBlocks: async (room: Room, objectId: string, blocks: RoomVolume): Promise<boolean> =>
    {
        if (!isZone(room, objectId))
            return false;
        // (A drag that ends where it began is no edit.)
        if (blocksMatch(VolumeObjectTypeConfig.util.getRoomVolume(room.objectById[objectId].transform), blocks))
            return true;
        return RoomEditUtil.make(room, new SetObjectTransformSignal(room.id, objectId,
            VolumeObjectTypeConfig.util.makeTransformOfRoomVolume(blocks), true));
    },

    // Names a zone, or with "" takes its name away: its volume's name, which the zones of one home share (see HomeUtil).
    // Resolves to whether it has it now, trimmed.
    setZoneName: async (room: Room, objectId: string, name: string): Promise<boolean> =>
    {
        return isZone(room, objectId)
            && RoomEditUtil.make(room, new SetObjectMetadataSignal(room.id, objectId, ObjectMetadataKeyEnumMap.Label, name));
    },
}

// A new zone, as the signal that adds its volume.
function makeNewZone(room: Room): AddObjectSignal
{
    const user = App.getUser();
    return new AddObjectSignal(room.id, user.id, user.userName, volumeTypeIndex, ObjectIdUtil.generateRandomObjectId(),
        VolumeObjectTypeConfig.util.makeTransformOfRoomVolume(ZonePlanUtil.makeNewZoneBlocks()),
        {[ObjectMetadataKeyEnumMap.ZoneUserName]: new EncodableByteString(ZONE_USER_NAME_FOR_NOBODY)});
}

function isZone(room: Room, objectId: string): boolean
{
    const obj = room.objectById[objectId];
    return obj != undefined && RestrictedZoneUtil.isZone(obj);
}

function blocksMatch(a: RoomVolume, b: RoomVolume): boolean
{
    return a.rowMin == b.rowMin && a.rowMax == b.rowMax && a.colMin == b.colMin && a.colMax == b.colMax
        && a.collisionLayerMin == b.collisionLayerMin && a.collisionLayerMax == b.collisionLayerMax;
}

export default RestrictedZonePlanUtil;
