/**
 * Integration tests: a dev server's test room (see TestEnvUtil) — made as the server starts, unless it was started for
 * plain rooms, as the hub whoever arrives is taken to; what someone coming into it finds (the room's pets, pets of
 * their own, the fake players with theirs); built anew from a seed by its cheat code, around whoever is in it; and on a
 * dev server alone. And the fake players (see FakePlayerUtil): who they are, each thing they do, who answers them, and
 * when they leave. What a room built at random holds is procedural-room.test.ts's, the pets given for nothing
 * pet.test.ts's, and the cheat code that asks for this room cheat-debug-command.test.ts's.
 */
import { describe, it, expect, beforeEach, afterEach, vi, onTestFinished } from "vitest";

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
import { PET_RECORDS_KEEP_IDS } from "../helpers/petRecords";
import { drawsAbout, holdDraw } from "../helpers/randomDraws";
// After the harness, whose mocks the modules these import must be given.
import FakePlayerLines from "../../../src/server/agent/data/fakePlayerLines";
import FakePlayer from "../../../src/server/agent/types/fakePlayer";
import AgentAppearanceUtil from "../../../src/server/agent/util/agentAppearanceUtil";
import AgentBodyUtil from "../../../src/server/agent/util/agentBodyUtil";
import AgentPresenceUtil from "../../../src/server/agent/util/agentPresenceUtil";
import AgentToolUtil, { MEETING_DISTANCE } from "../../../src/server/agent/util/agentToolUtil";
import FakePlayerUtil, { FAKE_PLAYER_ACTIONS, FAKE_PLAYER_ARRIVAL_GAP, FAKE_PLAYER_LINGER_SECONDS, FAKE_PLAYER_MAX_PIECES,
    FAKE_PLAYER_NAMES, FAKE_PLAYER_PETS, FAKE_PLAYER_PIECE_KINDS, FAKE_PLAYER_REPLY_CHANCE, FAKE_PLAYER_REST_SECONDS_MAX,
    FAKE_PLAYER_REST_SECONDS_MIN, FAKE_PLAYER_TYPING_SECONDS_MAX,
    FAKE_PLAYER_TYPING_SECONDS_MIN } from "../../../src/server/agent/util/fakePlayerUtil";
import HelperAgentUtil from "../../../src/server/agent/util/helperAgentUtil";
import DBUserWriteQueueUtil from "../../../src/server/db/util/dbUserWriteQueueUtil";
import PetCheatUtil, { PET_CHEAT_FARTHEST } from "../../../src/server/object/util/petCheatUtil";
import PetPlayUtil from "../../../src/server/object/util/petPlayUtil";
import PetShareServerUtil from "../../../src/server/object/util/petShareServerUtil";
import TestEnvUtil, { TEST_ENV_OWN_PETS, TEST_ENV_ROOM_NAME,
    TEST_ENV_ROOM_PETS } from "../../../src/server/room/util/testEnvUtil";
import { AGENT_PRESENCE_IDLE_TIMEOUT_MS } from "../../../src/server/system/serverConstants";
import UserSignalDispatchUtil from "../../../src/server/user/util/userSignalDispatchUtil";
import Vec3 from "../../../src/shared/math/types/vec3";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import EncodingUtil from "../../../src/shared/networking/util/encodingUtil";
import NpcPersonalityMap from "../../../src/shared/object/maps/npcPersonalityMap";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import { ENTRANCE_DOOR_OBJECT_ID } from "../../../src/shared/object/types/objectTypeConfig/doorObjectTypeConfig";
import { PLAYER_HEIGHT } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import RemoveObjectSignal from "../../../src/shared/object/types/removeObjectSignal";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import { SpeakerActivityEnumMap } from "../../../src/shared/object/types/speakerActivity";
import BehaviorPrefsUtil from "../../../src/shared/object/util/behaviorPrefsUtil";
import DoorEntranceUtil from "../../../src/shared/object/util/doorEntranceUtil";
import HelperBehaviorUtil, { HEARING_DISTANCE } from "../../../src/shared/object/util/helperBehaviorUtil";
import ObjectObstacleUtil from "../../../src/shared/object/util/objectObstacleUtil";
import PetBodyUtil from "../../../src/shared/object/util/petBodyUtil";
import PetRecordUtil, { MAX_PETS_PER_USER } from "../../../src/shared/object/util/petRecordUtil";
import Room from "../../../src/shared/room/types/room";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import ProceduralRoomUtil from "../../../src/shared/room/util/proceduralRoomUtil";
import { MAX_ROOM_INITIAL_JOIN_PRIORITY } from "../../../src/shared/room/util/roomPrefsUtil";
import { GENERATED_WALL_THICKNESS, NUM_VOXEL_COLS, NUM_VOXEL_ROWS, TEST_ENV_NUM_SEEDS,
    VOXEL_CELL_SIZE } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import VoxelVertex from "../../../src/shared/voxel/types/voxelVertex";
import VoxelPathUtil from "../../../src/shared/voxel/util/voxelPathUtil";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";

const { ServerRoomManager, ServerObjectManager, HubRoomUtil, PhysicsManager } = harness;

