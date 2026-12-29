/**
 * What the server logs of how long people wait to get into a room (see ArrivalLogUtil), one line for each room they
 * come to, of how far they get in the tutorial, and of what comes of the newcomers of its A/B test (see NewcomerLogUtil),
 * as serverMonitor.js reads them. The server's own sockets, on a loopback port, by a clock the test moves.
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
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import CookieUtil from "../../../src/server/networking/util/cookieUtil";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import RoomPickerUtil from "../../../src/server/room/util/roomPickerUtil";
import SocketsServer from "../../../src/server/sockets/socketsServer";
import UserContext from "../../../src/server/sockets/types/userContext";
import { GIT_COMMIT, NEWCOMER_VISIT_GAP_MS } from "../../../src/server/system/serverConstants";
import ServerUserManager from "../../../src/server/user/serverUserManager";
import NewcomerSplitUtil from "../../../src/server/user/util/newcomerSplitUtil";
import UserSessionUtil from "../../../src/server/user/util/userSessionUtil";
import UserSignalDispatchUtil from "../../../src/server/user/util/userSignalDispatchUtil";
import EncodingUtil from "../../../src/shared/networking/util/encodingUtil";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import { TUTORIAL_STEPS } from "../../../src/shared/singlePlayer/types/tutorialStep";
import TutorialStepSignal from "../../../src/shared/singlePlayer/types/tutorialStepSignal";
import { TUTORIAL_SINGLE_PLAYER_MODE, UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";

const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const OTHER_HUB_ID = "hubBBBBBBBBBBBBBBBBB";
const COMPUTER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

const SCRIPTED = COMPUTER.replace("Chrome", "HeadlessChrome");

// What every line says of whoever came, who are guests here, at a computer unless a test says otherwise.
const ABOUT = {build: GIT_COMMIT, userType: UserTypeEnumMap.Guest, mobile: false, automated: false};

let server: http.Server;
let base: string;
const sockets: Socket[] = [];

// When the next test starts, by the clock they move: long after the last one ended, since the newcomers' log goes by users'
// ids, which every test starts over.
let startsAt = Date.now();

const later = (ms: number): void => { vi.setSystemTime(Date.now() + ms); };

// As vi.waitFor, which would move the clock.
async function until(condition: () => boolean): Promise<void>
{
    while (!condition())
        await new Promise(resolve => setTimeout(resolve, 5));
}

const logged = (prefix: string): object[] => vi.mocked(console.log).mock.calls.map(([line]) => String(line))
    .filter(line => line.startsWith(prefix)).map(line => JSON.parse(line.slice(prefix.length)));
const arrivals = (): object[] => logged("Arrival :: ");
const tutorials = (): object[] => logged("Tutorial :: ");
const newcomers = (): object[] => logged("Newcomer :: ");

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

// A new guest in the tutorial, whose page tells its first so many steps.
async function enterTutorial(numSteps: number): Promise<UserContext>
{
    vi.spyOn(NewcomerSplitUtil, "getStart").mockReturnValue("tutorial");
    const context = await enter(await makeGuest(TUTORIAL_SINGLE_PLAYER_MODE));
    for (let step = 0; step < numSteps; ++step)
    {
        const bufferState = EncodingUtil.startEncoding();
        new TutorialStepSignal(step).encode(bufferState);
        await UserSignalDispatchUtil.dispatch(context, "tutorialStepSignal", EncodingUtil.endEncoding(bufferState));
    }
    return context;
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
        vi.setSystemTime(startsAt);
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
        startsAt = Date.now() + 2 * NEWCOMER_VISIT_GAP_MS;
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

    it("tells how far they got in the tutorial, and how they left it", async () => {
        const finisher = await enterTutorial(TUTORIAL_STEPS.length);
        later(1000);
        await ServerRoomManager.changeUserRoom(finisher, HUB_ID, false, false, false);
        const skipper = await enterTutorial(1);
        await UserSignalDispatchUtil.dispatch(skipper, "userInputSignal", new ArrayBuffer(0));
        later(2000);
        await ServerRoomManager.changeUserRoom(skipper, HUB_ID, false, false, false);
        const leaver = await enterTutorial(0);
        later(3000);
        sockets[2].disconnect();
        await until(() => tutorials().length > 2);

        expect(tutorials()).toMatchObject([
            {...ABOUT, userID: finisher.user.id, end: "finished", step: TUTORIAL_STEPS.at(-1),
                stepNumber: TUTORIAL_STEPS.length, stayedMs: 1000},
            {...ABOUT, userID: skipper.user.id, end: "skipped", step: TUTORIAL_STEPS[0], stepNumber: 1, stayedMs: 2000,
                acted: true},
            {...ABOUT, userID: leaver.user.id, end: "left", stepNumber: 0, stayedMs: 3000, acted: false},
        ]);
    });

    it("tells what came of a newcomer each time they leave, a visit soon gone on with being the same one", async () => {
        const input = async (context: UserContext) =>
            await UserSignalDispatchUtil.dispatch(context, "userInputSignal", new ArrayBuffer(0));
        vi.spyOn(NewcomerSplitUtil, "getStart").mockReturnValueOnce("hub").mockReturnValue(undefined);
        const userID = await makeGuest(TUTORIAL_SINGLE_PLAYER_MODE);
        const newcomer = {build: GIT_COMMIT, mobile: false, automated: true, start: "hub", userID,
            arrivedAt: new Date().toISOString(), roomMs: 0};

        const context = await enter(userID, 1000, SCRIPTED);
        later(3000);
        await input(context);
        sockets[0].disconnect();
        await until(() => newcomers().length > 0);
        later(NEWCOMER_VISIT_GAP_MS);
        await input(await enter(userID, 1000, SCRIPTED));
        sockets[1].disconnect();
        await until(() => newcomers().length > 1);

        expect(newcomers()).toMatchObject([{...newcomer, inputMs: 3000},
            {...newcomer, inputMs: 3000 + NEWCOMER_VISIT_GAP_MS}]);
    });
});
