import Vector3DUtil from "../../../shared/math/util/vector3DUtil";
import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import DoorObjectTypeConfig, { ENTRANCE_DOOR_OBJECT_ID } from "../../../shared/object/types/objectTypeConfig/doorObjectTypeConfig";
import PetOwnerUtil from "../../../shared/object/util/petOwnerUtil";
import Room from "../../../shared/room/types/room";
import RoomFile from "../../../shared/room/types/roomFile";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import ProceduralRoomPlacementUtil from "../../../shared/room/util/proceduralRoomPlacementUtil";
import ProceduralRoomUtil from "../../../shared/room/util/proceduralRoomUtil";
import RoomGenerationUtil from "../../../shared/room/util/roomGenerationUtil";
import RoomPrefsUtil, { MAX_ROOM_INITIAL_JOIN_PRIORITY } from "../../../shared/room/util/roomPrefsUtil";
import { HUB_ROOM_ID_KEYWORD, MAX_ROOM_X, MAX_ROOM_Z, TEST_ENV_NUM_SEEDS } from "../../../shared/system/sharedConstants";
import ErrorUtil from "../../../shared/system/util/errorUtil";
import { UserTypeEnumMap } from "../../../shared/user/types/userType";
import FakePlayerUtil from "../../agent/util/fakePlayerUtil";
import DBRoomUtil from "../../db/util/dbRoomUtil";
import DBSearchUtil from "../../db/util/dbSearchUtil";
import PetCheatUtil from "../../object/util/petCheatUtil";
import UserContext from "../../sockets/types/userContext";
import { IS_DEV_SERVER, STARTS_IN_TEST_ENV } from "../../system/serverConstants";
import ServerUserManager from "../../user/serverUserManager";
import ServerRoomManager from "../serverRoomManager";
import UserRoomChangeResult from "../types/userRoomChangeResult";

const Key = ObjectMetadataKeyEnumMap;

// The names the test room and the extra room are found again by.
export const TEST_ENV_ROOM_NAME = "Test Env";
export const TEST_ENV_EXTRA_ROOM_NAME = "Test Env Extra";
// What the extra room is described as, and the test room's door to it is called.
const EXTRA_ROOM_DESC = "The test room's extra room, empty";
const EXTRA_ROOM_DOOR_LABEL = "Extra Room";
// How many pets of its own the room keeps at least, and how many of their own whoever comes into it has at least.
export const TEST_ENV_ROOM_PETS = 2;
export const TEST_ENV_OWN_PETS = 1;

let opening = false;

