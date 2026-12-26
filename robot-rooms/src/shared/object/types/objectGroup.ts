import BufferState from "../../networking/types/bufferState";
import EncodableByteString from "../../networking/types/encodableByteString";
import EncodableData from "../../networking/types/encodableData";
import EncodableMap from "../../networking/types/encodableMap";
import EncodableRaw2ByteNumber from "../../networking/types/encodableRaw2ByteNumber";
import EncodableRawByteNumber from "../../networking/types/encodableRawByteNumber";
import AddObjectSignal from "./addObjectSignal";
import { ObjectCategory } from "./objectCategory";
import { ObjectMetadata } from "./objectMetadata";
import ObjectTypeConfigMap from "../maps/objectTypeConfigMap";
import ObjectGroupVersionMigration, { CURRENT_ERA_VOXEL_GRID_VERSION }
    from "../versionMigration/objectGroupVersionMigration";
import type VoxelGrid from "../../voxel/types/voxelGrid";

let temp_roomID = "";
let temp_participantUserNameByID: { [userID: string]: string } = {};
let temp_sourceVoxelGrid: VoxelGrid | undefined;

const latestVersion = 11;

export default class ObjectGroup extends EncodableData
{
    // Private, with the counts below: they are kept up to date as objects come and go, so every change
    // has to go through addObject/removeObject.
    private readonly objects: {[objectId: string]: AddObjectSignal} = {};
    private readonly countByCategory: {[category: string]: number} = {};
    // The format the group was decoded from; older ones were converted (see ObjectGroupVersionMigration).
    sourceFormatVersion: number = latestVersion;

    constructor(objects: AddObjectSignal[])
    {
        super();
        for (const object of objects)
            this.addObject(object);
    }

    static get latestFormatVersion(): number { return latestVersion; }

    // Oldest first, through saves too, which is how a room's oldest scrap is told (see PetServerUtil).
    get objectById(): Readonly<{[objectId: string]: AddObjectSignal}>
    {
        return this.objects;
    }

    // What the category's per-room cap is spent against (see ObjectUpdateUtil).
    getCategoryCount(category: ObjectCategory): number
    {
        return this.countByCategory[category] ?? 0;
    }

    addObject(object: AddObjectSignal): void
    {
        this.removeObject(object.objectId); // an id written over must not be counted twice
        this.objects[object.objectId] = object;
        const category = getCategory(object);
        this.countByCategory[category] = this.getCategoryCount(category) + 1;
    }

    removeObject(objectId: string): void
    {
        const object = this.objects[objectId];
        if (object == undefined)
            return;
        delete this.objects[objectId];
        const category = getCategory(object);
        this.countByCategory[category] = this.getCategoryCount(category) - 1;
    }

    encodeWithParams(bufferState: BufferState, participantUserNameByID: { [userID: string]: string })
    {
        temp_participantUserNameByID = participantUserNameByID;
        this.encode(bufferState);
    }

    encode(bufferState: BufferState)
    {
        new EncodableRawByteNumber(latestVersion).encode(bufferState);
        
        const objects = Object.values(this.objects);
        const sourceUserIDs: string[] = [];
        const sourceUserNames: string[] = [];
        const objectSourceUserIndices: number[] = [];

        // Determine the objects' source user indices.
        for (let i = 0; i < objects.length; ++i)
        {
            const object = objects[i];
            let userIndex = sourceUserIDs.indexOf(object.sourceUserID);
            if (userIndex < 0)
            {
                sourceUserIDs.push(object.sourceUserID);
                let mostRecentSourceUserName = temp_participantUserNameByID[object.sourceUserID];
                if (mostRecentSourceUserName == undefined)
                    mostRecentSourceUserName = object.sourceUserName; // Fallback to the object's own sourceUserName if the userName is not found among the room's current participants.
                sourceUserNames.push(mostRecentSourceUserName);
                userIndex = sourceUserIDs.length - 1;
            }
            objectSourceUserIndices[i] = userIndex;
        }

        // Number of unique source users (so the decoder knows how many id/name strings follow), in two bytes
        // like each object's index into them.
        new EncodableRaw2ByteNumber(sourceUserIDs.length).encode(bufferState);

        // Encode the sourceUserIDs and sourceUserNames.
        for (let i = 0; i < sourceUserIDs.length; ++i)
        {
            new EncodableByteString(sourceUserIDs[i]).encode(bufferState);
            new EncodableByteString(sourceUserNames[i]).encode(bufferState);
        }

        // Object count, for the decoder.
        if (objects.length > 65535)
            throw new Error(`Number of objects exceeded the maximum value 65535 (objects.length = ${objects.length})`);
        new EncodableRaw2ByteNumber(objects.length).encode(bufferState);

        // Encode the objects.
        for (let i = 0; i < objects.length; ++i)
        {
            const object = objects[i];
            new EncodableRaw2ByteNumber(objectSourceUserIndices[i]).encode(bufferState);
            new EncodableRawByteNumber(object.objectTypeIndex).encode(bufferState);
            new EncodableByteString(object.objectId).encode(bufferState);
            object.transform.encode(bufferState);
            new EncodableMap(getKeptMetadata(object.objectTypeIndex, object.metadata)).encode(bufferState);
        }
    }