// A room id as Firestore makes them (twenty letters and digits).
const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const SEED = 20261222;
const OTHER_SEED = 7;
// A flush as SocketsServer's interval makes them.
const FLUSH_SECONDS = 0.2;
// More flushes than anything a fake player does takes.
const MAX_FLUSHES = 1500;
const PLAYER_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Player");
const PET_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Pet");
const SERVER_PET_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("ServerPet");
const NOBODY = new User("", "", UserTypeEnumMap.Guest, "", "");
// The draw the server's start is held at, and the seed it then builds the room from.
const START_DRAW = 0.25;
const START_SEED = Math.floor(START_DRAW * TEST_ENV_NUM_SEEDS);
// How many pets of their own the room gives whoever has none, and each fake player: as many as a record holds, at most.
const HELD = Math.floor(MAX_PETS_PER_USER);
const OWN_PETS = Math.min(Math.ceil(TEST_ENV_OWN_PETS), HELD);
const FAKE_PLAYER_PETS_EACH = Math.min(Math.ceil(FAKE_PLAYER_PETS / FAKE_PLAYER_NAMES.length), HELD);

// Where people stand in the plain hub, on its lower floor: someone real at its middle, and the fake players apart from
// one another on a grid over the rest of it.
const SOMEONE_SPOT = {x: 16, z: 16};
const SPOTS = Array.from({length: 6 * 6}, (_, i) => ({x: 6 + 4 * (i % 6), z: 6 + 4 * Math.floor(i / 6)}));
// A few steps in from the middle of the west wall, which is then the nearest thing to hang something on.
const WALL_INNER_X = GENERATED_WALL_THICKNESS * VOXEL_CELL_SIZE;
const BY_THE_WALL = {x: WALL_INNER_X + 1.5, z: 16.5};
// Out of earshot of someone at the first of the spots, if the room is that wide.
const FAR_SPOT = {x: SPOTS[0].x + HEARING_DISTANCE + 1, z: SPOTS[0].z};
const FAR_SPOT_IS_IN_THE_ROOM = FAR_SPOT.x < NUM_VOXEL_COLS * VOXEL_CELL_SIZE - WALL_INNER_X - 1;
// Whether a storey of the plain hub always has a place left for one more fake player, wherever those before it and
// whoever was there stand: each keeps the places within the gap of it, a square of them at the most, off a floor that
// is less the strip along its walls that nobody's middle comes to.
const HUB_FLOOR_AREA = (NUM_VOXEL_COLS * VOXEL_CELL_SIZE - 2 * WALL_INNER_X - 1)
    * (NUM_VOXEL_ROWS * VOXEL_CELL_SIZE - 2 * WALL_INNER_X - 1);
const HUB_HAS_ROOM_FOR_ARRIVALS = (2 * FAKE_PLAYER_ARRIVAL_GAP + VOXEL_CELL_SIZE) ** 2 * FAKE_PLAYER_NAMES.length < HUB_FLOOR_AREA;

function settle(): Promise<void>
{
    return new Promise(resolve => setImmediate(resolve));
}

// Flushes, the clock moved on with each and whatever waited on it let run.
async function flush(count: number = 1): Promise<void>
{
    for (let i = 0; i < count; ++i)
    {
        vi.setSystemTime(Date.now() + 1000 * FLUSH_SECONDS);
        FakePlayerUtil.stepAll(FLUSH_SECONDS);
        AgentBodyUtil.stepAll(FLUSH_SECONDS);
        await settle();
    }
}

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

// Turns someone's player where it stands to face a point of the floor: its transform points behind it.
function turnToward(userID: string, at: {x: number, z: number}): void
{
    const {pos, dir} = harness.getPlayerObject(userID)!.transform;
    const away = {x: pos.x - at.x, z: pos.z - at.z};
    const length = Math.hypot(away.x, away.z);
    Object.assign(dir, {x: away.x / length, y: 0, z: away.z / length});
}

function positionOf(userID: string): Vec3
{
    return {...harness.getPlayerObject(userID)!.transform.pos};
}

function distanceAcross(a: Vec3, b: Vec3): number
{
    return Math.hypot(a.x - b.x, a.z - b.z);
}

// The fake players in the hub, each at a spot of its own, in a look of its own, and resting until a test has one start
// on something.
async function bringIn(): Promise<FakePlayer[]>
{
    expect(await FakePlayerUtil.enter(HUB_ID)).toBe(FAKE_PLAYER_NAMES.length);
    const fakes = FakePlayerUtil.getFakePlayers();
    fakes.forEach((fake, i) => {
        stand(fake.ctx.user.id, SPOTS[i]);
        fake.dressed = true;
        fake.rest = Infinity;
    });
    return fakes;
}

// Every place on a room's floors that someone coming in by its entrance can walk to, as keyOf tells them.
function reachFromEntrance(room: Room): Set<string>
{
    const voxels = room.voxelGrid.voxels;
    const isOpen = ObjectObstacleUtil.getClearance(room.objectById);
    const arrival = DoorEntranceUtil.getArrivalTransform(room, room.objectById[ENTRANCE_DOOR_OBJECT_ID]);
    const start = VoxelPathUtil.findStandingVertexNear(voxels, VoxelPathUtil.feetOf(arrival.pos), undefined, isOpen)!;
    return new Set(VoxelPathUtil.findReach(voxels, start, Infinity, undefined, isOpen).vertices.map(keyOf));
}

function keyOf(vertex: VoxelVertex | undefined): string
{
    return (vertex == undefined) ? "off the grid" : `${vertex.row},${vertex.col},${vertex.layer}`;
}

// The grid vertex someone's player stands on, if it stands on one.
function vertexOf(userID: string): VoxelVertex | undefined
{
    return VoxelPathUtil.toVertex(VoxelPathUtil.feetOf(positionOf(userID)));
}

// Leaves a table of theirs the entries to keep, until the test is over.
function leaveOnly<T>(table: T[], keep: (entry: T) => boolean): void
{
    const all = table.splice(0, table.length, ...table.filter(keep));
    onTestFinished(() => {
        table.splice(0, table.length, ...all);
    });
}

function leaveOnlyAction(name: string): void
{
    leaveOnly(FAKE_PLAYER_ACTIONS, action => action.name == name);
}

