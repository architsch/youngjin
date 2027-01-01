import { InventoryItemTypeEnumMap } from "../../../shared/inventory/types/inventoryItemType";
import EncodableByteString from "../../../shared/networking/types/encodableByteString";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import InjectPetSignal from "../../../shared/object/types/injectPetSignal";
import { ObjectMetadata } from "../../../shared/object/types/objectMetadata";
import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../shared/object/types/objectTransform";
import PetObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/petObjectTypeConfig";
import PetScrapObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/petScrapObjectTypeConfig";
import ServerPetObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/serverPetObjectTypeConfig";
import { PetActionEnumMap } from "../../../shared/object/types/petAction";
import PetIdentity from "../../../shared/object/types/petIdentity";
import { FaceExpressionEnumMap } from "../../../shared/object/types/faceExpression";
import { PetInjectionEnumMap } from "../../../shared/object/types/petInjection";
import PetRecord from "../../../shared/object/types/petRecord";
import RemoveObjectSignal from "../../../shared/object/types/removeObjectSignal";
import ResurrectPetResultSignal from "../../../shared/object/types/resurrectPetResultSignal";
import ResurrectPetSignal from "../../../shared/object/types/resurrectPetSignal";
import SetObjectMetadataSignal from "../../../shared/object/types/setObjectMetadataSignal";
import NpcFacingUtil from "../../../shared/object/util/npcFacingUtil";
import ObjectAttachmentUtil from "../../../shared/object/util/objectAttachmentUtil";
import ObjectIdUtil from "../../../shared/object/util/objectIdUtil";
import ObjectUpdateUtil from "../../../shared/object/util/objectUpdateUtil";
import { PET_WRENCH_HEALTH } from "../../../shared/object/util/petBehaviorUtil";
import PetBodyUtil, { PET_WALKER } from "../../../shared/object/util/petBodyUtil";
import PetIdentityUtil from "../../../shared/object/util/petIdentityUtil";
import PetInjectionUtil from "../../../shared/object/util/petInjectionUtil";
import PetNeedsUtil from "../../../shared/object/util/petNeedsUtil";
import PetOwnerUtil from "../../../shared/object/util/petOwnerUtil";
import PetRecordUtil, { MAX_PETS_PER_USER } from "../../../shared/object/util/petRecordUtil";
import PetSaleUtil from "../../../shared/object/util/petSaleUtil";
import PetScrapUtil from "../../../shared/object/util/petScrapUtil";
import PetShownStateUtil, { PET_BATTERY_LEVELS, PET_RUST_LEVELS } from "../../../shared/object/util/petShownStateUtil";
import Room from "../../../shared/room/types/room";
import { COLLISION_LAYER_HEIGHT, DIR_VEC_BY_NAME, PET_PRICE_DOLLARS, ROOF_LAYER,
    UNIT_VEC3 } from "../../../shared/system/sharedConstants";
import LogUtil from "../../../shared/system/util/logUtil";
import User from "../../../shared/user/types/user";
import { UserTypeEnumMap } from "../../../shared/user/types/userType";
import VoxelVertex from "../../../shared/voxel/types/voxelVertex";
import VoxelPathUtil from "../../../shared/voxel/util/voxelPathUtil";
import ActivityLogUtil from "../../agent/util/activityLogUtil";
import ChatMemoryUtil from "../../agent/util/chatMemoryUtil";
import DBInventoryUtil from "../../db/util/dbInventoryUtil";
import DBPetUtil from "../../db/util/dbPetUtil";
import DBUserUtil from "../../db/util/dbUserUtil";
import DBUserWriteQueueUtil from "../../db/util/dbUserWriteQueueUtil";
import ServerInventoryManager from "../../inventory/serverInventoryManager";
import ServerRoomManager from "../../room/serverRoomManager";
import UserContext from "../../sockets/types/userContext";
import ServerUserManager from "../../user/serverUserManager";
import ServerObjectManager from "../serverObjectManager";
import PetPlayUtil from "./petPlayUtil";

