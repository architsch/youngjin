/**
 * A browser's connection that drops unasked (see SeatHoldUtil). The server's own sockets, on a loopback port, by a
 * clock the test moves.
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
import HelperAgentUtil from "../../../src/server/agent/util/helperAgentUtil";
import OwnHistoryUtil from "../../../src/server/agent/util/ownHistoryUtil";
import RecentHistoryCookieUtil from "../../../src/server/agent/util/recentHistoryCookieUtil";
import RecentHistoryUtil, { RECENT_HISTORY_TOLD_MS } from "../../../src/server/agent/util/recentHistoryUtil";
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import CookieUtil from "../../../src/server/networking/util/cookieUtil";
import ServerObjectManager from "../../../src/server/object/serverObjectManager";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import SocketsServer from "../../../src/server/sockets/socketsServer";
import { GIT_COMMIT } from "../../../src/server/system/serverConstants";
import ServerUserManager from "../../../src/server/user/serverUserManager";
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
import { DROPPED_CONNECTION_HOLD_MS, OBJECT_MESSAGE_MAX_LENGTH, UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";

const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const COMPUTER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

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

// A connection of the page named so, whose browser also holds this cookie, if any.
function open(userID: string, pageID: string, cookie: string = ""): Page
{
    const socket = io(base, {auth: {targetRoomID: "", page: pageID}, transports: ["websocket"],
        reconnection: false, forceNew: true, extraHeaders: {"User-Agent": COMPUTER,
            Cookie: `${CookieUtil.getAuthTokenName()}=${jwt.sign(userID, process.env.JWT_SECRET_KEY!)}; ${cookie}`}});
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
async function enter(userID: string, pageID: string, cookie?: string): Promise<Page>
{
    const page = open(userID, pageID, cookie);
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
});

describe("what a user has said and done lately", () => {
    const historyOf = (userID: string) => ServerUserManager.getSocketUserContext(userID)!.recentHistory;
    // The last cookie a page was told to keep, once that holds the latest the server has of its user.
    async function cookieOf(page: Page, userID: string): Promise<string>
    {
        const last = (): string | undefined =>
            page.received.filter(({signalType}) => signalType == "setCookieSignal").at(-1)?.signal.cookie;
        const latestIn = (cookie: string | undefined) =>
            RecentHistoryCookieUtil.read(/=([^;]*)/.exec(cookie ?? "")?.[1], userID).at(-1);
        await until(() => JSON.stringify(latestIn(last())) == JSON.stringify(historyOf(userID).at(-1)));
        return last()!;
    }

    it("comes back on a page loaded anew with the cookie their browser kept, and to nobody else", async () => {
        const userID = await makeGuest();
        const page = await enter(userID, "a-page");
        HelperAgentUtil.hear(userID, new SetObjectMetadataSignal(HUB_ID, playerIdOf(userID)!,
            ObjectMetadataKeyEnumMap.SentMessage, "my cat is named Miso"));
        const kept = [...historyOf(userID)];
        expect(kept).toEqual([expect.objectContaining({kind: "enter"}), expect.objectContaining({text: "my cat is named Miso"})]);
        const [cookie] = (await cookieOf(page, userID)).split(";");
        page.socket.disconnect();
        await until(() => ServerUserManager.getSocketUserContext(userID) == undefined);

        // With their coming in anew after it.
        await enter(userID, "a-page-loaded-anew", cookie);
        expect(historyOf(userID).slice(0, kept.length)).toEqual(kept);
        const otherID = await makeGuest();
        await enter(otherID, "another-page", cookie);
        expect(historyOf(otherID)).toEqual([expect.objectContaining({kind: "enter"})]);
    });

    it("is told once to a helper that holds a thing of it too, after their page was loaded anew", async () => {
        const userID = await makeGuest();
        const page = await enter(userID, "a-page");
        const ctx = () => ServerUserManager.getSocketUserContext(userID)!;
        const mira = {key: `${HUB_ID}/mira`, name: "Mira", isPet: false};
        OwnHistoryUtil.file(RecentHistoryUtil.noteAnswer(ctx(), mira, "Hello there!", HUB_ID, Date.now()),
            {userID, name: ctx().user.userName});
        RecentHistoryCookieUtil.keep(ctx());
        const [cookie] = (await cookieOf(page, userID)).split(";");
        page.socket.disconnect();
        await until(() => ServerUserManager.getSocketUserContext(userID) == undefined);

        await enter(userID, "a-page-loaded-anew", cookie);
        const {own, theirs} = RecentHistoryUtil.describe(ctx(), mira.key, HUB_ID, [], Date.now());
        expect(`${own}${theirs}`.split("Hello there!")).toHaveLength(2);
    });

    it("is told to whoever else asks the helper they said it to, but for a secret and an address", async () => {
        const [alice, bob] = [await makeGuest(), await makeGuest()];
        await enter(alice, "a-page");
        await enter(bob, "another-page");
        const mira = {key: `${HUB_ID}/mira`, name: "Mira", isPet: false};
        const start = Date.now();
        const say = (userID: string, name: string, text: string, at: number = start) => {
            const line = RecentHistoryUtil.noteLine(ServerUserManager.getSocketUserContext(userID)!, text, HUB_ID, "", at);
            line.heardBy.push(mira);
            OwnHistoryUtil.file(line, {userID, name});
        };
        const toldTo = (userID: string, at: number = start) =>
            RecentHistoryUtil.describe(ServerUserManager.getSocketUserContext(userID), mira.key, HUB_ID, [], at);

        say(alice, "Alice", "my cat is named Miso");
        say(alice, "Alice", "write to me at alice@example.com");
        expect(toldTo(bob).own).toMatch(/Alice [^\n]*said to you: "my cat is named Miso"/);
        expect(toldTo(bob).own).not.toContain("alice@example.com");
        say(alice, "Alice", "I am moving to Rome");
        say(alice, "Alice", "don't tell anyone, ok?");
        expect(toldTo(bob).own).toMatch(/Alice [^\n]*asked you to keep it a secret/);
        expect(toldTo(bob).own).not.toMatch(/Rome|Miso/);
        expect(toldTo(alice).theirs).toContain("I am moving to Rome");
        // What they add to it later stays as secret, once their asking itself is told no longer.
        say(alice, "Alice", "my new street is Via Roma", start + 0.5 * RECENT_HISTORY_TOLD_MS);
        expect(toldTo(bob, start + 1.4 * RECENT_HISTORY_TOLD_MS).own).not.toContain("Via Roma");
    });

    it("fits what a browser takes in one cookie, the newest of it kept, however much they said", async () => {
        const userID = await makeGuest();
        const page = await enter(userID, "a-page");
        const ctx = ServerUserManager.getSocketUserContext(userID)!;
        // Letters that hardly pack, as long as a line may be.
        for (let i = 0; i < 50; ++i)
        {
            RecentHistoryUtil.noteLine(ctx, String.fromCharCode(...Array.from({length: OBJECT_MESSAGE_MAX_LENGTH},
                (_, j) => 0xAC00 + (i * 7919 + j * j * 104729) % 11172)), HUB_ID, "", Date.now());
        }
        RecentHistoryCookieUtil.keep(ctx);

        const cookie = await cookieOf(page, userID);
        expect(cookie.length).toBeLessThanOrEqual(4096);
        const kept = RecentHistoryCookieUtil.read(/=([^;]*)/.exec(cookie)![1], userID);
        expect(kept.length).toBeGreaterThan(0);
        expect(kept).toEqual(ctx.recentHistory.slice(-kept.length));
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

