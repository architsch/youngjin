/**
 * Writes an object group in the body layout of a version before heights went on past the room's blocks: the
 * owner count in one byte (two from FIRST_TWO_BYTE_SOURCE_USER_COUNT_VERSION on), each height a fraction of the
 * two storeys', and before FIRST_SCALED_TRANSFORM_VERSION a transform that stops after its facing, carrying no
 * scale. Migration tests need real older bytes, which stamping a version byte onto a current body no longer
 * produces (see ObjectGroupVersionMigration.decodeTransform and decodeSourceUserCount).
 */
import BufferState from "../../../src/shared/networking/types/bufferState";
import Encodable2ByteVec3 from "../../../src/shared/networking/types/encodable2ByteVec3";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import EncodableByteVec3 from "../../../src/shared/networking/types/encodableByteVec3";
import EncodableMap from "../../../src/shared/networking/types/encodableMap";
import EncodableRaw2ByteNumber from "../../../src/shared/networking/types/encodableRaw2ByteNumber";
import EncodableRawByteNumber from "../../../src/shared/networking/types/encodableRawByteNumber";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";

// The last version whose transforms carried no scale.
export const LAST_UNSCALED_OBJECT_GROUP_VERSION = 3;
// The first whose owner count took two bytes.
const FIRST_TWO_BYTE_SOURCE_USER_COUNT_VERSION = 8;
// The last whose heights ended at the room's blocks, and where they did.
export const LAST_TWO_STOREY_HEIGHTS_OBJECT_GROUP_VERSION = 11;
export const TWO_STOREY_Y_RANGE_MAX = 8;

export function writeLegacyObjectGroup(writeState: BufferState, objects: AddObjectSignal[],
    version: number)
{
    if (version > LAST_TWO_STOREY_HEIGHTS_OBJECT_GROUP_VERSION)
        throw new Error(`writeLegacyObjectGroup :: Not a version it writes (version = ${version})`);
    const sourceUserIDs = [...new Set(objects.map(object => object.sourceUserID))];

    new EncodableRawByteNumber(version).encode(writeState);
    if (version >= FIRST_TWO_BYTE_SOURCE_USER_COUNT_VERSION)
        new EncodableRaw2ByteNumber(sourceUserIDs.length).encode(writeState);
    else
        new EncodableRawByteNumber(sourceUserIDs.length).encode(writeState);
    for (const sourceUserID of sourceUserIDs)
    {
        new EncodableByteString(sourceUserID).encode(writeState);
        new EncodableByteString(
            objects.find(object => object.sourceUserID == sourceUserID)!.sourceUserName)
            .encode(writeState);
    }

    new EncodableRaw2ByteNumber(objects.length).encode(writeState);
    for (const object of objects)
    {
        new EncodableRaw2ByteNumber(sourceUserIDs.indexOf(object.sourceUserID)).encode(writeState);
        new EncodableRawByteNumber(object.objectTypeIndex).encode(writeState);
        new EncodableByteString(object.objectId).encode(writeState);
        writeLegacyTransform(writeState, object.transform, version);
        new EncodableMap(object.metadata).encode(writeState);
    }
}

function writeLegacyTransform(writeState: BufferState, transform: ObjectTransform, version: number)
{
    new Encodable2ByteVec3(transform.pos, 0, 32, 0, TWO_STOREY_Y_RANGE_MAX, 0, 32).encode(writeState);
    new Encodable2ByteVec3(transform.dir, -1, 1, -1, 1, -1, 1).encode(writeState);
    if (version > LAST_UNSCALED_OBJECT_GROUP_VERSION)
        new EncodableByteVec3(transform.scale, 0, 16, 0, 16, 0, 16).encode(writeState);
}
