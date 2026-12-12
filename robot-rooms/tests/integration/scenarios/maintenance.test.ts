/**
 * Integration tests: the shutdown an admin starts and ends with the debug commands "shutdown on" and "shutdown off" (see
 * MaintenanceUtil) — who may, who is sent out and kept out (browsers, pages, calls, AI agents), what the pages let in are
 * told of it, the page that waits it out, what outlasts the server's run, and the commands as typed. The server's own
 * pages, calls and sockets, on a loopback port.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi, Mock } from "vitest";
import http from "http";
import path from "path";
import { EventEmitter } from "events";
import { AddressInfo } from "net";
import express, { Request, Response as ExpressResponse } from "express";
import bodyParser from "body-parser";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import { io, Socket } from "socket.io-client";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

// Analytics write to Firestore directly.
vi.mock("../../../src/server/analytics/serverAnalyticsManager", () => ({ default: {
    recordArrival: vi.fn(async () => {}),
    recordReturnVisit: vi.fn(async () => {}),
    recordMilestone: vi.fn(async () => {}),
} }));

// What the database keeps of a shutdown, and whether it can be reached (what is stored is the DB suite's).
const _stored = vi.hoisted(() => ({ on: false, reachable: true }));
vi.mock("../../../src/server/db/util/dbServerStateUtil", () => ({ default: {
    isUnderMaintenance: vi.fn(async () => _stored.reachable ? _stored.on : undefined),
    setUnderMaintenance: vi.fn(async (on: boolean) => {
        if (_stored.reachable)
            _stored.on = on;
        return _stored.reachable;
    }),
} }));

// The whole module as its default, as the server's bundle has it.
vi.mock("socket.io", async importOriginal => {
    const module = await importOriginal<typeof import("socket.io")>();
    return { ...module, default: module };
});

// The browser the commands are typed in.
vi.mock("../../../src/client/graphics/graphicsManager", async () => {
    const THREE = await import("three");
    const scene = new THREE.Scene();
    return { default: { getScene: () => scene } };
});
vi.mock("../../../src/client/app", () => ({ default: { getUser: vi.fn(), getCurrentRoom: vi.fn(), getEnv: vi.fn() } }));
vi.mock("../../../src/client/networking/client/socketsClient", () => ({ default: {} }));

import { harness } from "../helpers/serverHarness";
// After the harness, whose mocks the modules these import must be given.
import App from "../../../src/client/app";
import { notificationMessageObservable } from "../../../src/client/system/clientObservables";
import DebugCommandUtil from "../../../src/client/system/util/debugCommandUtil";
import AgentAccountUtil from "../../../src/server/agent/util/agentAccountUtil";
import DBServerStateUtil from "../../../src/server/db/util/dbServerStateUtil";
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import Router from "../../../src/server/networking/router/router";
import AddressUtil from "../../../src/server/networking/util/addressUtil";
import CookieUtil from "../../../src/server/networking/util/cookieUtil";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import SocketsServer from "../../../src/server/sockets/socketsServer";
import SocketUserContext from "../../../src/server/sockets/types/socketUserContext";
import { MAINTENANCE_HOLD_MS, MAINTENANCE_ROUTE_PATH,
    MAINTENANCE_WAIT_ROUTE_PATH } from "../../../src/server/system/serverConstants";
import MaintenanceUtil, { RESTORE_RETRY_MS } from "../../../src/server/system/util/maintenanceUtil";
import ServerLifecycleUtil from "../../../src/server/system/util/serverLifecycleUtil";
import ServerUserManager from "../../../src/server/user/serverUserManager";
import UserSessionUtil from "../../../src/server/user/util/userSessionUtil";
import { HUB_ROOM_ID_KEYWORD } from "../../../src/shared/system/sharedConstants";
import { UserType, UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import { MockSocket } from "../helpers/mockSocket";

// Room ids as Firestore makes them (twenty letters and digits).
const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const ROOM_ID = "roomCCCCCCCCCCCCCCCC";
const PAGE = `/${MAINTENANCE_ROUTE_PATH}`;
const WAIT = `/${MAINTENANCE_WAIT_ROUTE_PATH}`;
const BROWSER = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const LINK_PREVIEW = "facebookexternalhit/1.1";

const realFetch = globalThis.fetch;
let server: http.Server;
let base: string;

// Each from an address of its own, past the limits on what comes from one.
let addressCounter = 0;
const nextAddress = (): string => `10.1.${Math.floor(++addressCounter / 250)}.${addressCounter % 250}`;

const cookieOf = (userID: string): string =>
    `${CookieUtil.getAuthTokenName()}=${jwt.sign(userID, process.env.JWT_SECRET_KEY!)}`;
// What a user's browser sends with each request; nobody's, with no account yet, has no cookie.
const headersOf = (userID?: string, userAgent: string = BROWSER): Record<string, string> => ({"User-Agent": userAgent,
    "X-Forwarded-For": nextAddress(), ...(userID != undefined ? {Cookie: cookieOf(userID)} : {})});

async function open(address: string, userID?: string, userAgent?: string): Promise<Response>
{
    return await realFetch(`${base}${address}`, {redirect: "manual", headers: headersOf(userID, userAgent)});
}

async function call(route: string, userID?: string, data: object = {}): Promise<Response>
{
    return await realFetch(`${base}/api/${route}`, {method: "POST", redirect: "manual", body: JSON.stringify(data),
        headers: {...headersOf(userID), "Content-Type": "application/json"}});
}

async function shutDown(on: boolean, userID?: string): Promise<Response>
{
    return await call("user/shutdown", userID, {on});
}

async function makeUser(userType: UserType, userName: string = "someone"): Promise<string>
{
    return (await DBUserUtil.createUser(userName, userType, "", "")).data[0].id;
}

// What a browser in the game is told (see SocketsClient): the addresses to go to, being sent away or refused, and each
// time whether the game is shut to all but admins.
interface Browser { socket: Socket, sentTo: string[], told: boolean[] }
const browsers: Browser[] = [];

function connect(userID: string, targetRoomID: string = ""): Browser
{
    const socket = io(base, {extraHeaders: headersOf(userID), auth: {targetRoomID}, transports: ["websocket"],
        reconnection: false, forceNew: true});
    const browser: Browser = {socket, sentTo: [], told: []};
    socket.on("forceRedirect", (url: string) => browser.sentTo.push(url));
    socket.on("maintenance", (on: boolean) => browser.told.push(on));
    socket.on("connect_error", err => browser.sentTo.push(err.message));
    browsers.push(browser);
    return browser;
}

const roomOf = (userID: string): string | undefined => ServerRoomManager.currentRoomIDByUserID[userID];

async function enter(userID: string): Promise<Browser>
{
    const browser = connect(userID);
    await vi.waitFor(() => expect(roomOf(userID)).toBe(HUB_ID));
    return browser;
}

// The user's connection again, as a second one of theirs comes in on (see UserSessionUtil.admit).
async function connectAnew(userType: UserType): Promise<{socket: MockSocket, context: SocketUserContext}>
{
    const older = harness.connectUser({userType});
    await harness.joinRoom(older, HUB_ID);
    const socket = new MockSocket(older.user);
    return {socket, context: new SocketUserContext(socket as any)};
}

describe("a shutdown", () => {
    let admin: string;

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

    beforeEach(async () => {
        for (const method of ["log", "warn", "error", "trace"] as const)
            vi.spyOn(console, method).mockImplementation(() => {});
        harness.reset();
        harness.seedHub(HUB_ID);
        admin = await makeUser(UserTypeEnumMap.Admin, "admin");
    });

    afterEach(async () => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        for (const {socket} of browsers.splice(0))
            socket.disconnect();
        _stored.reachable = true;
        await MaintenanceUtil.set(false);
        vi.restoreAllMocks();
    });

    describe("who may start and end it", () => {
        it("is an admin's alone: from anyone else it changes nothing, either way", async () => {
            const formerAdmin = await makeUser(UserTypeEnumMap.Admin);
            (await DBUserUtil.findUserById(formerAdmin))!.userType = UserTypeEnumMap.Member;
            const others = [undefined, formerAdmin, await makeUser(UserTypeEnumMap.Guest),
                await makeUser(UserTypeEnumMap.Member), await makeUser(UserTypeEnumMap.Agent)];

            for (const other of others)
            {
                expect((await shutDown(true, other)).status).toBe(other == undefined ? 401 : 403);
                expect(MaintenanceUtil.isOn()).toBe(false);
            }

            expect((await shutDown(true, admin)).status).toBe(200);
            expect(MaintenanceUtil.isOn()).toBe(true);
            for (const other of others)
            {
                expect((await shutDown(false, other)).status).toBe(503);
                expect(MaintenanceUtil.isOn()).toBe(true);
            }
            expect((await shutDown(false, admin)).status).toBe(200);
            expect(MaintenanceUtil.isOn()).toBe(false);
        });

        it("takes a plain yes or no, which a form on another site could not send", async () => {
            for (const data of [{}, {on: null}, {on: 1}, {on: "true"}])
                expect((await call("user/shutdown", admin, data)).status).toBe(400);
            const form = await realFetch(`${base}/api/user/shutdown`, {method: "POST",
                body: new URLSearchParams({on: "true"}), headers: headersOf(admin)});
            expect(form.status).toBe(400);
            expect(MaintenanceUtil.isOn()).toBe(false);
        });
    });

    describe("the people in the game", () => {
        it("are sent to the page that waits it out, all but admins, each saved as they go", async () => {
            const [guest, member] = [await makeUser(UserTypeEnumMap.Guest), await makeUser(UserTypeEnumMap.Member)];
            const adminsBrowser = await enter(admin);
            const others = [await enter(guest), await enter(member)];

            await shutDown(true, admin);

            await vi.waitFor(() => expect(others.map(({socket}) => socket.connected)).toEqual([false, false]));
            const page = `${AddressUtil.getEnvDynamicURL()}${PAGE}`;
            expect(others.map(({sentTo}) => sentTo)).toEqual([[page], [page]]);
            await vi.waitFor(() => expect(harness.savedPlayerMetadataRecords.map(({userID}) => userID).sort())
                .toEqual([guest, member].sort()));
            expect(Object.keys(ServerRoomManager.roomRuntimeMemories[HUB_ID].participantUserNameByID)).toEqual([admin]);
            expect([adminsBrowser.socket.connected, adminsBrowser.sentTo]).toEqual([true, []]);
            expect(others.map(({told}) => told)).toEqual([[false], [false]]);
        });

        it("can't come in while it lasts, the room a page was for being kept in mind, though an admin can", async () => {
            const member = await makeUser(UserTypeEnumMap.Member);
            await MaintenanceUtil.set(true);

            const refused = [connect(member), connect(member, ROOM_ID), connect(member, "//elsewhere.com")];

            const page = `${AddressUtil.getEnvDynamicURL()}${PAGE}`;
            await vi.waitFor(() => expect(refused.map(({sentTo}) => sentTo))
                .toEqual([[page], [`${page}/${ROOM_ID}`], [page]]));
            await enter(admin);
            expect(roomOf(member)).toBeUndefined();

            await MaintenanceUtil.set(false);
            await enter(member);
        });

        it("are turned back at the door if it begins as they come in", async () => {
            const {socket, context} = await connectAnew(UserTypeEnumMap.Member);

            const admitted = UserSessionUtil.admit(context);
            void MaintenanceUtil.set(true);

            expect(await admitted).toBe(false);
            expect(socket.getEmitted("forceRedirect")).toEqual([`${AddressUtil.getEnvDynamicURL()}${PAGE}`]);
            expect(socket.connected).toBe(false);
            expect(ServerUserManager.hasUser(context.user.id)).toBe(false);

            const another = await connectAnew(UserTypeEnumMap.Admin);
            expect(await UserSessionUtil.admit(another.context)).toBe(true);
            expect(another.socket.connected).toBe(true);
        });

        it("are sent on to no room then", async () => {
            const member = await makeUser(UserTypeEnumMap.Member);
            await enter(member);
            const joining = vi.spyOn(UserSessionUtil, "joinFirstRoom");
            const changeUserRoom = ServerRoomManager.changeUserRoom;
            // Told of as the member's older connection is being ended, for the one they come in on.
            vi.spyOn(ServerRoomManager, "changeUserRoom").mockImplementationOnce(async (...args) => {
                void MaintenanceUtil.set(true);
                return await changeUserRoom(...args);
            });

            const {socket, sentTo} = connect(member);

            await vi.waitFor(() => expect([socket.connected, sentTo]).toEqual([false,
                [`${AddressUtil.getEnvDynamicURL()}${PAGE}`]]));
            expect(joining).not.toHaveBeenCalled();
            expect([roomOf(member), ServerUserManager.hasUser(member)]).toEqual([undefined, false]);
        });
    });

    describe("an admin's page", () => {
        it("is told whether it is on, as it connects and whenever that changes, whoever changed it", async () => {
            const here = await enter(admin);
            await shutDown(true, admin);
            await vi.waitFor(() => expect(here.told).toEqual([false, true]));

            const another = await makeUser(UserTypeEnumMap.Admin);
            const joining = await enter(another);
            await vi.waitFor(() => expect(joining.told).toEqual([true]));
            await shutDown(false, another);
            await vi.waitFor(() => expect([here.told, joining.told]).toEqual([[false, true, false], [true, false]]));
        });

        it("hears that it is over as it comes back, if its connection was down by then", async () => {
            await MaintenanceUtil.set(true);
            const {socket, told} = await enter(admin);
            await vi.waitFor(() => expect(told).toEqual([true]));

            socket.disconnect();
            await vi.waitFor(() => expect(roomOf(admin)).toBeUndefined());
            await shutDown(false, admin);
            socket.connect();

            await vi.waitFor(() => expect(told).toEqual([true, false]));
        });
    });

    describe("pages and calls", () => {
        it("sends every visitor to the maintenance page and back to where they were going, making no account", async () => {
            const member = await makeUser(UserTypeEnumMap.Member);
            vi.mocked(DBUserUtil.createUser).mockClear();
            await MaintenanceUtil.set(true);

            const turnedAway: [string, string][] = [];
            for (const visitor of [undefined, member])
            {
                for (const address of ["/", "/?ref=friend", `/${ROOM_ID}`, `/${ROOM_ID}?ref=a&to=%22%3E%2F%2Fb.com`,
                    `/${HUB_ROOM_ID_KEYWORD}`])
                {
                    const response = await open(address, visitor);
                    expect(response.status).toBe(302);
                    expect(response.headers.get("cache-control")).toBe("no-store");
                    expect(response.headers.get("set-cookie")).toBeNull();
                    turnedAway.push([address, response.headers.get("location")!]);
                }
            }
            expect(DBUserUtil.createUser).not.toHaveBeenCalled();

            for (const [address, sentTo] of turnedAway)
            {
                expect(sentTo).toBe(`${PAGE}${address.replace(/^\/(?=\?|$)/, "")}`);
                const response = await open(sentTo);
                expect([response.status, response.headers.get("cache-control")]).toEqual([200, "no-store"]);
                const html = await response.text();
                expect(/data-return-path="([^"]*)"/.exec(html)![1].replaceAll("&amp;", "&")).toBe(address);
            }
            await MaintenanceUtil.set(false);
            for (const [address, sentTo] of turnedAway)
                expect((await open(sentTo)).headers.get("location")).toBe(address);
        });

        it("says that the game is under temporary maintenance and will be back soon", async () => {
            await MaintenanceUtil.set(true);
            const words = (await (await open(PAGE)).text()).replace(/\s+/g, " ");
            expect(words).toContain("temporary maintenance and will be back soon");
            expect(words).toContain(`fetch("${WAIT}"`);
            expect(words).not.toContain("thingspool_env");
            expect((await open(`${PAGE}/nowhere`)).status).toBe(404);
        });

        it("shows the game to an admin, and its page to a link preview, as ever", async () => {
            await MaintenanceUtil.set(true);
            for (const address of ["/", `/${ROOM_ID}`])
            {
                const adminsPage = await open(address, admin);
                expect(adminsPage.status).toBe(200);
                expect(await adminsPage.text()).toContain("thingspool_env");
                const preview = await open(address, undefined, LINK_PREVIEW);
                expect(preview.status).toBe(200);
                expect(await preview.text()).toContain("<title>Robot Rooms");
            }
        });

        it("refuses a call from anyone but an admin, rather than sending it to a page", async () => {
            const member = await makeUser(UserTypeEnumMap.Member);
            const route = "room/get_hub_room_list_entries";
            expect((await call(route, member)).status).toBe(200);
            await MaintenanceUtil.set(true);
            for (const caller of [undefined, member])
                expect((await call(route, caller)).status).toBe(503);
            expect((await call(route, admin)).status).toBe(200);
        });
    });

    describe("the page's wait", () => {
        // A question the server holds, its answer told apart from a real one's only by never leaving the server.
        function holdQuestion()
        {
            const res = Object.assign(new EventEmitter(), {set: vi.fn(), status: vi.fn().mockReturnThis(),
                send: vi.fn(), json: vi.fn()});
            MaintenanceUtil.serveWait({} as Request, res as unknown as ExpressResponse);
            return res;
        }

        it("ends the moment the shutdown does, for everyone waiting", async () => {
            await shutDown(true, admin);
            let numAnswered = 0;
            const waits = Array.from({length: 3}, async () => {
                const response = await open(WAIT);
                ++numAnswered;
                return [response.headers.get("cache-control"), await response.json()];
            });
            await new Promise(resolve => setTimeout(resolve, 50));
            expect(numAnswered).toBe(0);

            await shutDown(false, admin);
            expect(await Promise.all(waits)).toEqual(waits.map(() => ["no-store", {over: true}]));
            // One that asks only now has nothing left to wait for.
            expect(await (await open(WAIT)).json()).toEqual({over: true});
        });

        it("is asked anew after a while, so that no connection has to last as long as the shutdown", async () => {
            await MaintenanceUtil.set(true);
            vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
            const question = holdQuestion();

            vi.advanceTimersByTime(MAINTENANCE_HOLD_MS - 1);
            expect(question.json).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1);
            expect(question.json).toHaveBeenCalledExactlyOnceWith({over: false});

            await MaintenanceUtil.set(false);
            expect(question.json).toHaveBeenCalledTimes(1);
        });

        it("is let go of with the page that was closed on it", async () => {
            await MaintenanceUtil.set(true);
            const question = holdQuestion();
            question.emit("close");
            await MaintenanceUtil.set(false);
            expect(question.json).not.toHaveBeenCalled();
        });

        it("doesn't hold up the server's own stopping, nor end with it", async () => {
            await MaintenanceUtil.set(true);
            const question = holdQuestion();
            vi.spyOn(ServerLifecycleUtil, "isShuttingDown").mockReturnValue(true);

            MaintenanceUtil.releaseWaitingPages();

            expect(question.json).toHaveBeenCalledExactlyOnceWith({over: false});
            expect((await open(WAIT)).status).toBe(503);
        });
    });

    describe("AI agents", () => {
        const clients: Client[] = [];

        afterEach(async () => {
            for (const client of clients.splice(0))
                await client.close();
        });

        async function play(key: string): Promise<(tool: string, args?: Record<string, unknown>) => Promise<any>>
        {
            const client = new Client({name: "test-agent", version: "1.0.0"});
            await client.connect(new StreamableHTTPClientTransport(new URL("/mcp", base),
                {requestInit: {headers: {Authorization: `Bearer ${key}`}}}));
            clients.push(client);
            return async (tool, args = {}) => {
                const result: any = await client.callTool({name: tool, arguments: args});
                return {...JSON.parse(result.content[0].text), refused: result.isError === true};
            };
        }

        async function register(name: string): Promise<{id: string, key: string}>
        {
            const result = await AgentAccountUtil.register(name, undefined, nextAddress(), "test-agent");
            if ("error" in result)
                throw new Error(result.error);
            return {id: (await AgentAccountUtil.findByKey(result.key))!.id!, key: result.key};
        }

        it("leave, and are told to come back later with the key they have, none being taken on meanwhile", async () => {
            const {id, key} = await register("Bot-1");
            const use = await play(key);
            expect((await use("look")).you.name).toBe("Bot-1");
            expect(roomOf(id)).toBe(HUB_ID);

            await shutDown(true, admin);

            await vi.waitFor(() => expect([roomOf(id), ServerUserManager.hasUser(id)]).toEqual([undefined, false]));
            vi.mocked(DBUserUtil.updateLastLogin).mockClear();
            for (const tool of ["look", "inventory", "new_key", "leave"])
            {
                const answer = await use(tool);
                expect(answer.refused).toBe(true);
                expect(answer.error).toMatch(/closed for maintenance.*try again later, with the same key/);
            }
            const registering = await use("register", {name: "Bot-2"});
            expect(registering.refused).toBe(true);
            expect(registering.error).toMatch(/closed for maintenance.*try again later/);
            expect(roomOf(id)).toBeUndefined();
            // Turned away before it counts as a visit.
            expect(DBUserUtil.updateLastLogin).not.toHaveBeenCalled();

            await shutDown(false, admin);
            expect((await use("look")).you.name).toBe("Bot-1");
            expect((await use("register", {name: "Bot-2"})).refused).toBe(false);
        });

        it("are told so too if it begins as they arrive, at the door or on the way to their room", async () => {
            const joining = vi.spyOn(UserSessionUtil, "joinFirstRoom");
            // Told of as each arrival begins, and as its room is about to take it in.
            for (const [name, step, isSentOn] of [["Bot-1", DBUserUtil.updateLastLogin, false],
                ["Bot-2", DBUserUtil.lookUpUserById, true]] as const)
            {
                joining.mockClear();
                const {id, key} = await register(name);
                const use = await play(key);
                const original = (step as Mock).getMockImplementation() as (...args: unknown[]) => Promise<unknown>;
                (step as Mock).mockImplementationOnce(async (...args: unknown[]) => {
                    void MaintenanceUtil.set(true);
                    SocketsServer.applyMaintenance();
                    return await original(...args);
                });

                expect((await use("look")).error).toMatch(/closed for maintenance/);

                expect(MaintenanceUtil.isOn()).toBe(true);
                expect(joining).toHaveBeenCalledTimes(isSentOn ? 1 : 0);
                expect([roomOf(id), ServerUserManager.hasUser(id)]).toEqual([undefined, false]);
                await MaintenanceUtil.set(false);
                expect((await use("look")).you.name).toBe(name);
            }
        });

        it("aren't left waiting on a walk it cuts short", async () => {
            const {id, key} = await register("Bot-1");
            const use = await play(key);
            const {you} = await use("look");

            const walking = use("walk_to", {row: 1, column: 1});
            await vi.waitFor(async () => expect((await use("look")).you.at).not.toEqual(you.at), {timeout: 10_000});
            await shutDown(true, admin);

            expect((await walking).outcome).toBe("interrupted");
            expect(roomOf(id)).toBeUndefined();
        });
    });

    describe("what the server remembers of it", () => {
        it("outlasts its run, the next waiting for as long as it can't be read", async () => {
            _stored.on = true;
            _stored.reachable = false;
            vi.mocked(DBServerStateUtil.isUnderMaintenance).mockClear();
            vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
            let restored = false;
            const restoring = MaintenanceUtil.restore().then(() => { restored = true; });

            await vi.advanceTimersByTimeAsync(2 * RESTORE_RETRY_MS);
            expect(DBServerStateUtil.isUnderMaintenance).toHaveBeenCalledTimes(3);
            expect(restored).toBe(false);

            _stored.reachable = true;
            await vi.advanceTimersByTimeAsync(RESTORE_RETRY_MS);
            await restoring;
            expect(MaintenanceUtil.isOn()).toBe(true);

            _stored.on = false;
            await MaintenanceUtil.restore();
            expect(MaintenanceUtil.isOn()).toBe(false);
        });

        it("is what was asked for last, however long the writes take", async () => {
            vi.mocked(DBServerStateUtil.setUnderMaintenance).mockImplementationOnce(async on => {
                await new Promise(resolve => setTimeout(resolve, 20));
                _stored.on = on;
                return true;
            });
            const changes = [MaintenanceUtil.set(true), MaintenanceUtil.set(false)];
            expect(MaintenanceUtil.isOn()).toBe(false);
            expect(await Promise.all(changes)).toEqual([true, true]);
            expect([MaintenanceUtil.isOn(), _stored.on]).toEqual([false, false]);
        });
    });

    describe("the debug commands", () => {
        // Types a command into the debug panel of the user's browser, whose calls carry its cookie, and returns what it
        // says. believedType: what the browser was made to take its user for.
        async function type(command: string, userID: string, believedType?: UserType): Promise<string>
        {
            const user = (await DBUserUtil.findUserById(userID))!;
            (App.getUser as Mock).mockReturnValue({...user, userType: believedType ?? user.userType});
            (App.getEnv as Mock).mockReturnValue({rest_api_server_url: base});
            vi.stubGlobal("fetch", vi.fn((url: string, init: RequestInit) => realFetch(url,
                {...init, headers: {...init.headers as Record<string, string>, ...headersOf(userID)}})));
            notificationMessageObservable.set("");
            DebugCommandUtil.run(command);
            await vi.waitFor(() => expect(notificationMessageObservable.peek()).not.toBe(""));
            return notificationMessageObservable.peek()!;
        }

        it("shut the game and open it again for an admin, in any case, sending everyone else out", async () => {
            const member = await makeUser(UserTypeEnumMap.Member);
            const {sentTo} = await enter(member);

            expect(await type(" Shutdown ON ", admin)).toBe("Shutdown is on: only admins can play.");
            expect([MaintenanceUtil.isOn(), _stored.on]).toEqual([true, true]);
            await vi.waitFor(() => expect(sentTo).toEqual([`${AddressUtil.getEnvDynamicURL()}${PAGE}`]));

            expect(await type("shutdown off", admin)).toBe("Shutdown is off: everyone can play.");
            expect([MaintenanceUtil.isOn(), _stored.on]).toEqual([false, false]);
        });

        it("do nothing for anyone else, not even in a browser made to take them for an admin", async () => {
            for (const userType of [UserTypeEnumMap.Guest, UserTypeEnumMap.Member])
            {
                const other = await makeUser(userType);
                for (const on of [true, false])
                {
                    await MaintenanceUtil.set(!on);
                    const command = `shutdown ${on ? "on" : "off"}`;
                    expect(await type(command, other)).toMatch(/only an admin/i);
                    expect(fetch).not.toHaveBeenCalled();
                    expect(await type(command, other, UserTypeEnumMap.Admin)).toBe(`Failed to turn the shutdown ${on ? "on" : "off"}.`);
                    expect(fetch).toHaveBeenCalledTimes(1);
                    expect(MaintenanceUtil.isOn()).toBe(!on);
                }
            }
        });

        it("work with the database out of reach too, and say that a restart would undo it", async () => {
            _stored.reachable = false;
            expect(await type("shutdown on", admin)).toMatch(/^Shutdown is on.*a restart of the server would undo it/);
            expect([MaintenanceUtil.isOn(), _stored.on]).toEqual([true, false]);
        });
    });
});