const PET_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(PetObjectTypeConfig.objectType);
const SERVER_PET_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(ServerPetObjectTypeConfig.objectType);
const SCRAP_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(PetScrapObjectTypeConfig.objectType);
const DOLLAR = InventoryItemTypeEnumMap.Dollar;
// How many steps of rust a wrench takes off what a pet shows, at the least: what its health then shows by itself follows.
const RUST_LEVELS_PER_WRENCH = Math.floor(PET_WRENCH_HEALTH * PET_RUST_LEVELS);
// How many times a write of a user's pets that fails is tried, and how long it waits before each further try.
const SAVE_ATTEMPTS = 3;
const SAVE_RETRY_MS = 500;
// What a pet remembers of its owner from its resurrection on, in the words its memories are kept in.
const REVIVAL_MEMORY = "Brought me back to life after I had died";
const UP = DIR_VEC_BY_NAME["+y"];

// The server's part in pets (see PetObjectTypeConfig): which pets each user owns, which is the server's alone to change
// (see PetRecordUtil), what they pay and are paid for them, what becomes of one that dies, how its owner has it back,
// and what is put into one, for dollars. How a pet behaves is whoever plays it's: its owner's browser, or the server
// (see PetPlayUtil).
//
// A user's record of their pets is their player's Pets metadata, and so part of what their row keeps of their player
// (see ServerUserManager). Each change of which pets it lists is made there at once and written to the row at once, with
// the dollars that go with it, in turn with the user's other writes (see DBUserWriteQueueUtil).
const PetServerUtil =
{
    // Whether adding the object is a user's generating a pet that will follow them: one their record doesn't list.
    isAdoption: (room: Room, obj: AddObjectSignal): boolean =>
    {
        return obj.objectTypeIndex == PET_TYPE_INDEX
            && PetOwnerUtil.findRecord(room, obj.sourceUserID, obj.objectId) == undefined;
    },
    // Whether an add a user's browser sent is one of their pets coming into the room after them.
    isComingIn: (ctx: UserContext, obj: AddObjectSignal): boolean =>
    {
        const room = getRoomOf(ctx);
        return room != undefined && obj.objectTypeIndex == PET_TYPE_INDEX
            && PetOwnerUtil.findRecord(room, ctx.user.id, obj.objectId) != undefined;
    },
    // Whether a value a user's browser sets is its telling of a pet it plays (what the pet shows or says, or how the
    // user's pets are) rather than anything the user did, which changing who a pet is would be.
    isWordOfPet: (ctx: UserContext, signal: SetObjectMetadataSignal): boolean =>
    {
        return signal.metadataKey == ObjectMetadataKeyEnumMap.Pets
            || (signal.metadataKey != ObjectMetadataKeyEnumMap.PetIdentity
                && PetOwnerUtil.isPet(getRoomOf(ctx)?.objectById[signal.objectId]));
    },
    // Who a pet is has just been changed, as an admin may one the room keeps (see ServerPetObjectTypeConfig): whoever
    // plays it here takes it up as that.
    noteIdentityChange: (room: Room, objectId: string): void =>
    {
        const pet = room.objectById[objectId];
        if (pet != undefined && PetOwnerUtil.isPet(pet))
            PetPlayUtil.become(room, pet);
    },
    // Whether the user's record can take a pet: only if their player arrived with it (see
    // ServerUserManager.hasReadPlayerMetadata), or the pets their row still keeps would be written over with this one.
    canAdopt: (ctx: UserContext): boolean =>
    {
        return ServerUserManager.hasReadPlayerMetadata(ctx.user.id);
    },
    // A pet its user has just generated and put in the room, for dollars already taken from what they hold (see
    // ServerInventoryManager.spendDollars): theirs from now on.
    adopt: (ctx: UserContext, room: Room, pet: AddObjectSignal, price: number): void =>
    {
        const records = PetOwnerUtil.getRecords(room, ctx.user.id);
        records.push({petId: pet.objectId, identity: PetIdentityUtil.getObjectIdentity(pet), needs: PetNeedsUtil.getFresh()});
        keep(room, ctx.user.id, records, -price);
        ActivityLogUtil.notePet(ctx, "got", toNoted(ctx, room, pet));
    },
    // A user's record with these pets more, for nothing and with none of them in the room yet (see PetCheatUtil):
    // whoever plays the user's pets brings each in after them, as any they own.
    list: (room: Room, userID: string, pets: {petId: string, identity: PetIdentity}[]): void =>
    {
        keep(room, userID, [...PetOwnerUtil.getRecords(room, userID),
            ...pets.map(pet => ({...pet, needs: PetNeedsUtil.getFresh()}))], 0);
    },
    // A user's record without the pets of these ids, for nothing (see PetCheatUtil): their browser brings none of them
    // in again.
    unlist: (room: Room, userID: string, petIds: string[]): void =>
    {
        keep(room, userID, PetOwnerUtil.getRecords(room, userID).filter(record => !petIds.includes(record.petId)), 0);
    },
    // The object, if removing it sells a pet (see sell): one of the user's own, or, for an admin, one the room keeps
    // (see ServerPetObjectTypeConfig).
    findPetSoldBy: (user: User, room: Room, objectId: string): AddObjectSignal | undefined =>
    {
        const obj = room.objectById[objectId];
        return (PetOwnerUtil.isPet(obj) && ObjectTypeConfigMap.getConfigByIndex(obj.objectTypeIndex)
            .canUserRemoveObject(user, room, obj)) ? obj : undefined;
    },
    // A pet that whoever may has just removed from the room, which sells it: they are paid what it is worth in the
    // health it was last known to be in (see PetSaleUtil), and one of their own is theirs no longer.
    sell: (ctx: UserContext, room: Room, pet: AddObjectSignal): void =>
    {
        if (pet.objectTypeIndex == SERVER_PET_TYPE_INDEX)
        {
            const needs = PetNeedsUtil.decode(pet.metadata[ObjectMetadataKeyEnumMap.PetNeeds]?.str ?? "");
            ServerInventoryManager.addItem(ctx, DOLLAR, PetSaleUtil.getPrice(needs.health));
            ActivityLogUtil.notePet(ctx, "sold", toNoted(ctx, room, pet));
            return;
        }
        const records = PetOwnerUtil.getRecords(room, ctx.user.id);
        const record = records.find(owned => owned.petId == pet.objectId);
        if (record == undefined)
            return;
        // In the health the server plays it in (an agent's), or its owner's browser last told.
        const price = PetSaleUtil.getPrice((PetPlayUtil.getNeeds(room, pet.objectId) ?? record.needs).health);
        ServerInventoryManager.addItem(ctx, DOLLAR, price, false);
        keep(room, ctx.user.id, records.filter(owned => owned != record), price);
        ActivityLogUtil.notePet(ctx, "sold", toNoted(ctx, room, pet));
        // It can't come back, as one that died may from its scrap.
        void ChatMemoryUtil.forget(ctx.user.id, ChatMemoryUtil.getPetKey(ctx.user.id, pet.objectId), Date.now());
    },
    // After an object was taken away, or made way for another: without its scrap a dead pet can't come back, and forgets its
    // owner. Not where they have it back already (scrap can be left over, as after a crash), nor where a room file is
    // loaded over the room, since another may bring the scrap back.
    onObjectRemoved: async (removed: AddObjectSignal): Promise<void> =>
    {
        const petId = (removed.objectTypeIndex == SCRAP_TYPE_INDEX) ? PetScrapUtil.getPetId(removed) : "";
        if (petId.length == 0)
            return;
        // The owner's row lists their pets wherever they are, once what is being written of it has landed.
        const ownerUserID = removed.sourceUserID;
        await DBUserWriteQueueUtil.settle(ownerUserID);
        const owner = await DBUserUtil.findUserById(ownerUserID);
        if (owner == undefined)
            return;
        const owned = PetRecordUtil.decode(owner.playerMetadata[ObjectMetadataKeyEnumMap.Pets] ?? "");
        if (!owned.some(record => record.petId == petId))
            await ChatMemoryUtil.forget(ownerUserID, ChatMemoryUtil.getPetKey(ownerUserID, petId), Date.now());
    },
    // After a user's word on how their pets are (see PetRecordUtil.encodeReport): each one in the room that has run
    // out of health dies.
    buryTheDead: (ctx: UserContext, room: Room): void =>
    {
        for (const record of PetOwnerUtil.getRecords(room, ctx.user.id))
        {
            const pet = room.objectById[record.petId];
            if (record.needs.health <= 0 && pet != undefined && pet.objectTypeIndex == PET_TYPE_INDEX
                && pet.sourceUserID == ctx.user.id)
            {
                PetServerUtil.bury(room, pet);
            }
        }
    },
    // A pet that has run out of health: shown dead, then taken away, with its scrap left where it stood, or as near as
    // a floor takes it (see leaveScrap); and its owner's no longer.
    bury: (room: Room, pet: AddObjectSignal): void =>
    {
        const owner = getOwner(pet);
        const shown = {...PetShownStateUtil.getObjectState(pet), action: PetActionEnumMap.Dead,
            expression: FaceExpressionEnumMap.Off, targetId: ""};
        ServerObjectManager.setObjectMetadataAsServer(room, pet, ObjectMetadataKeyEnumMap.SentMessage, "");
        ServerObjectManager.setObjectMetadataAsServer(room, pet, ObjectMetadataKeyEnumMap.PetState,
            PetShownStateUtil.encode(shown));

        leaveScrap(room, owner, pet);
        ServerObjectManager.removeObjectAsServer(room, owner, new RemoveObjectSignal(room.id, pet.objectId));
        if (pet.objectTypeIndex != PET_TYPE_INDEX)
            return;
        const records = PetOwnerUtil.getRecords(room, pet.sourceUserID);
        if (records.some(owned => owned.petId == pet.objectId))
            keep(room, pet.sourceUserID, records.filter(owned => owned.petId != pet.objectId), 0);
        const ownerContext = ServerUserManager.getSocketUserContext(pet.sourceUserID);
        if (ownerContext != undefined)
            ActivityLogUtil.notePet(ownerContext, "died", toNoted(ownerContext, room, pet));
    },
    // Someone's asking to put a battery or a wrench into a pet in their room (see InjectPetSignal): whether they did.
    // It goes in if the pet would be the better for it (see PetInjectionUtil.canInject) and they have the dollars it
    // costs, which are taken, but not while the pet is offline: a browser without its connection wouldn't hear of it,
    // and what was paid for would be lost. The room is told, whoever asked included, and whoever plays the pet makes it
    // the better for it: its owner's browser at that word, or the server (see PetPlayUtil). What the pet shows is set at
    // once to about what it will show by itself, so that the next to ask finds it as it now is.
    onInjectPetSignalReceived: (ctx: UserContext, signal: InjectPetSignal): boolean =>
    {
        const room = getRoomOf(ctx);
        const pet = room?.objectById[signal.objectId];
        if (room == undefined || pet == undefined || !PetInjectionUtil.isInjection(signal.injection)
            || !PetInjectionUtil.canInject(pet, signal.injection)
            || PetOwnerUtil.isOffline(pet, PetOwnerUtil.findPlayer(room, pet.sourceUserID))
            || !ServerInventoryManager.spendDollars(ctx, PetInjectionUtil.getPrice(signal.injection)))
        {
            return false;
        }
        const shown = PetShownStateUtil.getObjectState(pet);
        if (signal.injection == PetInjectionEnumMap.Battery)
            Object.assign(shown, {batteryLevel: PET_BATTERY_LEVELS, powerless: false});
        else
            shown.rust = Math.max(0, shown.rust - RUST_LEVELS_PER_WRENCH);
        ServerObjectManager.setObjectMetadataAsServer(room, pet, ObjectMetadataKeyEnumMap.PetState,
            PetShownStateUtil.encode(shown));
        ServerRoomManager.socketRoomContexts[room.id].multicastSignal("injectPetSignal",
            new InjectPetSignal(room.id, pet.objectId, signal.injection));
        PetPlayUtil.inject(room, pet, signal.injection);
        ActivityLogUtil.notePet(ctx, (signal.injection == PetInjectionEnumMap.Battery) ? "charged" : "repaired",
            toNoted(ctx, room, pet));
        return true;
    },
    // Someone's asking for a pet of theirs back from its scrap (see ResurrectPetSignal), and the answer: whether it is.
    onResurrectPetSignalReceived: (ctx: UserContext, signal: ResurrectPetSignal): boolean =>
    {
        const resurrected = resurrect(ctx, signal.objectId);
        ctx.addPendingSignalToUser("resurrectPetResultSignal", new ResurrectPetResultSignal(signal.objectId, resurrected));
        return resurrected;
    },
}