// A dev server's test room, for trying the game's features in one place: built at random with something of every kind
// in it (see ProceduralRoomUtil), where whoever comes in finds the room's pets, pets of their own, and the fake players
// with theirs (see FakePlayerUtil). A hub, so that its zones hold for a member and not for an admin, as in play. With
// it, for trying what goes on between rooms, comes an extra room: an empty hub, a door of each leading to the other. The
// fake players keep moving between the two.
const TestEnvUtil =
{
    // Before a dev server looks up its hubs: the rooms made, where it has none yet, the test room from a seed drawn for
    // it, so that it is the hub people arrive in (see HubRoomUtil.setupHubs). One it has is left as it was stored.
    setUp: async (): Promise<void> =>
    {
        if (!STARTS_IN_TEST_ENV)
            return;
        try
        {
            const seed = Math.floor(Math.random() * TEST_ENV_NUM_SEEDS);
            const rooms = await findOrCreateRooms();
            if (rooms == undefined || (rooms.created && !await build(rooms.testRoomID, makeTestRoom(seed, rooms.extraRoomID))))
                console.error("TestEnvUtil.setUp :: The test room couldn't be made.");
            else if (rooms.created)
                console.log(`TestEnvUtil.setUp :: The test room is built from seed ${seed} ("test env ${seed}" builds it again).`);
        }
        catch (err)
        {
            console.error(`TestEnvUtil.setUp :: Error: ${ErrorUtil.getErrorMessage(err)}`);
        }
    },
    // Builds the room anew from the seed (the same seed, the same room) and takes whoever asks into it. Whether it did:
    // they are told where it didn't, as of a room they couldn't enter.
    open: async (ctx: UserContext, seed: number): Promise<boolean> =>
    {
        if (!IS_DEV_SERVER)
            return false;
        let result: UserRoomChangeResult = {type: "error"};
        if (!opening)
        {
            opening = true;
            try
            {
                result = await open(ctx, seed);
            }
            finally
            {
                opening = false;
            }
        }
        ServerRoomManager.notifyRoomChangeRejection(ctx, result);
        return result.type == "success";
    },
    // Someone has come into a room (see ServerRoomManager.changeUserRoom). The test room they find as it is meant to be:
    // its pets, pets of their own, and the fake players, who are put down about it and the extra room after them. Those
    // come in for someone in the extra room too.
    receive: (ctx: UserContext, room: Room): void =>
    {
        const isTestRoom = isHubNamed(room, TEST_ENV_ROOM_NAME);
        if (!IS_DEV_SERVER || FakePlayerUtil.isFakePlayer(ctx.user.id)
            || !(isTestRoom || isHubNamed(room, TEST_ENV_EXTRA_ROOM_NAME)))
        {
            return;
        }
        if (isTestRoom)
            givePets(ctx, room);
        // (Being built anew, it brings them in once built: see open.)
        if (!opening)
        {
            const loaded = Object.values(ServerRoomManager.roomRuntimeMemories).map(memory => memory.room);
            const roomIDs = [TEST_ENV_ROOM_NAME, TEST_ENV_EXTRA_ROOM_NAME]
                .flatMap(roomName => loaded.find(other => isHubNamed(other, roomName))?.id ?? []);
            FakePlayerUtil.enter(roomIDs).catch(err =>
                console.error(`TestEnvUtil.receive :: Error: ${ErrorUtil.getErrorMessage(err)}`));
        }
    },
}

async function open(ctx: UserContext, seed: number): Promise<UserRoomChangeResult>
{
    // From a multiplayer room alone, as a door is gone through: a single-player mode isn't left this way.
    if (ServerRoomManager.currentRoomIDByUserID[ctx.user.id] == undefined)
        return {type: "error"};
    await FakePlayerUtil.dismissAll();
    const rooms = await findOrCreateRooms();
    if (rooms == undefined || !await build(rooms.testRoomID, makeTestRoom(seed, rooms.extraRoomID)))
        return {type: "error"};
    const roomID = rooms.testRoomID;

    // Gone meanwhile, they are taken nowhere.
    if (ServerUserManager.getSocketUserContext(ctx.user.id) != ctx)
        return {type: "error"};
    if (ServerRoomManager.currentRoomIDByUserID[ctx.user.id] != roomID)
    {
        const result = await ServerRoomManager.changeUserRoom(ctx, roomID, true, true, false);
        if (result.type != "success")
            return result;
    }
    // Whoever it was built around is in it as someone who has just come.
    const memory = ServerRoomManager.roomRuntimeMemories[roomID];
    for (const userID of Object.keys(memory?.participantUserNameByID ?? {}))
    {
        const inside = ServerUserManager.getSocketUserContext(userID);
        if (inside != undefined && !FakePlayerUtil.isFakePlayer(userID))
            givePets(inside, memory.room);
    }
    await FakePlayerUtil.enter([roomID, rooms.extraRoomID]);
    return {type: "success", newRoomID: roomID};
}

// The room's pets made up to their least around someone in it, and theirs to their own least: but for a guest, who
// owns none in play either.
function givePets(ctx: UserContext, room: Room): void
{
    const player = PetOwnerUtil.findPlayer(room, ctx.user.id);
    if (player == undefined)
        return;
    PetCheatUtil.giveRoom(room, TEST_ENV_ROOM_PETS, player.transform.pos);
    if (ctx.user.userType != UserTypeEnumMap.Guest)
        PetCheatUtil.giveOwn(ctx, TEST_ENV_OWN_PETS);
}

