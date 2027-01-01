import RemoveObjectSignal from "../../shared/object/types/removeObjectSignal";
import SetObjectMetadataSignal from "../../shared/object/types/setObjectMetadataSignal";
import AddObjectSignal from "../../shared/object/types/addObjectSignal";
import ObjectUpdateUtil from "../../shared/object/util/objectUpdateUtil";
import UserContext from "../sockets/types/userContext";
import ServerRoomManager from "../room/serverRoomManager";
import SetObjectTransformSignal from "../../shared/object/types/setObjectTransformSignal";
import ObjectTransform from "../../shared/object/types/objectTransform";
import Room from "../../shared/room/types/room";
import User from "../../shared/user/types/user";
import { UserTypeEnumMap } from "../../shared/user/types/userType";
import ObjectTypeConfigMap from "../../shared/object/maps/objectTypeConfigMap";
import Vector3DUtil from "../../shared/math/util/vector3DUtil";
import { ObjectMetadataKeyEnumMap } from "../../shared/object/types/objectMetadataKey";
import ObjectPriceUtil from "../../shared/object/util/objectPriceUtil";
import PetIncidentUtil from "../agent/util/petIncidentUtil";
import ServerInventoryManager from "../inventory/serverInventoryManager";
import ArrivalLogUtil from "../user/util/arrivalLogUtil";
import PlayerMotionCheckUtil from "../user/util/playerMotionCheckUtil";
import HomeRentServerUtil from "./util/homeRentServerUtil";
import PetServerUtil from "./util/petServerUtil";

const playerTypeIndex = ObjectTypeConfigMap.getIndexByType("Player");
// What the server sets of its own accord, it sets as nobody in particular.
const NOBODY = new User("", "", UserTypeEnumMap.Guest, "", "");
// How far short of a reported move its sweep may leave a body, in world units: more than the wire's rounding, which can
// put one a hair inside a wall, where the next sweep of a body played here (an agent's) would not meet it.
const SWEEP_TOLERANCE = 0.01;

let nonPersistentObjectIdCounter = 0;