// Gives a user a pet of theirs back from its scrap (see PetScrapUtil), who it was and as good as new, for the price of a
// new one. It is theirs from here on, in the one write that takes the dollars, whatever becomes of the room or of them:
// what its scrap is then seen to go through, and where the pet comes back, follow from that (see PetRevivalServerUtil).
function resurrect(ctx: UserContext, scrapObjectId: string): boolean
{
    const room = getRoomOf(ctx);
    const scrap = room?.objectById[scrapObjectId];
    if (room == undefined || scrap == undefined || !PetScrapUtil.isOfferedTo(room, scrap, ctx.user.id))
        return false;
    const records = PetOwnerUtil.getRecords(room, ctx.user.id);
    if (records.length >= MAX_PETS_PER_USER || !PetServerUtil.canAdopt(ctx)
        || !ServerInventoryManager.spendDollars(ctx, PET_PRICE_DOLLARS, false))
    {
        return false;
    }
    const petId = PetScrapUtil.getPetId(scrap);
    // Told ahead of the record, by which whoever plays the user's pets brings in one that isn't coming back here.
    ServerObjectManager.setObjectMetadataAsServer(room, scrap, ObjectMetadataKeyEnumMap.PetState,
        PetScrapUtil.encodeState(petId, true));
    const identity = PetIdentityUtil.getObjectIdentity(scrap);
    records.push({petId, identity, needs: PetNeedsUtil.getFresh()});
    keep(room, ctx.user.id, records, -PET_PRICE_DOLLARS);
    // All it remembered goes by its id, and so is still there; and it will know what its owner did for it.
    const petKey = ChatMemoryUtil.getPetKey(ctx.user.id, petId);
    void ChatMemoryUtil.noteForPet(ctx.user.id, petKey, REVIVAL_MEMORY, Date.now());
    ActivityLogUtil.notePet(ctx, "resurrected", {key: petKey, name: identity.name, own: true});
    return true;
}

