import ObjectTypeConfigMap from "../../shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../shared/object/types/addObjectSignal";
import EncodableByteString from "../../shared/networking/types/encodableByteString";
import ObjectTransform from "../../shared/object/types/objectTransform";
import RoomRuntimeMemory from "../../shared/room/types/roomRuntimeMemory";
import UserContext from "../sockets/types/userContext";
import ServerRoomManager from "../room/serverRoomManager";
import ServerObjectManager from "../object/serverObjectManager";
import DBRoomUtil from "../db/util/dbRoomUtil";
import DBUserUtil from "../db/util/dbUserUtil";
import DBUserWriteQueueUtil from "../db/util/dbUserWriteQueueUtil";
import RemoveObjectSignal from "../../shared/object/types/removeObjectSignal";
import { RoomTypeEnumMap } from "../../shared/room/types/roomType";
import ObjectMetadataEntryMap from "../../shared/object/maps/objectMetadataEntryMap";
import { ObjectMetadataKeyEnumMap } from "../../shared/object/types/objectMetadataKey";
import { UserTypeEnumMap } from "../../shared/user/types/userType";
import PlayerMessageExpiryUtil from "./util/playerMessageExpiryUtil";
import PetPlayUtil from "../object/util/petPlayUtil";
import DoorEntranceUtil from "../../shared/object/util/doorEntranceUtil";

const socketUserContexts: {[userID: string]: UserContext} = {};
const playerObjectByUserID: {[userID: string]: AddObjectSignal} = {};

// Player metadata captured at disconnect, read on reconnect before DBUser (the DB write may not have
// landed). Evicted on reconnect or by TTL (SocketsServer's stale-socket sweep).
const recentDisconnectMetadata: {[userID: string]: {metadata: {[key: string]: string}; timestamp: number}} = {};

// Users whose player arrived without what their row keeps of it, the row having failed to be read: such a player's
// metadata is never saved, since it would replace what the row still keeps (their look, their pets) with nothing.
const userIDsWithUnreadMetadata = new Set<string>();

