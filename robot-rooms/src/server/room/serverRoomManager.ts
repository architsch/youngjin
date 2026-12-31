import PhysicsManager from "../../shared/physics/physicsManager";
import Room from "../../shared/room/types/room";
import RoomRuntimeMemory from "../../shared/room/types/roomRuntimeMemory";
import RoomChangedSignal from "../../shared/room/types/roomChangedSignal";
import RoomChangeRejectedSignal from "../../shared/room/types/roomChangeRejectedSignal";
import { RoomChangeRejectionReason, RoomChangeRejectionReasonEnumMap } from "../../shared/room/types/roomChangeRejectionReason";
import UserContext from "../sockets/types/userContext";
import SocketRoomContext from "../sockets/types/socketRoomContext";
import ServerUserManager from "../user/serverUserManager";
import ArrivalLogUtil from "../user/util/arrivalLogUtil";
import NewcomerLogUtil from "../user/util/newcomerLogUtil";
import UserMonitorServerUtil from "../user/util/userMonitorServerUtil";
import VisitorLogUtil from "../user/util/visitorLogUtil";
import DBRoomUtil from "../db/util/dbRoomUtil";
import DBUserUtil from "../db/util/dbUserUtil";
import DBUserWriteQueueUtil from "../db/util/dbUserWriteQueueUtil";
import { HUB_ROOM_ID_KEYWORD, ROOM_AUTO_SAVE_INTERVAL } from "../../shared/system/sharedConstants";
import SpawnHotspotUtil from "./util/spawnHotspotUtil";
import RequestRoomChangeSignal from "../../shared/room/types/requestRoomChangeSignal";
import RoomTexturePackChangedSignal from "../../shared/room/types/roomTexturePackChangedSignal";
import RoomPrefsChangedSignal from "../../shared/room/types/roomPrefsChangedSignal";
import RoomDescUtil from "../../shared/room/util/roomDescUtil";
import RoomPrefsUtil from "../../shared/room/util/roomPrefsUtil";
import ImageMapUtil from "../../shared/graphics/image/util/imageMapUtil";
import { RoomTypeEnumMap } from "../../shared/room/types/roomType";
import SinglePlayerModeConfigMap from "../../shared/singlePlayer/maps/singlePlayerModeConfigMap";
import VoxelGrid from "../../shared/voxel/types/voxelGrid";
import VoxelQuadsRuntimeMemory from "../../shared/voxel/types/voxelQuadsRuntimeMemory";
import ObjectGroup from "../../shared/object/types/objectGroup";
import AddObjectSignal from "../../shared/object/types/addObjectSignal";
import ObjectTransform from "../../shared/object/types/objectTransform";
import ObjectTypeConfigMap from "../../shared/object/maps/objectTypeConfigMap";
import DoorObjectTypeConfig from "../../shared/object/types/objectTypeConfig/doorObjectTypeConfig";
import RoomFile from "../../shared/room/types/roomFile";
import UserRoomChangeResult from "./types/userRoomChangeResult";
import RoomPickerUtil from "./util/roomPickerUtil";
import HubRoomUtil from "./util/hubRoomUtil";
import TestEnvUtil from "./util/testEnvUtil";
import RoomValidationUtil from "../../shared/room/util/roomValidationUtil";
import ActivityLogUtil from "../agent/util/activityLogUtil";
import HelperAgentUtil from "../agent/util/helperAgentUtil";
import DollarBillUtil from "../inventory/util/dollarBillUtil";
import ServerInventoryManager from "../inventory/serverInventoryManager";
import HomeRentServerUtil from "../object/util/homeRentServerUtil";
import PetPathServerUtil from "../object/util/petPathServerUtil";
import PetPlayUtil from "../object/util/petPlayUtil";
import { GIT_COMMIT } from "../system/serverConstants";
import ErrorUtil from "../../shared/system/util/errorUtil";

