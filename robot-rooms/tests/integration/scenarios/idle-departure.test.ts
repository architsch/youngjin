/**
 * Integration tests: a player who does nothing for a long while is sent out of the game (see IdleDepartureUtil), a
 * browser to the page that says why and leads back: guests and members alike, never an admin, a page reading something
 * over the game or a single-player room; what puts it off and what doesn't; and the page. The server's own pages and
 * sockets, on a loopback port, by a clock the test moves. AI agents, sent out alike, are agent.test.ts's.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import http from "http";
import path from "path";
import { AddressInfo } from "net";
import express from "express";
import bodyParser from "body-parser";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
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

import { harness, ConnectedUser } from "../helpers/serverHarness";
// After the harness, whose mocks the modules these import must be given.
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import Router from "../../../src/server/networking/router/router";
import AddressUtil from "../../../src/server/networking/util/addressUtil";
import CookieUtil from "../../../src/server/networking/util/cookieUtil";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import SocketsServer from "../../../src/server/sockets/socketsServer";
import { IDLE_DEPARTURE_MS, IDLE_DEPARTURE_ROUTE_PATH } from "../../../src/server/system/serverConstants";
import ServerUserManager from "../../../src/server/user/serverUserManager";
import IdleDepartureUtil from "../../../src/server/user/util/idleDepartureUtil";
import UserSignalDispatchUtil from "../../../src/server/user/util/userSignalDispatchUtil";
import BuyItemSignal from "../../../src/shared/inventory/types/buyItemSignal";
import PlayerShapeItemUtil from "../../../src/shared/inventory/util/playerShapeItemUtil";
import { NUM_FREE_PLAYER_PART_TYPES } from "../../../src/shared/graphics/mesh/composition/types/compositionConstants/playerCompositionConstants";
import EncodableData from "../../../src/shared/networking/types/encodableData";
import EncodingUtil from "../../../src/shared/networking/util/encodingUtil";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import SetObjectTransformSignal from "../../../src/shared/object/types/setObjectTransformSignal";
import { SpeakerActivityEnumMap } from "../../../src/shared/object/types/speakerActivity";
import RequestRoomChangeSignal from "../../../src/shared/room/types/requestRoomChangeSignal";
import { TUTORIAL_SINGLE_PLAYER_MODE } from "../../../src/shared/system/sharedConstants";
import UserInputSignal from "../../../src/shared/user/types/userInputSignal";
import { UserType, UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import AddVoxelBlockSignal from "../../../src/shared/voxel/types/update/addVoxelBlockSignal";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";

// Room ids as Firestore makes them (twenty letters and digits).
const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const OTHER_HUB_ID = "hubBBBBBBBBBBBBBBBBB";
const PAGE = `/${IDLE_DEPARTURE_ROUTE_PATH}`;
const BROWSER = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

let server: http.Server;
let base: string;

// Each from an address of its own, past the limits on what comes from one.
let addressCounter = 0;
const nextAddress = (): string => `10.2.${Math.floor(++addressCounter / 250)}.${addressCounter % 250}`;

// As vi.waitFor, which would move the clock. Given up once its test is over (past its time limit), so that a test
// that fails doesn't keep the run waiting.
let testsBegun = 0;
async function until(condition: () => boolean): Promise<void>
{
    const test = testsBegun;
    while (!condition())
    {
        if (testsBegun != test)
            throw new Error("Still waiting as the next test began");
        await new Promise(resolve => setTimeout(resolve, 5));
    }
}

async function makeUser(userType: UserType, singlePlayerMode: string = ""): Promise<string>
{
    return (await DBUserUtil.createUser("someone", userType, "", singlePlayerMode)).data[0].id;
}

// A browser in the game, with the addresses it was sent to (see SocketsClient).
interface Browser { userID: string, socket: Socket, sentTo: string[] }
const browsers: Browser[] = [];

function connect(userID: string): Browser
{
    const socket = io(base, {auth: {targetRoomID: ""}, transports: ["websocket"], reconnection: false, forceNew: true,
        extraHeaders: {"User-Agent": BROWSER, "X-Forwarded-For": nextAddress(),
            Cookie: `${CookieUtil.getAuthTokenName()}=${jwt.sign(userID, process.env.JWT_SECRET_KEY!)}`}});
    const browser: Browser = {userID, socket, sentTo: []};
    socket.on("forceRedirect", (url: string) => browser.sentTo.push(url));
    browsers.push(browser);
    return browser;
}

const roomOf = (userID: string): string | undefined => ServerRoomManager.currentRoomIDByUserID[userID];
const contextOf = (userID: string) => ServerUserManager.getSocketUserContext(userID);

async function enter(userID: string): Promise<Browser>
{
    const browser = connect(userID);
    await until(() => roomOf(userID) == HUB_ID);
    return browser;
}

// As a browser sends it (see SocketsClient).
function encode(signal: EncodableData): ArrayBuffer
{
    const bufferState = EncodingUtil.startEncoding();
    signal.encode(bufferState);
    return EncodingUtil.endEncoding(bufferState);
}

async function dispatchAs(userID: string, signalType: string, signal: EncodableData): Promise<boolean>
{
    return await UserSignalDispatchUtil.dispatch(contextOf(userID)!, signalType, encode(signal));
}

const playerOf = (userID: string) => ServerUserManager.getPlayerObject(userID)!;

async function setActivity(userID: string, activity: string): Promise<boolean>
{
    return await dispatchAs(userID, "setObjectMetadataSignal", new SetObjectMetadataSignal(roomOf(userID)!,
        playerOf(userID).objectId, ObjectMetadataKeyEnumMap.Activity, activity));
}

// The user's player sent where it stands moved along by dx, facing as it does, or turned a quarter where it stands.
async function step(userID: string, dx: number): Promise<boolean>
{
    const {pos, dir, scale} = playerOf(userID).transform;
    return await dispatchAs(userID, "setObjectTransformSignal", new SetObjectTransformSignal(roomOf(userID)!,
        playerOf(userID).objectId, new ObjectTransform({...pos, x: pos.x + dx}, {...dir}, {...scale}), false));
}

async function turn(userID: string): Promise<boolean>
{
    const {pos, dir, scale} = playerOf(userID).transform;
    return await dispatchAs(userID, "setObjectTransformSignal", new SetObjectTransformSignal(roomOf(userID)!,
        playerOf(userID).objectId, new ObjectTransform({...pos}, {x: dir.z, y: dir.y, z: -dir.x}, {...scale}), false));
}

async function open(address: string): Promise<Response>
{
    return await fetch(`${base}${address}`, {redirect: "manual", headers: {"User-Agent": BROWSER,
        "X-Forwarded-For": nextAddress()}});
}

const idleAt = (now: number): string[] => IdleDepartureUtil.findIdle(now).map(({user}) => user.id).sort();

beforeAll(async () => {
    vi.stubEnv("JWT_SECRET_KEY", "test-secret");
    vi.spyOn(console, "log").mockImplementation(() => {});
    // As Server sets it up.
    const app = express();
    app.set("view engine", "ejs");
    app.set("views", path.resolve(__dirname, "../../../views"));
    app.set("trust proxy", 1);
    app.use(bodyParser.json());
    app.use(bodyParser.urlencoded({extended: true}));
    app.use(cookieParser());
    Router(app);
    server = http.createServer(app);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    SocketsServer.init(server);
});

afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    vi.unstubAllEnvs();
});

// The server's own sweep runs on as ever (see SocketsServer): the clock is only ever moved where a test means it to
// send someone out.
beforeEach(() => {
    ++testsBegun;
    vi.useFakeTimers({toFake: ["Date"]});
    for (const method of ["log", "warn", "error", "trace"] as const)
        vi.spyOn(console, method).mockImplementation(() => {});
    harness.reset();
    harness.seedHub(HUB_ID, 1);
});

// Each browser's departure done, before the next test's reset.
afterEach(async () => {
    const left = browsers.splice(0);
    for (const {socket} of left)
        socket.disconnect();
    await until(() => left.every(({userID}) => contextOf(userID) == undefined));
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe("a player who does nothing", () => {
    it("is sent out once the time is up, a guest or a member, each saved and sent to the page that leads back, "
        + "but never an admin", async () => {
        const arrived = Date.now();
        const [guest, member, admin] = [await makeUser(UserTypeEnumMap.Guest), await makeUser(UserTypeEnumMap.Member),
            await makeUser(UserTypeEnumMap.Admin)];
        const present = [await enter(guest), await enter(member), await enter(admin)];

        SocketsServer.sendOutIdle(arrived + IDLE_DEPARTURE_MS - 1);
        expect([guest, member, admin].map(userID => contextOf(userID)!.isConnected())).toEqual([true, true, true]);

        // By the server's own sweep.
        vi.setSystemTime(arrived + IDLE_DEPARTURE_MS);
        await until(() => roomOf(guest) == undefined && roomOf(member) == undefined);
        const page = `${AddressUtil.getEnvDynamicURL()}${PAGE}/${HUB_ID}`;
        await until(() => !present[0].socket.connected && !present[1].socket.connected);
        expect(present.map(({sentTo}) => sentTo)).toEqual([[page], [page], []]);
        await until(() => harness.savedPlayerMetadataRecords.length == 2);
        expect(harness.savedPlayerMetadataRecords.map(({userID}) => userID).sort()).toEqual([guest, member].sort());
        expect([roomOf(admin), present[2].socket.connected]).toEqual([HUB_ID, true]);
    });

    it("is left be while reading a page over the game, until closing it, and in a single-player room", async () => {
        const arrived = Date.now();
        const [reader, inTutorial] = [await makeUser(UserTypeEnumMap.Guest),
            await makeUser(UserTypeEnumMap.Guest, TUTORIAL_SINGLE_PLAYER_MODE)];
        const present = [await enter(reader), connect(inTutorial)];
        await until(() => contextOf(inTutorial)?.isInSinglePlayerRoom == true);
        expect(await setActivity(reader, SpeakerActivityEnumMap.Reading)).toBe(true);

        expect(idleAt(arrived + IDLE_DEPARTURE_MS)).toEqual([]);
        // Closing the page is a doing, after which the time starts again.
        vi.setSystemTime(arrived + IDLE_DEPARTURE_MS);
        expect(await setActivity(reader, SpeakerActivityEnumMap.None)).toBe(true);
        expect(idleAt(Date.now() + IDLE_DEPARTURE_MS - 1)).toEqual([]);

        SocketsServer.sendOutIdle(Date.now() + IDLE_DEPARTURE_MS);
        await until(() => !present[0].socket.connected);
        expect(present.map(({sentTo}) => sentTo)).toEqual([[`${AddressUtil.getEnvDynamicURL()}${PAGE}/${HUB_ID}`], []]);
        expect(present[1].socket.connected).toBe(true);
    });
});

describe("what puts it off", () => {
    it("is input to the page, a word, an edit, a purchase, a trip or typing, but no move the page tells of, which a "
        + "push makes as well, nor another tab", async () => {
        harness.seedHub(OTHER_HUB_ID);
        const arrived = Date.now();
        const users: {[name: string]: ConnectedUser} = {};
        for (const name of ["still", "inputter", "mover", "turner", "speaker", "builder", "buyer", "traveler", "typist",
            "away"])
        {
            users[name] = harness.connectUser();
            await harness.joinRoom(users[name], HUB_ID);
        }
        const id = (name: string): string => users[name].user.id;
        const ids = (...names: string[]): string[] => names.map(id).sort();

        vi.setSystemTime(arrived + IDLE_DEPARTURE_MS - 1);
        expect(await dispatchAs(id("inputter"), "userInputSignal", new UserInputSignal())).toBe(true);
        const faced = {...playerOf(id("turner")).transform.dir};
        expect(await turn(id("turner"))).toBe(true);
        const turned = playerOf(id("turner")).transform.dir;
        expect(turned.x).toBeCloseTo(faced.z, 3);
        expect(turned.z).toBeCloseTo(-faced.x, 3);
        const from = {...playerOf(id("mover")).transform.pos};
        expect(await step(id("mover"), 0.5)).toBe(true);
        expect(playerOf(id("mover")).transform.pos.x).toBeGreaterThan(from.x);
        expect(await dispatchAs(id("speaker"), "setObjectMetadataSignal", new SetObjectMetadataSignal(HUB_ID,
            playerOf(id("speaker")).objectId, ObjectMetadataKeyEnumMap.SentMessage, "Hello"))).toBe(true);
        expect(await dispatchAs(id("builder"), "addVoxelBlockSignal", new AddVoxelBlockSignal(HUB_ID,
            VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(30, 30, 0), [1, 1, 1, 1, 1, 1]))).toBe(true);
        await dispatchAs(id("buyer"), "buyItemSignal",
            new BuyItemSignal(PlayerShapeItemUtil.getItemType("head", NUM_FREE_PLAYER_PART_TYPES)));
        await dispatchAs(id("traveler"), "requestRoomChangeSignal", new RequestRoomChangeSignal(OTHER_HUB_ID, false));
        expect(roomOf(id("traveler"))).toBe(OTHER_HUB_ID);
        expect(await setActivity(id("typist"), SpeakerActivityEnumMap.Typing)).toBe(true);
        expect(await setActivity(id("away"), SpeakerActivityEnumMap.Away)).toBe(true);

        expect(idleAt(arrived + IDLE_DEPARTURE_MS)).toEqual(ids("still", "mover", "turner", "away"));
        expect(idleAt(Date.now() + IDLE_DEPARTURE_MS - 1)).toEqual(ids("still", "mover", "turner", "away"));
        expect(idleAt(Date.now() + IDLE_DEPARTURE_MS)).toEqual(ids(...Object.keys(users)));
    });

    it("is what a page tells of its user's input, as it comes over the socket", async () => {
        const arrived = Date.now();
        const [inputter, still] = [await makeUser(UserTypeEnumMap.Guest), await makeUser(UserTypeEnumMap.Guest)];
        const present = [await enter(inputter), await enter(still)];

        // A moment later only: a socket sending past its heartbeat's timeout by the clock takes itself for lost.
        vi.setSystemTime(arrived + 1);
        present[0].socket.emit("userInputSignal", encode(new UserInputSignal()));
        await until(() => contextOf(inputter)!.lastActedAt == Date.now());
        expect(idleAt(arrived + IDLE_DEPARTURE_MS)).toEqual([still]);
    });
});

describe("the page it is sent to", () => {
    it("says why, and leads back to the room it was in, or to the game", async () => {
        const response = await open(`${PAGE}/${HUB_ID}`);
        expect([response.status, response.headers.get("cache-control")]).toEqual([200, "no-store"]);
        const words = (await response.text()).replace(/\s+/g, " ");
        expect(words).toContain(`after ${IdleDepartureUtil.describeDelay()} without moving, chatting or building`);
        const returnPath = (html: string): string => /id="idleReturn" href="([^"]*)"/.exec(html)![1];
        expect(returnPath(words)).toBe(`/${HUB_ID}`);
        expect(returnPath(await (await open(PAGE)).text())).toBe("/");
        expect((await open(`${PAGE}/nowhere`)).status).toBe(404);
    });
});