const ServerUserManager =
{
    socketUserContexts,
    recentDisconnectMetadata,
    addUser: (socketUserContext: UserContext) =>
    {
        socketUserContexts[socketUserContext.user.id] = socketUserContext;
    },
    removeUser: (userID: string) =>
    {
        delete socketUserContexts[userID];
    },
    getSocketUserContext: (userID: string): UserContext | undefined =>
    {
        return socketUserContexts[userID];
    },
    hasUser: (userID: string): boolean =>
    {
        return socketUserContexts[userID] != undefined;
    },
    // Registers the user in the room and spawns their player. Returns the room joined, or undefined.
    // playerMetadata: undefined if what their row keeps couldn't be read (see userIDsWithUnreadMetadata).
    addUserToRoom: async (socketUserContext: UserContext, roomRuntimeMemory: RoomRuntimeMemory,
        userID: string, playerObjectTransform: ObjectTransform,
        playerMetadata: {[key: string]: string} | undefined): Promise<RoomRuntimeMemory | undefined> =>
    {
        const user = socketUserContext.user;
        const roomID = roomRuntimeMemory.room.id;

        console.log(`ServerUserManager.addUserToRoom :: roomID = ${roomID}, userID = ${userID}`);

        // The resolved instance may have been unloaded during the async join (Regular rooms unload when
        // empty), so revive the room and use the live instance.
        if (ServerRoomManager.roomRuntimeMemories[roomID] != roomRuntimeMemory)
        {
            const reloaded = await ServerRoomManager.loadRoom(roomID);
            if (!reloaded)
            {
                console.error(`ServerUserManager.addUserToRoom :: Room is no longer available (roomID = ${roomID})`);
                return undefined;
            }
            roomRuntimeMemory = reloaded;
        }

        // A connection that ended during the join was released before it had a room to leave, so nothing would
        // ever take this player out again.
        if (socketUserContexts[userID] != socketUserContext)
        {
            console.warn(`ServerUserManager.addUserToRoom :: The connection ended during the join (roomID = ${roomID}, userID = ${userID})`);
            await unloadRoomIfEmpty(roomRuntimeMemory);
            return undefined;
        }

        if (roomRuntimeMemory.participantUserNameByID[userID] != undefined)
        {
            console.error(`ServerUserManager.addUserToRoom :: User is already registered (roomID = ${roomID}, userID = ${userID})`);
            return undefined;
        }
        ServerRoomManager.currentRoomIDByUserID[userID] = roomID;
        roomRuntimeMemory.participantUserNameByID[userID] = user.userName;

        const socketRoomContext = ServerRoomManager.socketRoomContexts[roomID];
        if (!socketRoomContext)
            console.error(`ServerUserManager.addUserToRoom :: SocketRoomContext not found (roomID = ${roomID})`);
        else
            socketRoomContext.addSocketUserContext(userID, socketUserContext);

        if (playerMetadata == undefined)
            userIDsWithUnreadMetadata.add(userID);
        else
            userIDsWithUnreadMetadata.delete(userID);

        // Create the user's player object. Stored metadata outlives a change of user type (e.g. a demoted
        // admin's prefs), so keys the user may no longer set are left out.
        const restoredMetadata: {[key: number]: EncodableByteString} = {};
        for (const key of Object.keys(playerMetadata ?? {}))
        {
            const metadataKey = parseInt(key);
            if (!ObjectMetadataEntryMap.canUserSet(metadataKey, user))
                continue;
            restoredMetadata[metadataKey] = new EncodableByteString(playerMetadata![key]);
        }
        if (user.userType == UserTypeEnumMap.Agent)
            restoredMetadata[ObjectMetadataKeyEnumMap.AgentMark] = new EncodableByteString("1");
        const playerAddObjectSignal = new AddObjectSignal(
            roomID,
            user.id,
            user.userName,
            ObjectTypeConfigMap.getIndexByType("Player"),
            ServerObjectManager.generateNonPersistentObjectId(),
            playerObjectTransform,
            restoredMetadata
        );
        // The joining user is sent their player with the room, so only the others are told now.
        if (ServerObjectManager.addObjectAsServer(roomRuntimeMemory.room, user, playerAddObjectSignal, user.id))
            playerObjectByUserID[userID] = playerAddObjectSignal;
        // What the player arrives still saying is up for its full time again, as its user's browser shows it (see Chat).
        PlayerMessageExpiryUtil.noteMessage(userID);
        return roomRuntimeMemory;
    },
    // The user is out of their room as this returns; the promise is for what they leave behind, once it is stored.
    // exitDoorId: the door the user goes through, which the others see their player walk into if it is one within their
    // reach (see DoorEntranceUtil.findExitDoor).
    removeUserFromRoom: (socketUserContext: UserContext, prevRoomShouldExist: boolean,
        savePlayerMetadata: boolean, exitDoorId: string = ""): Promise<void> =>
    {
        const user = socketUserContext.user;
        const roomID = ServerRoomManager.currentRoomIDByUserID[user.id];
        console.log(`ServerUserManager.removeUserFromRoom :: roomID = ${roomID}, userID = ${user.id}`);
        if (roomID == undefined)
        {
            if (prevRoomShouldExist) // This may happen when the client disconnects before joining the very first room.
                console.warn(`ServerUserManager.removeUserFromRoom :: Previous room not found :: userID = ${user.id}`);
            return Promise.resolve();
        }
        const roomRuntimeMemory = ServerRoomManager.roomRuntimeMemories[roomID];
        if (roomRuntimeMemory == undefined)
        {
            console.error(`ServerUserManager.removeUserFromRoom :: RoomRuntimeMemory doesn't exist (roomID = ${roomID})`);
            return Promise.resolve();
        }

        // Snapshot metadata before removing the player, for reconnects that arrive before the DB write. How the pets the
        // server plays for the user are goes into it first (see PetPlayUtil).
        PetPlayUtil.noteLeaving(roomID, user.id);
        const metadataSnapshot = savePlayerMetadata ? extractPlayerMetadata(user.id) : undefined;
        if (savePlayerMetadata && metadataSnapshot)
            recentDisconnectMetadata[user.id] = {metadata: metadataSnapshot, timestamp: Date.now()};

        const room = roomRuntimeMemory.room;
        const player = playerObjectByUserID[user.id];
        const exitDoor = (player == undefined) ? undefined
            : DoorEntranceUtil.findExitDoor(room, exitDoorId, player.transform.pos);
        const objectIds = getIdsOfNonPersistentObjectsSpawnedByUser(roomID, user.id);
        for (const objectId of objectIds)
        {
            ServerObjectManager.removeObjectAsServer(room, user, new RemoveObjectSignal(room.id, objectId,
                (objectId == player?.objectId) ? exitDoor?.objectId ?? "" : ""), user.id);
        }

        if (roomRuntimeMemory.participantUserNameByID[user.id] == undefined)
        {
            console.error(`ServerUserManager.removeUserFromRoom :: User is not registered as the room's participant (userID = ${user.id}, roomID = ${roomID})`);
            return Promise.resolve();
        }
        delete ServerRoomManager.currentRoomIDByUserID[user.id];
        delete roomRuntimeMemory.participantUserNameByID[user.id];
        delete playerObjectByUserID[user.id];
        userIDsWithUnreadMetadata.delete(user.id);

        const socketRoomContext = ServerRoomManager.socketRoomContexts[roomID];
        if (!socketRoomContext)
            console.error(`ServerUserManager.removeUserFromRoom :: SocketRoomContext not found (roomID = ${roomID})`);
        else
            socketRoomContext.removeSocketUserContext(user.id);

        return storeWhatIsLeftBehind(user.id, metadataSnapshot, roomRuntimeMemory);
    },
    // Current metadata from the live player object (for the shutdown batch save).
    getPlayerMetadata: (userID: string): {[key: string]: string} | undefined =>
    {
        return extractPlayerMetadata(userID);
    },
    consumeRecentDisconnectMetadata: (userID: string): {[key: string]: string} | undefined =>
    {
        const cached = recentDisconnectMetadata[userID];
        if (!cached) return undefined;
        delete recentDisconnectMetadata[userID];
        return cached.metadata;
    },
    evictExpiredDisconnectMetadata: (maxAgeMs: number): void =>
    {
        const now = Date.now();
        for (const [userID, cached] of Object.entries(recentDisconnectMetadata))
        {
            // `>=` so maxAgeMs 0 evicts everything (useful in tests).
            if (now - cached.timestamp >= maxAgeMs)
                delete recentDisconnectMetadata[userID];
        }
    },
    getPlayerObject: (userID: string): AddObjectSignal | undefined =>
    {
        return playerObjectByUserID[userID];
    },
    // Whether the user's player holds all their row keeps of it, so that what it holds may be written back (see
    // userIDsWithUnreadMetadata).
    hasReadPlayerMetadata: (userID: string): boolean =>
    {
        return playerObjectByUserID[userID] != undefined && !userIDsWithUnreadMetadata.has(userID);
    },
    // WARNING: Use this method only in integration tests.
    clearPlayerObjects: (): void =>
    {
        for (const key in playerObjectByUserID)
            delete playerObjectByUserID[key];
        for (const key in recentDisconnectMetadata)
            delete recentDisconnectMetadata[key];
        userIDsWithUnreadMetadata.clear();
    },
}