// How many times a row that fails to be read is asked for as its user comes into a room.
const PLAYER_METADATA_READ_ATTEMPTS = 3;

const roomRuntimeMemories: {[roomID: string]: RoomRuntimeMemory} = {};
const socketRoomContexts: {[roomID: string]: SocketRoomContext} = {};
const currentRoomIDByUserID: {[userID: string]: string} = {};
const pendingLoads: {[roomID: string]: Promise<RoomRuntimeMemory | null>} = {};
// Rooms a room file is being loaded over, which take one at a time (see loadRoomFile).
const roomIDsTakingRoomFile = new Set<string>();

const ServerRoomManager =
{
    roomRuntimeMemories,
    socketRoomContexts,
    currentRoomIDByUserID,
    // Runs a step on every room in memory. One that throws is logged under the label, and the rest still take theirs.
    stepRooms: (label: string, step: (memory: RoomRuntimeMemory) => void): void =>
    {
        for (const memory of Object.values(ServerRoomManager.roomRuntimeMemories))
        {
            try
            {
                step(memory);
            }
            catch (err)
            {
                console.error(`${label} :: (roomID = ${memory.room.id}) Error: ${ErrorUtil.getErrorMessage(err)}`);
            }
        }
    },
    loadRoom: async (roomID: string): Promise<RoomRuntimeMemory | null> =>
    {
        console.log(`ServerRoomManager.loadRoom :: roomID = ${roomID}`);
        if (ServerRoomManager.roomRuntimeMemories[roomID] != undefined)
            return ServerRoomManager.roomRuntimeMemories[roomID];

        if (pendingLoads[roomID] != undefined)
            return pendingLoads[roomID];

        pendingLoads[roomID] = _loadRoom(roomID);
        try
        {
            return await pendingLoads[roomID];
        }
        finally
        {
            delete pendingLoads[roomID];
        }
    },
    unloadRoom: (roomID: string) =>
    {
        console.log(`ServerRoomManager.unloadRoom :: roomID = ${roomID}`);
        const roomRuntimeMemory = ServerRoomManager.roomRuntimeMemories[roomID];
        if (ServerRoomManager.roomRuntimeMemories[roomID] == undefined)
            throw new Error(`ServerRoomManager.unloadRoom :: RoomRuntimeMemory doesn't exist (roomID = ${roomID})`);
        if (Object.keys(roomRuntimeMemory.participantUserNameByID).length > 0)
            throw new Error(`ServerRoomManager.unloadRoom :: There are still participants in the room (participantUserNameByID = [${JSON.stringify(roomRuntimeMemory.participantUserNameByID)}])`);
        delete ServerRoomManager.roomRuntimeMemories[roomID];
        delete ServerRoomManager.socketRoomContexts[roomID];

        PhysicsManager.unload(roomID);
    },
    getRoom: (socketUserContext: UserContext): Room | undefined =>
    {
        const user = socketUserContext.user;
        const roomID = ServerRoomManager.currentRoomIDByUserID[user.id];
        if (roomID == undefined)
        {
            console.error(`getRoom :: RoomID not found (userID = ${user.id})`);
            return undefined;
        }
        const roomRuntimeMemory = ServerRoomManager.roomRuntimeMemories[roomID];
        if (roomRuntimeMemory == undefined)
        {
            console.error(`getRoom :: RoomRuntimeMemory doesn't exist (roomID = ${roomID})`);
            return undefined;
        }
        return roomRuntimeMemory.room;
    },
    saveMultiplayerRooms: async (force: boolean = false) =>
    {
        const currTimeInMillis = Date.now();
        const roomsToSave: RoomRuntimeMemory[] = [];
        for (const roomRuntimeMemory of Object.values(roomRuntimeMemories))
        {
            if (roomRuntimeMemory.room.dirty &&
                (force || currTimeInMillis >= roomRuntimeMemory.lastSavedTimeInMillis + ROOM_AUTO_SAVE_INTERVAL))
            {
                roomsToSave.push(roomRuntimeMemory);
            }
        }

        const BATCH_SIZE = 5;
        for (let i = 0; i < roomsToSave.length; i += BATCH_SIZE)
        {
            await Promise.all(roomsToSave.slice(i, i + BATCH_SIZE).map(async (mem) =>
            {
                const success = await DBRoomUtil.saveRoomContent(mem.room);
                if (success)
                {
                    mem.lastSavedTimeInMillis = Date.now();
                    mem.room.dirty = false;
                    console.log(`ServerRoomManager.saveMultiplayerRooms :: Saved room (roomID = ${mem.room.id})`);
                }
                else
                    console.error(`ServerRoomManager.saveMultiplayerRooms :: Failed to save room (roomID = ${mem.room.id})`);
            }));
        }
    },
    // Batch-saves every connected user's player metadata (graceful shutdown), once the writes under way have landed,
    // which are older (see DBUserWriteQueueUtil).
    saveAllUsersPlayerMetadata: async (socketUserContextsByUserID: {[userID: string]: UserContext}) =>
    {
        await DBUserWriteQueueUtil.drain();
        const updates: Array<{userID: string; playerMetadata: {[key: string]: string}}> = [];

        for (const userID of Object.keys(socketUserContextsByUserID))
        {
            const metadata = ServerUserManager.getPlayerMetadata(userID);
            if (!metadata) continue;
            updates.push({ userID, playerMetadata: metadata });
        }
        await DBUserUtil.saveMultipleUsersPlayerMetadata(updates);
    },
    // destinationDoorLabel: the arrival door, when travelling through a door that names one; exitDoorId: the door gone
    // through (see ServerUserManager.removeUserFromRoom); arrivalTransform: where the player is put down instead of
    // behind a door, for one that comes in by none (see FakePlayerUtil).
    changeUserRoom: async (socketUserContext: UserContext, roomID: string | undefined, prevRoomShouldExist: boolean,
        savePlayerMetadata: boolean, allowFallback: boolean, destinationDoorLabel: string = "", exitDoorId: string = "",
        arrivalTransform?: ObjectTransform): Promise<UserRoomChangeResult> =>
    {
        const user = socketUserContext.user;
        console.log(`ServerRoomManager.changeUserRoom :: roomID = ${roomID}, userID = ${user.id}`);

        if (roomID == undefined) // (roomID == undefined) means "Do not add the user to any of the rooms". This scenario occurs usually when the user simply exits the app (i.e. disconnects from the server).
        {
            VisitorLogUtil.noteRoom(user.id, null);
            await leavePreviousRoom(socketUserContext, prevRoomShouldExist, savePlayerMetadata, exitDoorId);
            return {type: "success", newRoomID: undefined};
        }

        // Empty ID = no destination could take the user (a refusal, not "leave the room").
        if (roomID.length == 0)
            return {type: "rejected", reason: RoomChangeRejectionReasonEnumMap.RoomUnavailable};

        const singlePlayerModeConfig = SinglePlayerModeConfigMap[roomID];
        if (singlePlayerModeConfig != undefined) // User is joining a single-player room.
        {
            if (singlePlayerModeConfig.adminOnly && !RoomValidationUtil.userIsAdmin(user))
                return {type: "rejected", reason: RoomChangeRejectionReasonEnumMap.RoomUnavailable};

            void leavePreviousRoom(socketUserContext, prevRoomShouldExist, savePlayerMetadata, exitDoorId);
            socketUserContext.singlePlayerMode = roomID;
            socketUserContext.roomEnteredAt = Date.now();
            ActivityLogUtil.noteEntered(socketUserContext, roomID);
            VisitorLogUtil.noteRoom(user.id, {id: roomID, desc: ""});
            const mem = buildSinglePlayerRoomRuntimeMemory(roomID);
            socketUserContext.addPendingSignalToUser("roomChangedSignal",
                new RoomChangedSignal(mem));
            ArrivalLogUtil.noteRoom(user.id, roomID);
            return {type: "success", newRoomID: roomID};
        }

        // Vet the destination before leaving the current room, so a refusal leaves the user in place.
        // allowFallback: false for user-picked destinations (refuse), true for server-routed ones
        // (last room, URL; fall back to a hub).

        // In-memory rooms first; otherwise load from the DB.
        let roomRuntimeMemory = roomRuntimeMemories[roomID];
        if (!roomRuntimeMemory)
        {
            const mem = await ServerRoomManager.loadRoom(roomID);
            if (!mem)
            {
                console.error(`ServerRoomManager.changeUserRoom :: Failed to load room (ID = ${roomID})`);
                if (!allowFallback)
                    return {type: "error"};
                return await fallBackToHub(socketUserContext, prevRoomShouldExist, savePlayerMetadata,
                    RoomChangeRejectionReasonEnumMap.RoomUnavailable, exitDoorId);
            }
            roomRuntimeMemory = mem;
        }

        // Player cap (mesh pools and performance). Re-entering one's own room isn't blocked by one's own slot.
        if (RoomPickerUtil.isRoomAlmostFull(roomRuntimeMemory) &&
            roomRuntimeMemory.participantUserNameByID[user.id] == undefined)
        {
            if (!allowFallback)
                return {type: "rejected", reason: RoomChangeRejectionReasonEnumMap.RoomIsAlmostFull};
            return await fallBackToHub(socketUserContext, prevRoomShouldExist, savePlayerMetadata,
                RoomChangeRejectionReasonEnumMap.RoomIsAlmostFull, exitDoorId);
        }

        // The destination has been vetted, so the user can now give up their current room.
        void leavePreviousRoom(socketUserContext, prevRoomShouldExist, savePlayerMetadata, exitDoorId);

        // Metadata resolution: (1) the recent-disconnect buffer (bridges an unfinished DB write),
        // (2) DBUser.playerMetadata, or nothing known if the row can't be read (see readPlayerMetadata).
        const playerMetadata = ServerUserManager.consumeRecentDisconnectMetadata(user.id)
            ?? await readPlayerMetadata(user.id);

        // Joins during the async lookup above could fill the room; the "almost full" margin covers this.

        // Multiplayer only (single-player players are client-side). The joined instance is whichever
        // is live at registration (see addUserToRoom).
        socketUserContext.singlePlayerMode = "";
        const joinedRoomRuntimeMemory = await ServerUserManager.addUserToRoom(socketUserContext, roomRuntimeMemory, user.id,
            arrivalTransform ?? SpawnHotspotUtil.pickSpawnTransform(roomRuntimeMemory.room, destinationDoorLabel),
            playerMetadata
        );
        if (!joinedRoomRuntimeMemory)
            return {type: "error"};
        socketUserContext.roomEnteredAt = Date.now();
        ActivityLogUtil.noteEntered(socketUserContext, roomID);
        VisitorLogUtil.noteRoom(user.id, {id: roomID, desc: joinedRoomRuntimeMemory.room.roomDesc});
        UserMonitorServerUtil.announceArrival(roomID, user.id);

        // Persist the last room (single-player rooms are re-entered via singlePlayerMode instead).
        DBUserUtil.setLastRoomID(user.id, roomID).catch(err =>
            console.error(`ServerRoomManager.changeUserRoom :: setLastRoomID failed for userID = ${user.id}: ${err}`)
        );

        // Sent directly to the user's socket context, since single-player users aren't registered in
        // the room context.
        const roomChangedSignal = new RoomChangedSignal(joinedRoomRuntimeMemory);
        socketUserContext.addPendingSignalToUser("roomChangedSignal", roomChangedSignal);
        ArrivalLogUtil.noteRoom(user.id);
        NewcomerLogUtil.noteRoom(user.id);
        tellWhatIsUnderWay(roomID, user.id);
        HomeRentServerUtil.showPaidRents(socketUserContext, joinedRoomRuntimeMemory.room);
        void ServerInventoryManager.giveWelcomeReward(socketUserContext);
        TestEnvUtil.receive(socketUserContext, joinedRoomRuntimeMemory.room);
        return {type: "success", newRoomID: roomID};
    },
    // The room the user is in, sent whole to a page of theirs that connected again without leaving it (see
    // UserSessionUtil.tryResume), which brings its own copy up to date with it. False if they are in none here.
    resendRoom: (socketUserContext: UserContext): boolean =>
    {
        const roomID = currentRoomIDByUserID[socketUserContext.user.id];
        const roomRuntimeMemory = roomRuntimeMemories[roomID];
        if (roomRuntimeMemory == undefined)
            return false;
        socketUserContext.addPendingSignalToUser("roomChangedSignal",
            new RoomChangedSignal(roomRuntimeMemory, true, GIT_COMMIT));
        tellWhatIsUnderWay(roomID, socketUserContext.user.id);
        return true;
    },
    // An empty room ID or the hub keyword is resolved by the picker (hub load changes over time, so doors
    // name the keyword rather than a hub). Picker-chosen hubs allow fallback.
    onRequestRoomChangeSignalReceived: async (socketUserContext: UserContext, params: RequestRoomChangeSignal): Promise<void> =>
    {
        // Through a door to a web page, where the user's page is going (see DoorGameObject.enter): out of their room
        // by the door, into none.
        if (leadsToWebPage(socketUserContext, params.exitDoorId))
        {
            await ServerRoomManager.changeUserRoom(socketUserContext, undefined, true, true, false, "", params.exitDoorId);
            return;
        }
        let roomID = params.roomID;
        let allowFallback = params.allowFallback;
        if (!roomID || roomID.length == 0)
            roomID = await RoomPickerUtil.pickBestRoomID(socketUserContext, "requestFromUser");
        else if (roomID == HUB_ROOM_ID_KEYWORD)
        {
            roomID = await RoomPickerUtil.pickBestHubRoomID();
            allowFallback = true;
        }
        const result = await ServerRoomManager.changeUserRoom(socketUserContext,
            roomID, true, true, allowFallback, params.destinationDoorLabel, params.exitDoorId);
        ServerRoomManager.notifyRoomChangeRejection(socketUserContext, result);
    },
    // Releases the client's loading block with a reason. No-op on success (RoomChangedSignal covers that).
    notifyRoomChangeRejection: (socketUserContext: UserContext, result: UserRoomChangeResult): void =>
    {
        if (result.type == "success")
            return;
        const reason = (result.type == "rejected")
            ? result.reason
            : RoomChangeRejectionReasonEnumMap.RoomUnavailable;
        socketUserContext.addPendingSignalToUser("roomChangeRejectedSignal",
            new RoomChangeRejectedSignal(reason));
    },
    // Canonicalizes prefs via a RoomPrefsUtil round trip (decode is total, encode clamps) before
    // storing and broadcasting.
    changeRoomPrefs: async (room: Room, newPrefs: string): Promise<boolean> =>
    {
        const canonicalPrefs = RoomPrefsUtil.encode(RoomPrefsUtil.decode(newPrefs));

        const success = await DBRoomUtil.changeRoomPrefs(room, canonicalPrefs);
        if (!success)
            return false;

        const roomRuntimeMemory = roomRuntimeMemories[room.id];
        if (roomRuntimeMemory)
            roomRuntimeMemory.room.prefs = canonicalPrefs;

        // Prefs carry the hub balancer's ordering, which is read without loading the room.
        if (room.roomType == RoomTypeEnumMap.Hub)
            HubRoomUtil.registerHub(room.id, canonicalPrefs);

        const socketRoomContext = socketRoomContexts[room.id];
        if (socketRoomContext)
        {
            const signal = new RoomPrefsChangedSignal(room.id, canonicalPrefs);
            socketRoomContext.multicastSignal("roomPrefsChangedSignal", signal);
        }

        return true;
    },
    changeRoomTexturePack: async (room: Room, newTexturePackPath: string): Promise<boolean> =>
    {
        if (!ImageMapUtil.getImageMap("VoxelTexturePackImageMap").hasImagePath(newTexturePackPath))
            return false;

        const success = await DBRoomUtil.changeRoomTexturePackPath(room, newTexturePackPath);
        if (!success)
            return false;

        const roomRuntimeMemory = roomRuntimeMemories[room.id];
        if (roomRuntimeMemory)
            roomRuntimeMemory.room.texturePackPath = newTexturePackPath;

        const socketRoomContext = socketRoomContexts[room.id];
        if (socketRoomContext)
        {
            const signal = new RoomTexturePackChangedSignal(room.id, newTexturePackPath);
            socketRoomContext.multicastSignal("roomTexturePackChangedSignal", signal);
        }

        return true;
    },
    // No browser is told but an admin's, by the user monitor (see UserMonitorServerUtil), only whoever answers for the room
    // here (see ChatSceneWordsUtil): a list of rooms reads their descriptions anew.
    changeRoomDesc: async (room: Room, newRoomDesc: string): Promise<boolean> =>
    {
        const canonicalRoomDesc = RoomDescUtil.canonicalize(newRoomDesc);

        const success = await DBRoomUtil.changeRoomDesc(room, canonicalRoomDesc);
        if (!success)
            return false;

        const roomRuntimeMemory = roomRuntimeMemories[room.id];
        if (roomRuntimeMemory)
            roomRuntimeMemory.room.roomDesc = canonicalRoomDesc;
        if (room.roomType == RoomTypeEnumMap.Hub)
            HubRoomUtil.describeHub(room.id, canonicalRoomDesc);

        return true;
    },
    // Overwrites a loaded room with a room file's contents and settings, in place: its users stay in it,
    // waiting as for a lost connection until the room is sent to them again (see SocketsClient).
    loadRoomFile: async (roomID: string, roomFile: RoomFile): Promise<boolean> =>
    {
        const roomRuntimeMemory = roomRuntimeMemories[roomID];
        if (!roomRuntimeMemory || roomIDsTakingRoomFile.has(roomID))
            return false;
        const room = roomRuntimeMemory.room;

        if (!ImageMapUtil.getImageMap("VoxelTexturePackImageMap").hasImagePath(roomFile.texturePackPath))
            return false;

        // The file decides how the room looks and what it is said to be; where it stands among the hubs stays its own.
        const prefs = RoomPrefsUtil.encode({...RoomPrefsUtil.decode(roomFile.prefs),
            initialJoinPriority: RoomPrefsUtil.decode(room.prefs).initialJoinPriority});
        const roomDesc = RoomDescUtil.canonicalize(roomFile.roomDesc);

        // A Regular room unloads if it empties while a write below is awaited.
        const isStillLoaded = () => roomRuntimeMemories[roomID] == roomRuntimeMemory;

        roomIDsTakingRoomFile.add(roomID);
        for (const socketUserContext of Object.values(socketRoomContexts[roomID].getUserContexts()))
            socketUserContext.notifyRoomReloadStarted();

        try
        {
            // Settings first: nothing retries this write, so its failure has to leave the room as it was.
            if (!await DBRoomUtil.changeRoomSettings(room, roomFile.texturePackPath, prefs, roomDesc))
                return false;

            applyRoomFile(room, roomFile, prefs, roomDesc);
            if (room.roomType == RoomTypeEnumMap.Hub)
                HubRoomUtil.describeHub(roomID, roomDesc);
            if (isStillLoaded())
            {
                PhysicsManager.unload(roomID);
                PhysicsManager.load(roomRuntimeMemory);
            }

            // Stored at once; a failed save is left dirty for the auto-save to retry.
            const saved = await DBRoomUtil.saveRoomContent(room);
            room.dirty = !saved;
            if (saved)
                roomRuntimeMemory.lastSavedTimeInMillis = Date.now();
            return saved;
        }
        finally
        {
            roomIDsTakingRoomFile.delete(roomID);

            // Changed or not, the room is sent whole, its helpers starting over at home, so whatever was queued before it
            // is dropped.
            if (isStillLoaded())
            {
                HelperAgentUtil.restart(roomID);
                PetPlayUtil.restart(roomID);
                for (const socketUserContext of Object.values(socketRoomContexts[roomID].getUserContexts()))
                {
                    socketUserContext.clearAllPendingSignalsToUser();
                    socketUserContext.addPendingSignalToUser("roomChangedSignal",
                        new RoomChangedSignal(roomRuntimeMemory));
                }
            }
        }
    },
}

