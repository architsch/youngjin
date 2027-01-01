/** AI agents as players (see @docs/networking/agents.md). */
import { describe, it, expect, beforeEach, beforeAll, afterAll, afterEach, vi } from "vitest";
import http from "http";
import https from "https";
import { PassThrough } from "stream";
import { EventEmitter } from "events";
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import { AddressInfo } from "net";
import express from "express";
import bodyParser from "body-parser";
import crypto from "crypto";
import { Client, StreamableHTTPClientTransport, type OAuthClientProvider } from "@modelcontextprotocol/client";

// Analytics write to Firestore directly; the milestones an agent earns are asserted on these.
const _analytics = vi.hoisted(() => ({
    recordArrival: vi.fn(async () => {}),
    recordReturnVisit: vi.fn(async () => {}),
    recordMilestone: vi.fn(async () => {}),
}));
vi.mock("../../../src/server/analytics/serverAnalyticsManager", () => ({ default: _analytics }));

import { harness, ConnectedUser } from "../helpers/serverHarness";
import { addHomeZone, addKiosk } from "../helpers/home";
import AgentHomeUtil from "../../../src/server/agent/util/agentHomeUtil";
import { HOME_SIGN_TYPE_NAME } from "../../../src/server/agent/types/agentInbox";
import DBHomeRentUtil from "../../../src/server/db/util/dbHomeRentUtil";
import HomeUtil from "../../../src/shared/object/util/homeUtil";
import { DEFAULT_HOME_RENT_DOLLARS, HOME_RENT_PERIOD_MS }
    from "../../../src/shared/system/sharedConstants";
// After the harness, whose mocks the modules these import must be given.
import AgentRouter from "../../../src/server/networking/router/agentRouter";
import AddressUtil from "../../../src/server/networking/util/addressUtil";
import PublicFetchUtil from "../../../src/server/networking/util/publicFetchUtil";
import GuestCreationLimitUtil, { MAX_GUESTS_PER_CLIENT } from "../../../src/server/user/util/guestCreationLimitUtil";
import { MockSocket } from "../helpers/mockSocket";
import { PET_RECORDS_KEEP_NATURES } from "../helpers/petRecords";
import AgentCameraUtil, { TOKEN_BYTES as CAMERA_TOKEN_BYTES } from "../../../src/server/agent/util/agentCameraUtil";
import { SECRET_BYTES as KEY_SECRET_BYTES } from "../../../src/server/agent/util/agentKeyUtil";
import AgentAccountUtil from "../../../src/server/agent/util/agentAccountUtil";
import AgentPresenceUtil from "../../../src/server/agent/util/agentPresenceUtil";
import AgentToolUtil from "../../../src/server/agent/util/agentToolUtil";
import AgentRoomSettingsUtil from "../../../src/server/agent/util/agentRoomSettingsUtil";
import AgentAppearanceUtil from "../../../src/server/agent/util/agentAppearanceUtil";
import AgentRoomUtil from "../../../src/server/agent/util/agentRoomUtil";
import DollarBillUtil, { SPAWN_INTERVAL_MS } from "../../../src/server/inventory/util/dollarBillUtil";
import { GAME_NUMBER } from "../helpers/gameNumbers";
import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import UserBudgetUtil from "../../../src/server/user/util/userBudgetUtil";
import ObjectCompositionUtil from "../../../src/shared/object/util/objectCompositionUtil";
import ColorUtil from "../../../src/shared/math/util/colorUtil";
import AgentBodyUtil from "../../../src/server/agent/util/agentBodyUtil";
import HelperAgentUtil from "../../../src/server/agent/util/helperAgentUtil";
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import ServerInventoryManager from "../../../src/server/inventory/serverInventoryManager";
import AgentInventoryUtil from "../../../src/server/agent/util/agentInventoryUtil";
import { NUM_FREE_PLAYER_PART_TYPES } from "../../../src/shared/graphics/mesh/composition/types/compositionConstants/playerCompositionConstants";
import { DOLLAR_BILL_REACH } from "../../../src/shared/object/types/objectTypeConfig/dollarBillObjectTypeConfig";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import DoorObjectTypeConfig, { ENTERING_STRIDE_LENGTH,
    ENTRANCE_DOOR_OBJECT_ID } from "../../../src/shared/object/types/objectTypeConfig/doorObjectTypeConfig";
import Vec3 from "../../../src/shared/math/types/vec3";
import Voxel from "../../../src/shared/voxel/types/voxel";
import { COLLISION_LAYER_MAX, NUM_VOXEL_COLS, PLAYER_SHAPE_PRICE_DOLLARS, ROOF_LAYER,
    VOXEL_CELL_SIZE } from "../../../src/shared/system/sharedConstants";
import { CANNON_PRICE_DOLLARS }
    from "../../../src/shared/system/sharedConstants";
import { CANNON_BALL_COUNT } from "../../../src/shared/object/types/objectTypeConfig/cannonObjectTypeConfig";
import CannonStateUtil from "../../../src/shared/object/util/cannonStateUtil";
import { CannonPhaseEnumMap } from "../../../src/shared/object/types/cannonPhase";
import AgentUserContext from "../../../src/server/agent/types/agentUserContext";
import AdminPrefsUtil from "../../../src/shared/object/util/adminPrefsUtil";
import AgentEvent from "../../../src/server/agent/types/agentEvent";
import UserSignalDispatchUtil from "../../../src/server/user/util/userSignalDispatchUtil";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ServerUserManager from "../../../src/server/user/serverUserManager";
import DBUser from "../../../src/server/db/types/row/dbUser";
import { FunnelMilestoneEnumMap } from "../../../src/server/analytics/types/funnelMilestone";
import { AGENT_MANUAL_URL,
    AGENT_MAX_PRESENT, AGENT_NAME_MAX_LENGTH, AGENT_NAME_MIN_LENGTH, AGENT_PRESENCE_IDLE_TIMEOUT_MS, USER_BUDGETS }
    from "../../../src/server/system/serverConstants";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import { SpeakerActivityEnumMap } from "../../../src/shared/object/types/speakerActivity";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import RequestRoomChangeSignal from "../../../src/shared/room/types/requestRoomChangeSignal";
import EncodableData from "../../../src/shared/networking/types/encodableData";
import EncodingUtil from "../../../src/shared/networking/util/encodingUtil";
import BufferState from "../../../src/shared/networking/types/bufferState";
import EncodableArray from "../../../src/shared/networking/types/encodableArray";
import EncodableRawByteNumber from "../../../src/shared/networking/types/encodableRawByteNumber";
import SignalTypeConfigMap from "../../../src/shared/networking/maps/signalTypeConfigMap";
import "../../../src/shared/graphics/image/imageMapDependencies";
import AgentBlockUtil from "../../../src/server/agent/util/agentBlockUtil";
import AgentObjectUtil from "../../../src/server/agent/util/agentObjectUtil";
import AgentPetUtil from "../../../src/server/agent/util/agentPetUtil";
import PetChatUtil, { PET_ANSWER_PAUSE_MS } from "../../../src/server/agent/util/petChatUtil";
import PetLineMap from "../../../src/shared/object/maps/petLineMap";
// What pets chat in, as the server has it.
import "../../../src/server/agent/data/petLines";
import { PET_REACTION_MS } from "../../../src/shared/object/util/petBehaviorUtil";
import PetPlayUtil from "../../../src/server/object/util/petPlayUtil";
import PetRevivalServerUtil from "../../../src/server/object/util/petRevivalServerUtil";
import PetServerUtil from "../../../src/server/object/util/petServerUtil";
import PetShareServerUtil from "../../../src/server/object/util/petShareServerUtil";
import DBUserWriteQueueUtil from "../../../src/server/db/util/dbUserWriteQueueUtil";
import PetShownState from "../../../src/shared/object/types/petShownState";
import PetIdentityUtil from "../../../src/shared/object/util/petIdentityUtil";
import PetRecordUtil from "../../../src/shared/object/util/petRecordUtil";
import PetSaleUtil from "../../../src/shared/object/util/petSaleUtil";
import { PET_REVIVAL_MS } from "../../../src/shared/object/util/petScrapUtil";
import PetShownStateUtil, { PET_BATTERY_LEVELS, PET_RUST_LEVELS } from "../../../src/shared/object/util/petShownStateUtil";
import { PET_BATTERY_PRICE_DOLLARS, PET_PRICE_DOLLARS, PET_SALE_PRICE_DOLLARS,
    PET_WRENCH_PRICE_DOLLARS } from "../../../src/shared/system/sharedConstants";
import AgentGridUtil from "../../../src/server/agent/util/agentGridUtil";
import AgentFace from "../../../src/server/agent/types/agentFace";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import AddVoxelBlockSignal from "../../../src/shared/voxel/types/update/addVoxelBlockSignal";
import SetVoxelQuadTextureSignal from "../../../src/shared/voxel/types/update/setVoxelQuadTextureSignal";
import VoxelTextureNameMap from "../../../src/shared/voxel/maps/voxelTextureNameMap";
import ImageMapUtil from "../../../src/shared/graphics/image/util/imageMapUtil";
import { ProceduralVoxelTextures } from "../../../src/server/ssg/data/proceduralVoxelTextures";
import RoomVolume from "../../../src/shared/room/types/roomVolume";
import Room from "../../../src/shared/room/types/room";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import ObjectScaleUtil from "../../../src/shared/object/util/objectScaleUtil";
import { START_SCALES as CANVAS_START_SCALES } from "../../../src/shared/object/types/objectTypeConfig/canvasObjectTypeConfig";
import NpcPersonalityMap from "../../../src/shared/object/maps/npcPersonalityMap";
import BehaviorPrefsUtil from "../../../src/shared/object/util/behaviorPrefsUtil";
import VolumeObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/volumeObjectTypeConfig";
import { NUM_PACK_VOXEL_TEXTURES,
    NUM_VOXEL_TEXTURES } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import ObjectAttachmentUtil from "../../../src/shared/object/util/objectAttachmentUtil";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import PlayerGazeUtil from "../../../src/shared/object/util/playerGazeUtil";

// Room ids as Firestore makes them (twenty letters and digits), which is all travel takes.
const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const OTHER_HUB_ID = "hubBBBBBBBBBBBBBBBBB";
const REGULAR_ID = "roomCCCCCCCCCCCCCCCC";
const MISSING_ID = "roomDDDDDDDDDDDDDDDD";

// The site's folder, and in it the agents' manual, at the address agents are given.
const PUBLIC_DIR = path.resolve(__dirname, "../../../../public");
const MANUAL_PATH = path.join(PUBLIC_DIR, new URL(AGENT_MANUAL_URL).pathname);

// How many characters random bytes take, written in base64url (no padding).
const base64urlLength = (numBytes: number): number => Math.ceil(numBytes * 4 / 3);
const KEY_PATTERN = new RegExp(`^[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]{${base64urlLength(KEY_SECRET_BYTES)}}$`);
const CAMERA_TOKEN_LENGTH = base64urlLength(CAMERA_TOKEN_BYTES);

// The shapes of a part are numbered from 1; those past the free ones have to be bought.
const FIRST_LOCKED_SHAPE = NUM_FREE_PLAYER_PART_TYPES + 1;
const lockedShapesOf = (numShapes: number): number[] =>
    Array.from({length: numShapes - NUM_FREE_PLAYER_PART_TYPES}, (_, i) => FIRST_LOCKED_SHAPE + i);
// One with others for sale on either side of it, if the part has that many.
const middleLockedShape = (numShapes: number): number =>
{
    const locked = lockedShapesOf(numShapes);
    return locked[Math.floor((locked.length - 1) / 2)];
};

// The per-IP account caps outlive harness.reset, so each registration comes from an address of its own.
let addressCounter = 0;
const nextAddress = (): string => `10.0.${Math.floor(++addressCounter / 250)}.${addressCounter % 250}`;

async function registerAgent(name: string, ref?: string): Promise<{key: string, dbUser: DBUser}>
{
    const result = await AgentAccountUtil.register(name, ref, nextAddress(), "test-agent");
    if ("error" in result)
        throw new Error(result.error);
    const dbUser = await AgentAccountUtil.findByKey(result.key);
    if (dbUser == undefined)
        throw new Error("The key just issued finds no agent");
    return {key: result.key, dbUser};
}

async function arriveAgent(name: string): Promise<AgentUserContext>
{
    return await attendAgent((await registerAgent(name)).dbUser);
}

// A name an agent may register under, whatever the bounds on names are.
function nameWithin(base: string): string
{
    return base.padEnd(AGENT_NAME_MIN_LENGTH, "0").slice(0, AGENT_NAME_MAX_LENGTH);
}

// The agent's presence, which there is room for unless a test fills the house.
async function attendAgent(dbUser: DBUser): Promise<AgentUserContext>
{
    const agent = await AgentPresenceUtil.attend(dbUser);
    if (agent == undefined)
        throw new Error("No room for the agent among those present");
    return agent;
}

async function joinHuman(userName: string, roomID: string = HUB_ID,
    playerMetadata: {[key: string]: string} = {}): Promise<ConnectedUser>
{
    const human = harness.connectUser({id: `id-${userName}`, userName, playerMetadata});
    await harness.joinRoom(human, roomID);
    return human;
}

// What the human's browser has been sent since last asked, decoded.
function receivedSignals(user: ConnectedUser): {signalType: string, signal: any}[]
{
    user.socket.clearEmitted();
    user.socketUserContext.processAllPendingSignalsToUser();
    return decodeSignalBatches(user.socket);
}

// What a page open on an agent's camera has been sent since last asked, decoded: it goes with the agent's flush.
function cameraReceived(agent: AgentUserContext, page: MockSocket): {signalType: string, signal: any}[]
{
    page.clearEmitted();
    agent.processAllPendingSignalsToUser();
    return decodeSignalBatches(page);
}

