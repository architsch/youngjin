/**
 * Integration tests: what the server logs of how long people wait to get into a room (see ArrivalLogUtil), one line for
 * each room they come to, as serverMonitor.js reads it. The server's own sockets, on a loopback port, by a clock the test
 * moves.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import http from "http";
import { AddressInfo } from "net";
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

import { harness } from "../helpers/serverHarness";
// After the harness, whose mocks the modules these import must be given.
import AgentPresenceUtil from "../../../src/server/agent/util/agentPresenceUtil";
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import CookieUtil from "../../../src/server/networking/util/cookieUtil";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import RoomPickerUtil from "../../../src/server/room/util/roomPickerUtil";
import SocketsServer from "../../../src/server/sockets/socketsServer";
import UserContext from "../../../src/server/sockets/types/userContext";
import { GIT_COMMIT } from "../../../src/server/system/serverConstants";
import ServerUserManager from "../../../src/server/user/serverUserManager";
import UserSessionUtil from "../../../src/server/user/util/userSessionUtil";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import { TUTORIAL_SINGLE_PLAYER_MODE, UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";

const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const OTHER_HUB_ID = "hubBBBBBBBBBBBBBBBBB";
const COMPUTER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const PHONE = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";

// What every line says of whoever came, who are guests here, at a computer unless a test says otherwise.
const ABOUT = {build: GIT_COMMIT, userType: UserTypeEnumMap.Guest, mobile: false};
const PREFIX = "Arrival :: ";

let server: http.Server;
let base: string;
const sockets: Socket[] = [];

const later = (ms: number): void => { vi.setSystemTime(Date.now() + ms); };

// As vi.waitFor, which would move the clock.
async function until(condition: () => boolean): Promise<void>
{
    while (!condition())
        await new Promise(resolve => setTimeout(resolve, 5));
}

const arrivals = (): object[] => vi.mocked(console.log).mock.calls.map(([line]) => String(line))
    .filter(line => line.startsWith(PREFIX)).map(line => JSON.parse(line.slice(PREFIX.length)));

async function makeGuest(singlePlayerMode: string = ""): Promise<string>
{
    return (await DBUserUtil.createUser("someone", UserTypeEnumMap.Guest, "", singlePlayerMode)).data[0].id;
}

// A browser's connection, once its user is in a room: theirs on the server.
async function enter(userID: string, pageMs: unknown = 1000, userAgent: string = COMPUTER): Promise<UserContext>
{
    const numJoined = () => vi.mocked(UserSessionUtil.joinFirstRoom).mock.settledResults
        .filter(({type}) => type == "fulfilled").length;
    const numJoinedBefore = numJoined();
    sockets.push(io(base, {auth: {targetRoomID: "", pageMs}, transports: ["websocket"], reconnection: false, forceNew: true,
        extraHeaders: {"User-Agent": userAgent,
            Cookie: `${CookieUtil.getAuthTokenName()}=${jwt.sign(userID, process.env.JWT_SECRET_KEY!)}`}}));
    await until(() => numJoined() > numJoinedBefore);
    return ServerUserManager.getSocketUserContext(userID)!;
}

// The player's move, as its user's browser tells it.
function step(context: UserContext): void
{
    const {transform} = ServerUserManager.getPlayerObject(context.user.id)!;
    harness.updateObjectTransform({user: context.user, socketUserContext: context} as any,
        new ObjectTransform({...transform.pos, x: transform.pos.x + 0.1}, {...transform.dir}, {...UNIT_VEC3}));
}

describe("the log of how long people wait to get into a room", () => {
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
        harness.seedHub(OTHER_HUB_ID, 0);
    });

    afterEach(async () => {
        for (const socket of sockets.splice(0))
            socket.disconnect();
        await until(() => Object.keys(ServerUserManager.socketUserContexts).length == 0);
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it("tells what each part of it took, once the player takes its first step, and that alone", async () => {
        const {pickBestRoomID} = RoomPickerUtil;
        vi.spyOn(RoomPickerUtil, "pickBestRoomID").mockImplementation((...args) => {
            later(300);
            return pickBestRoomID(...args);
        });

        const context = await enter(await makeGuest(), 2345.6);
        later(4000);
        expect(arrivals()).toEqual([]);
        step(context);
        later(1000);
        step(context);

        expect(arrivals()).toEqual([{...ABOUT, pageMs: 2346, joinMs: 300, stepMs: 4000}]);
    });

    it("tells the wait for each room they go on to, no page or connection being waited for there", async () => {
        const context = await enter(await makeGuest());
        step(context);

        await ServerRoomManager.changeUserRoom(context, OTHER_HUB_ID, true, true, false);
        later(700);
        step(context);

        expect(arrivals()).toEqual([{...ABOUT, pageMs: 1000, joinMs: 0, stepMs: 0}, {...ABOUT, stepMs: 700}]);
    });

    it("tells how long those stayed who left before their first step, for another room or for good", async () => {
        const context = await enter(await makeGuest());
        later(5000);
        await ServerRoomManager.changeUserRoom(context, OTHER_HUB_ID, true, true, false);
        later(6000);
        sockets[0].disconnect();
        await until(() => arrivals().length > 1);

        expect(arrivals()).toEqual([{...ABOUT, pageMs: 1000, joinMs: 0, leftMs: 5000}, {...ABOUT, leftMs: 6000}]);
    });

    it("tells a page given up and opened again as two", async () => {
        const userID = await makeGuest();
        await enter(userID, 1000);
        later(9000);
        step(await enter(userID, 2000));

        expect(arrivals()).toEqual([{...ABOUT, pageMs: 1000, joinMs: 0, leftMs: 9000},
            {...ABOUT, pageMs: 2000, joinMs: 0, stepMs: 0}]);
    });

    it("waits for no step in a single-player room, which the server hears nothing of", async () => {
        const context = await enter(await makeGuest(TUTORIAL_SINGLE_PLAYER_MODE));
        expect(arrivals()).toEqual([{...ABOUT, pageMs: 1000, joinMs: 0}]);

        later(60000);
        await ServerRoomManager.changeUserRoom(context, HUB_ID, false, true, false);
        later(800);
        step(context);
        expect(arrivals().slice(1)).toEqual([{...ABOUT, stepMs: 800}]);
    });

    it("tells a phone from a computer", async () => {
        step(await enter(await makeGuest(), 1000, PHONE));
        expect(arrivals()).toEqual([{...ABOUT, mobile: true, pageMs: 1000, joinMs: 0, stepMs: 0}]);
    });

    it("leaves out a page's part that is no number", async () => {
        for (const pageMs of [null, "12", {}, [5], true])
            step(await enter(await makeGuest(), pageMs));
        expect(arrivals()).toEqual(Array(5).fill({...ABOUT, joinMs: 0, stepMs: 0}));
    });

    it("says nothing of AI agents, who wait for no loading", async () => {
        const {data} = await DBUserUtil.createUser("Bot-1", UserTypeEnumMap.Agent, "", "");
        const agent = (await AgentPresenceUtil.attend((await DBUserUtil.findUserById(data[0].id))!))!;
        step(agent);
        await ServerRoomManager.changeUserRoom(agent, OTHER_HUB_ID, true, true, false);
        await AgentPresenceUtil.leave(agent);
        expect(arrivals()).toEqual([]);
    });
});