// Replaces everything a room file holds of the room. Its players, who never persist, stay, and whoever rents a home in it
// goes on renting it; its bills, which no file holds, go with the old room.
function applyRoomFile(room: Room, roomFile: RoomFile, prefs: string, roomDesc: string): void
{
    const playerTypeIndex = ObjectTypeConfigMap.getIndexByType("Player");
    const isPersistent = (obj: AddObjectSignal) =>
        ObjectTypeConfigMap.getConfigByIndex(obj.objectTypeIndex).persistent;
    const rents = HomeRentServerUtil.getRents(room);

    room.voxelGrid = roomFile.voxelGrid;
    room.objectGroup = new ObjectGroup([
        ...Object.values(roomFile.objectGroup.objectById).filter(isPersistent),
        ...Object.values(room.objectById).filter(obj => obj.objectTypeIndex == playerTypeIndex),
    ]);
    room.texturePackPath = roomFile.texturePackPath;
    room.prefs = prefs;
    room.roomDesc = roomDesc;
    HomeRentServerUtil.giveBackRents(room, rents);

    // Where a player stood means nothing in the new room, so each arrives in it again.
    for (const obj of Object.values(room.objectById))
    {
        if (obj.objectTypeIndex == playerTypeIndex)
            obj.transform = SpawnHotspotUtil.pickSpawnTransform(room, "");
    }
}