// Has one start on its next thing at once, every draw it makes for it held.
function start(fake: FakePlayer, draw: number = 0.5): void
{
    fake.rest = 0;
    holdDraw(draw, () => FakePlayerUtil.stepAll(0));
}

// What the fake player's bubble shows, and how many things of its own it has in the room.
function showing(fake: FakePlayer): {activity: string, saying: string, pieces: number}
{
    const metadata = harness.getPlayerObject(fake.ctx.user.id)?.metadata ?? {};
    return {activity: metadata[ObjectMetadataKeyEnumMap.Activity]?.str ?? "",
        saying: metadata[ObjectMetadataKeyEnumMap.SentMessage]?.str ?? "", pieces: fake.pieces.length};
}

// Flushes until the fake player has done with what it is at, the others resting on once done with theirs, however long
// it takes. What it showed on the way: each change, with the seconds since it began.
async function watch(fake: FakePlayer): Promise<{activity: string, saying: string, pieces: number, seconds: number}[]>
{
    await settle();
    const shown = [{...showing(fake), seconds: 0}];
    for (let i = 1; i <= MAX_FLUSHES && fake.busy; ++i)
    {
        for (const other of FakePlayerUtil.getFakePlayers())
        {
            if (other != fake && !other.busy)
                other.rest = Infinity;
        }
        await flush();
        const now = showing(fake);
        const last = shown[shown.length - 1];
        if (now.activity != last.activity || now.saying != last.saying || now.pieces != last.pieces)
            shown.push({...now, seconds: i * FLUSH_SECONDS});
    }
    if (fake.busy)
        throw new Error(`Still at it after ${MAX_FLUSHES} flushes`);
    return shown;
}

// The line a draw picks from a list of theirs.
function lineAt(lines: string[], draw: number): string
{
    return lines[Math.floor(draw * lines.length)];
}

// A line as a person's browser sends it.
async function say(person: ConnectedUser, text: string): Promise<void>
{
    const player = harness.getPlayerObject(person.user.id)!;
    const bufferState = EncodingUtil.startEncoding();
    new SetObjectMetadataSignal(player.roomID, player.objectId, ObjectMetadataKeyEnumMap.SentMessage, text).encode(bufferState);
    await UserSignalDispatchUtil.dispatch(person.socketUserContext, "setObjectMetadataSignal",
        EncodingUtil.endEncoding(bufferState));
}

function testRooms(): Room[]
{
    return Object.values(ServerRoomManager.roomRuntimeMemories).map(memory => memory.room)
        .filter(room => room.roomName == TEST_ENV_ROOM_NAME);
}