const ServerObjectManager =
{
    generateNonPersistentObjectId: (): string =>
    {
        return `@${++nonPersistentObjectIdCounter}`;
    },
    onAddObjectSignalReceived: (socketUserContext: UserContext, obj: AddObjectSignal): boolean =>
    {
        const user = socketUserContext.user;
        const roomID = ServerRoomManager.currentRoomIDByUserID[user.id];
        const roomRuntimeMemory = ServerRoomManager.roomRuntimeMemories[roomID];
        if (!roomRuntimeMemory) // Single-player users have no server-side room; their edits are client-side only and must never mutate the shared room.
        {
            console.error(`ServerObjectManager::onAddObjectSignalReceived :: No room registered for user (userID = ${user.id})`);
            return false;
        }
        const room = roomRuntimeMemory.room;

        // What costs dollars to add (see ObjectPriceUtil) is paid for as it is added, and refused whoever can't.
        // Checked first, so that nobody pays for what the room then refuses. A pet generated is its user's from then
        // on, which their row is told along with what they paid (see PetServerUtil.adopt).
        const price = ObjectPriceUtil.getPrice(room, obj);
        const adopts = PetServerUtil.isAdoption(room, obj);
        if (!ObjectUpdateUtil.canAddObject(user, room, obj)
            || (adopts && !PetServerUtil.canAdopt(socketUserContext))
            || (price > 0 && !ServerInventoryManager.spendDollars(socketUserContext, price, !adopts))
            || !ObjectUpdateUtil.addObject(user, room, obj, false))
        {
            console.error(`onAddObjectSignalReceived :: Failed (objectId=${obj.objectId})`);
            ServerObjectManager.refuseAddObjectSignal(socketUserContext, obj);
            return false;
        }

        const socketRoomContext = ServerRoomManager.socketRoomContexts[roomID];
        socketRoomContext.multicastSignalFromUser("addObjectSignal", obj, socketUserContext);
        if (adopts)
            PetServerUtil.adopt(socketUserContext, room, obj, price);
        return true;
    },
    // A refused edit is answered with what the room really holds of the object, whatever refused it (the edit's own
    // checks, or the user's edit budget; see UserSignalDispatchUtil), since the sender has applied it already.
    refuseAddObjectSignal: (socketUserContext: UserContext, obj: AddObjectSignal) =>
    {
        const room = getRoomOf(socketUserContext);
        if (room)
            socketUserContext.addPendingSignalToUser("removeObjectSignal", new RemoveObjectSignal(room.id, obj.objectId));
    },
    onRemoveObjectSignalReceived: (socketUserContext: UserContext, signal: RemoveObjectSignal): boolean =>
    {
        const user = socketUserContext.user;
        const roomID = ServerRoomManager.currentRoomIDByUserID[user.id];
        const roomRuntimeMemory = ServerRoomManager.roomRuntimeMemories[roomID];
        if (!roomRuntimeMemory) // Single-player users have no server-side room; their edits are client-side only and must never mutate the shared room.
        {
            console.error(`ServerObjectManager::onRemoveObjectSignalReceived :: No room registered for user (userID = ${user.id})`);
            return false;
        }
        const room = roomRuntimeMemory.room;

        // Removing a pet sells it: their own to its owner, the room's to the admin (see PetServerUtil.sell).
        const petSold = PetServerUtil.findPetSoldBy(user, room, signal.objectId);
        const removed = room.objectById[signal.objectId];
        if (!ObjectUpdateUtil.removeObject(user, room, signal))
        {
            console.error(`onRemoveObjectSignalReceived :: Failed (userID = ${user.id})`);
            ServerObjectManager.refuseRemoveObjectSignal(socketUserContext, signal);
            return false;
        }

        // Passed on with no door, which only the server names.
        const socketRoomContext = ServerRoomManager.socketRoomContexts[roomID];
        socketRoomContext.multicastSignalFromUser("removeObjectSignal", new RemoveObjectSignal(room.id, signal.objectId),
            socketUserContext);
        if (petSold != undefined)
            PetServerUtil.sell(socketUserContext, room, petSold);
        void PetServerUtil.onObjectRemoved(removed);
        HomeRentServerUtil.onObjectRemoved(room, removed);
        return true;
    },
    // Left out, a block it is attached to could be refused its removal ever after, with nobody told why.
    refuseRemoveObjectSignal: (socketUserContext: UserContext, signal: RemoveObjectSignal) =>
    {
        const obj = getRoomOf(socketUserContext)?.objectById[signal.objectId];
        if (obj)
            socketUserContext.addPendingSignalToUser("addObjectSignal", obj);
    },
    // The server's own adds and removes (a joining user's player, say), made for owner and announced to the
    // room except to userIDToExclude. Only these may add or remove what no user may (see
    // ObjectTypeConfig.canUserAddObject).
    addObjectAsServer: (room: Room, owner: User, obj: AddObjectSignal, userIDToExclude?: string): boolean =>
    {
        if (!ObjectUpdateUtil.canAddObject(owner, room, obj, true) || !ObjectUpdateUtil.addObject(owner, room, obj, false))
        {
            console.error(`ServerObjectManager::addObjectAsServer :: Failed (objectId=${obj.objectId})`);
            return false;
        }
        ServerRoomManager.socketRoomContexts[room.id].multicastSignal("addObjectSignal", obj, userIDToExclude);
        return true;
    },
    removeObjectAsServer: (room: Room, owner: User, signal: RemoveObjectSignal, userIDToExclude?: string): boolean =>
    {
        if (!ObjectUpdateUtil.canRemoveObject(owner, room, signal, true) ||
            !ObjectUpdateUtil.removeObject(owner, room, signal, false))
        {
            console.error(`ServerObjectManager::removeObjectAsServer :: Failed (objectId=${signal.objectId})`);
            return false;
        }
        ServerRoomManager.socketRoomContexts[room.id].multicastSignal("removeObjectSignal", signal, userIDToExclude);
        return true;
    },
    // Sets what an object holds under a key, of the server's own accord, and tells the room.
    setObjectMetadataAsServer: (room: Room, obj: AddObjectSignal, metadataKey: number, value: string): void =>
    {
        const signal = new SetObjectMetadataSignal(room.id, obj.objectId, metadataKey, value);
        const petStateBefore = getPetState(obj);
        ObjectUpdateUtil.setObjectMetadata(NOBODY, room, signal, false);
        ServerRoomManager.socketRoomContexts[room.id]?.multicastSignal("setObjectMetadataSignal", signal);
        if (metadataKey == ObjectMetadataKeyEnumMap.PetState)
            PetIncidentUtil.noteShown(room, obj, petStateBefore);
    },
    // Whether the room took it as it was sent.
    onSetObjectTransformSignalReceived: (socketUserContext: UserContext, signal: SetObjectTransformSignal): boolean =>
    {
        const user = socketUserContext.user;
        const roomID = ServerRoomManager.currentRoomIDByUserID[user.id];
        const roomRuntimeMemory = ServerRoomManager.roomRuntimeMemories[roomID];
        if (!roomRuntimeMemory) // Single-player users have no server-side room; their edits are client-side only and must never mutate the shared room.
        {
            console.error(`ServerObjectManager::onSetObjectTransformSignalReceived :: No room registered for user (userID = ${user.id})`);
            return false;
        }
        const room = roomRuntimeMemory.room;

        // A move of something gone from the room (one sent before it went) has nothing to move, nor anyone to tell.
        const obj = room.objectById[signal.objectId];
        if (obj == undefined)
            return false;
        const ownMove = !signal.ignorePhysics && obj.objectTypeIndex == playerTypeIndex && obj.sourceUserID == user.id;
        const from = ownMove ? {...obj.transform.pos} : undefined;
        const result = ObjectUpdateUtil.setObjectTransform(user, room, signal);
        // Whoever plays a body has moved it through the room already. The sweep here, straight from the last report, may
        // catch on a corner they went round since: it is put where they have it, or the two would part for good.
        if (!signal.ignorePhysics && !result.desyncDetected && Vector3DUtil.distSqr(result.transform.pos,
            signal.transform.pos) > SWEEP_TOLERANCE * SWEEP_TOLERANCE)
        {
            ObjectUpdateUtil.setObjectTransform(user, room, new SetObjectTransformSignal(room.id, signal.objectId,
                signal.transform, true), false);
        }
        if (from != undefined)
        {
            PlayerMotionCheckUtil.noteMove(socketUserContext, room, from, obj.transform.pos);
            ArrivalLogUtil.noteStep(user.id);
        }

        // If refused, broadcast to everyone including the sender; otherwise to everyone else.
        const socketRoomContext = ServerRoomManager.socketRoomContexts[roomID];
        if (result.desyncDetected)
        {
            const resyncSignal = new SetObjectTransformSignal(signal.roomID, signal.objectId, result.transform, true);
            socketRoomContext.multicastSignal("setObjectTransformSignal", resyncSignal);
        }
        else
        {
            socketRoomContext.multicastSignalFromUser("setObjectTransformSignal", signal, socketUserContext);
        }
        return !result.desyncDetected;
    },
    // Where the room really keeps the object. (One its checks refuse is put back as a desync, above.)
    refuseSetObjectTransformSignal: (socketUserContext: UserContext, signal: SetObjectTransformSignal) =>
    {
        const room = getRoomOf(socketUserContext);
        const obj = room?.objectById[signal.objectId];
        if (room && obj)
        {
            socketUserContext.addPendingSignalToUser("setObjectTransformSignal", new SetObjectTransformSignal(room.id,
                obj.objectId, new ObjectTransform({...obj.transform.pos}, {...obj.transform.dir}, {...obj.transform.scale}),
                true));
        }
    },
    // Whether the change was made.
    onSetObjectMetadataSignalReceived: (socketUserContext: UserContext, signal: SetObjectMetadataSignal): boolean =>
    {
        const user = socketUserContext.user;
        const roomID = ServerRoomManager.currentRoomIDByUserID[user.id];
        const roomRuntimeMemory = ServerRoomManager.roomRuntimeMemories[roomID];
        if (!roomRuntimeMemory) // Single-player users have no server-side room; their edits are client-side only and must never mutate the shared room.
        {
            console.error(`ServerObjectManager::onSetObjectMetadataSignalReceived :: No room registered for user (userID = ${user.id})`);
            return false;
        }
        const room = roomRuntimeMemory.room;
        const petStateBefore = getPetState(room.objectById[signal.objectId]);

        if (!canWearLook(socketUserContext, room, signal) || !ObjectUpdateUtil.setObjectMetadata(user, room, signal))
        {
            console.error(`onSetObjectMetadataSignalReceived :: Failed (objectId = ${signal.objectId})`);
            ServerObjectManager.refuseSetObjectMetadataSignal(socketUserContext, signal);
            return false;
        }

        // Broadcast to other clients
        const socketRoomContext = ServerRoomManager.socketRoomContexts[roomID];
        if (socketRoomContext)
            socketRoomContext.multicastSignalFromUser("setObjectMetadataSignal", signal, socketUserContext);
        // A user's word on how their pets are may say one of them has run out of health.
        if (signal.metadataKey == ObjectMetadataKeyEnumMap.Pets)
            PetServerUtil.buryTheDead(socketUserContext, room);
        else if (signal.metadataKey == ObjectMetadataKeyEnumMap.PetIdentity)
            PetServerUtil.noteIdentityChange(room, signal.objectId);
        else if (signal.metadataKey == ObjectMetadataKeyEnumMap.PetState)
            PetIncidentUtil.noteShown(room, room.objectById[signal.objectId], petStateBefore);
        return true;
    },
    // The value the object still has.
    refuseSetObjectMetadataSignal: (socketUserContext: UserContext, signal: SetObjectMetadataSignal) =>
    {
        const room = getRoomOf(socketUserContext);
        const obj = room?.objectById[signal.objectId];
        if (!room || !obj)
            return;
        const originalMetadata = obj.metadata[signal.metadataKey];
        const originalMetadataValue = originalMetadata ? originalMetadata.str : "";
        // The sender applied the transform it sent too, so that is put back as well.
        const originalTransform = signal.transform ? new ObjectTransform({...obj.transform.pos},
            {...obj.transform.dir}, {...obj.transform.scale}) : undefined;
        socketUserContext.addPendingSignalToUser("setObjectMetadataSignal",
            new SetObjectMetadataSignal(room.id, obj.objectId, signal.metadataKey,
                originalMetadataValue, originalTransform));
    },
}

// What a pet shows of itself, as the room keeps it (see PetShownStateUtil); "" for anything else.
function getPetState(obj: AddObjectSignal | undefined): string
{
    return obj?.metadata[ObjectMetadataKeyEnumMap.PetState]?.str ?? "";
}

// Whether what the signal sets isn't a look the user would have to buy shapes for. Not a rule of the object's type, which
// browsers share and which can't see what a user holds. An NPC's look is an admin's, and buys nothing.
function canWearLook(socketUserContext: UserContext, room: Room, signal: SetObjectMetadataSignal): boolean
{
    const obj = room.objectById[signal.objectId];
    return signal.metadataKey != ObjectMetadataKeyEnumMap.InstancedMeshComposition || obj?.objectTypeIndex != playerTypeIndex
        || ServerInventoryManager.canWear(socketUserContext, obj, signal.metadataValue);
}

// The room the user is in on the server, which a single-player user has none of.
function getRoomOf(socketUserContext: UserContext): Room | undefined
{
    const roomID = ServerRoomManager.currentRoomIDByUserID[socketUserContext.user.id];
    return ServerRoomManager.roomRuntimeMemories[roomID]?.room;
}

export default ServerObjectManager;
