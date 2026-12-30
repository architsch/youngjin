/**
 * A dev server's test room (see TestEnvUtil). What a room built at random holds is procedural-room.test.ts's, the pets
 * given for nothing pet.test.ts's, and the cheat code that asks for this room cheat-debug-command.test.ts's.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// Analytics write to Firestore directly.
vi.mock("../../../src/server/analytics/serverAnalyticsManager", () => ({ default: {
    recordArrival: vi.fn(async () => {}),
    recordReturnVisit: vi.fn(async () => {}),
    recordMilestone: vi.fn(async () => {}),
} }));

// Whether the server is a developer's own (see IS_DEV_SERVER), and whether it was started for plain rooms (see
// STARTS_IN_TEST_ENV), for a test to set.
const server = vi.hoisted(() => ({isDev: true, plain: false}));
vi.mock("../../../src/server/system/serverConstants", async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    get IS_DEV_SERVER() { return server.isDev; },
    get STARTS_IN_TEST_ENV() { return server.isDev && !server.plain; },
}));

import { harness, ConnectedUser } from "../helpers/serverHarness";
import { getPendingSignals } from "../helpers/invariants";
import { holdDraw } from "../helpers/randomDraws";
import AgentBodyUtil from "../../../src/server/agent/util/agentBodyUtil";
import FakePlayer from "../../../src/server/agent/types/fakePlayer";
import FakePlayerUtil, { FAKE_PLAYER_NAMES } from "../../../src/server/agent/util/fakePlayerUtil";
import HelperAgentUtil from "../../../src/server/agent/util/helperAgentUtil";
import DBUserWriteQueueUtil from "../../../src/server/db/util/dbUserWriteQueueUtil";
import { PET_CHEAT_FARTHEST } from "../../../src/server/object/util/petCheatUtil";
import TestEnvUtil, { TEST_ENV_EXTRA_ROOM_NAME, TEST_ENV_ROOM_NAME,
    TEST_ENV_ROOM_PETS } from "../../../src/server/room/util/testEnvUtil";
import Vec3 from "../../../src/shared/math/types/vec3";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import EncodingUtil from "../../../src/shared/networking/util/encodingUtil";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import DoorObjectTypeConfig, { ENTRANCE_DOOR_OBJECT_ID } from "../../../src/shared/object/types/objectTypeConfig/doorObjectTypeConfig";
import { PLAYER_HEIGHT } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import RemoveObjectSignal from "../../../src/shared/object/types/removeObjectSignal";
import DoorEntranceUtil from "../../../src/shared/object/util/doorEntranceUtil";
import PetBodyUtil from "../../../src/shared/object/util/petBodyUtil";
import PetRecordUtil from "../../../src/shared/object/util/petRecordUtil";
import Room from "../../../src/shared/room/types/room";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import ProceduralRoomUtil from "../../../src/shared/room/util/proceduralRoomUtil";
import { TEST_ENV_NUM_SEEDS } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";

const { ServerRoomManager, ServerObjectManager, HubRoomUtil, PhysicsManager } = harness;

// Room ids as Firestore makes them (twenty letters and digits).
const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const OTHER_HUB_ID = "hubBBBBBBBBBBBBBBBBB";
const SEED = 20261222;
const PLAYER_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Player");
const SERVER_PET_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("ServerPet");
const NOBODY = new User("", "", UserTypeEnumMap.Guest, "", "");
// The draw the server's start is held at, and the seed it then builds the room from.
const START_DRAW = 0.25;
const START_SEED = Math.floor(START_DRAW * TEST_ENV_NUM_SEEDS);

// Where people stand in the plain hub, on its lower floor: someone real at its middle, and the fake players apart from
// one another on a grid over the rest of it.
const SOMEONE_SPOT = {x: 16, z: 16};

async function join(userName: string, at?: {x: number, z: number},
    userType: number = UserTypeEnumMap.Member): Promise<ConnectedUser>
{
    const user = harness.connectUser({id: `id-${userName}`, userName, userType});
    await harness.joinRoom(user, HUB_ID);
    if (at != undefined)
        stand(user.user.id, at);
    return user;
}

// Puts someone's player down on the lower floor.
function stand(userID: string, at: {x: number, z: number}): void
{
    const player = harness.getPlayerObject(userID)!;
    Object.assign(player.transform.pos, {x: at.x, y: 0.5 * PLAYER_HEIGHT, z: at.z});
    PhysicsManager.setObjectTransform(player.roomID, player.objectId, player.transform, true);
}

function positionOf(userID: string): Vec3
{
    return {...harness.getPlayerObject(userID)!.transform.pos};
}

function distanceAcross(a: Vec3, b: Vec3): number
{
    return Math.hypot(a.x - b.x, a.z - b.z);
}

function roomsNamed(roomName: string): Room[]
{
    return Object.values(ServerRoomManager.roomRuntimeMemories).map(memory => memory.room)
        .filter(room => room.roomName == roomName);
}

// The test room, once there is one.
function testRoom(): Room
{
    return roomsNamed(TEST_ENV_ROOM_NAME)[0];
}

// The rooms that the things in a room lead to, "" for each that leads to none.
function destinationsIn(room: Room): string[]
{
    return Object.values(room.objectById).map(obj => DoorObjectTypeConfig.util.getDestinationRoomId(obj));
}

async function leadEntrance(hubID: string, destinationID: string): Promise<void>
{
    const {room} = (await ServerRoomManager.loadRoom(hubID))!;
    room.objectById[ENTRANCE_DOOR_OBJECT_ID].metadata[ObjectMetadataKeyEnumMap.DestinationRoomId] =
        new EncodableByteString(destinationID);
}

// Steps the fake players and the bodies the server moves, as its flushes do, until something has come about.
async function stepUntil(cameAbout: () => boolean, maxFlushes: number = 600): Promise<void>
{
    for (let i = 0; i < maxFlushes && !cameAbout(); ++i)
    {
        vi.setSystemTime(Date.now() + 200);
        FakePlayerUtil.stepAll(0.2);
        AgentBodyUtil.stepAll(0.2);
        await new Promise(resolve => setImmediate(resolve));
    }
    expect(cameAbout()).toBe(true);
}

// The test room as a dev server has it from its start, with its hubs as it then looks them up.
async function startUp(): Promise<Room>
{
    await holdDraw(START_DRAW, () => TestEnvUtil.setUp());
    await HubRoomUtil.setupHubs();
    return testRoom();
}

// Someone coming into the test room, as their page opens in it.
async function arrive(userName: string, userType: number = UserTypeEnumMap.Member): Promise<ConnectedUser>
{
    const user = harness.connectUser({id: `id-${userName}`, userName, userType});
    expect((await harness.joinRoom(user, testRoom().id)).type).toBe("success");
    return user;
}

// The room a seed gives, as the test room is built from it.
function generated(seed: number): Room
{
    return ProceduralRoomUtil.generateRoom(TEST_ENV_ROOM_NAME, RoomTypeEnumMap.Hub, ProceduralRoomUtil.getDefaultParams(seed));
}

function blocksOf(room: Room): Buffer
{
    const bufferState = EncodingUtil.startEncoding();
    room.voxelGrid.encode(bufferState);
    return Buffer.from(new Uint8Array(EncodingUtil.endEncoding(bufferState)));
}

function playersIn(room: Room): AddObjectSignal[]
{
    return Object.values(room.objectById).filter(obj => obj.objectTypeIndex == PLAYER_TYPE_INDEX);
}

// The pets the room keeps.
function roomPetsIn(room: Room): AddObjectSignal[]
{
    return Object.values(room.objectById).filter(obj => obj.objectTypeIndex == SERVER_PET_TYPE_INDEX);
}

// Whatever pets of its own the room was built with, gone.
function takeRoomPetsAway(room: Room): void
{
    for (const pet of roomPetsIn(room))
        ServerObjectManager.removeObjectAsServer(room, NOBODY, new RemoveObjectSignal(room.id, pet.objectId));
    expect(roomPetsIn(room)).toEqual([]);
}

// The pets someone owns, as their record lists them.
function recordsOf(userID: string)
{
    return PetRecordUtil.getPlayerRecords(harness.getPlayerObject(userID));
}

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    // Only the clock: promises and the harness's own timers run as usual.
    vi.useFakeTimers({toFake: ["Date"]});
    Object.assign(server, {isDev: true, plain: false});
    harness.reset();
    harness.seedHub(HUB_ID);
});

afterEach(async () => {
    await FakePlayerUtil.dismissAll();
    await HelperAgentUtil.stop();
    // What a record's change left on its way to a row lands before the next scene, whose users go by the same ids.
    await DBUserWriteQueueUtil.drain();
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe("a dev server's test room", () => {
    // (The server makes its own hubs as it starts.)
    beforeEach(() => {
        harness.reset();
    });

    it("is made as the server starts, from a seed drawn for it: the hub whoever arrives is taken into, with an empty "
        + "one beside it, a door of each leading to the other", async () => {
        const room = await startUp();
        expect(room.roomType).toBe(RoomTypeEnumMap.Hub);
        expect(blocksOf(room).equals(blocksOf(generated(START_SEED)))).toBe(true);
        const [extraRoom] = roomsNamed(TEST_ENV_EXTRA_ROOM_NAME);
        expect(Object.keys(HubRoomUtil.initialJoinPriorityByHubRoomID).sort()).toEqual([room.id, extraRoom.id].sort());
        expect(destinationsIn(room)).toContain(extraRoom.id);
        expect(destinationsIn(extraRoom)).toEqual([room.id]);
        const newcomer = harness.connectUser({id: "id-newcomer", userName: "newcomer"});
        expect(await harness.appStartJoin(newcomer)).toEqual({type: "success", newRoomID: room.id});
    });

    it.each([["started for plain rooms", {isDev: true, plain: true}], ["that is no developer's own", {isDev: false,
        plain: false}]])("is not made by a server %s: its hub is a plain room, where whoever arrives is given nothing",
        async (_, state) => {
        Object.assign(server, state);
        const enter = vi.spyOn(FakePlayerUtil, "enter");
        await TestEnvUtil.setUp();
        await HubRoomUtil.setupHubs();
        expect(roomsNamed(TEST_ENV_ROOM_NAME)).toEqual([]);
        const hubIDs = Object.keys(HubRoomUtil.initialJoinPriorityByHubRoomID);
        expect(hubIDs).toHaveLength(1);
        const newcomer = harness.connectUser({id: "id-newcomer", userName: "newcomer", userType: UserTypeEnumMap.Member});
        expect(await harness.appStartJoin(newcomer)).toEqual({type: "success", newRoomID: hubIDs[0]});
        const hub = ServerRoomManager.roomRuntimeMemories[hubIDs[0]].room;
        expect(playersIn(hub)).toHaveLength(1);
        expect(roomPetsIn(hub)).toEqual([]);
        expect(recordsOf(newcomer.user.id)).toEqual([]);
        expect(enter).not.toHaveBeenCalled();
    });
});

describe("whoever comes into the test room", () => {
    beforeEach(() => {
        harness.reset();
    });

    it("finds the room's own pets made up to their least, put down around where they come out of its door, and "
        + "whoever comes next finds those", async () => {
        const room = await startUp();
        takeRoomPetsAway(room);
        const member = await arrive("member");
        const pets = roomPetsIn(room);
        expect(pets.length).toBeGreaterThanOrEqual(TEST_ENV_ROOM_PETS);
        expect(pets.length).toBeLessThan(TEST_ENV_ROOM_PETS + 1);
        const out = DoorEntranceUtil.getWalk(room, positionOf(member.user.id))!.to;
        for (const pet of pets)
            expect(distanceAcross(PetBodyUtil.getFeet(pet.transform.pos), out)).toBeLessThanOrEqual(PET_CHEAT_FARTHEST);
        expect(pets.map(pet => pet.sourceUserID)).toEqual(pets.map(() => ""));

        await arrive("another");
        expect(roomPetsIn(room)).toEqual(pets);
    });
});

describe("the test room built anew by its cheat code", () => {
    it("is built as a hub by its own name, the room its seed gives, and whoever asks is taken into it", async () => {
        const asker = await join("asker");
        expect(await TestEnvUtil.open(asker.socketUserContext, SEED)).toBe(true);
        const room = testRoom();
        expect(room.id).not.toBe(HUB_ID);
        expect(room.roomType).toBe(RoomTypeEnumMap.Hub);
        expect(ServerRoomManager.currentRoomIDByUserID[asker.user.id]).toBe(room.id);
        expect(playersIn(room).map(player => player.sourceUserID)).toContain(asker.user.id);

        const expected = generated(SEED);
        expect(blocksOf(room).equals(blocksOf(expected))).toBe(true);
        expect(room.texturePackPath).toBe(expected.texturePackPath);
        for (const obj of Object.values(expected.objectById))
            expect(room.objectById[obj.objectId]?.objectTypeIndex, obj.objectId).toBe(obj.objectTypeIndex);
    });

    it("is a dev server's alone: on another nothing is built, nobody moved, and no fake player comes in", async () => {
        server.isDev = false;
        const asker = await join("asker");
        expect(await TestEnvUtil.open(asker.socketUserContext, SEED)).toBe(false);
        expect(Object.keys(ServerRoomManager.roomRuntimeMemories)).toEqual([HUB_ID]);
        expect(ServerRoomManager.currentRoomIDByUserID[asker.user.id]).toBe(HUB_ID);
        expect(await FakePlayerUtil.enter([HUB_ID])).toBe(0);
        expect(FakePlayerUtil.getFakePlayers()).toEqual([]);
        expect(playersIn(ServerRoomManager.roomRuntimeMemories[HUB_ID].room)).toHaveLength(1);
    });
});

describe("the fake players", () => {
    it("arrive as members under their own names, as people do and not as agents, by accounts they come back with",
        async () => {
        const someone = await join("someone", SOMEONE_SPOT);
        expect(await FakePlayerUtil.enter([HUB_ID])).toBe(FAKE_PLAYER_NAMES.length);
        const fakes = FakePlayerUtil.getFakePlayers();
        expect(fakes.map(fake => fake.ctx.user.userName)).toEqual(FAKE_PLAYER_NAMES);
        for (const fake of fakes)
        {
            const player = harness.getPlayerObject(fake.ctx.user.id)!;
            expect(fake.ctx.user.userType).toBe(UserTypeEnumMap.Member);
            expect(player.roomID).toBe(HUB_ID);
            expect(player.sourceUserName).toBe(fake.ctx.user.userName);
            expect(player.metadata[ObjectMetadataKeyEnumMap.AgentMark]?.str ?? "").toBe("");
            expect(FakePlayerUtil.isFakePlayer(fake.ctx.user.id)).toBe(true);
        }
        expect(FakePlayerUtil.isFakePlayer(someone.user.id)).toBe(false);
        // The room is told of each, as of anyone arriving.
        expect(getPendingSignals(someone, "addObjectSignal").map((signal: AddObjectSignal) => signal.sourceUserName))
            .toEqual(expect.arrayContaining(FAKE_PLAYER_NAMES));

        const userIDs = fakes.map(fake => fake.ctx.user.id);
        await FakePlayerUtil.dismissAll();
        expect(FakePlayerUtil.getFakePlayers()).toEqual([]);
        expect(userIDs.filter(userID => harness.getPlayerObject(userID) != undefined)).toEqual([]);
        expect(await FakePlayerUtil.enter([HUB_ID])).toBe(FAKE_PLAYER_NAMES.length);
        expect(FakePlayerUtil.getFakePlayers().map(fake => fake.ctx.user.id)).toEqual(userIDs);
    });

    it("are shared out among the rooms, and move from one to another once their time there is up", async () => {
        harness.seedHub(OTHER_HUB_ID);
        await leadEntrance(HUB_ID, OTHER_HUB_ID);
        await leadEntrance(OTHER_HUB_ID, HUB_ID);
        // (Left with nobody real around, they would go.)
        await join("someone", SOMEONE_SPOT);
        await FakePlayerUtil.enter([HUB_ID, OTHER_HUB_ID]);
        const fakes = FakePlayerUtil.getFakePlayers();
        const roomOf = (fake: FakePlayer) => ServerRoomManager.currentRoomIDByUserID[fake.ctx.user.id];
        expect(fakes.map(roomOf)).toEqual(fakes.map((_, i) => (i % 2 == 0) ? HUB_ID : OTHER_HUB_ID));

        for (const fake of fakes)
            Object.assign(fake, {rest: Infinity, stay: Infinity});
        const [mover, ...others] = fakes;
        for (const roomID of [OTHER_HUB_ID, HUB_ID])
        {
            mover.stay = 0;
            await stepUntil(() => roomOf(mover) == roomID && !mover.busy);
        }
        expect(others.map(roomOf)).toEqual(others.map((_, i) => (i % 2 == 0) ? OTHER_HUB_ID : HUB_ID));
    });
});