// The test room, once there is one.
function testRoom(): Room
{
    return testRooms()[0];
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

    it("is made as the server starts, from a seed drawn for it: the one hub there then is, where whoever arrives is "
        + "taken", async () => {
        const room = await startUp();
        expect(room.roomType).toBe(RoomTypeEnumMap.Hub);
        expect(blocksOf(room).equals(blocksOf(generated(START_SEED)))).toBe(true);
        expect(Object.keys(HubRoomUtil.initialJoinPriorityByHubRoomID)).toEqual([room.id]);
        const newcomer = harness.connectUser({id: "id-newcomer", userName: "newcomer"});
        expect(await harness.appStartJoin(newcomer)).toEqual({type: "success", newRoomID: room.id});
    });

    it("is left as it was stored by a server that has it already, whatever seed that draws", async () => {
        const room = await startUp();
        await holdDraw(1 - START_DRAW, () => TestEnvUtil.setUp());
        expect(testRooms()).toEqual([room]);
        expect(blocksOf(room).equals(blocksOf(generated(START_SEED)))).toBe(true);
    });

    it.skipIf(MAX_ROOM_INITIAL_JOIN_PRIORITY < 1)("stands first among the hubs: whoever arrives is taken to it, "
        + "wherever after it in their order another one stands", async () => {
        const room = await startUp();
        for (let later = 1; later <= MAX_ROOM_INITIAL_JOIN_PRIORITY; ++later)
        {
            harness.seedHub(HUB_ID, later);
            const newcomer = harness.connectUser({id: `id-newcomer-${later}`, userName: `newcomer-${later}`});
            expect(await harness.appStartJoin(newcomer), `${later}`).toEqual({type: "success", newRoomID: room.id});
            await harness.disconnectUser(newcomer);
        }
    });

    it.each([["started for plain rooms", {isDev: true, plain: true}], ["that is no developer's own", {isDev: false,
        plain: false}]])("is not made by a server %s: its hub is a plain room, where whoever arrives is given nothing",
        async (_, state) => {
        Object.assign(server, state);
        const enter = vi.spyOn(FakePlayerUtil, "enter");
        await TestEnvUtil.setUp();
        await HubRoomUtil.setupHubs();
        expect(testRooms()).toEqual([]);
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

    it.skipIf(!PET_RECORDS_KEEP_IDS)("is given pets of their own where they are short of the least, listed in their record for whoever plays their "
        + "pets to bring in: an admin as a member, and no guest", async () => {
        const room = await startUp();
        for (const [userName, userType, given] of [["member", UserTypeEnumMap.Member, OWN_PETS],
            ["admin", UserTypeEnumMap.Admin, OWN_PETS], ["guest", UserTypeEnumMap.Guest, 0]] as const)
        {
            const user = await arrive(userName, userType);
            expect(recordsOf(user.user.id), userName).toHaveLength(given);
            // Having them, they are given no more.
            TestEnvUtil.receive(user.socketUserContext, room);
            expect(recordsOf(user.user.id), userName).toHaveLength(given);
        }
        // None is put in the room for them.
        expect(Object.values(room.objectById).filter(obj => obj.objectTypeIndex == PET_TYPE_INDEX)).toEqual([]);
    });

    it.skipIf(FAKE_PLAYER_PETS_EACH * FAKE_PLAYER_NAMES.length < FAKE_PLAYER_PETS || !PET_RECORDS_KEEP_IDS)("has the fake players put down "
        + "about the room after them, behind no door, none of them twice however many come, with so many pets among "
        + "them at least, which the server puts down in the open as it does their owners", async () => {
        const room = await startUp();
        await arrive("member");
        await FakePlayerUtil.enter(room.id);
        await arrive("another");
        await FakePlayerUtil.enter(room.id);
        const fakes = FakePlayerUtil.getFakePlayers();
        expect(fakes.map(fake => fake.ctx.user.userName)).toEqual(FAKE_PLAYER_NAMES);
        expect(playersIn(room)).toHaveLength(2 + fakes.length);
        const reached = reachFromEntrance(room);
        for (const fake of fakes)
        {
            expect(DoorEntranceUtil.findDoorBehind(room, positionOf(fake.ctx.user.id)), fake.ctx.user.userName).toBeUndefined();
            expect(reached.has(keyOf(vertexOf(fake.ctx.user.id))), fake.ctx.user.userName).toBe(true);
        }

        const owned = fakes.map(fake => recordsOf(fake.ctx.user.id).map(record => record.petId));
        expect(owned.map(petIds => petIds.length)).toEqual(fakes.map(() => FAKE_PLAYER_PETS_EACH));
        expect(owned.flat().length).toBeGreaterThanOrEqual(FAKE_PLAYER_PETS);
        // The server plays them, as it does an agent's: flushes until each has come in, with where it first was.
        const missing = () => owned.flat().filter(petId => room.objectById[petId] == undefined);
        const cameInAt: {[petId: string]: Vec3} = {};
        for (let i = 0; i < MAX_FLUSHES && missing().length > 0; ++i)
        {
            vi.setSystemTime(Date.now() + 1000 * FLUSH_SECONDS);
            PetShareServerUtil.stepAll();
            PetPlayUtil.stepAll(FLUSH_SECONDS);
            for (const petId of owned.flat())
            {
                if (room.objectById[petId] != undefined)
                    cameInAt[petId] ??= {...room.objectById[petId].transform.pos};
            }
        }
        expect(missing()).toEqual([]);
        fakes.forEach((fake, i) => expect(owned[i].map(petId => room.objectById[petId].sourceUserID))
            .toEqual(owned[i].map(() => fake.ctx.user.id)));
        // One that came in by a door would have set out from behind it, inside the wall.
        expect(owned.flat().filter(petId => !PetBodyUtil.isClear(room, cameInAt[petId]))).toEqual([]);
    });

    it("gets none of it in another room, nor as a fake player, nor off a dev server", async () => {
        const room = await startUp();
        takeRoomPetsAway(room);
        const enter = vi.spyOn(FakePlayerUtil, "enter");
        harness.seedHub(HUB_ID);
        const elsewhere = await join("elsewhere");
        expect(recordsOf(elsewhere.user.id)).toEqual([]);
        expect(roomPetsIn(ServerRoomManager.roomRuntimeMemories[HUB_ID].room)).toEqual([]);
        expect(enter).not.toHaveBeenCalled();
        // A fake player is nobody to make the room's pets up for, or to bring the others in for.
        expect(await FakePlayerUtil.enter(room.id)).toBe(FAKE_PLAYER_NAMES.length);
        expect(enter).toHaveBeenCalledTimes(1);
        expect(roomPetsIn(room)).toEqual([]);

        server.isDev = false;
        const member = await arrive("member");
        expect(recordsOf(member.user.id)).toEqual([]);
        expect(roomPetsIn(room)).toEqual([]);
        expect(enter).toHaveBeenCalledTimes(1);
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

    it.skipIf(!PET_RECORDS_KEEP_IDS)("gives whoever it is built around what someone coming into it finds: the room's pets, pets of their own, and "
        + "the fake players", async () => {
        const giveRoom = vi.spyOn(PetCheatUtil, "giveRoom");
        const asker = await join("asker");
        await TestEnvUtil.open(asker.socketUserContext, SEED);
        const room = testRoom();
        expect(roomPetsIn(room).length).toBeGreaterThanOrEqual(TEST_ENV_ROOM_PETS);
        expect(recordsOf(asker.user.id)).toHaveLength(OWN_PETS);
        const fakes = FakePlayerUtil.getFakePlayers();
        expect(fakes.map(fake => fake.ctx.user.userName)).toEqual(FAKE_PLAYER_NAMES);
        expect(fakes.map(fake => ServerRoomManager.currentRoomIDByUserID[fake.ctx.user.id])).toEqual(fakes.map(() => room.id));
        expect(playersIn(room)).toHaveLength(1 + fakes.length);

        // Built anew around someone who is in it already, it gives them the same.
        PetCheatUtil.despawn(asker.socketUserContext);
        expect(recordsOf(asker.user.id)).toEqual([]);
        giveRoom.mockClear();
        await TestEnvUtil.open(asker.socketUserContext, OTHER_SEED);
        expect(recordsOf(asker.user.id)).toHaveLength(OWN_PETS);
        expect(giveRoom).toHaveBeenCalledWith(room, TEST_ENV_ROOM_PETS, harness.getPlayerObject(asker.user.id)!.transform.pos);
        expect(playersIn(room)).toHaveLength(1 + fakes.length);
    });

    it("is built anew in the same room each time, the same from the same seed and another from another, those in it "
        + "kept there", async () => {
        const asker = await join("asker");
        await TestEnvUtil.open(asker.socketUserContext, SEED);
        const room = testRoom();
        const first = blocksOf(room);
        const fakeIDs = FakePlayerUtil.getFakePlayers().map(fake => fake.ctx.user.id);

        expect(await TestEnvUtil.open(asker.socketUserContext, OTHER_SEED)).toBe(true);
        expect(Object.values(ServerRoomManager.roomRuntimeMemories).filter(memory => memory.room.roomName == TEST_ENV_ROOM_NAME))
            .toHaveLength(1);
        expect(testRoom()).toBe(room);
        const other = generated(OTHER_SEED);
        expect(blocksOf(room).equals(blocksOf(other))).toBe(true);
        expect(blocksOf(room).equals(first)).toBe(false);
        // Nothing of the room before is left in it, but for the people.
        const gone = Object.keys(generated(SEED).objectById).filter(objectId => other.objectById[objectId] == undefined);
        expect(gone.filter(objectId => room.objectById[objectId] != undefined)).toEqual([]);
        expect(ServerRoomManager.currentRoomIDByUserID[asker.user.id]).toBe(room.id);
        // The fake players are who they were, and none of them twice.
        expect(FakePlayerUtil.getFakePlayers().map(fake => fake.ctx.user.id)).toEqual(fakeIDs);
        expect(playersIn(room).map(player => player.sourceUserID).sort()).toEqual([asker.user.id, ...fakeIDs].sort());

        expect(await TestEnvUtil.open(asker.socketUserContext, SEED)).toBe(true);
        expect(blocksOf(room).equals(first)).toBe(true);
    });

    it.skipIf(MAX_ROOM_INITIAL_JOIN_PRIORITY < 1)("is made, on a server started for plain rooms, to stand last among "
        + "the hubs, so that someone arriving is sent to another, and is the same room for the next one to ask once "
        + "everyone has left it", async () => {
        server.plain = true;
        harness.reset();
        harness.seedHub(HUB_ID, MAX_ROOM_INITIAL_JOIN_PRIORITY - 1);
        const asker = await join("asker");
        await TestEnvUtil.open(asker.socketUserContext, SEED);
        const roomID = testRoom().id;
        expect(HubRoomUtil.initialJoinPriorityByHubRoomID[roomID]).toBe(MAX_ROOM_INITIAL_JOIN_PRIORITY);
        const newcomer = harness.connectUser({id: "id-newcomer", userName: "newcomer"});
        expect(await harness.appStartJoin(newcomer)).toEqual({type: "success", newRoomID: HUB_ID});

        await harness.disconnectUser(asker);
        await FakePlayerUtil.dismissAll();
        expect(await TestEnvUtil.open(newcomer.socketUserContext, OTHER_SEED)).toBe(true);
        expect(ServerRoomManager.currentRoomIDByUserID[newcomer.user.id]).toBe(roomID);
        expect(blocksOf(testRoom()).equals(blocksOf(generated(OTHER_SEED)))).toBe(true);
    });

    it("is a dev server's alone: on another nothing is built, nobody moved, and no fake player comes in", async () => {
        server.isDev = false;
        const asker = await join("asker");
        expect(await TestEnvUtil.open(asker.socketUserContext, SEED)).toBe(false);
        expect(Object.keys(ServerRoomManager.roomRuntimeMemories)).toEqual([HUB_ID]);
        expect(ServerRoomManager.currentRoomIDByUserID[asker.user.id]).toBe(HUB_ID);
        expect(await FakePlayerUtil.enter(HUB_ID)).toBe(0);
        expect(FakePlayerUtil.getFakePlayers()).toEqual([]);
        expect(playersIn(ServerRoomManager.roomRuntimeMemories[HUB_ID].room)).toHaveLength(1);
    });

    it("takes nobody in from outside a multiplayer room, nor anybody while it is being built, and tells them so", async () => {
        const outsider = harness.connectUser({id: "id-outsider", userName: "outsider"});
        expect(await TestEnvUtil.open(outsider.socketUserContext, SEED)).toBe(false);
        expect(getPendingSignals(outsider, "roomChangeRejectedSignal")).toHaveLength(1);
        expect(Object.keys(ServerRoomManager.roomRuntimeMemories)).toEqual([]);

        const asker = await join("asker");
        const another = await join("another");
        const building = TestEnvUtil.open(asker.socketUserContext, SEED);
        expect(await TestEnvUtil.open(another.socketUserContext, OTHER_SEED)).toBe(false);
        expect(getPendingSignals(another, "roomChangeRejectedSignal")).toHaveLength(1);
        expect(await building).toBe(true);
        expect(blocksOf(testRoom()).equals(blocksOf(generated(SEED)))).toBe(true);
        expect(ServerRoomManager.currentRoomIDByUserID[another.user.id]).toBe(HUB_ID);
        // Built, it takes the next one in.
        expect(await TestEnvUtil.open(another.socketUserContext, SEED)).toBe(true);
        expect(ServerRoomManager.currentRoomIDByUserID[another.user.id]).toBe(testRoom().id);
    });
});

describe("the fake players", () => {
    it("arrive as members under their own names, as people do and not as agents, by accounts they come back with",
        async () => {
        const someone = await join("someone", SOMEONE_SPOT);
        expect(await FakePlayerUtil.enter(HUB_ID)).toBe(FAKE_PLAYER_NAMES.length);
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
        expect(await FakePlayerUtil.enter(HUB_ID)).toBe(FAKE_PLAYER_NAMES.length);
        expect(FakePlayerUtil.getFakePlayers().map(fake => fake.ctx.user.id)).toEqual(userIDs);
    });

    it.skipIf(!PET_RECORDS_KEEP_IDS)("come in once however often they are asked for, those of them not in the game and no other, each with pets of "
        + "its own listed for the server to bring in", async () => {
        await join("someone", SOMEONE_SPOT);
        const hub = ServerRoomManager.roomRuntimeMemories[HUB_ID].room;
        const [first, second] = [FakePlayerUtil.enter(HUB_ID), FakePlayerUtil.enter(HUB_ID)];
        expect(second).toBe(first);
        expect(await first).toBe(FAKE_PLAYER_NAMES.length);
        expect(await FakePlayerUtil.enter(HUB_ID)).toBe(0);
        const fakes = FakePlayerUtil.getFakePlayers();
        expect(playersIn(hub)).toHaveLength(1 + FAKE_PLAYER_NAMES.length);
        expect(fakes.map(fake => recordsOf(fake.ctx.user.id).length)).toEqual(fakes.map(() => FAKE_PLAYER_PETS_EACH));

        // One sent out of the game comes in again, alone, with the pets it had.
        fakes.forEach(fake => fake.rest = Infinity);
        const petIds = recordsOf(fakes[0].ctx.user.id).map(record => record.petId);
        await AgentPresenceUtil.leave(fakes[0].ctx);
        FakePlayerUtil.stepAll(FLUSH_SECONDS);
        await settle();
        expect(await FakePlayerUtil.enter(HUB_ID)).toBe(1);
        const back = FakePlayerUtil.getFakePlayers().find(fake => fake.ctx.user.userName == fakes[0].ctx.user.userName)!;
        expect(FakePlayerUtil.getFakePlayers()).toHaveLength(FAKE_PLAYER_NAMES.length);
        expect(playersIn(hub)).toHaveLength(1 + FAKE_PLAYER_NAMES.length);
        expect(recordsOf(back.ctx.user.id).map(record => record.petId)).toEqual(petIds);
    });

    it.skipIf(!HUB_HAS_ROOM_FOR_ARRIVALS)("are put down about the room as they come in, each at a place that someone "
        + "coming in by its door walks to, out of the doorway and a gap from everyone there", async () => {
        const someone = await join("someone", SOMEONE_SPOT);
        const hub = ServerRoomManager.roomRuntimeMemories[HUB_ID].room;
        expect(await FakePlayerUtil.enter(HUB_ID)).toBe(FAKE_PLAYER_NAMES.length);
        const reached = reachFromEntrance(hub);
        const userIDs = [someone.user.id, ...FakePlayerUtil.getFakePlayers().map(fake => fake.ctx.user.id)];
        userIDs.slice(1).forEach((userID, i) => {
            const pos = positionOf(userID);
            expect(reached.has(keyOf(vertexOf(userID))), userID).toBe(true);
            expect(DoorEntranceUtil.findDoorBehind(hub, pos), userID).toBeUndefined();
            expect(DoorEntranceUtil.getWalk(hub, pos), userID).toBeUndefined();
            // Those there before it: whoever was in the room, and the fake players in before it.
            for (const earlier of userIDs.slice(0, i + 1))
                expect(distanceAcross(pos, positionOf(earlier)), `${userID}, ${earlier}`).toBeGreaterThanOrEqual(FAKE_PLAYER_ARRIVAL_GAP);
        });
    });

    it("give themselves a look of their own before anything else, drawn at random", async () => {
        await join("someone", SOMEONE_SPOT);
        const fakes = await bringIn();
        leaveOnlyAction("chat");
        const looks: unknown[] = [];
        fakes.slice(0, 2).forEach((fake, i) => {
            fake.dressed = false;
            start(fake, [0.1, 0.9][i]);
        });
        for (const fake of fakes.slice(0, 2))
        {
            await watch(fake);
            expect(fake.dressed).toBe(true);
            expect(showing(fake).saying).toBe("");
            looks.push((AgentAppearanceUtil.look(fake.ctx) as {appearance: unknown}).appearance);
        }
        expect(looks[0]).not.toEqual(looks[1]);
        // And only then goes on to what they do.
        start(fakes[0]);
        await watch(fakes[0]);
        expect(showing(fakes[0]).saying).toBe(lineAt(FakePlayerLines.chatter, 0.5));
    });

    it.each(FAKE_PLAYER_ACTIONS.map(action => action.name))("have done with each thing they do, rest between their "
        + "bounds, and go on to the next: %s", async (name) => {
        await join("someone", SOMEONE_SPOT);
        const [fake] = await bringIn();
        leaveOnlyAction(name);
        start(fake);
        expect(fake.busy).toBe(true);
        await watch(fake);
        const rest = fake.rest;
        expect(rest).toBeGreaterThanOrEqual(FAKE_PLAYER_REST_SECONDS_MIN);
        expect(rest).toBeLessThanOrEqual(FAKE_PLAYER_REST_SECONDS_MAX);
        FakePlayerUtil.stepAll(0.999 * rest);
        expect(fake.busy).toBe(false);
        holdDraw(0.5, () => FakePlayerUtil.stepAll(0.002 * rest));
        expect(fake.busy).toBe(true);
    });

    it("wander off to another place on the floor", async () => {
        await join("someone", SOMEONE_SPOT);
        const [fake] = await bringIn();
        leaveOnlyAction("wander");
        const from = positionOf(fake.ctx.user.id);
        start(fake);
        await watch(fake);
        expect(distanceAcross(positionOf(fake.ctx.user.id), from)).toBeGreaterThan(VOXEL_CELL_SIZE);
    });

    it("walk up to someone and greet them, shown typing first", async () => {
        const someone = await join("someone", SOMEONE_SPOT);
        const [fake] = await bringIn();
        leaveOnlyAction("visit");
        start(fake, 0);
        const shown = await watch(fake);
        // (As near as someone met is, give or take a step.)
        expect(distanceAcross(positionOf(fake.ctx.user.id), positionOf(someone.user.id))).toBeLessThanOrEqual(MEETING_DISTANCE + 0.4);
        expect(shown.map(({activity, saying}) => ({activity, saying}))).toEqual([
            {activity: SpeakerActivityEnumMap.None, saying: ""},
            {activity: SpeakerActivityEnumMap.Typing, saying: ""},
            {activity: SpeakerActivityEnumMap.None, saying: lineAt(FakePlayerLines.greetings, 0)}]);
    });

    it("say a line to nobody in particular, shown typing it for as long as they take over one", async () => {
        await join("someone", SOMEONE_SPOT);
        const [fake] = await bringIn();
        leaveOnlyAction("chat");
        for (const draw of [0, 0.5, 0.999])
        {
            start(fake, draw);
            const shown = await watch(fake);
            const typing = shown[shown.length - 2];
            const said = shown[shown.length - 1];
            expect(typing.activity).toBe(SpeakerActivityEnumMap.Typing);
            expect({activity: said.activity, saying: said.saying})
                .toEqual({activity: SpeakerActivityEnumMap.None, saying: lineAt(FakePlayerLines.chatter, draw)});
            const typingSeconds = FAKE_PLAYER_TYPING_SECONDS_MIN
                + draw * (FAKE_PLAYER_TYPING_SECONDS_MAX - FAKE_PLAYER_TYPING_SECONDS_MIN);
            expect(said.seconds - typing.seconds).toBeGreaterThanOrEqual(typingSeconds - 1e-9);
            expect(said.seconds - typing.seconds).toBeLessThanOrEqual(typingSeconds + 2 * FLUSH_SECONDS);
        }
    });

    it.skipIf(!FAR_SPOT_IS_IN_THE_ROOM)("answer a person who has just spoken within earshot, turned to them, as often as "
        + "their chance says: nobody farther off, and never one another", async () => {
        const someone = await join("someone", {x: SPOTS[0].x + Math.min(2, 0.5 * HEARING_DISTANCE), z: SPOTS[0].z});
        const [fake, other] = await bringIn();
        leaveOnlyAction("chat");
        const saidAt = async (draw: number): Promise<string> => {
            await say(someone, "hello there");
            start(fake, draw);
            return (await watch(fake)).pop()!.saying;
        };
        for (const draw of drawsAbout(FAKE_PLAYER_REPLY_CHANCE))
        {
            const answers = draw < FAKE_PLAYER_REPLY_CHANCE;
            expect(await saidAt(draw), `${draw}`).toBe(lineAt(answers ? FakePlayerLines.replies : FakePlayerLines.chatter, draw));
            if (!answers)
                continue;
            const me = harness.getPlayerObject(fake.ctx.user.id)!.transform;
            const toThem = positionOf(someone.user.id);
            const off = Math.atan2(toThem.x - me.pos.x, toThem.z - me.pos.z) - Math.atan2(-me.dir.x, -me.dir.z);
            expect(Math.cos(off)).toBeGreaterThan(0.99);
        }
        // Out of earshot, what they said is nothing to answer.
        stand(someone.user.id, FAR_SPOT);
        expect(await saidAt(0)).toBe(lineAt(FakePlayerLines.chatter, 0));
        // Nor is what one of their own kind says, however near: they would go on answering one another.
        stand(other.ctx.user.id, {x: SPOTS[0].x, z: SPOTS[0].z + Math.min(2, 0.5 * HEARING_DISTANCE)});
        start(other);
        expect((await watch(other)).pop()!.saying).toBe(lineAt(FakePlayerLines.chatter, 0.5));
        start(fake, 0);
        expect((await watch(fake)).pop()!.saying).toBe(lineAt(FakePlayerLines.chatter, 0));
    });

    it.each([...new Set(FAKE_PLAYER_PIECE_KINDS)])("build something near them, shown editing meanwhile: a %s", async (kind) => {
        await join("someone", SOMEONE_SPOT);
        const [fake] = await bringIn();
        stand(fake.ctx.user.id, BY_THE_WALL);
        leaveOnlyAction("build");
        leaveOnly(FAKE_PLAYER_PIECE_KINDS, pieceKind => pieceKind == kind);
        start(fake);
        const shown = await watch(fake);
        expect(shown.map(({activity, pieces}) => ({activity, pieces}))).toEqual([
            {activity: SpeakerActivityEnumMap.Editing, pieces: 0},
            {activity: SpeakerActivityEnumMap.Editing, pieces: 1},
            {activity: SpeakerActivityEnumMap.None, pieces: 1}]);

        const room = ServerRoomManager.roomRuntimeMemories[HUB_ID].room;
        const [piece] = fake.pieces;
        if (piece.box != undefined)
        {
            expect(kind).toBe("block");
            expect(VoxelQueryUtil.isVoxelBlockPresentAt(room.voxelGrid.voxels, piece.box.rows[0], piece.box.columns[0],
                piece.box.layers[0])).toBe(true);
        }
        else
        {
            const added = room.objectById[piece.objectId!];
            expect(ObjectTypeConfigMap.getConfigByIndex(added.objectTypeIndex).objectType.toLowerCase()).toBe(kind);
            expect(added.sourceUserID).toBe(fake.ctx.user.id);
        }
    });

    it.skipIf(FAKE_PLAYER_MAX_PIECES + 2 > SPOTS.length)("leave so many things of their own in a room, and with that "
        + "many there take the oldest away instead of adding one", async () => {
        await join("someone", SOMEONE_SPOT);
        const [fake] = await bringIn();
        leaveOnlyAction("build");
        leaveOnly(FAKE_PLAYER_PIECE_KINDS, pieceKind => pieceKind == "block");
        const room = ServerRoomManager.roomRuntimeMemories[HUB_ID].room;
        const isThere = (piece: FakePlayer["pieces"][number]) => VoxelQueryUtil.isVoxelBlockPresentAt(room.voxelGrid.voxels,
            piece.box!.rows[0], piece.box!.columns[0], piece.box!.layers[0]);
        // (Each from a spot of its own, so that there is room for it.)
        const buildAt = async (spot: number) => {
            stand(fake.ctx.user.id, SPOTS[spot]);
            start(fake);
            await watch(fake);
        };
        for (let built = 1; built <= FAKE_PLAYER_MAX_PIECES; ++built)
        {
            await buildAt(built - 1);
            expect(fake.pieces).toHaveLength(built);
        }
        const pieces = [...fake.pieces];
        expect(pieces.every(isThere)).toBe(true);

        await buildAt(FAKE_PLAYER_MAX_PIECES);
        expect(fake.pieces).toEqual(pieces.slice(1));
        expect(isThere(pieces[0])).toBe(false);
        expect(pieces.slice(1).every(isThere)).toBe(true);
        // With room for one again, it adds one.
        await buildAt(FAKE_PLAYER_MAX_PIECES + 1);
        expect(fake.pieces).toHaveLength(FAKE_PLAYER_MAX_PIECES);
    });

    it("say nothing a helper takes to answer, where a person saying the same is answered", async () => {
        const someone = await join("someone", SOMEONE_SPOT);
        const [fake] = await bringIn();
        // A helper an admin stood there, which the server then plays.
        const room = ServerRoomManager.roomRuntimeMemories[HUB_ID].room;
        const helperSpot = {x: SOMEONE_SPOT.x + 2, z: SOMEONE_SPOT.z};
        room.objectById["helperNpc"] = new AddObjectSignal(HUB_ID, "admin", "Admin", ObjectTypeConfigMap.getIndexByType("Npc"),
            "helperNpc", new ObjectTransform({x: helperSpot.x, y: 0, z: helperSpot.z}, {x: 0, y: 1, z: 0},
                {x: 1, y: 1, z: 1}),
            {[ObjectMetadataKeyEnumMap.Label]: new EncodableByteString("Mira"),
                [ObjectMetadataKeyEnumMap.BehaviorPrefs]: new EncodableByteString(BehaviorPrefsUtil.encode(
                    {...BehaviorPrefsUtil.decode(""), personality: NpcPersonalityMap.read("guide")}))});
        await HelperAgentUtil.tick();
        // Both face it, and neither the other, whom their line would then be for (see FacedPlayerUtil).
        stand(fake.ctx.user.id, {x: SOMEONE_SPOT.x + 0.5, z: SOMEONE_SPOT.z + 1.5});
        for (const userID of [someone.user.id, fake.ctx.user.id])
            turnToward(userID, helperSpot);
        const heard = vi.spyOn(HelperBehaviorUtil, "hear");

        await say(someone, "Mira, hello");
        expect(heard).toHaveBeenCalledTimes(1);
        await AgentToolUtil.say(fake.ctx, "Mira, hello");
        expect(showing(fake).saying).toBe("Mira, hello");
        expect(heard).toHaveBeenCalledTimes(1);
    });

    it("stay while someone real is in their room, present with no requests of their own, and so long after; then "
        + "leave, unless someone is back by then", async () => {
        const someone = await join("someone", SOMEONE_SPOT);
        const fakes = await bringIn();
        const inTheRoom = () => fakes.filter(fake => harness.getPlayerObject(fake.ctx.user.id) != undefined).length;

        // One sent out of the game is let go of.
        const sentOut = fakes.pop()!;
        await AgentPresenceUtil.leave(sentOut.ctx);
        FakePlayerUtil.stepAll(FLUSH_SECONDS);
        await settle();
        expect(FakePlayerUtil.getFakePlayers()).toEqual(fakes);
        expect(FakePlayerUtil.isFakePlayer(sentOut.ctx.user.id)).toBe(false);

        for (let i = 0; i < 3; ++i)
        {
            vi.setSystemTime(Date.now() + AGENT_PRESENCE_IDLE_TIMEOUT_MS);
            FakePlayerUtil.stepAll(FAKE_PLAYER_LINGER_SECONDS);
            await settle();
            expect(fakes.every(fake => fake.ctx.isConnected())).toBe(true);
        }
        expect(inTheRoom()).toBe(fakes.length);

        await harness.disconnectUser(someone);
        FakePlayerUtil.stepAll(FAKE_PLAYER_LINGER_SECONDS);
        await settle();
        expect(inTheRoom()).toBe(fakes.length);
        const back = await join("back", SOMEONE_SPOT);
        FakePlayerUtil.stepAll(FAKE_PLAYER_LINGER_SECONDS);
        await settle();
        expect(inTheRoom()).toBe(fakes.length);

        await harness.disconnectUser(back);
        FakePlayerUtil.stepAll(FAKE_PLAYER_LINGER_SECONDS);
        await settle();
        expect(inTheRoom()).toBe(fakes.length);
        FakePlayerUtil.stepAll(FLUSH_SECONDS);
        await settle();
        expect(FakePlayerUtil.getFakePlayers()).toEqual([]);
        expect(inTheRoom()).toBe(0);
        expect(fakes.every(fake => fake.ctx.isClosed())).toBe(true);
    });
});