// Routes a user whose destination was unusable to a hub with space; the reason is reported if none can.
async function fallBackToHub(socketUserContext: UserContext, prevRoomShouldExist: boolean,
    savePlayerMetadata: boolean, rejectionReason: RoomChangeRejectionReason, exitDoorId: string): Promise<UserRoomChangeResult>
{
    const fallbackRoomID = await RoomPickerUtil.pickBestHubRoomID();
    console.warn(`ServerRoomManager :: Original destination is unusable. Falling back to -> roomID = ${fallbackRoomID} (userID = ${socketUserContext.user.id})`);
    if (fallbackRoomID.length == 0)
        return {type: "rejected", reason: rejectionReason};
    return await ServerRoomManager.changeUserRoom(socketUserContext, fallbackRoomID,
        prevRoomShouldExist, savePlayerMetadata, false, "", exitDoorId);
}

// What a user's row keeps of their player, read once the user's own writes of it have landed (a copy still cached then is
// from after them; see DBCacheUtil). undefined if the row couldn't be read, which is not an empty one: a player that
// arrived on it would be saved over everything the row still keeps as they left (see ServerUserManager.addUserToRoom). A
// row that is gone keeps nothing.
async function readPlayerMetadata(userID: string): Promise<{[key: string]: string} | undefined>
{
    await DBUserWriteQueueUtil.settle(userID);
    for (let attempt = 0; attempt < PLAYER_METADATA_READ_ATTEMPTS; ++attempt)
    {
        const result = await DBUserUtil.lookUpUserById(userID);
        if (result.success)
            return result.data[0]?.playerMetadata ?? {};
    }
    console.error(`ServerRoomManager :: Failed to read the player metadata (userID = ${userID})`);
    return undefined;
}