// The two rooms' ids, each room loaded, and whether the test room was only just made, still to be built. It is the
// first of the hubs, where people arrive, or the last of them on a server started for plain rooms, as the extra room
// always is. Where they stand among them after that is the admins' to say, as any hub's.
async function findOrCreateRooms(): Promise<{testRoomID: string, extraRoomID: string, created: boolean} | undefined>
{
    const test = await findOrCreateHub(TEST_ENV_ROOM_NAME, STARTS_IN_TEST_ENV ? 0 : MAX_ROOM_INITIAL_JOIN_PRIORITY);
    const extra = await findOrCreateHub(TEST_ENV_EXTRA_ROOM_NAME, MAX_ROOM_INITIAL_JOIN_PRIORITY);
    if (test == undefined || extra == undefined || (extra.created && !await build(extra.roomID, makeExtraRoom(test.roomID))))
        return undefined;
    return {testRoomID: test.roomID, extraRoomID: extra.roomID, created: test.created};
}

async function findOrCreateHub(roomName: string,
    initialJoinPriority: number): Promise<{roomID: string, created: boolean} | undefined>
{
    const found = await DBSearchUtil.rooms.withRoomNameAndType(roomName, RoomTypeEnumMap.Hub);
    if (!found.success)
        return undefined;
    const existingID = found.data[0]?.id;
    const created = (existingID == undefined) ? await DBRoomUtil.createRoom(roomName, RoomTypeEnumMap.Hub, "", "") : undefined;
    const roomID = existingID ?? created?.data[0]?.id;
    const roomRuntimeMemory = (roomID == undefined) ? null : await ServerRoomManager.loadRoom(roomID);
    if (roomID == undefined || roomRuntimeMemory == null)
        return undefined;
    if (existingID != undefined)
        return {roomID, created: false};

    const prefs = RoomPrefsUtil.encode({...RoomPrefsUtil.decode(roomRuntimeMemory.room.prefs), initialJoinPriority});
    return await ServerRoomManager.changeRoomPrefs(roomRuntimeMemory.room, prefs) ? {roomID, created: true} : undefined;
}

// The room a seed gives, but that one of its doors to the hub, which it is itself, leads to the extra room: the nearest
// to its middle, where it is soon found.
function makeTestRoom(seed: number, extraRoomID: string): Room
{
    const room = ProceduralRoomUtil.generateRoom(TEST_ENV_ROOM_NAME, RoomTypeEnumMap.Hub,
        ProceduralRoomUtil.getDefaultParams(seed));
    const middle = {x: 0.5 * MAX_ROOM_X, y: 0, z: 0.5 * MAX_ROOM_Z};
    const [door] = Object.values(room.objectById)
        .filter(obj => obj.objectId != ENTRANCE_DOOR_OBJECT_ID
            && DoorObjectTypeConfig.util.getDestinationRoomId(obj) == HUB_ROOM_ID_KEYWORD)
        .sort((a, b) => Vector3DUtil.distSqr(a.transform.pos, middle) - Vector3DUtil.distSqr(b.transform.pos, middle));
    if (door != undefined)
    {
        Object.assign(door.metadata, ProceduralRoomPlacementUtil.toMetadata({[Key.DestinationRoomId]: extraRoomID,
            [Key.Label]: EXTRA_ROOM_DOOR_LABEL}));
    }
    return room;
}

// An empty room, its door leading back to the test room's.
function makeExtraRoom(testRoomID: string): Room
{
    const room = RoomGenerationUtil.generateRoom(TEST_ENV_EXTRA_ROOM_NAME, RoomTypeEnumMap.Hub);
    room.roomDesc = EXTRA_ROOM_DESC;
    Object.assign(room.objectById[ENTRANCE_DOOR_OBJECT_ID].metadata, ProceduralRoomPlacementUtil.toMetadata({
        [Key.DestinationRoomId]: testRoomID, [Key.DestinationDoorLabel]: EXTRA_ROOM_DOOR_LABEL}));
    return room;
}

// A room built over from one just generated, whoever is in it kept there.
async function build(roomID: string, generated: Room): Promise<boolean>
{
    // Generated as no room's, its objects are this room's from here on.
    for (const obj of Object.values(generated.objectById))
        obj.roomID = roomID;
    return await ServerRoomManager.loadRoomFile(roomID, RoomFile.fromRoom(generated));
}

function isHubNamed(room: Room, roomName: string): boolean
{
    return room.roomType == RoomTypeEnumMap.Hub && room.roomName == roomName;
}

export default TestEnvUtil;
