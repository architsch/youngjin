import PetOwnerUtil from "../../../shared/object/util/petOwnerUtil";
import Room from "../../../shared/room/types/room";
import RoomFile from "../../../shared/room/types/roomFile";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import ProceduralRoomUtil from "../../../shared/room/util/proceduralRoomUtil";
import RoomPrefsUtil, { MAX_ROOM_INITIAL_JOIN_PRIORITY } from "../../../shared/room/util/roomPrefsUtil";
import { TEST_ENV_NUM_SEEDS } from "../../../shared/system/sharedConstants";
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

// The name the test room is found again by.
export const TEST_ENV_ROOM_NAME = "Test Env";
// How many pets of its own the room keeps at least, and how many of their own whoever comes into it has at least.
export const TEST_ENV_ROOM_PETS = 2;
export const TEST_ENV_OWN_PETS = 1;

let opening = false;

// A dev server's test room, for trying the game's features in one place: built at random with something of every kind
// in it (see ProceduralRoomUtil), where whoever comes in finds the room's pets, pets of their own, and the fake players
// with theirs (see FakePlayerUtil). A hub, so that its zones hold for a member and not for an admin, as in play.
const TestEnvUtil =
{
    // Before a dev server looks up its hubs: the room made, where it has none yet, from a seed drawn for it, so that it
    // is the hub there is (see HubRoomUtil.setupHubs). One it has is left as it was stored.
    setUp: async (): Promise<void> =>
    {
        if (!STARTS_IN_TEST_ENV)
            return;
        try
        {
            const seed = Math.floor(Math.random() * TEST_ENV_NUM_SEEDS);
            const found = await findOrCreateRoom();
            if (found == undefined || (found.created && !await build(found.roomID, seed)))
                console.error("TestEnvUtil.setUp :: The test room couldn't be made.");
            else if (found.created)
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
    // Someone has come into a room (see ServerRoomManager.changeUserRoom). Into the test room, they find it as it is
    // meant to be: its pets, pets of their own, and the fake players, who are put down about it after them.
    receive: (ctx: UserContext, room: Room): void =>
    {
        if (!IS_DEV_SERVER || room.roomType != RoomTypeEnumMap.Hub || room.roomName != TEST_ENV_ROOM_NAME
            || FakePlayerUtil.isFakePlayer(ctx.user.id))
        {
            return;
        }
        givePets(ctx, room);
        // (Being built anew, it brings them in once built: see open.)
        if (!opening)
        {
            FakePlayerUtil.enter(room.id).catch(err =>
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
    const roomID = (await findOrCreateRoom())?.roomID;
    if (roomID == undefined || !await build(roomID, seed))
        return {type: "error"};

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
    await FakePlayerUtil.enter(roomID);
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

// The test room's id, and whether it was only just made: as the first of the hubs, where people arrive, or the last of
// them on a server started for plain rooms. Where it stands among them after that is the admins' to say, as any hub's.
async function findOrCreateRoom(): Promise<{roomID: string, created: boolean} | undefined>
{
    const found = await DBSearchUtil.rooms.withRoomNameAndType(TEST_ENV_ROOM_NAME, RoomTypeEnumMap.Hub);
    if (!found.success)
        return undefined;
    const existingID = found.data[0]?.id;
    if (existingID != undefined)
        return {roomID: existingID, created: false};

    const created = await DBRoomUtil.createRoom(TEST_ENV_ROOM_NAME, RoomTypeEnumMap.Hub, "", "");
    const roomID = created.success ? created.data[0]?.id : undefined;
    const roomRuntimeMemory = (roomID == undefined) ? null : await ServerRoomManager.loadRoom(roomID);
    if (roomID == undefined || roomRuntimeMemory == null)
        return undefined;
    const prefs = RoomPrefsUtil.encode({...RoomPrefsUtil.decode(roomRuntimeMemory.room.prefs),
        initialJoinPriority: STARTS_IN_TEST_ENV ? 0 : MAX_ROOM_INITIAL_JOIN_PRIORITY});
    return await ServerRoomManager.changeRoomPrefs(roomRuntimeMemory.room, prefs) ? {roomID, created: true} : undefined;
}

// The room built over from the seed, whoever is in it kept there.
async function build(roomID: string, seed: number): Promise<boolean>
{
    if (await ServerRoomManager.loadRoom(roomID) == null)
        return false;
    const generated = ProceduralRoomUtil.generateRoom(TEST_ENV_ROOM_NAME, RoomTypeEnumMap.Hub,
        ProceduralRoomUtil.getDefaultParams(seed));
    // Generated as no room's, its objects are the test room's from here on.
    for (const obj of Object.values(generated.objectById))
        obj.roomID = roomID;
    return await ServerRoomManager.loadRoomFile(roomID, RoomFile.fromRoom(generated));
}

export default TestEnvUtil;