// The metadata of a user who has just left the room, and the room itself if they were the last one in it. The buffer covers
// reconnects until the metadata lands, in turn with the user's other writes (see DBUserWriteQueueUtil), so that none made
// earlier lands over it. Never rejects, since whoever goes on to another room doesn't wait for it.
async function storeWhatIsLeftBehind(userID: string, metadata: {[key: string]: string} | undefined,
    roomRuntimeMemory: RoomRuntimeMemory): Promise<void>
{
    try
    {
        if (metadata != undefined)
            await DBUserWriteQueueUtil.run(userID, () => DBUserUtil.savePlayerMetadata(userID, metadata));
        await unloadRoomIfEmpty(roomRuntimeMemory);
    }
    catch (err)
    {
        console.error(`ServerUserManager :: Failed to store what was left behind (userID = ${userID}, roomID = ${roomRuntimeMemory.room.id}): ${err}`);
    }
}

// Regular rooms unload when empty.
async function unloadRoomIfEmpty(roomRuntimeMemory: RoomRuntimeMemory): Promise<void>
{
    if (roomRuntimeMemory.room.roomType != RoomTypeEnumMap.Regular ||
        Object.keys(roomRuntimeMemory.participantUserNameByID).length > 0)
        return;

    if (await DBRoomUtil.saveRoomContent(roomRuntimeMemory.room))
    {
        // Re-check after the save: someone may have joined during it, or another leaver unloaded this instance.
        const roomID = roomRuntimeMemory.room.id;
        if (Object.keys(roomRuntimeMemory.participantUserNameByID).length == 0 &&
            ServerRoomManager.roomRuntimeMemories[roomID] == roomRuntimeMemory)
            ServerRoomManager.unloadRoom(roomID);
    }
}

// Nothing for a player that arrived without what its row keeps (see userIDsWithUnreadMetadata).
function extractPlayerMetadata(userID: string): {[key: string]: string} | undefined
{
    const playerObject = playerObjectByUserID[userID];
    if (!playerObject || userIDsWithUnreadMetadata.has(userID))
        return undefined;
    const raw = playerObject.metadata;
    const out: {[key: string]: string} = {};
    // What the user is busy with lasts their stay: their browser tells it again on each arrival (see PlayerActivityUtil).
    for (const key of Object.keys(raw).filter(key => Number(key) != ObjectMetadataKeyEnumMap.Activity))
        out[key] = raw[key as any].str;
    return out;
}

function getIdsOfNonPersistentObjectsSpawnedByUser(roomID: string, userID: string): string[]
{
    const roomRuntimeMemory = ServerRoomManager.roomRuntimeMemories[roomID];
    if (roomRuntimeMemory == undefined)
    {
        console.error(`getIdsOfNonPersistentObjectsSpawnedByUser :: RoomRuntimeMemory doesn't exist (roomID = ${roomID})`);
        return [];
    }
    const ids: string[] = [];
    for (const [objectId, obj] of Object.entries(roomRuntimeMemory.room.objectById))
    {
        if (obj.sourceUserID == userID)
        {
            const config = ObjectTypeConfigMap.getConfigByIndex(obj.objectTypeIndex);
            if (!config.persistent)
                ids.push(objectId);
        }
    }
    return ids;
}

export default ServerUserManager;