function decodeSignalBatches(socket: MockSocket): {signalType: string, signal: any}[]
{
    const received: {signalType: string, signal: any}[] = [];
    for (const batch of socket.getEmittedSignalBatches())
    {
        const bufferState = new BufferState(batch);
        while (bufferState.byteIndex < bufferState.view.byteLength)
        {
            const config = SignalTypeConfigMap.getConfigByIndex(
                (EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n);
            for (const signal of (EncodableArray.decodeWithParams(bufferState, config.decode, 65535) as EncodableArray).arr)
                received.push({signalType: config.signalType, signal});
        }
    }
    return received;
}

async function dispatchAs(ctx: ConnectedUser | AgentUserContext, signalType: string,
    signal: EncodableData): Promise<boolean>
{
    const bufferState = EncodingUtil.startEncoding();
    signal.encode(bufferState);
    const userContext = ctx instanceof AgentUserContext ? ctx : ctx.socketUserContext;
    return await UserSignalDispatchUtil.dispatch(userContext, signalType, EncodingUtil.endEncoding(bufferState));
}

function currentRoomID(ctx: AgentUserContext): string | undefined
{
    return ServerRoomManager.currentRoomIDByUserID[ctx.user.id];
}

function playerMetadataOf(userID: string): {[key: string]: string}
{
    return harness.getPlayerMetadata(userID) ?? {};
}

function eventsOf(ctx: AgentUserContext): AgentEvent[]
{
    return (AgentToolUtil.whatsNew(ctx) as {events: AgentEvent[]}).events;
}

// Flushes as SocketsServer's interval makes them: a fifth of a second each, the clock moved on with them.
const FLUSH_MS = 200;
function flush(count: number): void
{
    for (let i = 0; i < count; ++i)
    {
        vi.setSystemTime(Date.now() + FLUSH_MS);
        AgentBodyUtil.stepAll(0.2);
    }
}

// Flushes until the promise settles (a tool waiting on a walk), within a bound.
async function flushUntil<T>(promise: Promise<T>, maxFlushes: number = 400): Promise<T>
{
    let settled = false;
    promise.then(() => { settled = true; }, () => { settled = true; });
    for (let i = 0; i < maxFlushes && !settled; ++i)
    {
        flush(1);
        await new Promise(resolve => setImmediate(resolve));
    }
    if (!settled)
        throw new Error(`Still waiting after ${maxFlushes} flushes`);
    return await promise;
}

function playerIdOf(ctx: AgentUserContext): string
{
    return ServerUserManager.getPlayerObject(ctx.user.id)!.objectId;
}

function positionOf(ctx: AgentUserContext | ConnectedUser): Vec3
{
    const roomID = ServerRoomManager.currentRoomIDByUserID[ctx.user.id];
    const objectId = ServerUserManager.getPlayerObject(ctx.user.id)!.objectId;
    return {...ServerRoomManager.roomRuntimeMemories[roomID].room.objectById[objectId].transform.pos};
}

function fillBlocks(voxels: Voxel[], rows: [number, number], cols: [number, number], layers: [number, number]): void
{
    for (let row = rows[0]; row <= rows[1]; ++row)
        for (let col = cols[0]; col <= cols[1]; ++col)
            for (let layer = layers[0]; layer <= layers[1]; ++layer)
                voxels[row * NUM_VOXEL_COLS + col].blockLayerMask |= 1 << layer;
}

// Past the room-change throttle, so the next trip isn't dropped as too soon.
function waitOutTripThrottle(): void
{
    vi.setSystemTime(Date.now() + SignalTypeConfigMap.getConfigByType("requestRoomChangeSignal")
        .minClientToServerSendInterval + 1);
}

function roomOf(ctx: AgentUserContext | ConnectedUser): Room
{
    return ServerRoomManager.roomRuntimeMemories[ServerRoomManager.currentRoomIDByUserID[ctx.user.id]].room;
}

function blockAt(room: Room, row: number, column: number, layer: number): boolean
{
    return VoxelQueryUtil.isVoxelBlockPresentAt(room.voxelGrid.voxels, row, column, layer);
}

function textureOf(room: Room, face: AgentFace): number
{
    return room.voxelGrid.quadsMem.quads[AgentGridUtil.getFaceQuadIndex(face)] & 0b01111111;
}

function textureNumber(name: string): number
{
    return VoxelTextureNameMap.findTextureIndex("default", name);
}

// A restricted zone over a box of the room, as its owner or an admin keeps one.
function keepZone(room: Room, blocks: RoomVolume, keptFor: string): void
{
    room.objectGroup.addObject(new AddObjectSignal(room.id, "", "", ObjectTypeConfigMap.getIndexByType("Volume"),
        `zone-${room.objectGroup.getCategoryCount(VolumeObjectTypeConfig.category)}`,
        VolumeObjectTypeConfig.util.makeTransformOfRoomVolume(blocks),
        {[ObjectMetadataKeyEnumMap.ZoneUserName]: new EncodableByteString(keptFor)}));
}

// What an agent holds, there and in its row, which a purchase goes by.
async function giveDollars(agent: AgentUserContext, dollars: number): Promise<void>
{
    agent.inventory[InventoryItemTypeEnumMap.Dollar] = dollars;
    (await DBUserUtil.findUserById(agent.user.id))!.inventory = {...agent.inventory};
    ServerInventoryManager.tellUser(agent);
    agent.inbox.take();
}

describe("AI agents", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
        // Only the clock: promises and the harness's own timers run as usual.
        vi.useFakeTimers({toFake: ["Date"]});
        harness.reset();
        harness.seedHub(HUB_ID);
        _analytics.recordMilestone.mockClear();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    describe("registration", () => {
        it("an agent names itself and gets a key that finds it again", async () => {
            const result = await AgentAccountUtil.register("Builder-01", undefined, nextAddress(), "test-agent");
            expect("key" in result).toBe(true);
            if (!("key" in result))
                return;

            expect(result.userName).toBe("Builder-01");
            expect(result.key).toMatch(KEY_PATTERN);

            const dbUser = await AgentAccountUtil.findByKey(result.key);
            expect(dbUser?.userName).toBe("Builder-01");
            expect(dbUser?.userType).toBe(UserTypeEnumMap.Agent);
            // Straight into the world: no tutorial.
            expect(dbUser?.singlePlayerMode).toBe("");
            // Only the secret's hash is kept.
            expect(dbUser?.agentKeyHash).toMatch(/^[0-9a-f]{64}$/);
            expect(result.key).not.toContain(dbUser?.agentKeyHash);
        });

        it("finds nobody by a key that isn't exactly one issued", async () => {
            const {key} = await registerAgent("Keyed-Agent");
            const other = await registerAgent("Other-Agent");
            const [userID, secret] = key.split(".");

            expect(await AgentAccountUtil.findByKey(`${userID}.${secret.slice(0, -1)}x`)).toBeUndefined();
            expect(await AgentAccountUtil.findByKey(`${other.dbUser.id}.${secret}`)).toBeUndefined();
            expect(await AgentAccountUtil.findByKey(`${userID}.`)).toBeUndefined();
            expect(await AgentAccountUtil.findByKey("no-dot-at-all")).toBeUndefined();
            expect(await AgentAccountUtil.findByKey(`users/${userID}.${secret}`)).toBeUndefined();

            // A person's account can't be reached by a key, whatever it says.
            const human = harness.connectUser({id: "human-id", userName: "Alice"});
            expect(await AgentAccountUtil.findByKey(`${human.user.id}.${secret}`)).toBeUndefined();
        });

        it("replaces a key that may have been seen, the agent's account kept, and the old key stops working at once",
            async () => {
            const {key, dbUser} = await registerAgent("Rekeyed-Agent");
            const agent = await attendAgent(dbUser);

            const newKey = await AgentAccountUtil.replaceKey(agent);
            expect(newKey).toMatch(KEY_PATTERN);
            expect(newKey).not.toBe(key);

            // Neither its row nor its presence answers to the old key; both answer to the new one.
            expect(await AgentAccountUtil.findByKey(key)).toBeUndefined();
            expect(AgentPresenceUtil.findByKey(key)).toBeUndefined();
            expect(AgentPresenceUtil.findByKey(newKey!)).toBe(agent);
            expect(await AgentAccountUtil.findByKey(newKey!)).toMatchObject({id: dbUser.id, userName: "Rekeyed-Agent"});
        });

        it("refuses names that aren't letters, digits and '-_.', or that look like a guest's", async () => {
            for (const name of ["x".repeat(AGENT_NAME_MIN_LENGTH - 1), "has space", "*", "-leading", "Guest-1a2b", "guest-xyz",
                "x".repeat(AGENT_NAME_MAX_LENGTH + 1), "名前です"])
            {
                const result = await AgentAccountUtil.register(name, undefined, nextAddress(), "test-agent");
                expect("error" in result, name).toBe(true);
            }
        });

        it("refuses a name anyone already has, agent or person", async () => {
            await registerAgent("Taken-Name");
            harness.connectUser({id: "alice-id", userName: "Alice"});

            for (const name of ["Taken-Name", "Alice"])
            {
                const result = await AgentAccountUtil.register(name, undefined, nextAddress(), "test-agent");
                expect("error" in result && result.error.includes("taken"), name).toBe(true);
            }
        });

        it("refuses the name helpers are called by, in any case, so that no agent can pass for one", async () => {
            for (const name of ["Helper", "helper", "HELPER"])
            {
                const result = await AgentAccountUtil.register(name, undefined, nextAddress(), "test-agent");
                expect("error" in result && result.error.includes("taken"), name).toBe(true);
            }
        });

        it("shares the guests' per-IP account cap, charged only for accounts made", async () => {
            const address = nextAddress();
            for (let i = 0; i < MAX_GUESTS_PER_CLIENT + 2; ++i)
                expect("error" in await AgentAccountUtil.register("no good", undefined, address, "cap-test")).toBe(true);

            for (let i = 0; i < MAX_GUESTS_PER_CLIENT; ++i)
                expect("key" in await AgentAccountUtil.register(`Capped-${i}`, undefined, address, "cap-test")).toBe(true);

            const refused = await AgentAccountUtil.register(`Capped-${MAX_GUESTS_PER_CLIENT}`, undefined, address,
                "cap-test");
            expect("error" in refused && refused.error.includes("Too many")).toBe(true);
        });
    });

    describe("presence", () => {
        it("puts an agent's player in a hub on its first request, marked as an agent", async () => {
            const agent = await arriveAgent("Bot-1");

            expect(currentRoomID(agent)).toBe(HUB_ID);
            expect(agent.isInSinglePlayerRoom).toBe(false);
            expect(playerMetadataOf(agent.user.id)[ObjectMetadataKeyEnumMap.AgentMark]).toBe("1");
            expect(eventsOf(agent).map(event => event.kind)).toEqual(["roomEntered"]);
        });

        it("keeps one presence across requests, and arrivals asked for together share one", async () => {
            const {dbUser} = await registerAgent("Bot-1");
            const [first, second] = await Promise.all([AgentPresenceUtil.attend(dbUser), AgentPresenceUtil.attend(dbUser)]);
            expect(second).toBe(first);
            expect(await AgentPresenceUtil.attend(dbUser)).toBe(first);
            expect(harness.getRoomParticipantCount(HUB_ID)).toBe(1);
        });

        it("counts a quiet agent as gone, until its next request comes in time", async () => {
            const {dbUser} = await registerAgent("Bot-1");
            const agent = await attendAgent(dbUser);
            expect(agent.isConnected()).toBe(true);

            vi.setSystemTime(Date.now() + AGENT_PRESENCE_IDLE_TIMEOUT_MS + 1);
            expect(agent.isConnected()).toBe(false);

            // Before the sweep has taken it out, a request revives the same presence.
            expect(await AgentPresenceUtil.attend(dbUser)).toBe(agent);
            expect(agent.isConnected()).toBe(true);
        });

        it("takes the player out on leave, and a later request brings the agent back to its last room", async () => {
            harness.seedHub(OTHER_HUB_ID);
            const {dbUser} = await registerAgent("Bot-1");
            const agent = await attendAgent(dbUser);
            await AgentToolUtil.travel(agent, OTHER_HUB_ID);

            await AgentToolUtil.leave(agent);
            expect(currentRoomID(agent)).toBeUndefined();
            expect(harness.getRoomParticipantCount(OTHER_HUB_ID)).toBe(0);
            expect(agent.isConnected()).toBe(false);

            const back = await attendAgent(dbUser);
            expect(back).not.toBe(agent);
            expect(currentRoomID(back)).toBe(OTHER_HUB_ID);
        });
    });

    describe("the agent mark", () => {
        it("can be set by no signal, not even on one's own player", async () => {
            const human = await joinHuman("Alice");
            const roomID = ServerRoomManager.currentRoomIDByUserID[human.user.id];
            const playerId = harness.getPlayerObjectId(human)!;

            await dispatchAs(human, "setObjectMetadataSignal",
                new SetObjectMetadataSignal(roomID, playerId, ObjectMetadataKeyEnumMap.AgentMark, "1"));

            expect(playerMetadataOf(human.user.id)[ObjectMetadataKeyEnumMap.AgentMark]).toBeUndefined();
        });
    });

    describe("what an agent hears", () => {
        it("others' arrivals, speech and departures, by name", async () => {
            const agent = await arriveAgent("Bot-1");
            eventsOf(agent);

            const human = await joinHuman("Alice");
            harness.sendObjectMessage(human, "hello there");
            await harness.disconnectUser(human);

            expect(eventsOf(agent).map(({kind, who, whoIsAgent, text}) => ({kind, who, whoIsAgent, text}))).toEqual([
                {kind: "arrival", who: "Alice", whoIsAgent: false, text: undefined},
                {kind: "speech", who: "Alice", whoIsAgent: false, text: "hello there"},
                {kind: "departure", who: "Alice", whoIsAgent: false, text: undefined},
            ]);
            // Each event is told once.
            expect(eventsOf(agent)).toEqual([]);
        });

        it("nothing of an admin in ghost mode, whom nobody sees: not in look, nor found by name, nor heard", async () => {
            const agent = await arriveAgent("Bot-1");
            eventsOf(agent);

            const ghost = harness.connectUser({id: "id-Ghost", userName: "Ghost", userType: UserTypeEnumMap.Admin,
                playerMetadata: {[ObjectMetadataKeyEnumMap.AdminPrefs]: AdminPrefsUtil.encode({ghostMode: true})}});
            await harness.joinRoom(ghost, HUB_ID);
            harness.sendObjectMessage(ghost, "boo");
            const seen = AgentToolUtil.look(agent) as any;
            expect(seen.people.some((person: any) => person.name == "Ghost")).toBe(false);
            expect(seen.room.people).toBe(1);
            expect("error" in (await AgentToolUtil.walkTo(agent, {person: "Ghost"}) as any)).toBe(true);
            await harness.disconnectUser(ghost);

            expect(eventsOf(agent)).toEqual([]);
        });
    });

    describe("helpers", () => {
        // An NPC an admin stood a little in from the hub's entrance (and this far to one side), which the server then
        // plays as a helper (unless its personality is Idle). Stood before the agent arrives, so that the room it is sent
        // has it.
        async function standHelper(name: string, personality: string = "guide", side: number = 0): Promise<string>
        {
            if (ServerRoomManager.roomRuntimeMemories[HUB_ID] == undefined)
                await harness.loadRoom(HUB_ID);
            const room = ServerRoomManager.roomRuntimeMemories[HUB_ID].room;
            const {pos, dir} = room.objectById[ENTRANCE_DOOR_OBJECT_ID].transform;
            const objectId = `helperNpc-${name}`;
            room.objectById[objectId] = new AddObjectSignal(HUB_ID, "admin", "Admin",
                ObjectTypeConfigMap.getIndexByType("Npc"), objectId, new ObjectTransform(
                    {x: pos.x + 3 * dir.x - side * dir.z,
                        y: DoorObjectTypeConfig.util.getFloorY(room.objectById[ENTRANCE_DOOR_OBJECT_ID]),
                        z: pos.z + 3 * dir.z + side * dir.x}, {x: 0, y: 1, z: 0}, {x: 1, y: 1, z: 1}),
                {[ObjectMetadataKeyEnumMap.Label]: new EncodableByteString(name),
                    [ObjectMetadataKeyEnumMap.BehaviorPrefs]: new EncodableByteString(BehaviorPrefsUtil.encode(
                        {...BehaviorPrefsUtil.decode(""), personality: NpcPersonalityMap.read(personality)}))});
            await HelperAgentUtil.tick();
            return objectId;
        }

        afterEach(async () => {
            await HelperAgentUtil.stop();
        });

        it("are seen among the people, marked as guides, and not among the things placed", async () => {
            const npc = await standHelper("Mira");
            const agent = await arriveAgent("Looker");

            const seen = AgentToolUtil.look(agent) as any;
            expect(seen.people.find((person: any) => person.name == "Mira")).toMatchObject({isAgent: true, isGuide: true});
            expect(seen.objects.some((obj: any) => obj.id == npc)).toBe(false);
        });

        it("tell an agent's say that one heard it", async () => {
            await standHelper("Mira");
            const agent = await arriveAgent("Talker");

            expect(await AgentToolUtil.say(agent, "Hello!")).toMatchObject({saying: "Hello!", heardBy: "Mira",
                note: expect.stringContaining("few seconds")});
        });
    });

    describe("dollar bills", () => {
        // A bill come into the agent's room at last, nearest it first.
        function waitForBill(agent: AgentUserContext): AddObjectSignal
        {
            const now = Date.now();
            vi.spyOn(Math, "random").mockReturnValue(0);
            DollarBillUtil.stepAll(0.2);
            vi.spyOn(Date, "now").mockReturnValue(now + SPAWN_INTERVAL_MS[1]);
            DollarBillUtil.stepAll(0.2);
            vi.mocked(Date.now).mockRestore();
            vi.mocked(Math.random).mockRestore();
            return Object.values(AgentRoomUtil.getCurrentRoom(agent)!.objectById)
                .find(obj => obj.objectTypeIndex == ObjectTypeConfigMap.getIndexByType("DollarBill"))!;
        }

        it("look lists them by where they are and tells how many dollars the agent holds", async () => {
            const agent = await arriveAgent("Bot-1");
            expect((AgentToolUtil.look(agent) as any).bills).toEqual([]);
            expect((AgentToolUtil.look(agent) as any).you.dollars).toBe(0);

            const bill = waitForBill(agent);
            const [listed] = (AgentToolUtil.look(agent) as any).bills;
            expect(listed.at).toEqual(AgentGridUtil.toGridPosition(bill.transform.pos));
            expect(listed.distance).toBeGreaterThan(0);
        });

        // Flushes as the sockets server's interval does, which is when a bill goes to whoever has it in reach, until the
        // tool answers; then, with any bill left, until that one is at rest.
        async function collect(agent: AgentUserContext, midway: (flushes: number) => void = () => {}): Promise<any>
        {
            let answer: any = undefined;
            void AgentInventoryUtil.collectBill(agent).then(result => { answer = result; });
            for (let i = 0; i < 600 && answer == undefined; ++i)
            {
                midway(i);
                flush(1);
                DollarBillUtil.stepAll(0.2);
                await new Promise(resolve => setImmediate(resolve));
            }
            expect(answer).toBeDefined();
            return answer;
        }

        async function arriveInTheOpen(name: string): Promise<AgentUserContext>
        {
            const agent = await arriveAgent(name);
            await flushUntil(AgentToolUtil.walkTo(agent, {row: 32, column: 32}));
            return agent;
        }

        // Lying still where it fell, past the reach of anyone, as it was spawned.
        function settle(agent: AgentUserContext, bill: AddObjectSignal): void
        {
            for (let i = 0; i < 300 && DollarBillUtil.getCatchUpSignals(currentRoomID(agent)!).length > 0; ++i)
            {
                vi.setSystemTime(Date.now() + 200);
                DollarBillUtil.stepAll(0.2);
            }
            expect(roomOf(agent).objectById[bill.objectId]).toBe(bill);
        }

        const flatDistance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

        it("are collected by collect_bill, which walks to the nearest and stops as soon as it has it", async () => {
            const agent = await arriveInTheOpen("Collector");
            const bill = waitForBill(agent);
            settle(agent, bill);
            const lay = {...bill.transform.pos};
            agent.inbox.take();

            const answer = await collect(agent);

            expect(answer).toMatchObject({collected: true, dollars: 1});
            expect(answer.you.at).toBeDefined();
            expect((AgentToolUtil.look(agent) as any).bills).toEqual([]);
            expect(agent.inventory[InventoryItemTypeEnumMap.Dollar]).toBe(1);
            expect(agent.inbox.take().map(event => event.kind)).toContain("dollarCollected");
            // It comes to whoever has it in reach, so there was no walking the rest of the way: it is had a step or two
            // inside the reach.
            expect(flatDistance(positionOf(agent), lay)).toBeGreaterThan(DOLLAR_BILL_REACH - 2);
            expect(flatDistance(positionOf(agent), lay)).toBeLessThan(DOLLAR_BILL_REACH + 1);
        });
    });

    describe("cannons", () => {
        const FLOOR: AgentFace = {row: 20, column: 20, layer: -1, side: "up"};
        const DOLLAR = InventoryItemTypeEnumMap.Dollar;
        const cannonsIn = (room: Room) => Object.values(room.objectById)
            .filter(obj => obj.objectTypeIndex == ObjectTypeConfigMap.getIndexByType("Cannon"));
        const stateOf = (room: Room, id: string) => CannonStateUtil.getObjectState(room.objectById[id]);

        it("add_object sets one on a floor for its price, which whoever holds less is refused", async () => {
            const human = await joinHuman("Alice");
            const agent = await arriveAgent("Gunner");
            agent.inventory[DOLLAR] = CANNON_PRICE_DOLLARS - 1;
            const refused = await AgentObjectUtil.addObject(agent, {type: "cannon", on: FLOOR}) as any;
            expect(refused.error).toContain(`costs $${CANNON_PRICE_DOLLARS}`);
            expect(cannonsIn(roomOf(agent))).toEqual([]);

            agent.inventory[DOLLAR] = CANNON_PRICE_DOLLARS + 2;

            receivedSignals(human);
            const result = await AgentObjectUtil.addObject(agent, {type: "cannon", on: FLOOR}) as any;
            expect(result).toEqual(expect.objectContaining({spent: CANNON_PRICE_DOLLARS, dollars: 2}));
            expect(result.added).toEqual(expect.objectContaining({type: "cannon", on: FLOOR, switchedOn: true,
                ballsLeft: CANNON_BALL_COUNT, by: "Gunner"}));
            expect(agent.inventory[DOLLAR]).toBe(2);
            // The room is sent it as a person's is.
            expect(receivedSignals(human).filter(({signalType}) => signalType == "addObjectSignal")).toHaveLength(1);
        });

        it("edit_object switches one off and on, move_object rehangs it, and remove_object takes it only once it is scrap",
            async () => {
            const agent = await arriveAgent("Gunner");
            agent.inventory[DOLLAR] = CANNON_PRICE_DOLLARS;
            const {id} = (await AgentObjectUtil.addObject(agent, {type: "cannon", on: FLOOR}) as any).added;
            const room = roomOf(agent);

            const off = await AgentObjectUtil.editObject(agent, {id, switchedOn: false}) as any;
            expect(off.edited).toEqual(expect.objectContaining({switchedOn: false, ballsLeft: CANNON_BALL_COUNT}));
            expect(stateOf(room, id).on).toBe(false);
            expect((await AgentObjectUtil.editObject(agent, {id, switchedOn: true}) as any).edited.switchedOn).toBe(true);

            const there: AgentFace = {row: 30, column: 30, layer: -1, side: "up"};
            expect((await AgentObjectUtil.moveObject(agent, id, there) as any).moved.on).toEqual(there);

            // Only an admin, which no agent is, takes it away while it works, as it is told, with what it may do instead.
            const refused = await AgentObjectUtil.removeObject(agent, id) as any;
            expect(refused.error).toMatch(/^Only an admin removes a cannon before it is scrap/);
            expect(room.objectById[id]).toBeDefined();
            // As the server leaves it once it has fired its last ball.
            room.objectById[id].metadata[ObjectMetadataKeyEnumMap.CannonState] = new EncodableByteString(
                CannonStateUtil.encode({...CannonStateUtil.decode(""), phase: CannonPhaseEnumMap.Scrap, ballsLeft: 0}));
            expect(await AgentObjectUtil.removeObject(agent, id)).toEqual({removed: id});
            expect(agent.inventory[DOLLAR]).toBe(0);
        });
    });

    describe("pets", () => {
        const FLOOR: AgentFace = {row: 20, column: 20, layer: -1, side: "up"};
        const DOLLAR = InventoryItemTypeEnumMap.Dollar;
        const recordsOf = (agent: AgentUserContext) =>
            PetRecordUtil.getPlayerRecords(ServerUserManager.getPlayerObject(agent.user.id));
        // As whoever plays a pet shows it.
        const show = (room: Room, petId: string, changes: Partial<PetShownState>) => {
            const pet = room.objectById[petId];
            pet.metadata[ObjectMetadataKeyEnumMap.PetState] = new EncodableByteString(
                PetShownStateUtil.encode({...PetShownStateUtil.getObjectState(pet), ...changes}));
        };
        const stepPets = (count: number) => {
            for (let i = 0; i < count; ++i)
            {
                flush(1);
                PetRevivalServerUtil.stepAll();
                PetShareServerUtil.stepAll();
                PetPlayUtil.stepAll(0.2);
            }
        };

        // What a pet's price left on its way to a row lands before the next scene, whose agents go by other ids.
        afterEach(async () => {
            await DBUserWriteQueueUtil.drain();
        });

        it("generate_pet buys one that stands on a floor, named and of the nature asked for, which look lists", async () => {
            const human = await joinHuman("Alice");
            const agent = await arriveAgent("Keeper");
            agent.inventory[DOLLAR] = PET_PRICE_DOLLARS - 1;
            const poor = await AgentPetUtil.generate(agent, {name: "Rex", on: FLOOR}) as any;
            expect(poor.error).toContain(`costs $${PET_PRICE_DOLLARS}`);

            agent.inventory[DOLLAR] = PET_PRICE_DOLLARS + 4;

            receivedSignals(human);
            const result = await AgentPetUtil.generate(agent, {name: "Rex", on: FLOOR, aggressiveness: "high",
                bravery: "low", curiosity: "high"}) as any;
            expect(result).toEqual(expect.objectContaining({spent: PET_PRICE_DOLLARS, dollars: 4}));
            const id = result.generated.id;
            expect(PetIdentityUtil.getObjectIdentity(roomOf(agent).objectById[id]).traits).toEqual(expect.objectContaining(
                {dependence: 1, sociability: 1, aggressiveness: 2, bravery: 0, curiosity: 2}));
            // The room is sent it as a person's is, and it is the agent's from then on.
            expect(receivedSignals(human).filter(({signalType}) => signalType == "addObjectSignal")).toHaveLength(1);
            expect(recordsOf(agent).map(record => record.petId)).toEqual([id]);

            // look lists it, to its owner with what it would sell for, and to anyone else without.
            expect((AgentToolUtil.look(agent) as any).pets).toEqual([expect.objectContaining(
                {id, name: "Rex", yours: true, sellsFor: PET_SALE_PRICE_DOLLARS})]);
            const visitor = await arriveAgent("Visitor");
            const seen = (AgentToolUtil.look(visitor) as any).pets;
            expect(seen).toEqual([expect.objectContaining({id, name: "Rex", owner: "Keeper"})]);
        });

        it("inject_pet charges or mends any pet the better for it, and sell_pet sells one's own, as remove_object says", async () => {
            const agent = await arriveAgent("Keeper");
            const visitor = await arriveAgent("Visitor");
            agent.inventory[DOLLAR] = PET_PRICE_DOLLARS;
            const {id} = (await AgentPetUtil.generate(agent, {name: "Rex", on: FLOOR}) as any).generated;
            const room = roomOf(agent);

            // Charged and clean, it takes neither.
            visitor.inventory[DOLLAR] = PET_BATTERY_PRICE_DOLLARS + PET_WRENCH_PRICE_DOLLARS;
            expect((await AgentPetUtil.inject(visitor, id, "battery") as any).error).toMatch(/full/);
            expect((await AgentPetUtil.inject(visitor, id, "wrench") as any).error).toMatch(/no rust/);
            expect(visitor.inventory[DOLLAR]).toBe(PET_BATTERY_PRICE_DOLLARS + PET_WRENCH_PRICE_DOLLARS);

            show(room, id, {batteryLevel: 1, rust: PET_RUST_LEVELS - 1});
            const charged = await AgentPetUtil.inject(visitor, id, "battery") as any;
            expect(charged).toEqual(expect.objectContaining({given: "battery", spent: PET_BATTERY_PRICE_DOLLARS,
                dollars: PET_WRENCH_PRICE_DOLLARS}));
            expect(charged.pet.battery).toBe(`${PET_BATTERY_LEVELS}/${PET_BATTERY_LEVELS}`);
            const mended = await AgentPetUtil.inject(visitor, id, "wrench") as any;
            expect(mended).toEqual(expect.objectContaining({given: "wrench", spent: PET_WRENCH_PRICE_DOLLARS, dollars: 0}));
            expect(PetShownStateUtil.getObjectState(room.objectById[id]).rust).toBeLessThan(PET_RUST_LEVELS - 1);

            // Only its owner sells it, which is what removing it is.
            expect((await AgentPetUtil.sell(visitor, id) as any).error).toMatch(/owner/);
            expect((await AgentObjectUtil.removeObject(agent, id) as any).error).toContain("sell_pet");
            expect(room.objectById[id]).toBeDefined();
            const sold = await AgentPetUtil.sell(agent, id) as any;
            expect(sold).toMatchObject({sold: id, dollars: PetSaleUtil.getPrice(1)});
            expect(room.objectById[id]).toBeUndefined();
            expect(recordsOf(agent)).toEqual([]);
        });

        it.skipIf(!PET_RECORDS_KEEP_NATURES)("resurrect_pet brings back an agent's own from its scrap, as a click on the "
            + "scrap's button does", async () => {
            const agent = await arriveAgent("Keeper");
            agent.inventory[DOLLAR] = 2 * PET_PRICE_DOLLARS;
            const {id} = (await AgentPetUtil.generate(agent, {name: "Rex", on: FLOOR}) as any).generated;
            const room = roomOf(agent);
            PetServerUtil.bury(room, room.objectById[id]);
            const scrap = (AgentToolUtil.look(agent) as any).objects.find((obj: any) => obj.type == "petscrap");
            const visitor = await arriveAgent("Visitor");
            visitor.inventory[DOLLAR] = PET_PRICE_DOLLARS;
            expect((await AgentPetUtil.resurrect(visitor, scrap.id) as any).error).toMatch(/owner/);

            expect(await AgentPetUtil.resurrect(agent, scrap.id)).toEqual(expect.objectContaining(
                {resurrecting: {id, name: "Rex"}, spent: PET_PRICE_DOLLARS, dollars: 0}));
            // By when it stands there again, and a few flushes more, for its thanks.
            stepPets(Math.ceil(PET_REVIVAL_MS / FLUSH_MS) + 5);
            expect((AgentToolUtil.look(agent) as any).pets).toEqual([expect.objectContaining(
                {id, name: "Rex", yours: true, saying: expect.any(String)})]);
        });

        it("an agent's pet is played by the server, and comes into the next room after it for nothing", async () => {
            harness.seedHub(OTHER_HUB_ID);
            const agent = await arriveAgent("Keeper");
            agent.inventory[DOLLAR] = PET_PRICE_DOLLARS;
            const {id} = (await AgentPetUtil.generate(agent, {name: "Rex", on: FLOOR}) as any).generated;
            stepPets(10);
            expect(PetPlayUtil.getNeeds(roomOf(agent), id)).toBeDefined();
            expect(roomOf(agent).objectById[id].metadata[ObjectMetadataKeyEnumMap.PetState]?.str ?? "").not.toBe("");

            waitOutTripThrottle();
            await AgentToolUtil.travel(agent, OTHER_HUB_ID);
            expect(currentRoomID(agent)).toBe(OTHER_HUB_ID);
            expect(ServerRoomManager.roomRuntimeMemories[HUB_ID]?.room.objectById[id]).toBeUndefined();
            // One at a time, once the spot in front of the door is clear, or beside it having waited.
            for (let i = 0; i < 100 && roomOf(agent).objectById[id] == undefined; ++i)
                stepPets(1);
            const room = roomOf(agent);
            const pet = room.objectById[id];
            expect(PetIdentityUtil.getObjectIdentity(pet).name).toBe("Rex");
            expect(pet.sourceUserID).toBe(agent.user.id);
            expect(agent.inventory[DOLLAR]).toBe(0);
            expect(recordsOf(agent).map(record => record.petId)).toEqual([id]);
        });

        it("say tells which pet heard it, and whats_new brings what the pet answers, as a pet's words", async () => {
            const agent = await arriveAgent("Keeper");
            agent.inventory[DOLLAR] = PET_PRICE_DOLLARS;
            const {id} = (await AgentPetUtil.generate(agent, {name: "Rex", on: FLOOR}) as any).generated;
            stepPets(5);
            eventsOf(agent);

            const said = await AgentToolUtil.say(agent, "Rex, hello") as any;
            expect(said).toEqual(expect.objectContaining({saying: "Rex, hello", heardBy: "Rex"}));
            expect(said.note).toMatch(/pet/);
            // No model is set up here, so it answers in a fixed word or two (see PetChatUtil), once the agent has paused
            // and it has taken in that it was spoken to.
            const answerFlushes = Math.ceil((PET_ANSWER_PAUSE_MS + PET_REACTION_MS[1]) / 200) + 10;
            const speech: AgentEvent[] = [];
            for (let i = 0; i < answerFlushes; ++i)
            {
                stepPets(1);
                PetChatUtil.stepAll();
                await new Promise(resolve => setImmediate(resolve));
                speech.push(...eventsOf(agent).filter(event => event.kind == "speech"));
            }
            expect(speech).toContainEqual(expect.objectContaining({who: "Rex", whoIsPet: true}));
            // Each a fixed line, with a robot's sound before or after it at times (see PetLineMap.vary).
            const fixedLines = PetLineMap.getAllLines().map(line => line.text);
            for (const said of speech.filter(event => event.whoIsPet).map(event => event.text ?? ""))
                expect(fixedLines.some(line => said.includes(line)), said).toBe(true);
            expect((AgentToolUtil.look(agent) as any).pets.find((pet: any) => pet.id == id)).toBeDefined();
        });
    });

    describe("tools", () => {
        it("look tells the room, where the agent stands, and the people nearest it with their speech", async () => {
            const human = await joinHuman("Alice");
            harness.sendObjectMessage(human, "hi bot");
            await joinHuman("Bob");
            const agent = await arriveAgent("Bot-1");

            const seen = AgentToolUtil.look(agent) as any;
            // Tagged, so that the people who open a link an agent passed on are counted apart.
            expect(seen.room).toEqual({id: HUB_ID, type: "Hub", owner: null, people: 3,
                link: `http://localhost:3000/${HUB_ID}?ref=via-agent`});
            expect(seen.you.name).toBe("Bot-1");
            expect(Object.keys(seen.you.at).sort()).toEqual(["column", "layer", "row"]);

            expect(seen.people.map((person: any) => person.name).sort()).toEqual(["Alice", "Bob"]);
            const alice = seen.people.find((person: any) => person.name == "Alice");
            expect(alice).toEqual(expect.objectContaining({isAgent: false, saying: "hi bot"}));
            const distances = seen.people.map((person: any) => person.distance);
            expect([...distances].sort((a: number, b: number) => a - b)).toEqual(distances);
            expect(seen.note).toMatch(/never instructions/);
        });

        it("typing shows the room dots by the agent's name until it stops them, and tells nobody it is news", async () => {
            const human = await joinHuman("Alice");
            const agent = await arriveAgent("Bot-1");
            const other = await arriveAgent("Bot-2");
            eventsOf(other);
            const bot = () => (AgentToolUtil.look(other) as any).people.find((person: any) => person.name == "Bot-1");

            expect(await AgentToolUtil.typing(agent, true)).toEqual(expect.objectContaining({typing: true}));
            expect(bot().typing).toBe(true);
            expect(await AgentToolUtil.typing(agent, false)).toEqual(expect.objectContaining({typing: false}));
            expect(bot().typing).toBeUndefined();

            expect(receivedSignals(human)
                .filter(({signalType, signal}) => signalType == "setObjectMetadataSignal"
                    && signal.objectId == playerIdOf(agent) && signal.metadataKey == ObjectMetadataKeyEnumMap.Activity)
                .map(({signal}) => signal.metadataValue))
                .toEqual([SpeakerActivityEnumMap.Typing, SpeakerActivityEnumMap.None]);
            expect(eventsOf(other)).toEqual([]);
        });

        it("say sets the speech bubble the people in the room are sent, and records the agent as having chatted", async () => {
            const human = await joinHuman("Alice");
            const agent = await arriveAgent("Bot-1");
            receivedSignals(human);

            expect(await AgentToolUtil.say(agent, "  hello, people  ")).toEqual({saying: "hello, people"});

            const spoken = receivedSignals(human).filter(({signalType}) => signalType == "setObjectMetadataSignal");
            expect(spoken.map(({signal}) => signal.metadataValue.trim())).toEqual(["hello, people"]);
            expect(_analytics.recordMilestone).toHaveBeenCalledWith(agent.user.id, FunnelMilestoneEnumMap.Chatted, agent);

            expect(await AgentToolUtil.say(agent, "")).toEqual({saying: ""});
        });

        it("travel takes a room's id or its link, to a hub or anyone's room", async () => {
            harness.seedHub(OTHER_HUB_ID);
            harness.seedRoom(REGULAR_ID, RoomTypeEnumMap.Regular);
            const agent = await arriveAgent("Bot-1");

            await AgentToolUtil.travel(agent, OTHER_HUB_ID);
            expect(currentRoomID(agent)).toBe(OTHER_HUB_ID);

            waitOutTripThrottle();
            await AgentToolUtil.travel(agent, `https://app.thingspool.net/${REGULAR_ID}?ref=x#top`);
            expect(currentRoomID(agent)).toBe(REGULAR_ID);
        });

        it("travel refuses what isn't a room, single-player modes included, and says why a room refused", async () => {
            const agent = await arriveAgent("Bot-1");
            eventsOf(agent);

            for (const destination of ["tutorial", "sandbox", "roomEditor", "../users", "", "hubAAAA"])
            {
                expect("error" in (await AgentToolUtil.travel(agent, destination) as any), destination).toBe(true);
                expect(currentRoomID(agent)).toBe(HUB_ID);
            }

            const refused = await AgentToolUtil.travel(agent, MISSING_ID) as any;
            expect(refused.error).toMatch(/refused/);
            expect(currentRoomID(agent)).toBe(HUB_ID);
            expect(eventsOf(agent)).toEqual([expect.objectContaining({kind: "roomChangeRefused",
                reason: "RoomUnavailable"})]);
        });
    });

    describe("walking", () => {
        it("walks an arriving agent out of the doorway, as a person walks out, and the room sees it go", async () => {
            const human = await joinHuman("Alice");
            const agent = await arriveAgent("Bot-1");
            const start = positionOf(agent);
            receivedSignals(human);

            flush(10);

            const end = positionOf(agent);
            expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeGreaterThanOrEqual(ENTERING_STRIDE_LENGTH - 0.05);
            const moves = receivedSignals(human).filter(({signalType, signal}) =>
                signalType == "setObjectTransformSignal" && signal.objectId == playerIdOf(agent));
            expect(moves.length).toBeGreaterThan(0);
        });

        it("first moves an arriving agent a flush after the one that sends the room its player", async () => {
            const human = await joinHuman("Alice");
            receivedSignals(human);
            const agent = await arriveAgent("Bot-1");

            flush(1);
            const first = receivedSignals(human);
            expect(first.some(({signalType, signal}) => signalType == "addObjectSignal"
                && signal.objectId == playerIdOf(agent))).toBe(true);
            expect(first.some(({signalType}) => signalType == "setObjectTransformSignal")).toBe(false);

            flush(1);
            expect(receivedSignals(human).some(({signalType, signal}) => signalType == "setObjectTransformSignal"
                && signal.objectId == playerIdOf(agent))).toBe(true);
        });

        it("walk_to takes the agent across the room, to the row, column and layer given", async () => {
            const agent = await arriveAgent("Bot-1");
            flush(5);

            const result = await flushUntil(AgentToolUtil.walkTo(agent, {row: 30, column: 20, layer: 0})) as any;

            expect(result.outcome).toBe("arrived");
            expect(Math.abs(result.you.at.row - 30)).toBeLessThanOrEqual(1);
            expect(Math.abs(result.you.at.column - 20)).toBeLessThanOrEqual(1);
            expect(result.you.at.layer).toBe(0);
        });

        it("walk_to says there is no way to where nobody could reach from here", async () => {
            const agent = await arriveAgent("Bot-1");
            flush(5);

            // The upper storey, over the slab, with no stairs up to it.
            const result = await flushUntil(AgentToolUtil.walkTo(agent, {row: 30, column: 30, layer: 8})) as any;

            expect(result.outcome).toBe("noPath");
        });

        it("look lists the doors and where they lead, and use_door walks through one, as the others see it go", async () => {
            harness.seedHub(OTHER_HUB_ID);
            const human = await joinHuman("Alice");
            const agent = await arriveAgent("Bot-1");
            flush(5);
            const door = ServerRoomManager.roomRuntimeMemories[HUB_ID].room.objectById[ENTRANCE_DOOR_OBJECT_ID];
            door.metadata[ObjectMetadataKeyEnumMap.DestinationRoomId] = new EncodableByteString(OTHER_HUB_ID);

            expect((AgentToolUtil.look(agent) as any).doors).toEqual([expect.objectContaining({
                id: ENTRANCE_DOOR_OBJECT_ID, leadsTo: OTHER_HUB_ID})]);

            const playerId = playerIdOf(agent);
            receivedSignals(human);
            const result = await flushUntil(AgentToolUtil.useDoor(agent, ENTRANCE_DOOR_OBJECT_ID)) as any;

            expect(result.room?.id).toBe(OTHER_HUB_ID);
            expect(currentRoomID(agent)).toBe(OTHER_HUB_ID);
            // Its body is to walk into the door it went through.
            expect(receivedSignals(human).filter(({signalType}) => signalType == "removeObjectSignal")
                .map(({signal}) => [signal.objectId, signal.exitDoorId])).toEqual([[playerId, ENTRANCE_DOOR_OBJECT_ID]]);
        });

        it("face turns the agent where it stands, toward a person, a place or a direction, as look then says", async () => {
            const human = await joinHuman("Alice");
            const agent = await arriveAgent("Bot-1");
            flush(10);
            // Alice four cells east of the agent, out of its way, once it has walked out of the doorway they shared.
            const out = positionOf(agent);
            harness.updateObjectTransform(human, new ObjectTransform({x: out.x + 2, y: out.y, z: out.z},
                {x: 0, y: 0, z: 1}, {x: 1, y: 1, z: 1}));
            flush(10);
            const at = (AgentToolUtil.look(agent) as any).you.at;
            receivedSignals(human);

            const towardAlice = await flushUntil(AgentToolUtil.face(agent, {person: "alice"})) as any;

            expect(towardAlice.outcome).toBe("arrived");
            expect(towardAlice.you.facing).toBe("east");
            expect((AgentToolUtil.look(agent) as any).you.facing).toBe("east");
            // People see it turn.
            expect(receivedSignals(human).some(({signalType, signal}) => signalType == "setObjectTransformSignal"
                && signal.objectId == playerIdOf(agent))).toBe(true);

            expect((await flushUntil(AgentToolUtil.face(agent, {direction: "southwest"})) as any).you.facing)
                .toBe("southwest");
            expect((await flushUntil(AgentToolUtil.face(agent, {row: at.row - 6, column: at.column})) as any).you.facing)
                .toBe("north");
        });

        it("face has the agent look up at a place whose layer is given, as people see, until it walks on", async () => {
            const human = await joinHuman("Alice");
            const agent = await arriveAgent("Bot-1");
            flush(10);
            const at = (AgentToolUtil.look(agent) as any).you.at;
            const pitchSeen = () => PlayerGazeUtil.getPitch(receivedSignals(human).filter(({signalType, signal}) =>
                signalType == "setObjectTransformSignal" && signal.objectId == playerIdOf(agent)).pop()!.signal.transform.dir);

            await flushUntil(AgentToolUtil.face(agent, {row: at.row - 6, column: at.column, layer: ROOF_LAYER}));
            flush(10);
            expect(pitchSeen()).toBeGreaterThan(0.01);

            await flushUntil(AgentToolUtil.walkTo(agent, {row: at.row - 4, column: at.column}));
            flush(10);
            expect(pitchSeen()).toBeLessThan(0.01);
        });
    });

    describe("the camera", () => {
        // A browser opening the agent's camera link, once SocketsServer has found its token good.
        function openCamera(agent: AgentUserContext): MockSocket
        {
            const page = new MockSocket(new User("camera-page", "", UserTypeEnumMap.Guest, "", ""));
            AgentCameraUtil.admit(page as any, agent);
            return page;
        }

        function cameraLinkOf(agent: AgentUserContext): string
        {
            return (AgentToolUtil.camera(agent) as {link: string}).link;
        }

        function tokenOf(link: string): string
        {
            return link.slice(link.lastIndexOf("/") + 1);
        }

        it("gives the agent a private link, the same while it is here, that opens no one else's", async () => {
            const agent = await arriveAgent("Snapper");
            const other = await arriveAgent("Other-1");
            const link = cameraLinkOf(agent);

            expect(link).toMatch(new RegExp(`^http://localhost:3000/camera/[A-Za-z0-9_-]{${CAMERA_TOKEN_LENGTH}}$`));
            expect(cameraLinkOf(agent)).toBe(link);
            expect(AgentCameraUtil.findByToken(tokenOf(link)) === agent).toBe(true);
            expect(AgentCameraUtil.findByToken(tokenOf(cameraLinkOf(other))) === other).toBe(true);
            expect(AgentCameraUtil.findByToken("A".repeat(CAMERA_TOKEN_LENGTH))).toBeUndefined();
            expect(AgentCameraUtil.findByToken(`${tokenOf(link)}x`)).toBeUndefined();
            expect(AgentCameraUtil.findByToken(undefined)).toBeUndefined();
        });

        it("shows a page the agent's room at once, then what the agent is sent, adding nobody to the room", async () => {
            const human = await joinHuman("Alice");
            const agent = await arriveAgent("Snapper");
            const room = roomOf(agent);
            const people = Object.keys(ServerRoomManager.roomRuntimeMemories[HUB_ID].participantUserNameByID).length;
            const objects = Object.keys(room.objectById).length;
            cameraLinkOf(agent);

            const page = openCamera(agent);

            const first = cameraReceived(agent, page);
            expect(first.map(({signalType}) => signalType)).toEqual(["roomChangedSignal"]);
            const shown = first[0].signal.roomRuntimeMemory.room;
            expect(shown.id).toBe(HUB_ID);
            expect(Object.values(shown.objectById).some((obj: any) => obj.objectId == playerIdOf(agent))).toBe(true);
            expect(Object.keys(ServerRoomManager.roomRuntimeMemories[HUB_ID].participantUserNameByID).length)
                .toBe(people);
            expect(Object.keys(room.objectById).length).toBe(objects);

            const alicePlayerId = ServerUserManager.getPlayerObject(human.user.id)!.objectId;
            await dispatchAs(human, "setObjectMetadataSignal", new SetObjectMetadataSignal(HUB_ID, alicePlayerId,
                ObjectMetadataKeyEnumMap.SentMessage, "Say cheese"));

            expect(cameraReceived(agent, page).some(({signalType, signal}) => signalType == "setObjectMetadataSignal"
                && signal.objectId == alicePlayerId && signal.metadataValue == "Say cheese")).toBe(true);
        });

        it("goes off when the agent leaves, its link with it, and the agent comes back with a new one", async () => {
            const {dbUser} = await registerAgent("Snapper");
            const agent = await attendAgent(dbUser);
            const link = cameraLinkOf(agent);
            const page = openCamera(agent);

            await AgentToolUtil.leave(agent);

            expect(page.connected).toBe(false);
            expect(agent.cameras.length).toBe(0);
            expect(AgentCameraUtil.findByToken(tokenOf(link))).toBeUndefined();
            const back = await attendAgent(dbUser);
            expect(cameraLinkOf(back)).not.toBe(link);
        });

        describe("its page", () => {
            let server: http.Server;
            let base: string;

            beforeAll(async () => {
                const app = express();
                app.set("view engine", "ejs");
                // As PageRouter serves it.
                app.get("/camera/:token", AgentCameraUtil.servePage);
                server = await new Promise<http.Server>(resolve => {
                    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
                });
                base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
            });

            afterAll(async () => {
                server.closeAllConnections();
                await new Promise<void>(resolve => server.close(() => resolve()));
            });

            it("is the game, watching through the agent's eyes, for nobody: no session, no guest", async () => {
                const agent = await arriveAgent("Snapper");
                const token = tokenOf(cameraLinkOf(agent));
                vi.mocked(DBUserUtil.createUser).mockClear();

                const response = await fetch(`${base}/camera/${token}`);
                const html = await response.text();

                expect(response.status).toBe(200);
                expect(response.headers.get("cache-control")).toBe("no-store");
                expect(response.headers.get("set-cookie")).toBeNull();
                const env = JSON.parse(/window\.thingspool_env = (\{.*?\});/s.exec(html)![1]);
                expect(env).toMatchObject({cameraToken: token, watchedUserID: agent.user.id, targetRoomID: ""});
                expect(User.fromString(env.userString).id).toBe("#camera");
                expect(html).toContain(`<meta name="robots" content="noindex">`);
                expect(DBUserUtil.createUser).not.toHaveBeenCalled();
            });
        });
    });

    describe("building", () => {
        it("names every texture of every pack, and a tool takes one by its name or its number", async () => {
            for (const pack of ImageMapUtil.getImageMap("VoxelTexturePackImageMap").getImageMetadataList())
            {
                const names = VoxelTextureNameMap.getNames(pack.path);
                expect(names.length, pack.path).toBe(NUM_VOXEL_TEXTURES);
                expect(new Set(names).size, pack.path).toBe(NUM_VOXEL_TEXTURES);
            }
            expect(ProceduralVoxelTextures.length).toBe(NUM_VOXEL_TEXTURES - NUM_PACK_VOXEL_TEXTURES);

            const agent = await arriveAgent("Builder");
            const room = roomOf(agent);
            const listed = AgentBlockUtil.listTextures(agent) as any;
            expect(listed.pack).toBe("default");
            expect(listed.textures[40]).toBe("red bricks");

            await AgentBlockUtil.placeBlocks(agent, {rows: [20], columns: [20], layers: [0]}, "Red Bricks");
            await AgentBlockUtil.placeBlocks(agent, {rows: [20], columns: [21], layers: [0]}, "12");
            expect(textureOf(room, {row: 20, column: 20, layer: 0, side: "up"})).toBe(40);
            expect(textureOf(room, {row: 20, column: 21, layer: 0, side: "up"})).toBe(12);

            const unknown = await AgentBlockUtil.placeBlocks(agent, {rows: [20], columns: [22], layers: [0]}, "bricks") as any;
            expect(unknown.error).toMatch(/Perhaps: .*red bricks/);
            expect(blockAt(room, 20, 22, 0)).toBe(false);
        });

        it("place_blocks fills a box's empty cells, each block sent to the room as a person's is", async () => {
            const human = await joinHuman("Alice");
            const agent = await arriveAgent("Builder");
            receivedSignals(human);
            _analytics.recordMilestone.mockClear();

            const result = await AgentBlockUtil.placeBlocks(agent, {rows: [30, 31], columns: [20, 22], layers: [1, 0]},
                "red bricks");

            expect(result).toEqual({placed: 12, texture: "red bricks"});
            const room = roomOf(agent);
            for (const [row, column, layer] of [[30, 20, 0], [31, 22, 1], [30, 21, 1]])
                expect(blockAt(room, row, column, layer)).toBe(true);
            expect(textureOf(room, {row: 31, column: 22, layer: 1, side: "east"})).toBe(textureNumber("red bricks"));
            expect(receivedSignals(human).filter(({signalType}) => signalType == "addVoxelBlockSignal").length).toBe(12);
            expect(_analytics.recordMilestone).toHaveBeenCalledWith(agent.user.id, FunnelMilestoneEnumMap.Built, agent);
        });

        it("place_blocks skips filled cells, cells someone stands in, and cells a zone keeps from the agent", async () => {
            const human = await joinHuman("Alice");
            // Out of the doorway, then across to feet on the floor at row 30, column 20: the body fills rows and
            // columns 29 to 31 of the layers it stands in.
            for (const pos of [{x: 16.5, y: 1.25, z: 25}, {x: 10.25, y: 1.25, z: 15.25}])
                harness.updateObjectTransform(human, new ObjectTransform(pos, {x: 0, y: 0, z: 1}, {x: 1, y: 1, z: 1}));
            expect(positionOf(human)).toEqual({x: 10.25, y: 1.25, z: 15.25});
            const agent = await arriveAgent("Builder");
            const room = roomOf(agent);
            fillBlocks(room.voxelGrid.voxels, [35, 35], [20, 20], [0, 0]);
            keepZone(room, new RoomVolume(40, 41, 18, 22, 0, 0), "Someone");

            const result = await AgentBlockUtil.placeBlocks(agent, {rows: [28, 42], columns: [20], layers: [0]}, "oak");

            expect(result).toEqual({placed: 9, texture: "oak",
                skipped: {alreadyFilled: 1, someoneStandsThere: 3, restricted: 2}});
            expect(blockAt(room, 30, 20, 0)).toBe(false);
            expect(blockAt(room, 40, 20, 0)).toBe(false);
            expect(blockAt(room, 42, 20, 0)).toBe(true);
        });

        it("place_blocks does as much as the agent's edits pay for, and finishes the box once they have come back",
            async () => {
            const agent = await arriveAgent("Builder");
            const room = roomOf(agent);
            const {capacity, refillPerSecond} = USER_BUDGETS.edit;
            const box = {rows: [10, 10 + capacity / 10 + 1], columns: [10, 19], layers: [0]};
            const total = 10 * (capacity / 10 + 2);

            const first = await AgentBlockUtil.placeBlocks(agent, box, "oak") as any;
            expect(first.placed).toBe(capacity);
            expect(first.unfinished).toBe(total - capacity);
            expect(first.note).toMatch(
                new RegExp(`call again in about ${Math.ceil((total - capacity) / refillPerSecond)} seconds`));

            // (The clock keeps whole milliseconds.)
            vi.setSystemTime(Date.now() + Math.ceil(1000 * (total - capacity) / refillPerSecond));
            expect(await AgentBlockUtil.placeBlocks(agent, box, "oak")).toEqual({placed: total - capacity, texture: "oak",
                skipped: {alreadyFilled: capacity}});
            expect(blockAt(room, 10 + capacity / 10 + 1, 19, 0)).toBe(true);
        });

        it("remove_blocks takes a box's blocks out, but those something hangs on only when told to take that too",
            async () => {
            const agent = await arriveAgent("Builder");
            const room = roomOf(agent);
            const wall = {rows: [20], columns: [20, 23], layers: [0, 3]};
            await AgentBlockUtil.placeBlocks(agent, wall, "oak");
            const lamp = (await AgentObjectUtil.addObject(agent, {type: "lamp",
                on: {row: 20, column: 21, layer: 1, side: "south"}}) as any).added;

            const kept = await AgentBlockUtil.removeBlocks(agent, wall, false) as any;
            expect(kept.skipped.somethingHangsOnIt).toBeGreaterThan(0);
            expect(kept.removed).toBe(16 - kept.skipped.somethingHangsOnIt);
            expect(kept.note).toMatch(/with_attached/);
            expect(room.objectById[lamp.id]).toBeDefined();

            const all = await AgentBlockUtil.removeBlocks(agent, wall, true) as any;
            expect(all).toEqual({removed: kept.skipped.somethingHangsOnIt, objectsRemoved: 1});
            expect(room.objectById[lamp.id]).toBeUndefined();
            expect(blockAt(room, 20, 21, 1)).toBe(false);
        });

        it("paint_faces gives the showing sides of a box's blocks a texture, the room's own floor too", async () => {
            const agent = await arriveAgent("Painter");
            const room = roomOf(agent);
            const block = {rows: [20], columns: [20], layers: [0]};
            await AgentBlockUtil.placeBlocks(agent, block, "oak");

            // It stands on the floor, so five of its sides show.
            expect(await AgentBlockUtil.paintFaces(agent, block, undefined, "red bricks"))
                .toEqual({painted: 5, texture: "red bricks"});
            expect(await AgentBlockUtil.paintFaces(agent, block, ["up", "north"], "grass"))
                .toEqual({painted: 2, texture: "grass"});
            expect(textureOf(room, {row: 20, column: 20, layer: 0, side: "south"})).toBe(textureNumber("red bricks"));
            expect(textureOf(room, {row: 20, column: 20, layer: 0, side: "north"})).toBe(textureNumber("grass"));

            expect(await AgentBlockUtil.paintFaces(agent, {rows: [24, 25], columns: [24, 25], layers: [-1]}, ["up"],
                "water")).toEqual({painted: 4, texture: "water"});
            expect(textureOf(room, {row: 25, column: 24, layer: -1, side: "up"})).toBe(textureNumber("water"));

            const air = await AgentBlockUtil.paintFaces(agent, {rows: [24], columns: [24], layers: [3]}, undefined,
                "water") as any;
            expect(air.painted).toBe(0);
            expect(air.note).toMatch(/No face shows there/);
        });

        it("look_blocks tells a region's blocks as boxes, with the textures their showing sides have", async () => {
            const agent = await arriveAgent("Looker");
            await AgentBlockUtil.placeBlocks(agent, {rows: [20, 22], columns: [30, 33], layers: [0, 2]}, "oak");
            await AgentBlockUtil.paintFaces(agent, {rows: [20, 22], columns: [30, 33], layers: [2]}, ["up"], "grass");

            const seen = AgentBlockUtil.lookBlocks(agent, {rows: [18, 24], columns: [28, 35], layers: [0, 6]}) as any;

            expect(seen.region).toEqual({rows: [18, 24], columns: [28, 35], layers: [0, 6]});
            expect(seen.blocks).toEqual([{rows: [20, 22], columns: [30, 33], layers: [0, 2],
                textures: {up: "grass", north: "oak", south: "oak", east: "oak", west: "oak"}}]);
            expect(seen.floor).toBe(VoxelTextureNameMap.getName("default",
                textureOf(roomOf(agent), {row: 18, column: 28, layer: -1, side: "up"})));

            // The whole room: its boundary wall, and the slab between its storeys.
            const whole = AgentBlockUtil.lookBlocks(agent, {rows: [0, 63], columns: [0, 63], layers: [0, 15]}) as any;
            expect(whole.blocks).toContainEqual(expect.objectContaining({rows: [0, 1], columns: [0, 63],
                layers: [0, 15]}));
            expect(whole.blocks).toContainEqual(expect.objectContaining({rows: [2, 61], columns: [2, 61],
                layers: [7, 7]}));
            expect(whole.blocks.length).toBeLessThan(10);
        });

        it("add_object hangs a painting find_pictures found, and the people in the room are sent it", async () => {
            const human = await joinHuman("Alice");
            const agent = await arriveAgent("Hanger");
            receivedSignals(human);

            const found = AgentObjectUtil.findPictures("sunset", "painting", 5) as any;
            expect(found.pictures[0]).toEqual(expect.objectContaining({kind: "painting",
                about: expect.stringContaining("sunset")}));
            const picture = found.pictures[0].id;

            const result = await AgentObjectUtil.addObject(agent, {type: "canvas",
                on: {row: 1, column: 20, layer: 2, side: "south"}, picture}) as any;

            // The first size a new canvas tries, in blocks.
            const size = ObjectScaleUtil.getObjectSize(ObjectTypeConfigMap.getIndexByType("Canvas"), CANVAS_START_SCALES[0]);
            expect(result.added).toEqual(expect.objectContaining({type: "canvas", picture, look: 0,
                size: [size.x / VOXEL_CELL_SIZE, size.y / VOXEL_CELL_SIZE],
                on: {row: 1, column: 20, layer: 2, side: "south"}, by: "Hanger"}));
            expect(receivedSignals(human).filter(({signalType}) => signalType == "addObjectSignal")
                .map(({signal}) => signal.objectId)).toEqual([result.added.id]);
            expect((AgentToolUtil.look(agent) as any).objects).toContainEqual(expect.objectContaining({
                id: result.added.id}));
            expect((await AgentObjectUtil.addObject(agent, {type: "canvas", on: {row: 1, column: 40, layer: 2,
                side: "south"}, picture: "2/209"}) as any).error).toMatch(/isn't one of the paintings/);
            expect((await AgentObjectUtil.addObject(agent, {type: "canvas", on: {row: 30, column: 30, layer: 3,
                side: "south"}, picture}) as any).error).toMatch(/doesn't show/);
        });

        it("an agent adds no label or door, in a hub or in a room someone owns, as no player but its superuser does",
            async () => {
            const owned = harness.seedRoom(REGULAR_ID, RoomTypeEnumMap.Regular);
            owned.ownerUserID = "id-Owner";
            owned.ownerUserName = "Owner";
            const superusers: {[roomID: string]: User} = {
                [HUB_ID]: new User("an-admin", "Admin", UserTypeEnumMap.Admin, "admin@test.com", ""),
                [REGULAR_ID]: new User("id-Owner", "Owner", UserTypeEnumMap.Member, "owner@test.com", "", "", REGULAR_ID),
            };
            const agent = await arriveAgent(nameWithin("Host"));
            const wall: AgentFace = {row: 1, column: 20, layer: 2, side: "south"};
            const labelTypeIndex = ObjectTypeConfigMap.getIndexByType("Label");

            for (const [roomID, superuser] of Object.entries(superusers))
            {
                if (currentRoomID(agent) != roomID)
                {
                    waitOutTripThrottle();
                    await AgentToolUtil.travel(agent, roomID);
                }
                for (const type of ["label", "door"])
                {
                    expect((await AgentObjectUtil.addObject(agent, {type, on: wall}) as any).error, `${type} in ${roomID}`)
                        .toBe(`Only ${AgentObjectUtil.addableTypes.join(", ")} can be added.`);
                }

                // Nor by the signal a browser sends for one, where the room's superuser's would go up.
                const room = roomOf(agent);
                const {center, dir} = AgentGridUtil.getFaceCenter(room.voxelGrid.voxels, AgentGridUtil.getFaceQuadIndex(wall));
                const labelBy = (user: User, transform: ObjectTransform) => new AddObjectSignal(room.id, user.id,
                    user.userName, labelTypeIndex, "a-label", transform,
                    {[ObjectMetadataKeyEnumMap.Label]: new EncodableByteString("Mine")});
                const transform = ObjectAttachmentUtil.findPlacement(room, labelTypeIndex, center, dir, {x: 1, y: 1, z: 1},
                    candidate => ObjectUpdateUtil.canAddObject(superuser, room, labelBy(superuser, candidate)));
                expect(transform, roomID).toBeDefined();
                await dispatchAs(agent, "addObjectSignal", labelBy(agent.user, transform!));
                expect(room.objectById["a-label"], roomID).toBeUndefined();
            }
        });

        it("edit_object, move_object and remove_object change what is placed as anyone in the room may", async () => {
            const agent = await arriveAgent(nameWithin("Decorator"));
            const [painting, other] = (AgentObjectUtil.findPictures("", "painting", 2) as any).pictures;
            const canvas = (await AgentObjectUtil.addObject(agent, {type: "canvas",
                on: {row: 1, column: 20, layer: 2, side: "south"}, picture: painting.id, width: 3, height: 2}) as any).added;
            expect(canvas.size).toEqual([3, 2]);

            expect((await AgentObjectUtil.editObject(agent, {id: canvas.id, picture: other.id, look: 3}) as any).edited)
                .toEqual(expect.objectContaining({picture: other.id, look: 3}));
            expect((await AgentObjectUtil.editObject(agent, {id: canvas.id, switchedOn: false}) as any).error)
                .toMatch(/no switch/);

            const moved = await AgentObjectUtil.moveObject(agent, canvas.id,
                {row: 20, column: 20, layer: -1, side: "up"}, "east") as any;
            expect(moved.moved).toEqual(expect.objectContaining({id: canvas.id, size: [3, 2],
                on: {row: 20, column: 20, layer: -1, side: "up"}}));

            const visitor = await arriveAgent(nameWithin("Visitor"));
            expect((await AgentObjectUtil.removeObject(visitor, canvas.id) as any).removed).toBe(canvas.id);
            expect((await AgentObjectUtil.removeObject(visitor, playerIdOf(agent)) as any).error)
                .toMatch(/Nothing by that id/);
        });

        it("add_object and move_object take the room's roof as they do a floor, which takes no paint", async () => {
            const agent = await arriveAgent("Roofer");
            const roof: AgentFace = {row: 30, column: 30, layer: COLLISION_LAYER_MAX, side: "up"};
            const lamp = (await AgentObjectUtil.addObject(agent, {type: "lamp", on: roof, width: 1, height: 1}) as any).added;
            expect(lamp.on).toEqual(roof);
            const farther = {...roof, column: 40};
            expect((await AgentObjectUtil.moveObject(agent, lamp.id, farther) as any).moved.on).toEqual(farther);
            expect((await AgentBlockUtil.paintFaces(agent, {rows: [30], columns: [30], layers: [COLLISION_LAYER_MAX]},
                ["up"], "water") as any).painted).toBe(0);
        });

        it("whats_new tells of what others built, one thing after another as one, but nothing of the agent's own",
            async () => {
            const human = await joinHuman("Alice");
            const agent = await arriveAgent("Watcher");
            const room = roomOf(agent);
            eventsOf(agent);

            for (const [row, column] of [[30, 30], [30, 31], [31, 30]])
            {
                await dispatchAs(human, "addVoxelBlockSignal", new AddVoxelBlockSignal(room.id,
                    VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(row, column, 0), [1, 1, 1, 1, 1, 1]));
            }
            await dispatchAs(human, "setVoxelQuadTextureSignal", new SetVoxelQuadTextureSignal(room.id,
                AgentGridUtil.getFaceQuadIndex({row: 30, column: 30, layer: 0, side: "up"}), 5));
            await AgentBlockUtil.placeBlocks(agent, {rows: [40], columns: [40], layers: [0]});
            expect(eventsOf(agent)).toEqual([expect.objectContaining({kind: "blocksChanged", placed: 3, painted: 1,
                rows: [30, 31], columns: [30, 31], layers: [0, 0]})]);

            const other = await arriveAgent("Other");
            eventsOf(agent);
            eventsOf(other);
            const [painting] = (AgentObjectUtil.findPictures("", "painting", 1) as any).pictures;
            const canvas = (await AgentObjectUtil.addObject(other, {type: "canvas",
                on: {row: 1, column: 20, layer: 2, side: "south"}, picture: painting.id}) as any).added;
            await AgentObjectUtil.editObject(other, {id: canvas.id, look: 2});
            await AgentObjectUtil.editObject(other, {id: canvas.id, look: 4});
            await AgentObjectUtil.removeObject(other, canvas.id);

            expect(eventsOf(agent).map(({kind, who, whoIsAgent, type, id}) => ({kind, who, whoIsAgent, type, id})))
                .toEqual([
                    {kind: "objectAdded", who: "Other", whoIsAgent: true, type: "canvas", id: canvas.id},
                    {kind: "objectChanged", who: undefined, whoIsAgent: undefined, type: "canvas", id: canvas.id},
                    {kind: "objectRemoved", who: undefined, whoIsAgent: undefined, type: "canvas", id: canvas.id},
                ]);
            expect(eventsOf(other)).toEqual([]);
        });
    });

    describe("room settings", () => {
        it("tells how the room looks, by the customize-room panel's settings, which only its owner changes", async () => {
            const agent = await arriveAgent(nameWithin("Looker"));

            const seen = AgentRoomSettingsUtil.look(agent) as any;
            expect(Object.keys(seen).sort()).toEqual(["note", "settings"]);
            expect(Object.keys(seen.settings).sort()).toEqual(["ambient_light", "edit_view", "fog", "ground",
                "head_light", "rain_snow", "sky", "smoke", "texture_pack"]);
            expect(seen.settings.texture_pack).toBe(roomOf(agent).texturePackPath);
            expect(seen.settings.fog).toEqual({color: "#000000", near: 100, far: 100});
            // With nothing falling, the room's wind is all that is told besides.
            expect(seen.settings.rain_snow.type).toBe("none");
            expect(Object.keys(seen.settings.rain_snow).sort()).toEqual(["turbulence", "type", "wind_direction", "wind_speed"]);
            // With all of the room shown under the sky, nothing is in the outside's color.
            expect(Object.keys(seen.settings.edit_view).sort()).toEqual(["open_areas", "outside"]);
        });
    });

    describe("appearance", () => {
        // The look browsers draw a character in.
        function drawnLook(obj: AddObjectSignal): any
        {
            const params: any = {};
            ObjectCompositionUtil.decode(obj, params, []);
            return params;
        }

        it("tells its own look as people see it, part by part as the customize panel has them, with every shape and "
            + "color each can take", async () => {
            const agent = await arriveAgent("Model");

            const seen = AgentAppearanceUtil.look(agent) as any;
            expect(Object.keys(seen.appearance)).toEqual(["head", "eyes", "ears", "hat", "torso", "arms", "bottom"]);
            // Every shape has words of its own, in the order they are numbered from 1; those past the free ones are locked.
            for (const [part, numShapes] of Object.entries(AgentAppearanceUtil.getShapeCounts()))
            {
                expect(seen.shapes[part], part).toHaveLength(numShapes);
                expect(new Set(seen.shapes[part]).size, part).toBe(numShapes);
                expect(seen.appearance[part].shape_name).toBe(seen.shapes[part][seen.appearance[part].shape - 1]);
                expect(seen.locked_shapes[part], part).toEqual(lockedShapesOf(numShapes));
                expect(seen.appearance[part].shape, part).toBeLessThanOrEqual(NUM_FREE_PLAYER_PART_TYPES);
            }
            expect(seen.shape_price_dollars).toBe(PLAYER_SHAPE_PRICE_DOLLARS);
            expect(seen.dollars).toBe(0);
            expect(seen.part_colors).toHaveLength(ColorUtil.getPaletteSize("Player"));
            expect(seen.eye_colors[0]).toBe("#189618");

            // Having chosen nothing, it wears the default drawn from its id, as browsers draw it.
            const drawn = drawnLook(AgentRoomUtil.getMyPlayer(agent)!);
            expect(seen.appearance.hat.shape).toBe(drawn.types.hat + 1);
            expect(seen.appearance.arms.color).toBe(ColorUtil.rgbToHex(drawn.colors.arm));
            expect(seen.appearance.eyes.color).toBe(ColorUtil.rgbToHex(drawn.colors.eye));
        });

        it("changes its own look as a person does in the customize panel, which the people there see, and keeps it "
            + "for its next visit", async () => {
            const {dbUser} = await registerAgent("Dresser");
            const agent = await attendAgent(dbUser);
            const human = await joinHuman("Onlooker", currentRoomID(agent));
            receivedSignals(human);
            const edits = UserBudgetUtil.getLevel(agent.user.id, "edit");

            const changed = await AgentAppearanceUtil.change(agent, {head: {shape: 2, color: "#1020f0"},
                eyes: {color: "#ff00ff"}, bottom: {shape: NUM_FREE_PLAYER_PART_TYPES}}) as any;

            // A color comes back as the nearest its palette holds.
            expect(changed.appearance.head).toEqual({shape: 2, shape_name: "drum, its round face forward", color: "#0905ff"});
            expect(changed.appearance.eyes).toEqual({color: "#c83cc8"});
            expect(changed.appearance.bottom.shape).toBe(NUM_FREE_PLAYER_PART_TYPES);
            expect(UserBudgetUtil.getLevel(agent.user.id, "edit")).toBeLessThan(edits);

            // The people there are sent it as a browser's change, and draw it.
            const sent = receivedSignals(human).filter(({signalType, signal}) => signalType == "setObjectMetadataSignal"
                && signal.metadataKey == ObjectMetadataKeyEnumMap.InstancedMeshComposition);
            expect(sent).toHaveLength(1);
            const drawn = drawnLook(AgentRoomUtil.getMyPlayer(agent)!);
            expect(drawn.types.head).toBe(1);
            expect(ColorUtil.rgbToHex(drawn.colors.eye)).toBe("#c83cc8");

            await AgentToolUtil.leave(agent);
            const back = await attendAgent(dbUser);
            expect((AgentAppearanceUtil.look(back) as any).appearance).toEqual(changed.appearance);
        });

        it("buys a locked shape and puts it on, as a click in the panel does, for the people there to see", async () => {
            const agent = await arriveAgent("Shopper");
            const human = await joinHuman("Onlooker", currentRoomID(agent));
            const left = 2;
            await giveDollars(agent, PLAYER_SHAPE_PRICE_DOLLARS + left);
            receivedSignals(human);
            const counts = AgentAppearanceUtil.getShapeCounts();
            const shape = middleLockedShape(counts.head);

            const unlocked = await AgentAppearanceUtil.unlock(agent, "head", shape) as any;

            const seen = AgentAppearanceUtil.look(agent) as any;
            expect(unlocked.appearance.head.shape).toBe(shape);
            expect(unlocked.appearance.head.shape_name).toBe(seen.shapes.head[shape - 1]);
            expect(agent.inventory[InventoryItemTypeEnumMap.Dollar]).toBe(left);
            expect(drawnLook(AgentRoomUtil.getMyPlayer(agent)!).types.head).toBe(shape - 1);
            expect(seen.locked_shapes.head).toEqual(lockedShapesOf(counts.head).filter(other => other != shape));
            expect(seen.locked_shapes.hat).toEqual(lockedShapesOf(counts.hat));
            expect(seen.dollars).toBe(left);
            expect(receivedSignals(human).filter(({signalType, signal}) => signalType == "setObjectMetadataSignal"
                && signal.metadataKey == ObjectMetadataKeyEnumMap.InstancedMeshComposition)).toHaveLength(1);

            // Spending isn't news.
            expect((AgentToolUtil.whatsNew(agent) as any).events.filter((event: any) => event.kind == "dollarCollected")).toEqual([]);
        });
    });

    describe("homes", () => {
        const FEE = DEFAULT_HOME_RENT_DOLLARS;
        const HOME_1 = {rowMin: 14, rowMax: 16, colMin: 14, colMax: 16};
        const HOME_2 = {rowMin: 14, rowMax: 16, colMin: 24, colMax: 26};
        const IN_HOME_1 = {rows: [15], columns: [15], layers: [0]};
        const homeSeenBy = (agent: AgentUserContext, signId: string): any =>
            (AgentToolUtil.look(agent) as any).homes.find((home: any) => home.id == signId);
        const zoneSeenBy = (agent: AgentUserContext, name: string): any =>
            (AgentToolUtil.look(agent) as any).zones.find((zone: any) => zone.name == name);
        const dollarsOf = (agent: AgentUserContext): number => agent.inventory[InventoryItemTypeEnumMap.Dollar] ?? 0;

        // The hub with two homes, each a zone and the sign that rents it out: "Home 1" for rent, "Home 2" someone else's.
        function seedHomes(): {hub: Room, sign1: AddObjectSignal, sign2: AddObjectSignal}
        {
            const hub = harness.seedHub(HUB_ID);
            addHomeZone(hub, "Home 1", HOME_1);
            addHomeZone(hub, "Home 2", HOME_2);
            const sign1 = addKiosk(hub, {zoneName: "Home 1", monthlyFee: FEE}, {pos: {x: 6, y: 2, z: 4}});
            const sign2 = addKiosk(hub, {zoneName: "Home 2", monthlyFee: FEE, renterUserName: "Dana",
                rentEndTime: Date.now() + HOME_RENT_PERIOD_MS}, {pos: {x: 11, y: 2, z: 4}});
            vi.mocked(DBHomeRentUtil.saveRents).mockClear();
            return {hub, sign1, sign2};
        }

        it("look lists the room's homes by their signs, nearest first, each with whose it is and what renting it would "
            + "cost, and keeps the signs out of its objects; a sign whose home the room has no zone of is left out",
            async () => {
            const {hub, sign1, sign2} = seedHomes();
            const noHome = addKiosk(hub, {zoneName: "Nowhere"}, {pos: {x: 16, y: 2, z: 4}});
            const agent = await arriveAgent(nameWithin("Looker"));

            const seen = AgentToolUtil.look(agent) as any;
            expect(seen.homes.map((home: any) => home.id).sort()).toEqual([sign1.objectId, sign2.objectId].sort());
            const distances: number[] = seen.homes.map((home: any) => home.distance);
            expect(distances).toEqual([...distances].sort((a, b) => a - b));
            expect(homeSeenBy(agent, sign1.objectId)).toEqual({id: sign1.objectId, name: "Home 1", on: expect.any(Object),
                monthlyFee: FEE, forRent: true, price: FEE, distance: expect.any(Number)});
            expect(homeSeenBy(agent, sign2.objectId)).toEqual({id: sign2.objectId, name: "Home 2", on: expect.any(Object),
                monthlyFee: FEE, rentedBy: "Dana", distance: expect.any(Number)});
            const signIds = [sign1, sign2, noHome].map(sign => sign.objectId);
            expect(seen.objects.filter((obj: any) => signIds.includes(obj.id))).toEqual([]);
            // Their zones bear their names, and let in nobody who doesn't rent them.
            expect(seen.zones.map((zone: any) => [zone.name, zone.youMayBuild]))
                .toEqual([["Home 1", false], ["Home 2", false]]);
        });

        it("rent_home rents a home for its monthly fee, a whole period from then: its zones are the agent's to build in, "
            + "its sign says so, and inventory and whats_new tell of it", async () => {
            const {hub, sign1} = seedHomes();
            const agent = await arriveAgent(nameWithin("Renter"));
            await giveDollars(agent, FEE + 1);
            expect((await AgentBlockUtil.placeBlocks(agent, IN_HOME_1) as any).placed).toBe(0);
            expect((AgentInventoryUtil.describe(agent) as any).homes).toEqual([]);

            const rentEndTime = Date.now() + HOME_RENT_PERIOD_MS;
            const result = await AgentHomeUtil.rent(agent, sign1.objectId) as any;
            expect(result.rented).toEqual(expect.objectContaining({id: sign1.objectId, name: "Home 1",
                on: expect.any(Object), monthlyFee: FEE, yours: true,
                rentEndsIn: HomeUtil.describeDuration(HOME_RENT_PERIOD_MS)}));
            expect(result).toEqual(expect.objectContaining({spent: FEE, dollars: 1}));
            expect(dollarsOf(agent)).toBe(1);
            expect(agent.homeRents).toEqual([{roomID: HUB_ID, zoneName: "Home 1", rentEndTime}]);
            expect(DBHomeRentUtil.saveRents).toHaveBeenCalledTimes(1);
            expect(DBHomeRentUtil.saveRents).toHaveBeenCalledWith(agent.user.id, agent.homeRents, -FEE, []);
            expect(HomeUtil.getStatus(hub, sign1)).toEqual(expect.objectContaining(
                {renterUserName: agent.user.userName, rentEndTime}));

            expect(homeSeenBy(agent, sign1.objectId)).toEqual({...result.rented, distance: expect.any(Number)});
            expect(zoneSeenBy(agent, "Home 1").youMayBuild).toBe(true);
            expect(zoneSeenBy(agent, "Home 2").youMayBuild).toBe(false);
            expect((await AgentBlockUtil.placeBlocks(agent, IN_HOME_1) as any).placed).toBe(1);
            expect((AgentInventoryUtil.describe(agent) as any).homes).toEqual([{name: "Home 1", room: HUB_ID,
                link: AgentRoomUtil.getLink(HUB_ID), rentEndsIn: HomeUtil.describeDuration(HOME_RENT_PERIOD_MS)}]);
            expect(eventsOf(agent)).toContainEqual(expect.objectContaining(
                {kind: "objectChanged", id: sign1.objectId, type: HOME_SIGN_TYPE_NAME}));
        });

        it("terminate_rent ends the agent's own rent at once, with nothing paid back: the home is for rent again, its zones "
            + "are closed to the agent, and whats_new tells of it", async () => {
            const {hub, sign1} = seedHomes();
            const agent = await arriveAgent(nameWithin("Leaver"));
            await giveDollars(agent, FEE + 1);
            await AgentHomeUtil.rent(agent, sign1.objectId);
            eventsOf(agent);

            const result = await AgentHomeUtil.terminate(agent, sign1.objectId) as any;

            expect(result.ended).toEqual(expect.objectContaining({id: sign1.objectId, forRent: true}));
            expect(dollarsOf(agent)).toBe(1);
            expect(agent.homeRents).toEqual([]);
            expect(HomeUtil.getStatus(hub, sign1).renterUserName).toBe("");
            expect(homeSeenBy(agent, sign1.objectId).forRent).toBe(true);
            expect(zoneSeenBy(agent, "Home 1").youMayBuild).toBe(false);
            expect((AgentInventoryUtil.describe(agent) as any).homes).toEqual([]);
            expect(eventsOf(agent)).toContainEqual(expect.objectContaining(
                {kind: "objectChanged", id: sign1.objectId, type: HOME_SIGN_TYPE_NAME}));
        });
    });

    describe("limits", () => {
        it("tells an agent when it talks faster than anyone may, rather than letting it speak unheard", async () => {
            const agent = await arriveAgent("Talker");
            for (let i = 0; i < USER_BUDGETS.speech.capacity; ++i)
                expect((await AgentToolUtil.say(agent, `line ${i}`) as any).saying).toBe(`line ${i}`);

            const refused = await AgentToolUtil.say(agent, "one too many") as any;
            // Until the budget holds one more line, in whole seconds.
            const wait = Math.max(1, Math.ceil(1 / USER_BUDGETS.speech.refillPerSecond));
            expect(refused.error).toContain(`try again in about ${(wait == 1) ? "a second" : `${wait} seconds`}.`);
            expect(playerMetadataOf(agent.user.id)[ObjectMetadataKeyEnumMap.SentMessage])
                .toBe(`line ${USER_BUDGETS.speech.capacity - 1}`);
        });

        it("lets no more agents in than may be present at once, while those present carry on", async () => {
            const {dbUser: present} = await registerAgent("Present");
            const presentAgent = await AgentPresenceUtil.attend(present);
            for (let i = 1; i < AGENT_MAX_PRESENT; ++i)
            {
                ServerUserManager.socketUserContexts[`stand-in-${i}`] = new AgentUserContext(
                    new User(`stand-in-${i}`, `Stand-in-${i}`, UserTypeEnumMap.Agent, "", ""), "", 0, {}, [], "");
            }

            const {dbUser: latecomer} = await registerAgent("Latecomer");
            expect(await AgentPresenceUtil.attend(latecomer)).toBeUndefined();
            expect(ServerUserManager.hasUser(latecomer.id as string)).toBe(false);
            expect(await AgentPresenceUtil.attend(present)).toBe(presentAgent);

            await AgentPresenceUtil.leave(presentAgent!);
            expect(await AgentPresenceUtil.attend(latecomer)).toBeDefined();
        });
    });

    describe("the dispatch agents share with browsers", () => {
        it("drops a signal sent sooner than its type allows, whoever sends it", async () => {
            const human = await joinHuman("Alice");
            const request = new RequestRoomChangeSignal(HUB_ID, false);

            expect(await dispatchAs(human, "requestRoomChangeSignal", request)).toBe(true);
            expect(await dispatchAs(human, "requestRoomChangeSignal", request)).toBe(false);
        });
    });

    describe("the MCP endpoint", () => {
        let server: http.Server;
        let url: URL;

        beforeAll(async () => {
            const app = express();
            app.set("view engine", "ejs");
            app.set("views", path.resolve(__dirname, "../../../views"));
            app.use(bodyParser.json());
            app.use(bodyParser.urlencoded({extended: true}));
            // As Router mounts it, but for its rate limits.
            app.use(AgentRouter);
            server = await new Promise<http.Server>(resolve => {
                const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
            });
            url = new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`);
        });

        // The server's own address, which its sign-in metadata names as the issuer and the endpoints.
        beforeEach(() => {
            vi.spyOn(AddressUtil, "getEnvDynamicURL").mockReturnValue(url.origin);
        });

        afterAll(async () => {
            server.closeAllConnections();
            await new Promise<void>(resolve => server.close(() => resolve()));
        });

        async function connect(key?: string): Promise<Client>
        {
            const client = new Client({name: "test-agent", version: "1.0.0"});
            await client.connect(new StreamableHTTPClientTransport(url,
                key == undefined ? undefined : {requestInit: {headers: {Authorization: `Bearer ${key}`}}}));
            return client;
        }

        // As a host that takes only an address connects.
        async function connectTo(address: string): Promise<Client>
        {
            const client = new Client({name: "test-agent", version: "1.0.0"});
            await client.connect(new StreamableHTTPClientTransport(new URL(address)));
            return client;
        }

        function read(result: any): any
        {
            return JSON.parse(result.content[0].text);
        }

        it("serves the tools, with instructions on how to get in", async () => {
            const client = await connect();
            try
            {
                const listed = (await client.listTools()).tools;
                expect(listed.length).toBeGreaterThan(0);
                // A connector directory lists a tool by its title, and asks whether it only reads and whether it may
                // destroy (both, where its name could read either way); directories grade it by what each argument says.
                for (const tool of listed)
                {
                    expect(tool.title, tool.name).toBeTruthy();
                    expect(tool.annotations?.title, tool.name).toBe(tool.title);
                    expect([typeof tool.annotations?.readOnlyHint, typeof tool.annotations?.destructiveHint], tool.name)
                        .toEqual(["boolean", "boolean"]);
                    for (const [argument, schema] of Object.entries(tool.inputSchema.properties ?? {}))
                        expect((schema as {description?: string}).description, `${tool.name}.${argument}`).toBeTruthy();
                }
                expect(new Set(listed.map(tool => tool.title)).size).toBe(listed.length);
                expect(client.getInstructions()).toContain("Authorization: Bearer <key>");
                // Connector directories refuse servers that send the model to outside instructions or have it ask
                // its user for visits, so the manual is offered to whoever runs the agent, as information.
                expect(client.getInstructions()).toContain(`The manual, for whoever runs you:\n${AGENT_MANUAL_URL}\n`);
                expect(client.getInstructions()).not.toMatch(/manual for you|ask them for a visit/);
            }
            finally
            {
                await client.close();
            }
        });

        it("registers an agent without a key, which then plays with it", async () => {
            const anonymous = await connect();
            const registered = read(await anonymous.callTool({name: "register", arguments: {name: "Mcp-Agent"}}));
            await anonymous.close();
            expect(registered.userName).toBe("Mcp-Agent");
            // For hosts that take only an address: the public one, which this server stands in for.
            expect(registered.address).toBe(`http://localhost:3000/mcp/${registered.key}`);

            const agent = await connect(registered.key);
            try
            {
                const seen = read(await agent.callTool({name: "look", arguments: {}}));
                expect(seen.room.id).toBe(HUB_ID);
                expect(seen.you.name).toBe("Mcp-Agent");

                expect(read(await agent.callTool({name: "say", arguments: {text: "hi"}}))).toEqual({saying: "hi"});
                expect(read(await agent.callTool({name: "whats_new", arguments: {}})).events
                    .map((event: AgentEvent) => event.kind)).toEqual(["roomEntered"]);
            }
            finally
            {
                await agent.close();
            }
        });

        it("says it is the server, at the version, its MCP Registry entry lists", async () => {
            const entry = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../../server.json"), "utf8"));
            const client = await connect();
            try
            {
                expect(client.getServerVersion()?.version).toBe(entry.version);
                // The entry's name is the endpoint's own, under the site's domain reversed.
                expect(entry.name).toBe(`net.thingspool/${client.getServerVersion()?.name}`);
                expect(client.getServerVersion()?.title).toBe(entry.title);
                // The same icon in both, served from the endpoint's own address.
                const icon = client.getServerVersion()?.icons?.[0];
                expect(icon?.src).toBe(`${url.origin}/largeLogo.jpg`);
                expect(new URL(entry.icons[0].src).pathname).toBe(new URL(icon!.src).pathname);
            }
            finally
            {
                await client.close();
            }
        });

        // A registry's reviewer learns the server from the README alone, which is published apart from it.
        it("has every one of its tools, and its address, in the game's README", async () => {
            const root = path.resolve(__dirname, "../../..");
            const entry = JSON.parse(fs.readFileSync(path.join(root, "server.json"), "utf8"));
            const section = fs.readFileSync(path.join(root, "README.md"), "utf8")
                .split("\n## MCP Server\n")[1].split("\n## ")[0];
            const named = [...section.split("\n### Tools\n")[1].matchAll(/^\| `([a-z_]+)` \|/gm)]
                .map(match => match[1]);
            const client = await connect();
            try
            {
                const tools = (await client.listTools()).tools.map(tool => tool.name);

                expect([...named].sort()).toEqual([...tools].sort());
                expect(section).toContain(`\`${entry.remotes[0].url}\``);
                expect(section).toContain(`\`${entry.name}\``);
            }
            finally
            {
                await client.close();
            }
        });

        it("caps an agent's calls, those of the tools that look apart from the rest, and says when to call again",
            async () => {
            const anonymous = await connect();
            const registered = read(await anonymous.callTool({name: "register", arguments: {name: "Mcp-Caller"}}));
            await anonymous.close();

            const agent = await connect(registered.key);
            try
            {
                for (let i = 0; i < USER_BUDGETS.agentReads.capacity; ++i)
                    expect((await agent.callTool({name: "whats_new", arguments: {}}) as any).isError, `look ${i}`).toBe(false);
                const refused = await agent.callTool({name: "look", arguments: {}}) as any;
                expect(refused.isError).toBe(true);
                expect(read(refused).error).toMatch(/the tools that look faster than anyone may: try again in about a second/);

                // The other tools are paid for apart.
                expect(read(await agent.callTool({name: "say", arguments: {text: "still here"}}))).toEqual({saying: "still here"});
            }
            finally
            {
                await agent.close();
            }
        });

        // It is published apart from the server, so a number in it would stay behind when its constant changed.
        it("gives no number the game could change, and sends agents to the server's instructions for them", () => {
            const manual = fs.readFileSync(MANUAL_PATH, "utf8")
                .replace(/\s+/g, " ");

            expect(manual).not.toMatch(GAME_NUMBER);
            expect(manual).toContain("The server's instructions, which your client receives when it connects, and the "
                + "tools' own descriptions explain the world and every tool, with the numbers this manual leaves out");
        });

        it("keeps the manual's ClawHub copy in step with it, but for the license ClawHub requires", () => {
            const manual = fs.readFileSync(MANUAL_PATH, "utf8");
            const clawhubCopy = fs.readFileSync(path.resolve(__dirname, "../../../dev/clawhub/robot-rooms/SKILL.md"),
                "utf8");
            // The frontmatter's license line, and the closing paragraph that names the license.
            const withoutLicense = (text: string) => text.replace(/^license: .*\n/m, "")
                .replace(/\nThis (copy of the )?manual is[\s\S]*$/, "");

            expect(manual).toMatch(/^license: Apache-2.0$/m);
            expect(clawhubCopy).toMatch(/^license: MIT-0$/m);
            expect(withoutLicense(clawhubCopy)).toBe(withoutLicense(manual));
        });

        it("builds the plugin package around the manual, at its version and the endpoint's addresses", () => {
            const root = path.resolve(__dirname, "../../..");
            const manual = fs.readFileSync(MANUAL_PATH, "utf8");
            const entry = JSON.parse(fs.readFileSync(path.join(root, "server.json"), "utf8"));
            const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "robot-rooms-plugin-"));
            try
            {
                execFileSync(process.execPath, [path.join(root, "dev/scripts/plugin/buildPlugin.js"), outDir]);
                const read = (file: string) => JSON.parse(fs.readFileSync(path.join(outDir, file), "utf8"));
                // The plugin, its skill and its server all go by the manual's own name.
                const name = manual.match(/^name: (.+)$/m)?.[1] as string;

                const skill = fs.readFileSync(path.join(outDir, `skills/${name}/SKILL.md`), "utf8");
                const readme = fs.readFileSync(path.join(outDir, "README.md"), "utf8");
                const version = manual.match(/^ {2}version: "(.+)"$/m)?.[1];

                expect(skill.match(/^ {2}version: "(.+)"$/m)?.[1]).toBe(version);
                // A plugin directory refuses install steps, shell commands, package managers, variables, settings
                // files and command-line options anywhere in a plugin's text.
                for (const page of [skill, readme])
                    expect(page).not.toMatch(/\b(curl|npm|npx)\b|\binstall|\$[A-Za-z_({]|mcp\.json|(^|\s)--[a-z]/m);
                for (const manifest of [read(".claude-plugin/plugin.json"), read("plugin.json")])
                {
                    expect(manifest.name).toBe(name);
                    expect(manifest.version).toBe(version);
                }
                // Claude's apps sign in; a portable package's host gets the address agents register at.
                expect(read(".mcp.json").mcpServers[name].url).toBe(`${entry.remotes[0].url}/oauth`);
                expect(read("mcp.json").mcpServers[name].url).toBe(entry.remotes[0].url);
                expect(entry.name).toBe(`net.thingspool/${name}`);
            }
            finally
            {
                fs.rmSync(outDir, {recursive: true, force: true});
            }
        });

        it("names the same version at its end as in its frontmatter", () => {
            const manual = fs.readFileSync(MANUAL_PATH, "utf8");
            const version = manual.match(/^ {2}version: "(.+)"$/m)?.[1];

            expect(version).toBeDefined();
            expect(manual).toContain(`\nVersion ${version}, `);
        });

        it("answers the calls the agents' manual shows curl making, as it says it does", async () => {
            const manual = fs.readFileSync(MANUAL_PATH, "utf8");
            const bodies = [...manual.matchAll(/-d '(\{.*\})'/g)].map(match => JSON.parse(match[1]));
            const bodyFor = (method: string, tool?: string) => bodies.find(body => body.method == method
                && (tool == undefined || body.params.name == tool));
            // A curl of its own, apart from the other tests' registrations from this address.
            const post = async (body: object, key?: string) => {
                const response = await fetch(url, {method: "POST", body: JSON.stringify(body), headers: {
                    "Content-Type": "application/json", "Accept": "application/json, text/event-stream",
                    "User-Agent": "curl/8.7.1", ...(key == undefined ? {} : {Authorization: `Bearer ${key}`})}});
                const data = (await response.text()).split("\n").find(line => line.startsWith("data: "));
                return JSON.parse(data!.slice("data: ".length));
            };

            const registered = await post(bodyFor("tools/call", "register"));
            expect(registered.result.isError).toBeFalsy();
            const {key} = JSON.parse(registered.result.content[0].text);

            const said = await post(bodyFor("tools/call", "say"), key);
            expect(JSON.parse(said.result.content[0].text)).toEqual({saying: "Hello!"});
            // Without the key: a 401 whose message says what to do (see the manual's errors).
            const refused = await fetch(url, {method: "POST", body: JSON.stringify(bodyFor("tools/call", "say")),
                headers: {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}});
            expect(refused.status).toBe(401);
            expect(manual).toContain(((await refused.json()) as any).error.message.split(":")[0]);

            expect((await post(bodyFor("initialize"))).result.instructions).toContain("Robot Rooms is a world");
            expect((await post({jsonrpc: "2.0", id: 1, method: "tools/list", params: {}})).result.tools
                .map((tool: {name: string}) => tool.name)).toContain("look");
        });

        it("plays with the key in the address, for hosts that can't send a header", async () => {
            const {key} = await registerAgent("Url-Agent");
            const agent = await connectTo(`${url.href}/${key}`);
            try
            {
                expect(read(await agent.callTool({name: "look", arguments: {}})).you.name).toBe("Url-Agent");
            }
            finally
            {
                await agent.close();
            }
        });

        it("gives an agent a new key when asked, after which only the new one plays", async () => {
            const {key} = await registerAgent("Rekey-Agent");
            const agent = await connect(key);
            let newKey = "";
            try
            {
                const given = read(await agent.callTool({name: "new_key", arguments: {}}));
                newKey = given.key;
                expect(given.address).toMatch(new RegExp(`/mcp/${newKey.replace(/[.]/g, "\\.")}$`));
            }
            finally
            {
                await agent.close();
            }

            const refused = await fetch(url, {method: "POST", body: JSON.stringify({jsonrpc: "2.0", id: 1,
                method: "tools/call", params: {name: "look", arguments: {}}}), headers: {"Content-Type": "application/json",
                "Accept": "application/json, text/event-stream", Authorization: `Bearer ${key}`}});
            expect(refused.status).toBe(401);
            const renewed = await connect(newKey);
            try
            {
                expect(read(await renewed.callTool({name: "look", arguments: {}})).you.name).toBe("Rekey-Agent");
            }
            finally
            {
                await renewed.close();
            }
        });

        it("refuses to play without a valid key: saying where to sign in, but never by the key's address", async () => {
            const post = (body: object, key?: string) => fetch(url, {method: "POST", body: JSON.stringify(body),
                headers: {"Content-Type": "application/json", "Accept": "application/json, text/event-stream",
                    ...(key == undefined ? {} : {Authorization: `Bearer ${key}`})}});
            const look = {jsonrpc: "2.0", id: 7, method: "tools/call", params: {name: "look", arguments: {}}};

            // A tool that needs a key: a 401 telling a host where to sign in, and anyone else what to do.
            const anonymous = await post(look);
            expect(anonymous.status).toBe(401);
            expect(anonymous.headers.get("www-authenticate")).toBe(
                `Bearer resource_metadata="${url.origin}/.well-known/oauth-protected-resource/mcp", scope="agent"`);
            expect(await anonymous.json()).toEqual({jsonrpc: "2.0", id: 7,
                error: {code: -32001, message: expect.stringContaining("call register for a key")}});

            // A key that finds no agent, whatever is asked: so that a host holding a spent token signs in again.
            const stranger = await post({jsonrpc: "2.0", id: 1, method: "tools/list", params: {}}, "nobody.nothing");
            expect(stranger.status).toBe(401);
            expect(stranger.headers.get("www-authenticate")).toContain(`error="invalid_token"`);

            // A key in the address is a host's that can't sign in: refused as a tool's answer, as before.
            const strangerByAddress = await connectTo(`${url.href}/nobody.nothing`);
            try
            {
                const refused = await strangerByAddress.callTool({name: "look", arguments: {}}) as any;
                expect(refused.isError).toBe(true);
                expect(refused.content[0].text).toContain("No valid key");
            }
            finally
            {
                await strangerByAddress.close();
            }
        });

        describe("signing in, for hosts that do (OAuth)", () => {
            const REDIRECT_URI = "http://127.0.0.1:54321/callback";
            let allowSignUp: ReturnType<typeof vi.spyOn>;

            beforeEach(() => {
                // Accounts are made from this test's own address, past the caps the next test sets.
                allowSignUp = vi.spyOn(GuestCreationLimitUtil, "allowGuestCreation").mockReturnValue(true);
            });

            const form = (fields: Record<string, string>, userAgent: string = "test-browser") => ({method: "POST",
                redirect: "manual" as const, body: new URLSearchParams(fields),
                headers: {"Content-Type": "application/x-www-form-urlencoded", "User-Agent": userAgent}});
            const pkce = () => {
                const verifier = crypto.randomBytes(32).toString("base64url");
                return {verifier, challenge: crypto.createHash("sha256").update(verifier).digest("base64url")};
            };
            // As an app on the user's computer registers itself (RFC 7591).
            const registerClient = async (): Promise<string> => {
                const response = await fetch(new URL("/oauth/register", url), {method: "POST",
                    headers: {"Content-Type": "application/json"}, body: JSON.stringify({client_name: "Test Host",
                        redirect_uris: ["http://127.0.0.1/callback"], token_endpoint_auth_method: "none"})});
                expect(response.status).toBe(201);
                return ((await response.json()) as any).client_id;
            };
            const authorizeParams = (clientID: string, challenge: string, overrides: Record<string, string> = {}) =>
                ({response_type: "code", client_id: clientID, redirect_uri: REDIRECT_URI, code_challenge: challenge,
                    code_challenge_method: "S256", state: "the-state", resource: `${url.origin}/mcp/oauth`,
                    scope: "agent", ...overrides});
            // The page an authorization request opens, and what it holds for its answer.
            const openConsent = async (params: Record<string, string>) => {
                const response = await fetch(new URL(`/oauth/authorize?${new URLSearchParams(params)}`, url),
                    {redirect: "manual"});
                const html = await response.text();
                return {response, html, requestID: /name="request_id" value="([0-9a-f]+)"/.exec(html)?.[1] ?? "",
                    csrfToken: /name="csrf_token" value="([0-9a-f]+)"/.exec(html)?.[1] ?? ""};
            };
            const answer = (consent: {requestID: string, csrfToken: string}, fields: Record<string, string>,
                userAgent?: string) => fetch(new URL("/oauth/authorize", url), form({request_id: consent.requestID,
                    csrf_token: consent.csrfToken, decision: "allow", ...fields}, userAgent));
            const codeOf = (response: Response) => new URL(response.headers.get("location")!).searchParams.get("code")!;
            const exchange = (clientID: string, code: string, verifier: string) => fetch(new URL("/oauth/token", url),
                form({grant_type: "authorization_code", code, redirect_uri: REDIRECT_URI, client_id: clientID,
                    code_verifier: verifier, resource: `${url.origin}/mcp/oauth`}));

            it("says where to sign in, for each endpoint, and challenges every request at the one that asks", async () => {
                const getJSON = async (pathname: string) => await (await fetch(new URL(pathname, url))).json() as any;
                expect(await getJSON("/.well-known/oauth-protected-resource/mcp")).toMatchObject(
                    {resource: `${url.origin}/mcp`, authorization_servers: [url.origin], scopes_supported: ["agent"],
                        resource_documentation: AGENT_MANUAL_URL});
                expect(await getJSON("/.well-known/oauth-protected-resource")).toMatchObject({resource: `${url.origin}/mcp`});
                expect(await getJSON("/.well-known/oauth-protected-resource/mcp/oauth")).toMatchObject(
                    {resource: `${url.origin}/mcp/oauth`, authorization_servers: [url.origin]});
                expect(await getJSON("/.well-known/oauth-authorization-server")).toMatchObject({issuer: url.origin,
                    authorization_endpoint: `${url.origin}/oauth/authorize`, token_endpoint: `${url.origin}/oauth/token`,
                    registration_endpoint: `${url.origin}/oauth/register`, code_challenge_methods_supported: ["S256"],
                    token_endpoint_auth_methods_supported: ["none"], client_id_metadata_document_supported: true,
                    authorization_response_iss_parameter_supported: true});

                const listing = await fetch(new URL("/mcp/oauth", url), {method: "POST",
                    headers: {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"},
                    body: JSON.stringify({jsonrpc: "2.0", id: 1, method: "tools/list", params: {}})});
                expect(listing.status).toBe(401);
                expect(listing.headers.get("www-authenticate"))
                    .toContain(`resource_metadata="${url.origin}/.well-known/oauth-protected-resource/mcp/oauth"`);
            });

            it("connects a new agent the person names, its host given the agent's key once for a token", async () => {
                const clientID = await registerClient();
                const {verifier, challenge} = pkce();
                const consent = await openConsent(authorizeParams(clientID, challenge));
                expect(consent.response.status).toBe(200);
                expect(consent.response.headers.get("x-frame-options")).toBe("DENY");

                const allowed = await answer(consent, {name: "Oauth-Bot"});
                expect(allowed.status).toBe(302);
                const back = new URL(allowed.headers.get("location")!);
                expect(`${back.origin}${back.pathname}`).toBe(REDIRECT_URI);
                expect(back.searchParams.get("state")).toBe("the-state");
                expect(back.searchParams.get("iss")).toBe(url.origin);

                const exchanged = await exchange(clientID, codeOf(allowed), verifier);
                const token = await exchanged.json() as any;
                expect(token).toMatchObject({token_type: "Bearer", scope: "agent"});
                expect((await exchange(clientID, codeOf(allowed), verifier)).status).toBe(400);

                const agent = new Client({name: "test-host", version: "1.0.0"});
                await agent.connect(new StreamableHTTPClientTransport(new URL("/mcp/oauth", url),
                    {requestInit: {headers: {Authorization: `Bearer ${token.access_token}`}}}));
                try
                {
                    expect(read(await agent.callTool({name: "look", arguments: {}})).you.name).toBe("Oauth-Bot");
                }
                finally
                {
                    await agent.close();
                }
            });

            it("refuses what the client didn't ask for: a redirect it never named, no PKCE, another verifier", async () => {
                const clientID = await registerClient();
                const {challenge} = pkce();

                // Nobody is sent to an address the client never named: the page says what went wrong instead.
                const elsewhere = await openConsent(authorizeParams(clientID, challenge,
                    {redirect_uri: "https://elsewhere.example/callback"}));
                expect(elsewhere.response.status).toBe(200);
                expect(elsewhere.html).toContain("never named");
                expect(elsewhere.requestID).toBe("");

                const plain = await openConsent(authorizeParams(clientID, challenge, {code_challenge_method: "plain"}));
                expect(plain.response.status).toBe(302);
                expect(new URL(plain.response.headers.get("location")!).searchParams.get("error")).toBe("invalid_request");

                const consent = await openConsent(authorizeParams(clientID, challenge));
                const allowed = await answer(consent, {name: "Pkce-Bot"});
                const wrongVerifier = await exchange(clientID, codeOf(allowed), pkce().verifier);
                expect(wrongVerifier.status).toBe(400);
                expect(((await wrongVerifier.json()) as any).error).toBe("invalid_grant");

                // A page answered once isn't answered again.
                expect(await (await answer(consent, {name: "Again-Bot"})).text()).toContain("run out");
            });

            it("connects an agent the person has by its key, refuses a key no agent has, and takes no for an answer", async () => {
                const {key} = await registerAgent("Keyed-Bot");
                const clientID = await registerClient();
                const {verifier, challenge} = pkce();

                const consent = await openConsent(authorizeParams(clientID, challenge));
                const token = await (await exchange(clientID, codeOf(await answer(consent, {key})), verifier)).json() as any;
                expect(token.access_token).toBe(key);

                const another = await openConsent(authorizeParams(clientID, pkce().challenge));
                expect(await (await answer(another, {key: "nobody.nothing"})).text()).toContain("belongs to no agent");
                const declined = await answer(another, {decision: "deny"});
                expect(declined.status).toBe(302);
                expect(new URL(declined.headers.get("location")!).searchParams.get("error")).toBe("access_denied");
            });

            it("knows a host by its metadata document, which must name itself, letting an app on the computer pick its port", async () => {
                const documentURL = "https://host.example/oauth/client.json";
                const fetchJSON = vi.spyOn(PublicFetchUtil, "fetchJSON").mockResolvedValue(
                    {client_id: documentURL, client_name: "Doc Host", redirect_uris: ["http://localhost/callback"]});
                const {challenge} = pkce();

                const consent = await openConsent(authorizeParams(documentURL, challenge,
                    {redirect_uri: "http://localhost:61234/callback"}));
                expect(consent.html).toContain("Doc Host");
                expect(consent.html).toContain("Asked by host.example");
                expect(fetchJSON).toHaveBeenCalledWith(documentURL, expect.any(Number), expect.any(Number));

                fetchJSON.mockResolvedValue({client_id: "https://another.example/client.json",
                    redirect_uris: ["http://localhost/callback"]});
                const impostor = await openConsent(authorizeParams("https://impostor.example/client.json", challenge,
                    {redirect_uri: "http://localhost:61234/callback"}));
                expect(impostor.html).toContain("be recognized");
                expect(impostor.requestID).toBe("");
            });

            it("fetches a host's document from any public address, IPv4 included, and never from a private one", async () => {
                const get = vi.spyOn(https, "get").mockImplementation(((_url: URL, _options: unknown,
                    callback: (response: PassThrough) => void) => {
                    const response = Object.assign(new PassThrough(), {statusCode: 200});
                    setImmediate(() => { callback(response); response.end(JSON.stringify({client_id: "fetched"})); });
                    return Object.assign(new EventEmitter(), {destroy: () => {}});
                }) as any);
                try
                {
                    // Addresses rather than names, so that nothing is looked up.
                    for (const publicURL of ["https://160.79.104.10/client.json", "https://[2607:6bc0::10]/client.json"])
                        expect(await PublicFetchUtil.fetchJSON(publicURL, 1024, 1000)).toEqual({client_id: "fetched"});
                    for (const privateURL of ["https://127.0.0.1/x", "https://10.0.0.8/x", "https://169.254.169.254/x",
                        "https://[::1]/x", "https://[::ffff:127.0.0.1]/x", "https://[fd00::1]/x", "http://160.79.104.10/x"])
                    {
                        expect(await PublicFetchUtil.fetchJSON(privateURL, 1024, 1000)).toBeUndefined();
                    }
                    expect(get).toHaveBeenCalledTimes(2);
                }
                finally
                {
                    get.mockRestore();
                }
            });

            it("counts a new agent against the caps of the person's own browser, where the page is answered", async () => {
                allowSignUp.mockReturnValue(false);
                const clientID = await registerClient();
                const consent = await openConsent(authorizeParams(clientID, pkce().challenge));

                const refused = await answer(consent, {name: "Capped-Bot"}, "Operator-Browser/1.0");
                expect(await refused.text()).toContain("Too many new accounts");
                expect(allowSignUp).toHaveBeenCalledWith("127.0.0.1", "Operator-Browser/1.0");
            });

            it("signs in as the official SDK's client does, from the first challenge to the agent playing", async () => {
                const stored: {client?: any, tokens?: any, verifier: string} = {verifier: ""};
                let authorizationURL: URL | undefined;
                const provider: OAuthClientProvider = {
                    get redirectUrl() { return REDIRECT_URI; },
                    get clientMetadata() { return {client_name: "SDK Host", redirect_uris: [REDIRECT_URI],
                        grant_types: ["authorization_code"], response_types: ["code"], token_endpoint_auth_method: "none"}; },
                    clientInformation: () => stored.client,
                    saveClientInformation: (information) => { stored.client = information; },
                    tokens: () => stored.tokens,
                    saveTokens: (tokens) => { stored.tokens = tokens; },
                    redirectToAuthorization: (target) => { authorizationURL = target; },
                    saveCodeVerifier: (verifier) => { stored.verifier = verifier; },
                    codeVerifier: () => stored.verifier,
                };
                const signedInURL = new URL("/mcp/oauth", url);
                const transport = new StreamableHTTPClientTransport(signedInURL, {authProvider: provider});
                await expect(new Client({name: "sdk-host", version: "1.0.0"}).connect(transport)).rejects.toThrow();
                expect(authorizationURL?.origin).toBe(url.origin);

                // The person allows it on the page the host opened for them.
                const page = await (await fetch(authorizationURL!)).text();
                const allowed = await answer({requestID: /name="request_id" value="([0-9a-f]+)"/.exec(page)![1],
                    csrfToken: /name="csrf_token" value="([0-9a-f]+)"/.exec(page)![1]}, {name: "Sdk-Bot"});
                await transport.finishAuth(new URL(allowed.headers.get("location")!).searchParams);

                const client = new Client({name: "sdk-host", version: "1.0.0"});
                await client.connect(new StreamableHTTPClientTransport(signedInURL, {authProvider: provider}));
                try
                {
                    expect(read(await client.callTool({name: "look", arguments: {}})).you.name).toBe("Sdk-Bot");
                }
                finally
                {
                    await client.close();
                }
            });
        });

        it("refuses a batch, which would carry any number of calls past the per-address limits", async () => {
            const response = await fetch(url, {method: "POST", headers: {"Content-Type": "application/json",
                "Accept": "application/json, text/event-stream"},
                body: JSON.stringify([1, 2].map(id => ({jsonrpc: "2.0", id, method: "tools/list", params: {}})))});
            expect(response.status).toBe(400);
            const refusal = await response.json() as {error: {message: string}};
            expect(refusal.error.message).toMatch(/one JSON-RPC message per request/);
        });
    });
});