// A pet as what someone did for it or with it is noted (see ActivityLogUtil).
function toNoted(ctx: UserContext, room: Room, pet: AddObjectSignal): {key: string, name: string, own: boolean}
{
    return {key: ChatMemoryUtil.getKeyOfPet(room.id, pet), name: PetIdentityUtil.getObjectIdentity(pet).name,
        own: PetOwnerUtil.getOwnerUserID(pet) == ctx.user.id};
}

// The room the user is in on the server, which a single-player user has none of.
function getRoomOf(ctx: UserContext): Room | undefined
{
    return ServerRoomManager.roomRuntimeMemories[ServerRoomManager.currentRoomIDByUserID[ctx.user.id]]?.room;
}

// Makes a user's record what it is given, on their player, for everyone in the room, and in their row, with a change in
// their dollars. Nothing for a user who isn't in the room, who has no pet there either.
function keep(room: Room, userID: string, records: PetRecord[], dollarsChange: number): void
{
    const player = PetOwnerUtil.findPlayer(room, userID);
    if (player == undefined)
        return;
    const pets = PetRecordUtil.encode(records);
    ServerObjectManager.setObjectMetadataAsServer(room, player, ObjectMetadataKeyEnumMap.Pets, pets);
    if (ServerUserManager.hasReadPlayerMetadata(userID))
        void DBUserWriteQueueUtil.run(userID, () => save(userID, pets, dollarsChange));
}