// Whether the door, in the user's room, leads out of the game, to a web page.
function leadsToWebPage(socketUserContext: UserContext, doorId: string): boolean
{
    const roomID = currentRoomIDByUserID[socketUserContext.user.id];
    const door = (roomID == undefined) ? undefined : roomRuntimeMemories[roomID]?.room.objectById[doorId];
    return door != undefined && door.objectTypeIndex == ObjectTypeConfigMap.getIndexByType("Door")
        && DoorObjectTypeConfig.util.getDestinationUrl(door).length > 0;
}

// Removes the user from their current room (never from single-player rooms, which they were never added to). They are out as
// this returns: only whoever goes nowhere else waits for what they leave behind to be stored (see
// ServerUserManager.removeUserFromRoom). Their leaving either kind of room is noted (see ActivityLogUtil).
function leavePreviousRoom(socketUserContext: UserContext,
    prevRoomShouldExist: boolean, savePlayerMetadata: boolean, exitDoorId: string): Promise<void>
{
    const roomID = socketUserContext.isInSinglePlayerRoom ? socketUserContext.singlePlayerMode
        : ServerRoomManager.currentRoomIDByUserID[socketUserContext.user.id];
    if (roomID != undefined)
        ActivityLogUtil.noteLeft(socketUserContext, roomID);
    if (socketUserContext.isInSinglePlayerRoom)
        return Promise.resolve();
    return ServerUserManager.removeUserFromRoom(socketUserContext, prevRoomShouldExist, savePlayerMetadata, exitDoorId);
}