    // sourceVoxelGrid: the grid decoded from the same blob, whose version dates the objects and which
    // hands over what older ones kept in it (see ObjectGroupVersionMigration). Omit for standalone
    // (current) groups.
    static decodeWithParams(bufferState: BufferState, roomID: string,
        sourceVoxelGrid?: VoxelGrid): EncodableData
    {
        temp_roomID = roomID;
        temp_sourceVoxelGrid = sourceVoxelGrid;
        if (!temp_roomID || temp_roomID.length == 0)
            throw new Error("ObjectGroup::decodeWithParams :: temp_roomID is empty.");
        return ObjectGroup.decode(bufferState);
    }

    static decode(bufferState: BufferState): EncodableData
    {
        const versionFound = (EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n;
        const objectGroup = decodeBody(bufferState, versionFound);
        if (versionFound < latestVersion)
        {
            ObjectGroupVersionMigration.convert(objectGroup, versionFound, latestVersion, temp_roomID,
                temp_sourceVoxelGrid?.sourceFormatVersion ?? CURRENT_ERA_VOXEL_GRID_VERSION,
                temp_sourceVoxelGrid?.legacyRestrictedZones ?? []);
        }
        objectGroup.sourceFormatVersion = versionFound;
        return objectGroup;
    }
}

function getCategory(object: AddObjectSignal): ObjectCategory
{
    return ObjectTypeConfigMap.getConfigByIndex(object.objectTypeIndex).category;
}

// The body's own layout is the current one; only the transform and the owner count have ever changed shape,
// and ObjectGroupVersionMigration reads the older ones (see decodeTransform, decodeSourceUserCount).
function decodeBody(bufferState: BufferState, formatVersion: number): ObjectGroup
{
    const objects: AddObjectSignal[] = [];
    const sourceUserIDs: string[] = [];
    const sourceUserNames: string[] = [];

    // Decode the number of unique source users.
    const numSourceUsers = ObjectGroupVersionMigration.decodeSourceUserCount(bufferState, formatVersion);
    // Decode the sourceUserIDs and sourceUserNames.
    for (let i = 0; i < numSourceUsers; ++i)
    {
        sourceUserIDs.push((EncodableByteString.decode(bufferState) as EncodableByteString).str);
        sourceUserNames.push((EncodableByteString.decode(bufferState) as EncodableByteString).str);
    }

    // Decode the number of objects.
    const numObjects = (EncodableRaw2ByteNumber.decode(bufferState) as EncodableRaw2ByteNumber).n;

    // Decode the objects.
    for (let i = 0; i < numObjects; ++i)
    {
        const userIndex = (EncodableRaw2ByteNumber.decode(bufferState) as EncodableRaw2ByteNumber).n;
        const sourceUserID = sourceUserIDs[userIndex];
        const sourceUserName = sourceUserNames[userIndex];
        const objectTypeIndex = (EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n;
        const objectId = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
        const transform = ObjectGroupVersionMigration.decodeTransform(bufferState, formatVersion);
        const metadata = getKeptMetadata(objectTypeIndex,
            (EncodableMap.decodeWithParams(bufferState, EncodableByteString.decode) as EncodableMap).map as ObjectMetadata);

        objects.push(new AddObjectSignal(temp_roomID, sourceUserID, sourceUserName, objectTypeIndex, objectId, transform, metadata));
    }

    return new ObjectGroup(objects);
}

// All of an object's metadata but what it is only shown with (see ObjectTypeConfig.shownMetadataKeys), which is never
// written, and dropped from what was written before.
function getKeptMetadata(objectTypeIndex: number, metadata: ObjectMetadata): ObjectMetadata
{
    const shown = ObjectTypeConfigMap.getConfigByIndex(objectTypeIndex).shownMetadataKeys ?? [];
    const kept: ObjectMetadata = {};
    for (const [key, value] of Object.entries(metadata))
    {
        if (!shown.includes(Number(key)))
            kept[Number(key)] = value;
    }
    return kept;
}