// Written again if it fails. One that still fails leaves the pets to the next write of them, which holds all of them
// (the next change, or the user's leaving the room), and the dollars to a write of their own.
async function save(userID: string, pets: string, dollarsChange: number): Promise<void>
{
    for (let attempt = 0; attempt < SAVE_ATTEMPTS; ++attempt)
    {
        if (attempt > 0)
            await new Promise(resolve => setTimeout(resolve, SAVE_RETRY_MS * attempt));
        if (await DBPetUtil.savePets(userID, pets, dollarsChange))
            return;
    }
    LogUtil.log("PetServerUtil - a user's pets were not saved", {userID, dollarsChange}, "high", "error");
    if (dollarsChange != 0)
        await DBInventoryUtil.addItem(userID, DOLLAR, dollarsChange);
}

// Whoever made a pet: as they are connected, or else as the pet has them, a user like any other.
function getOwner(pet: AddObjectSignal): User
{
    return ServerUserManager.getSocketUserContext(pet.sourceUserID)?.user
        ?? new User(pet.sourceUserID, pet.sourceUserName, UserTypeEnumMap.Guest, "", "");
}

// The dead pet's scrap, under its name and facing the way it faced: on the floor it stood on, or else on the floor that
// takes one nearest where it would have come down, higher than it could have stepped up only where the room has no other.
// One that somebody owned they may bring back from it (see PetScrapUtil).
function leaveScrap(room: Room, owner: User, pet: AddObjectSignal): void
{
    const metadata: ObjectMetadata = {
        [ObjectMetadataKeyEnumMap.PetIdentity]: new EncodableByteString(PetIdentityUtil.encode(
            PetIdentityUtil.getObjectIdentity(pet))),
        [ObjectMetadataKeyEnumMap.Facing]: new EncodableByteString(NpcFacingUtil.encode(
            PetBodyUtil.getFacing(pet.transform.dir))),
    };
    if (pet.objectTypeIndex == PET_TYPE_INDEX)
        metadata[ObjectMetadataKeyEnumMap.PetState] = new EncodableByteString(PetScrapUtil.encodeState(pet.objectId, false));
    const objectId = ObjectIdUtil.generateUniqueObjectId(room.objectById);
    const takesScrap = (transform: ObjectTransform) =>
        ObjectAttachmentUtil.canPlaceObject(room, objectId, SCRAP_TYPE_INDEX, transform);

    const {voxels} = room.voxelGrid;
    const feet = PetBodyUtil.getFeet(pet.transform.pos);
    let spot = ObjectAttachmentUtil.findPlacement(room, SCRAP_TYPE_INDEX, feet, UP, {...UNIT_VEC3}, takesScrap);
    if (spot == undefined)
    {
        const standOn = (vertex: VoxelVertex) => new ObjectTransform(VoxelPathUtil.toWorld(vertex), {...UP}, {...UNIT_VEC3});
        const floor = PetBodyUtil.getFloorUnder(voxels, feet);
        const findUpTo = (highestLayer: number) => VoxelPathUtil.findNearestStandable(voxels, floor,
            candidate => takesScrap(standOn(candidate)), PET_WALKER, highestLayer);
        const vertex = findUpTo(Math.round(floor.y / COLLISION_LAYER_HEIGHT) + PET_WALKER.climbLayers) ?? findUpTo(ROOF_LAYER);
        spot = (vertex == undefined) ? undefined : standOn(vertex);
    }
    if (spot == undefined || !makeRoomForScrap(room, owner))
        return;
    ServerObjectManager.addObjectAsServer(room, owner, new AddObjectSignal(room.id, pet.sourceUserID, pet.sourceUserName,
        SCRAP_TYPE_INDEX, objectId, spot, metadata));
}

// Whether the room can take one more scrap, its oldest taken away where it is full. Never one coming back to life, which
// its owner has paid for.
function makeRoomForScrap(room: Room, owner: User): boolean
{
    while (ObjectUpdateUtil.isMaxCountReached(room, SCRAP_TYPE_INDEX))
    {
        const oldest = Object.values(room.objectById).find(obj => obj.objectTypeIndex == SCRAP_TYPE_INDEX
            && !PetScrapUtil.isReviving(obj));
        if (oldest == undefined
            || !ServerObjectManager.removeObjectAsServer(room, owner, new RemoveObjectSignal(room.id, oldest.objectId)))
        {
            return false;
        }
        void PetServerUtil.onObjectRemoved(oldest);
    }
    return true;
}

export default PetServerUtil;