// What moves in a room the user has just been sent, which its contents don't hold, told to them alone.
function tellWhatIsUnderWay(roomID: string, userID: string): void
{
    HelperAgentUtil.tellNewcomer(roomID, userID);
    DollarBillUtil.tellNewcomer(roomID, userID);
    PetPathServerUtil.tellNewcomer(roomID, userID);
    PetPlayUtil.tellNewcomer(roomID, userID);
}

// A transient, content-less RoomRuntimeMemory for a single-player room: not stored, no physics world;
// id and name are the mode. The client fetches the content, and the settings with it (see
// SinglePlayerModeConfig.roomPath).
function buildSinglePlayerRoomRuntimeMemory(mode: string): RoomRuntimeMemory
{
    const room = new Room(mode /*id*/, mode /*roomName*/, RoomTypeEnumMap.SinglePlayer,
        "", "", "" /*texturePackPath*/, RoomPrefsUtil.getDefaultPrefsString(), "" /*roomDesc*/,
        new VoxelGrid([], new VoxelQuadsRuntimeMemory()),
        new ObjectGroup([]));
    return new RoomRuntimeMemory(room, {});
}

async function _loadRoom(roomID: string): Promise<RoomRuntimeMemory | null>
{
    const room = await DBRoomUtil.getRoomContent(roomID);
    if (!room)
        return null;

    const roomRuntimeMemory = new RoomRuntimeMemory(room, {});
    ServerRoomManager.roomRuntimeMemories[roomID] = roomRuntimeMemory;
    ServerRoomManager.socketRoomContexts[roomID] = new SocketRoomContext();

    PhysicsManager.load(roomRuntimeMemory);
    HomeRentServerUtil.endExpiredRents(room);
    return roomRuntimeMemory;
}

// Periodic multiplayer room saving. Unref'd so it never keeps the process alive (e.g. the SSG run);
// shutdown saves explicitly.
let savingInProgress = false;
setInterval(async () => {
    if (savingInProgress)
        return;
    savingInProgress = true;
    await ServerRoomManager.saveMultiplayerRooms();
    savingInProgress = false;
}, 3000).unref();

export default ServerRoomManager;
