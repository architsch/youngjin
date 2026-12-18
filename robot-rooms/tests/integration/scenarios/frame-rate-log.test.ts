/**
 * Integration tests: what the server logs of a page's word that its frame rate has stayed too low (see FrameRateLogUtil),
 * one line a report, as serverMonitor.js reads it: when, where and on what, with all the page tells. The server's own
 * sockets, on a loopback port, by a clock the test moves. When a page tells it is frame-rate-report.test.ts's.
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
import SocketsServer from "../../../src/server/sockets/socketsServer";
import UserContext from "../../../src/server/sockets/types/userContext";
import { GIT_COMMIT } from "../../../src/server/system/serverConstants";
import ServerUserManager from "../../../src/server/user/serverUserManager";
import UserAgentUtil from "../../../src/server/user/util/userAgentUtil";
import UserSessionUtil from "../../../src/server/user/util/userSessionUtil";
import UserSignalDispatchUtil from "../../../src/server/user/util/userSignalDispatchUtil";
import SignalTypeConfigMap from "../../../src/shared/networking/maps/signalTypeConfigMap";
import EncodingUtil from "../../../src/shared/networking/util/encodingUtil";
import { TUTORIAL_SINGLE_PLAYER_MODE } from "../../../src/shared/system/sharedConstants";
import FrameRateReportSignal from "../../../src/shared/user/types/frameRateReportSignal";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";

const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const LAPTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 " +
    "Safari/537.36 Edg/140.0.0.0";
const PHONE = "Mozilla/5.0 (Linux; Android 13; SM-A245N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 " +
    "Mobile Safari/537.36";
const PREFIX = "Low frame rate :: ";
const INTERVAL_MS = SignalTypeConfigMap.getConfigByType("frameRateReportSignal").minClientToServerSendInterval;

type Report = ConstructorParameters<typeof FrameRateReportSignal>[0];

// What a page tells, as it comes over the wire.
const REPORT: Report = {fps: 9, longestFrameMs: 412, busyMs: 23, slowSeconds: 75, resolutionPercent: 50, drawCalls: 187,
    triangles: 64321, editing: true, automated: false, batteryPercent: 18, charging: false,
    renderer: "ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)"};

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

const lines = (): {[key: string]: unknown}[] => vi.mocked(console.log).mock.calls.map(([line]) => String(line))
    .filter(line => line.startsWith(PREFIX)).map(line => JSON.parse(line.slice(PREFIX.length)));

async function makeGuest(singlePlayerMode: string = ""): Promise<string>
{
    return (await DBUserUtil.createUser("someone", UserTypeEnumMap.Guest, "", singlePlayerMode)).data[0].id;
}

// A browser's connection, once its user is in a room: theirs on the server.
async function enter(userID: string, userAgent: string = LAPTOP): Promise<UserContext>
{
    const numJoined = () => vi.mocked(UserSessionUtil.joinFirstRoom).mock.settledResults
        .filter(({type}) => type == "fulfilled").length;
    const numJoinedBefore = numJoined();
    sockets.push(io(base, {auth: {targetRoomID: ""}, transports: ["websocket"], reconnection: false, forceNew: true,
        extraHeaders: {"User-Agent": userAgent,
            Cookie: `${CookieUtil.getAuthTokenName()}=${jwt.sign(userID, process.env.JWT_SECRET_KEY!)}`}}));
    await until(() => numJoined() > numJoinedBefore);
    return ServerUserManager.getSocketUserContext(userID)!;
}

function encode(report: Report): ArrayBuffer
{
    const bufferState = EncodingUtil.startEncoding();
    new FrameRateReportSignal(report).encode(bufferState);
    return EncodingUtil.endEncoding(bufferState);
}

const tell = (context: UserContext, report: Report = REPORT): Promise<boolean> =>
    UserSignalDispatchUtil.dispatch(context, "frameRateReportSignal", encode(report));

describe("the log of pages whose frame rate stayed too low", () => {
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
        for (const socket of sockets.splice(0))
            socket.disconnect();
        await until(() => Object.keys(ServerUserManager.socketUserContexts).length == 0);
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it("tells of a page's report as it comes over its connection: when, where, on what, and all the page told", async () => {
        const userID = await makeGuest();
        await enter(userID);
        vi.setSystemTime(new Date("2026-12-18T03:30:00.000Z"));
        sockets[0].emit("frameRateReportSignal", encode(REPORT));
        await until(() => lines().length > 0);

        expect(lines()).toEqual([{at: "2026-12-18T03:30:00.000Z", build: GIT_COMMIT, userID,
            userType: UserTypeEnumMap.Guest, device: "desktop", browser: "edge", roomID: HUB_ID, people: 1, ...REPORT}]);
    });

    it("leaves out what the page could not tell, and tells a phone from a computer", async () => {
        const context = await enter(await makeGuest(), PHONE);
        expect(await tell(context, {...REPORT, batteryPercent: undefined, charging: undefined})).toBe(true);

        const {batteryPercent, charging, ...told} = REPORT;
        expect(lines()).toEqual([expect.objectContaining({device: "android", browser: "chrome", ...told})]);
        expect(lines()[0]).not.toHaveProperty("batteryPercent");
        expect(lines()[0]).not.toHaveProperty("charging");
    });

    it("tells a single-player page's mode in place of a room, which the server holds nothing of", async () => {
        const context = await enter(await makeGuest(TUTORIAL_SINGLE_PLAYER_MODE));
        expect(await tell(context)).toBe(true);

        expect(lines()).toEqual([expect.objectContaining({mode: TUTORIAL_SINGLE_PLAYER_MODE})]);
        expect(lines()[0]).not.toHaveProperty("roomID");
        expect(lines()[0]).not.toHaveProperty("people");
    });

    it("cuts the GPU's name a page gives to its most", async () => {
        const context = await enter(await makeGuest());
        const renderer = "x".repeat(2 * FrameRateReportSignal.MAX_RENDERER_LENGTH);
        expect(await tell(context, {...REPORT, renderer})).toBe(true);

        expect(lines()[0].renderer).toBe(renderer.slice(0, FrameRateReportSignal.MAX_RENDERER_LENGTH));
    });

    it.skipIf(INTERVAL_MS < 1)("takes a report from a page at most once in the signal's interval, keeping a flood out of " +
        "the log", async () => {
        const context = await enter(await makeGuest());
        expect(await tell(context)).toBe(true);
        later(INTERVAL_MS - 1);
        expect(await tell(context)).toBe(false);
        later(1);
        expect(await tell(context)).toBe(true);

        expect(lines()).toHaveLength(2);
    });

    it("is no sign of the user doing anything, as a page left open draws frames all the same", async () => {
        const context = await enter(await makeGuest());
        const actedAt = context.lastActedAt;
        later(1000);
        expect(await tell(context)).toBe(true);

        expect(lines()).toHaveLength(1);
        expect(context.lastActedAt).toBe(actedAt);
    });

    it("takes none from an AI agent, which draws no frames", async () => {
        const {data} = await DBUserUtil.createUser("Bot-1", UserTypeEnumMap.Agent, "", "");
        const agent = (await AgentPresenceUtil.attend((await DBUserUtil.findUserById(data[0].id))!))!;
        expect(await tell(agent)).toBe(false);
        await AgentPresenceUtil.leave(agent);

        expect(lines()).toEqual([]);
    });
});

describe("a page's device and browser, as logs name them", () => {
    it("names the browser itself, not those it is built on, which its User-Agent names too", () => {
        const pages: [string, string, string][] = [
            [LAPTOP, "desktop", "edge"],
            [PHONE, "android", "chrome"],
            ["Mozilla/5.0 (Linux; Android 13; SM-A245N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 " +
                "Chrome/115.0.0.0 Mobile Safari/537.36", "android", "samsung"],
            ["Mozilla/5.0 (Linux; Android 13; SM-A245N Build/TP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) " +
                "Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36;KAKAOTALK 2410610", "android", "kakaotalk"],
            ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 " +
                "Whale/4.33.325.17 Safari/537.36", "desktop", "whale"],
            ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 " +
                "Safari/537.36 OPR/125.0.0.0", "desktop", "opera"],
            ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0", "desktop", "firefox"],
            ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) " +
                "CriOS/140.0.0.0 Mobile/15E148 Safari/604.1", "ios", "chrome"],
            ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) " +
                "Version/18.6 Mobile/15E148 Safari/604.1", "ios", "safari"],
            ["curl/8.7.1", "desktop", "other"],
        ];
        for (const [userAgent, device, browser] of pages)
        {
            expect(UserAgentUtil.getDevice(userAgent), userAgent).toBe(device);
            expect(UserAgentUtil.getBrowser(userAgent), userAgent).toBe(browser);
        }
    });
});
