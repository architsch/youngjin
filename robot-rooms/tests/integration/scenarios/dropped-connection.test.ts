/**
 * Integration tests: a browser's connection that drops unasked (see SeatHoldUtil). Its player stays in the room, shown
 * away, for the same page to take up again as it was, sent the room as it stands; or it leaves once the wait is over, and
 * at once for a page that ends its connection itself, for another page of the user's, and for a sign-in. Then what a
 * page tells of its last drop, as serverMonitor.js reads it, and a move sent for a player already gone. The server's own
 * sockets, on a loopback port, by a clock the test moves.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import http from "http";
import { AddressInfo } from "net";
import jwt from "jsonwebtoken";
import { inflateSync } from "fflate";
import { io, Socket } from "socket.io-client";

// Analytics write to Firestore directly.
vi.mock("../../../src/server/analytics/serverAnalyticsManager", () => ({ default: {
    recordArrival: vi.fn(async () => {}),
    recordReturnVisit: vi.fn(async () => {}),
    recordMilestone: vi.fn(async () => {}),
} }));

// The whole module as its default, as the server's bundle has it.
vi.mock("socket.io", async importOriginal => {
    const module = await importOriginal<typeof import("socket.io")>();
    return { ...module, default: module };
});

import { harness } from "../helpers/serverHarness";
// After the harness, whose mocks the modules these import must be given.
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import CookieUtil from "../../../src/server/networking/util/cookieUtil";
import ServerObjectManager from "../../../src/server/object/serverObjectManager";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import SocketsServer from "../../../src/server/sockets/socketsServer";
import { GIT_COMMIT } from "../../../src/server/system/serverConstants";
import ServerUserManager from "../../../src/server/user/serverUserManager";
import { MAX_DROP_WORD_LENGTH } from "../../../src/server/user/util/dropLogUtil";
import SeatHoldUtil from "../../../src/server/user/util/seatHoldUtil";
import UserSessionUtil from "../../../src/server/user/util/userSessionUtil";
import SignalTypeConfigMap from "../../../src/shared/networking/maps/signalTypeConfigMap";
import BufferState from "../../../src/shared/networking/types/bufferState";
import EncodableArray from "../../../src/shared/networking/types/encodableArray";
import EncodableRawByteNumber from "../../../src/shared/networking/types/encodableRawByteNumber";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import SetObjectTransformSignal from "../../../src/shared/object/types/setObjectTransformSignal";
import { SpeakerActivityEnumMap } from "../../../src/shared/object/types/speakerActivity";
import SpeakerActivityUtil from "../../../src/shared/object/util/speakerActivityUtil";
import RoomChangedSignal from "../../../src/shared/room/types/roomChangedSignal";
import { DROPPED_CONNECTION_HOLD_MS, TUTORIAL_SINGLE_PLAYER_MODE,
    UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";

const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const COMPUTER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const PHONE = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const PREFIX = "Drop :: ";

let server: http.Server;
let base: string;
const sockets: Socket[] = [];

// A browser's page, by its connection, with what it was sent, decoded.
type Page = { socket: Socket, received: {signalType: string, signal: any}[] };

const later = (ms: number): void => { vi.setSystemTime(Date.now() + ms); };

// As vi.waitFor, which would move the clock.
async function until(condition: () => boolean): Promise<void>
{
    while (!condition())
        await new Promise(resolve => setTimeout(resolve, 5));
}

const drops = (): object[] => vi.mocked(console.log).mock.calls.map(([line]) => String(line))
    .filter(line => line.startsWith(PREFIX)).map(line => JSON.parse(line.slice(PREFIX.length)));

async function makeGuest(singlePlayerMode: string = ""): Promise<string>
{
    return (await DBUserUtil.createUser("someone", UserTypeEnumMap.Guest, "", singlePlayerMode)).data[0].id;
}

function decode(batch: Uint8Array): {signalType: string, signal: any}[]
{
    const signals: {signalType: string, signal: any}[] = [];
    const bufferState = new BufferState(batch);
    while (bufferState.byteIndex < bufferState.view.byteLength)
    {
        const config = SignalTypeConfigMap.getConfigByIndex(
            (EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n);
        for (const signal of (EncodableArray.decodeWithParams(bufferState, config.decode, 65535) as EncodableArray).arr)
            signals.push({signalType: config.signalType, signal});
    }
    return signals;
}

// A connection of the page named so (none, for a page that names none), saying how its last dropped.
function open(userID: string, pageID: string | undefined, userAgent: string = COMPUTER, drop?: unknown): Page
{
    const socket = io(base, {auth: {targetRoomID: "", page: pageID, drop}, transports: ["websocket"],
        reconnection: false, forceNew: true, extraHeaders: {"User-Agent": userAgent,
            Cookie: `${CookieUtil.getAuthTokenName()}=${jwt.sign(userID, process.env.JWT_SECRET_KEY!)}`}});
    sockets.push(socket);
    const page: Page = {socket, received: []};
    socket.on("signalBatch", (data: ArrayBuffer) => page.received.push(...decode(new Uint8Array(data))));
    socket.on("deflatedSignalBatch", (data: ArrayBuffer) =>
        page.received.push(...decode(inflateSync(new Uint8Array(data)))));
    return page;
}

const roomsSent = (page: Page): RoomChangedSignal[] => page.received
    .filter(({signalType}) => signalType == "roomChangedSignal").map(({signal}) => signal);

// A page once the room it is sent first has come.
async function enter(userID: string, pageID: string | undefined, userAgent?: string, drop?: unknown): Promise<Page>
{
    const page = open(userID, pageID, userAgent, drop);
    await until(() => roomsSent(page).length > 0);
    return page;
}

// The page's connection gone without a word, as a network that goes or a phone that freezes the page leaves it.
async function dropUnasked(page: Page, userID: string): Promise<void>
{
    page.socket.io.engine.close();
    await until(() => SeatHoldUtil.isHeld(userID) || ServerUserManager.getSocketUserContext(userID) == undefined);
}

const playerIdOf = (userID: string) => ServerUserManager.getPlayerObject(userID)?.objectId;
const activityOf = (userID: string) => SpeakerActivityUtil.get(ServerUserManager.getPlayerObject(userID)!);

// What a page was told of a player's being busy, in order.
const activitiesSeen = (page: Page, objectId: string) => page.received
    .filter(({signalType, signal}) => signalType == "setObjectMetadataSignal" && signal.objectId == objectId
        && signal.metadataKey == ObjectMetadataKeyEnumMap.Activity)
    .map(({signal}) => signal.metadataValue);

const removalsSeen = (page: Page, objectId: string) => page.received
    .filter(({signalType, signal}) => signalType == "removeObjectSignal" && signal.objectId == objectId);

beforeAll(async () => {
    vi.stubEnv("JWT_SECRET_KEY", "test-secret");
    vi.spyOn(console, "log").mockImplementation(() => {});
    server = http.createServer();
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    SocketsServer.init(server);
});

afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    vi.unstubAllEnvs();
});

beforeEach(() => {
    vi.useFakeTimers({toFake: ["Date"]});
    for (const method of ["log", "warn", "error", "trace"] as const)
        vi.spyOn(console, method).mockImplementation(() => {});
    vi.spyOn(UserSessionUtil, "joinFirstRoom");
    harness.reset();
    harness.seedHub(HUB_ID, 1);
});

afterEach(async () => {
    UserSessionUtil.releaseExpiredHolds(Date.now() + DROPPED_CONNECTION_HOLD_MS);
    for (const socket of sockets.splice(0))
        socket.disconnect();
    await until(() => Object.keys(ServerUserManager.socketUserContexts).length == 0);
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe("a connection that drops unasked", () => {
    it("leaves its player where it was, shown away, for the same page to take up again as it was", async () => {
        const userID = await makeGuest();
        const page = await enter(userID, "a-page");
        const neighbour = await enter(await makeGuest(), "another-page");
        const context = ServerUserManager.getSocketUserContext(userID);
        const objectId = playerIdOf(userID)!;
        expect(ServerRoomManager.currentRoomIDByUserID[userID]).toBe(HUB_ID);

        await dropUnasked(page, userID);
        expect(SeatHoldUtil.isHeld(userID)).toBe(true);
        expect(ServerRoomManager.currentRoomIDByUserID[userID]).toBe(HUB_ID);
        expect(playerIdOf(userID)).toBe(objectId);
        expect(activityOf(userID)).toBe(SpeakerActivityEnumMap.Away);

        const again = await enter(userID, "a-page");
        expect(ServerUserManager.getSocketUserContext(userID)).toBe(context);
        expect(SeatHoldUtil.isHeld(userID)).toBe(false);
        expect(playerIdOf(userID)).toBe(objectId);
        expect(activityOf(userID)).toBe(SpeakerActivityEnumMap.None);
        const [room] = roomsSent(again);
        expect({roomID: room.roomRuntimeMemory.room.id, resumed: room.resumed, build: room.build})
            .toEqual({roomID: HUB_ID, resumed: true, build: GIT_COMMIT});
        expect(room.roomRuntimeMemory.room.objectById[objectId]).toBeDefined();
        expect(UserSessionUtil.joinFirstRoom).toHaveBeenCalledTimes(2);

        // Those in the room saw it go offline and come back, and never leave.
        await until(() => activitiesSeen(neighbour, objectId).length > 1);
        expect(activitiesSeen(neighbour, objectId)).toEqual([SpeakerActivityEnumMap.Away, SpeakerActivityEnumMap.None]);
        expect(removalsSeen(neighbour, objectId)).toEqual([]);
    });

    it("leaves its player busy again with what it was busy with, as its page comes back", async () => {
        const userID = await makeGuest();
        const page = await enter(userID, "a-page");
        ServerObjectManager.onSetObjectMetadataSignalReceived(ServerUserManager.getSocketUserContext(userID)!,
            new SetObjectMetadataSignal(HUB_ID, playerIdOf(userID)!, ObjectMetadataKeyEnumMap.Activity,
                SpeakerActivityEnumMap.Editing));

        await dropUnasked(page, userID);
        expect(activityOf(userID)).toBe(SpeakerActivityEnumMap.Away);
        await enter(userID, "a-page");
        expect(activityOf(userID)).toBe(SpeakerActivityEnumMap.Editing);
    });

    it("lets its player go once the wait is over, and a page that comes back after it enters anew", async () => {
        const userID = await makeGuest();
        const page = await enter(userID, "a-page");
        const objectId = playerIdOf(userID);
        await dropUnasked(page, userID);

        UserSessionUtil.releaseExpiredHolds(Date.now() + DROPPED_CONNECTION_HOLD_MS - 1);
        expect(SeatHoldUtil.isHeld(userID)).toBe(true);
        later(DROPPED_CONNECTION_HOLD_MS);
        await until(() => ServerUserManager.getSocketUserContext(userID) == undefined);
        expect(ServerRoomManager.currentRoomIDByUserID[userID]).toBeUndefined();

        const again = await enter(userID, "a-page");
        expect(roomsSent(again)[0].resumed).toBe(false);
        expect(playerIdOf(userID)).not.toBe(objectId);
    });

    it("keeps no place for a page that names none, or in a single-player room, which the server holds nothing of",
        async () => {
        const unnamed = await makeGuest();
        await dropUnasked(await enter(unnamed, undefined), unnamed);
        expect(ServerUserManager.getSocketUserContext(unnamed)).toBeUndefined();

        const inTutorial = await makeGuest(TUTORIAL_SINGLE_PLAYER_MODE);
        await dropUnasked(await enter(inTutorial, "a-page"), inTutorial);
        expect(ServerUserManager.getSocketUserContext(inTutorial)).toBeUndefined();
        expect(SeatHoldUtil.isHeld(unnamed) || SeatHoldUtil.isHeld(inTutorial)).toBe(false);
    });

    it("is taken up from a connection of the same page that the server still holds open, which then ends", async () => {
        const userID = await makeGuest();
        const page = await enter(userID, "a-page");
        const context = ServerUserManager.getSocketUserContext(userID);
        const objectId = playerIdOf(userID);

        const again = await enter(userID, "a-page");
        await until(() => !page.socket.connected);
        expect(ServerUserManager.getSocketUserContext(userID)).toBe(context);
        expect(context!.isConnected()).toBe(true);
        expect(playerIdOf(userID)).toBe(objectId);
        expect(roomsSent(again)[0].resumed).toBe(true);
        expect(SeatHoldUtil.isHeld(userID)).toBe(false);
    });
});

describe("a connection that ends otherwise", () => {
    it("takes its player out at once when its page ends it", async () => {
        const userID = await makeGuest();
        const page = await enter(userID, "a-page");

        page.socket.disconnect();
        await until(() => ServerUserManager.getSocketUserContext(userID) == undefined);
        expect(ServerRoomManager.currentRoomIDByUserID[userID]).toBeUndefined();
    });

    it("lets a held player go at once for another page of the user's, which enters anew", async () => {
        const userID = await makeGuest();
        const page = await enter(userID, "a-page");
        const objectId = playerIdOf(userID);
        await dropUnasked(page, userID);

        const other = await enter(userID, "another-page");
        expect(SeatHoldUtil.isHeld(userID)).toBe(false);
        expect(roomsSent(other)[0].resumed).toBe(false);
        expect(playerIdOf(userID)).not.toBe(objectId);
        expect(ServerUserManager.getSocketUserContext(userID)!.isConnected()).toBe(true);
    });

    it("lets a held player go at once as its user signs in, and keeps no place for a page that has just gone to",
        async () => {
        const userID = await makeGuest();
        await dropUnasked(await enter(userID, "a-page"), userID);
        await UserSessionUtil.noteSigningIn(userID);
        expect(ServerUserManager.getSocketUserContext(userID)).toBeUndefined();

        const page = await enter(userID, "another-page");
        await UserSessionUtil.noteSigningIn(userID);
        await dropUnasked(page, userID);
        expect(ServerUserManager.getSocketUserContext(userID)).toBeUndefined();
        expect(SeatHoldUtil.isHeld(userID)).toBe(false);
    });

    it("keeps a place again once a sign-in begun is as old as the wait", async () => {
        const userID = await makeGuest();
        const page = await enter(userID, "a-page");
        await UserSessionUtil.noteSigningIn(userID);
        later(DROPPED_CONNECTION_HOLD_MS);

        await dropUnasked(page, userID);
        expect(SeatHoldUtil.isHeld(userID)).toBe(true);
    });
});

describe("what a page tells of its last drop", () => {
    const DROP = {reason: "transport close", detail: "websocket connection closed", closeCode: 1006, hidden: true,
        hiddenMs: 12000.4, offline: false, downMs: 2999.6};

    it("is logged with the device and what came of it, the server's word and wait with it for a page that resumed, "
        + "and the single-player mode a page goes on with by itself", async () => {
        const userID = await makeGuest();
        const page = await enter(userID, "a-page", PHONE);
        expect(drops()).toEqual([]);
        await dropUnasked(page, userID);
        later(3000);

        await enter(userID, "a-page", PHONE, DROP);
        await enter(await makeGuest(), "another-page", COMPUTER, DROP);
        await enter(await makeGuest(TUTORIAL_SINGLE_PLAYER_MODE), "a-tutorial-page", PHONE, DROP);

        const about = {build: GIT_COMMIT, userType: UserTypeEnumMap.Guest, reason: "transport close",
            detail: "websocket connection closed", closeCode: 1006, hidden: true, hiddenMs: 12000, offline: false,
            downMs: 3000};
        expect(drops()).toEqual([{...about, device: "android", serverReason: "transport close", heldMs: 3000, resumed: true},
            {...about, device: "desktop", resumed: false},
            {...about, device: "android", resumed: false, mode: TUTORIAL_SINGLE_PLAYER_MODE}]);
    });

    it("leaves out what is no word or no number, cuts a word too long, and is nothing for a drop that is no object",
        async () => {
        for (const drop of [undefined, null, "dropped", 1006])
            await enter(await makeGuest(), "a-page", COMPUTER, drop);
        expect(drops()).toEqual([]);

        await enter(await makeGuest(), "a-page", COMPUTER, {reason: "x".repeat(MAX_DROP_WORD_LENGTH + 1),
            detail: 5, closeCode: "1006", hidden: "yes", hiddenMs: null, offline: 1, downMs: "soon"});
        expect(drops()).toEqual([{build: GIT_COMMIT, userType: UserTypeEnumMap.Guest, device: "desktop",
            reason: "x".repeat(MAX_DROP_WORD_LENGTH), hidden: false, offline: false, resumed: false}]);
    });
});

describe("a move sent for a player already gone", () => {
    it("moves nothing and is passed to no one, as one that waited out a dropped connection arrives after it", async () => {
        const mover = harness.connectUser();
        const neighbour = harness.connectUser();
        await harness.joinRoom(mover, HUB_ID);
        await harness.joinRoom(neighbour, HUB_ID);
        const goneId = harness.getPlayerObjectId(mover)!;
        const again = await harness.reconnectCaseB(mover);
        await harness.joinRoom(again, HUB_ID);
        neighbour.socketUserContext.processAllPendingSignalsToUser();
        neighbour.socket.clearEmitted();

        ServerObjectManager.onSetObjectTransformSignalReceived(again.socketUserContext, new SetObjectTransformSignal(
            HUB_ID, goneId, new ObjectTransform({x: 1, y: 0, z: 1}, {x: 0, y: 0, z: 1}, {...UNIT_VEC3}), false));
        neighbour.socketUserContext.processAllPendingSignalsToUser();

        expect(neighbour.socket.getEmittedSignalBatches()).toEqual([]);
        expect(ServerRoomManager.roomRuntimeMemories[HUB_ID].room.objectById[goneId]).toBeUndefined();

        await harness.disconnectUser(again);
        await harness.disconnectUser(neighbour);
    });
});

describe("a page whose connection is down", () => {
    it("is kept nothing to send, since the page that comes back is sent its room whole", async () => {
        const away = harness.connectUser();
        const speaker = harness.connectUser();
        await harness.joinRoom(away, HUB_ID);
        await harness.joinRoom(speaker, HUB_ID);
        away.socketUserContext.processAllPendingSignalsToUser();
        away.socket.clearEmitted();

        away.socket.connected = false;
        harness.sendObjectMessage(speaker, "anyone there?");
        away.socketUserContext.processAllPendingSignalsToUser();
        away.socket.connected = true;
        away.socketUserContext.processAllPendingSignalsToUser();
        expect(away.socket.getEmittedSignalBatches()).toEqual([]);

        harness.sendObjectMessage(speaker, "there you are");
        away.socketUserContext.processAllPendingSignalsToUser();
        expect(away.socket.getEmittedSignalBatches()).not.toEqual([]);

        await harness.disconnectUser(away);
        await harness.disconnectUser(speaker);
    });
});
