/**
 * Integration tests: an admin kicking a user out of the game and keeping the blacklist (see KickOutUtil and
 * BlacklistUtil) — who may, who is sent out and kept out (browsers, pages, calls, AI agents) and for how long, what
 * outlasts the server's run, the error page it leads to and going back from there, and what an admin is told of a user.
 * The server's own pages, calls and sockets, on a loopback port.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi, Mock } from "vitest";
import http from "http";
import path from "path";
import vm from "vm";
import { AddressInfo } from "net";
import express from "express";
import bodyParser from "body-parser";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import { io, Socket } from "socket.io-client";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import BlacklistedUser from "../../../src/shared/user/types/blacklistedUser";

// Analytics write to Firestore directly.
vi.mock("../../../src/server/analytics/serverAnalyticsManager", () => ({ default: {
    recordArrival: vi.fn(async () => {}),
    recordReturnVisit: vi.fn(async () => {}),
    recordMilestone: vi.fn(async () => {}),
} }));

// What the database keeps of the blacklist, and whether it can be reached (what is stored is the DB suite's).
const _stored = vi.hoisted(() => ({ users: [] as BlacklistedUser[], reachable: true }));
vi.mock("../../../src/server/db/util/dbServerStateUtil", () => ({ default: {
    getBlacklist: vi.fn(async () => _stored.reachable ? _stored.users : undefined),
    setBlacklist: vi.fn(async (users: BlacklistedUser[]) => {
        if (_stored.reachable)
            _stored.users = users;
        return _stored.reachable;
    }),
} }));

// The whole module as its default, as the server's bundle has it.
vi.mock("socket.io", async importOriginal => {
    const module = await importOriginal<typeof import("socket.io")>();
    return { ...module, default: module };
});

// The browser of the admin.
vi.mock("../../../src/client/app", () => ({ default: { getEnv: vi.fn() } }));

import { harness } from "../helpers/serverHarness";
// After the harness, whose mocks the modules these import must be given.
import App from "../../../src/client/app";
import UserAPIClient from "../../../src/client/networking/client/userAPIClient";
import { notificationMessageObservable } from "../../../src/client/system/clientObservables";
import PageLeaveUtil from "../../../src/client/system/util/pageLeaveUtil";
import UserDetailsUtil from "../../../src/client/ui/util/userDetailsUtil";
import UserModerationUtil from "../../../src/client/ui/util/userModerationUtil";
import AgentAccountUtil from "../../../src/server/agent/util/agentAccountUtil";
import DBServerStateUtil from "../../../src/server/db/util/dbServerStateUtil";
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import Router from "../../../src/server/networking/router/router";
import AddressUtil from "../../../src/server/networking/util/addressUtil";
import CookieUtil from "../../../src/server/networking/util/cookieUtil";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import SocketsServer from "../../../src/server/sockets/socketsServer";
import SocketUserContext from "../../../src/server/sockets/types/socketUserContext";
import { AGENT_KICKED_OUT_MS } from "../../../src/server/system/serverConstants";
import { RESTORE_RETRY_MS } from "../../../src/server/system/util/maintenanceUtil";
import ServerUserManager from "../../../src/server/user/serverUserManager";
import BlacklistUtil from "../../../src/server/user/util/blacklistUtil";
import SeatHoldUtil from "../../../src/server/user/util/seatHoldUtil";
import UserSessionUtil from "../../../src/server/user/util/userSessionUtil";
import { UserType, UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import { createMockUser } from "../helpers/mockUser";
import { MockSocket } from "../helpers/mockSocket";

// Room ids as Firestore makes them (twenty letters and digits).
const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const ROOM_ID = "roomCCCCCCCCCCCCCCCC";
// The page any failed connection leads to, and what a browser sent there by a kick or the blacklist is told.
const PAGE_URL = AddressUtil.getErrorPageURL("auth-failure");
const SENT_AWAY = {url: PAGE_URL, noReturn: true};
const ANY_CALL = "room/get_hub_room_list_entries";
const BROWSER = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

const realFetch = globalThis.fetch;
let server: http.Server;
let base: string;

// Each from an address of its own, past the limits on what comes from one.
let addressCounter = 0;
const nextAddress = (): string => `10.2.${Math.floor(++addressCounter / 250)}.${addressCounter % 250}`;

const cookieOf = (userID: string): string =>
    `${CookieUtil.getAuthTokenName()}=${jwt.sign(userID, process.env.JWT_SECRET_KEY!)}`;
// What a user's browser sends with each request; nobody's, with no account yet, has no cookie.
const headersOf = (userID?: string): Record<string, string> => ({"User-Agent": BROWSER,
    "X-Forwarded-For": nextAddress(), ...(userID != undefined ? {Cookie: cookieOf(userID)} : {})});

async function open(address: string, userID?: string): Promise<Response>
{
    return await realFetch(`${base}${address}`, {redirect: "manual", headers: headersOf(userID)});
}

async function call(route: string, userID?: string, data: object = {}): Promise<Response>
{
    return await realFetch(`${base}/api/${route}`, {method: "POST", redirect: "manual", body: JSON.stringify(data),
        headers: {...headersOf(userID), "Content-Type": "application/json"}});
}

async function makeUser(userType: UserType, userName: string): Promise<string>
{
    return (await DBUserUtil.createUser(userName, userType, "", "")).data[0].id;
}

// A page of the game in someone's browser, by the name it goes by, and where it is told to go (see SocketsClient), being
// sent away or refused.
interface Browser { socket: Socket, page: string, sentTo: {url: string, noReturn?: boolean}[] }
const browsers: Browser[] = [];
let pageCounter = 0;

// The game opened anew, unless it is a page connecting again.
function connect(userID: string, page: string = `page-${++pageCounter}`): Browser
{
    const socket = io(base, {extraHeaders: headersOf(userID), auth: {targetRoomID: "", page},
        transports: ["websocket"], reconnection: false, forceNew: true});
    const browser: Browser = {socket, page, sentTo: []};
    socket.on("forceRedirect", (url: string, noReturn: boolean) => browser.sentTo.push({url, noReturn}));
    socket.on("connect_error", (err: Error & {data?: {noReturn?: boolean}}) =>
        browser.sentTo.push({url: err.message, noReturn: err.data?.noReturn}));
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

async function hasLeft(userID: string): Promise<void>
{
    await vi.waitFor(() => expect([roomOf(userID), ServerUserManager.hasUser(userID)]).toEqual([undefined, false]));
}

async function expectRefused(userID: string, page?: string): Promise<void>
{
    const {sentTo} = connect(userID, page);
    await vi.waitFor(() => expect(sentTo).toEqual([SENT_AWAY]));
}

async function expectTurnedAway(userID: string): Promise<void>
{
    for (const address of ["/", `/${ROOM_ID}`])
    {
        const response = await open(address, userID);
        expect([response.status, response.headers.get("location"), response.headers.get("cache-control")])
            .toEqual([302, PAGE_URL, "no-store"]);
    }
    expect((await call(ANY_CALL, userID)).status).toBe(403);
    await expectRefused(userID);
}

const clients: Client[] = [];

async function play(key: string): Promise<(tool: string, args?: Record<string, unknown>) => Promise<any>>
{
    const client = new Client({name: "test-agent", version: "1.0.0"});
    await client.connect(new StreamableHTTPClientTransport(new URL("/mcp", base),
        {requestInit: {headers: {Authorization: `Bearer ${key}`, "X-Forwarded-For": nextAddress()}}}));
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

describe("kicking out and the blacklist", () => {
    let admin: string;

    const kickOut = async (userID: string, blacklisting: boolean = false): Promise<Response> =>
        await call("user/kick_out", admin, {userID, blacklisting});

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
        Object.assign(_stored, {users: [], reachable: true});
        harness.reset();
        harness.seedHub(HUB_ID);
        admin = await makeUser(UserTypeEnumMap.Admin, "admin");
    });

    afterEach(async () => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        for (const {socket} of browsers.splice(0))
            socket.disconnect();
        for (const client of clients.splice(0))
            await client.close();
        vi.restoreAllMocks();
    });

    it("are an admin's alone, as a user's details are", async () => {
        const member = await makeUser(UserTypeEnumMap.Member, "member");
        const {socket} = await enter(member);
        const requests: [string, object][] = [["user/details", {userID: member}], ["user/blacklist", {}],
            ["user/kick_out", {userID: member, blacklisting: true}], ["user/blacklist_add", {userName: "member"}],
            ["user/blacklist_remove", {userID: member}]];
        const others = [undefined, await makeUser(UserTypeEnumMap.Guest, "guest"),
            await makeUser(UserTypeEnumMap.Member, "other")];

        for (const [route, data] of requests)
        {
            for (const other of others)
                expect((await call(route, other, data)).status, route).toBe(other == undefined ? 401 : 403);
        }
        expect([socket.connected, BlacklistUtil.getUsers()]).toEqual([true, []]);
        for (const [route, data] of requests)
            expect((await call(route, admin, data)).status, route).toBe(200);
    });

    it("do nothing unless told whom, and whether to blacklist them", async () => {
        const member = await makeUser(UserTypeEnumMap.Member, "member");
        const {socket} = await enter(member);
        for (const [route, data] of [["details", {}], ["details", {userID: "rooms/x"}], ["kick_out", {userID: member}],
            ["kick_out", {userID: member, blacklisting: "true"}], ["kick_out", {blacklisting: true}],
            ["blacklist_add", {}], ["blacklist_add", {userName: ""}], ["blacklist_remove", {userID: {}}]] as const)
        {
            expect((await call(`user/${route}`, admin, data)).status, `${route} ${JSON.stringify(data)}`).toBe(400);
        }
        expect([socket.connected, BlacklistUtil.getUsers()]).toEqual([true, []]);
    });

    describe("someone kicked out", () => {
        it("is sent to a plain error page at once, saved as they go", async () => {
            const member = await makeUser(UserTypeEnumMap.Member, "member");
            const {socket, sentTo} = await enter(member);

            expect(await (await kickOut(member)).json()).toEqual({wasPresent: true, stored: true});

            await vi.waitFor(() => expect([socket.connected, sentTo]).toEqual([false, [SENT_AWAY]]));
            await hasLeft(member);
            await vi.waitFor(() => expect(harness.savedPlayerMetadataRecords.map(({userID}) => userID)).toEqual([member]));
            expect(BlacklistUtil.getUsers()).toEqual([]);
            expect(await (await kickOut(member)).json()).toEqual({wasPresent: false, stored: true});
        });

        it("may come back by opening the game anew, but never on the page they were kicked out of", async () => {
            const member = await makeUser(UserTypeEnumMap.Member, "member");
            const {page} = await enter(member);
            await kickOut(member);
            await hasLeft(member);

            // As a page that never heard where to go does by itself.
            await expectRefused(member, page);
            expect((await open("/", member)).status).toBe(200);
            const {socket} = await enter(member);

            await expectRefused(member, page);
            expect([socket.connected, roomOf(member)]).toEqual([true, HUB_ID]);
        });

        it("loses the place held for them while their connection is down", async () => {
            const member = await makeUser(UserTypeEnumMap.Member, "member");
            const {socket, page} = await enter(member);
            socket.io.engine.close();
            await vi.waitFor(() => expect(SeatHoldUtil.isHeld(member)).toBe(true));

            expect((await (await kickOut(member)).json()).wasPresent).toBe(true);

            await hasLeft(member);
            expect(SeatHoldUtil.isHeld(member)).toBe(false);
            await expectRefused(member, page);
        });

        it.skipIf(AGENT_KICKED_OUT_MS <= 0)("comes back after a while as an agent, told so by every tool until then", async () => {
            const {id, key} = await register("Bot-1");
            const use = await play(key);
            expect((await use("look")).you.name).toBe("Bot-1");
            const kickedOutAt = Date.now();
            vi.setSystemTime(kickedOutAt);

            await kickOut(id);

            await hasLeft(id);
            for (const tool of ["look", "inventory", "new_key", "leave"])
            {
                const answer = await use(tool);
                expect([answer.refused, answer.error]).toEqual([true, expect.stringContaining("kicked you out")]);
            }
            vi.setSystemTime(kickedOutAt + AGENT_KICKED_OUT_MS - 1);
            expect((await use("look")).refused).toBe(true);
            expect(roomOf(id)).toBeUndefined();
            vi.setSystemTime(kickedOutAt + AGENT_KICKED_OUT_MS);
            expect((await use("look")).you.name).toBe("Bot-1");
        });
    });

    describe("someone blacklisted", () => {
        it("is sent to the error page too if they are in the game, and turned away to it from then on", async () => {
            const member = await makeUser(UserTypeEnumMap.Member, "troll");
            const {socket, sentTo} = await enter(member);

            const answer = await (await call("user/blacklist_add", admin, {userName: "troll"})).json();

            expect(answer).toEqual({users: [{userID: member, userName: "troll"}], stored: true});
            await vi.waitFor(() => expect([socket.connected, sentTo]).toEqual([false, [SENT_AWAY]]));
            await hasLeft(member);
            await expectTurnedAway(member);
        });

        it("is known by their account alone, its row deleted as an inactive guest's is, and made no new one", async () => {
            const {user} = createMockUser({userType: UserTypeEnumMap.Guest});
            await BlacklistUtil.add([user]);
            vi.mocked(DBUserUtil.createUser).mockClear();
            await expectTurnedAway(user.id);
            expect(DBUserUtil.createUser).not.toHaveBeenCalled();
        });

        it("is let in again once taken off the list", async () => {
            const member = await makeUser(UserTypeEnumMap.Member, "troll");
            await enter(member);
            await kickOut(member, true);
            await hasLeft(member);

            const answer = await (await call("user/blacklist_remove", admin, {userID: member})).json();

            expect(answer).toEqual({users: [], stored: true});
            expect((await open("/", member)).status).toBe(200);
            await enter(member);
        });

        it("is never an admin, themselves included, who isn't kicked out either", async () => {
            const {socket} = await enter(admin);

            for (const [route, data] of [["kick_out", {userID: admin, blacklisting: true}],
                ["blacklist_add", {userName: "admin"}], ["blacklist_add", {userName: "nobody by this name"}]] as const)
            {
                expect((await call(`user/${route}`, admin, data)).status).toBe(409);
            }
            await BlacklistUtil.add([createMockUser({userType: UserTypeEnumMap.Admin}).user]);

            expect(BlacklistUtil.getUsers()).toEqual([]);
            expect([socket.connected, roomOf(admin)]).toEqual([true, HUB_ID]);
        });

        it("is let in as an admin if made one since", async () => {
            const member = await makeUser(UserTypeEnumMap.Member, "member");
            await call("user/blacklist_add", admin, {userName: "member"});
            (await DBUserUtil.findUserById(member))!.userType = UserTypeEnumMap.Admin;

            expect((await open("/", member)).status).toBe(200);
            await enter(member);
        });

        it("is turned back at the door if it happens as they come in", async () => {
            // On a second connection of theirs, which waits for the first to end (see UserSessionUtil.admit).
            const older = harness.connectUser({userType: UserTypeEnumMap.Member});
            await harness.joinRoom(older, HUB_ID);
            const socket = new MockSocket(older.user);

            const admitted = UserSessionUtil.admit(new SocketUserContext(socket as any));
            void BlacklistUtil.add([older.user]);

            expect(await admitted).toBe(false);
            expect([socket.connected, socket.getEmitted("forceRedirect")]).toEqual([false, [PAGE_URL]]);
            expect(ServerUserManager.hasUser(older.user.id)).toBe(false);
        });

        it("is told so for good as an agent, also as it arrives", async () => {
            const {id, key} = await register("Bot-1");
            const use = await play(key);
            const user = DBUserUtil.fromDBType((await DBUserUtil.findUserById(id))!);
            // Told of as its arrival begins.
            vi.mocked(DBUserUtil.updateLastLogin).mockImplementationOnce(async () => void BlacklistUtil.add([user]));

            for (const laterMs of [0, 2 * AGENT_KICKED_OUT_MS])
            {
                vi.setSystemTime(Date.now() + laterMs);
                const answer = await use("look");
                expect([answer.refused, answer.error]).toEqual([true, expect.stringContaining("blacklist")]);
                expect(roomOf(id)).toBeUndefined();
            }
        });
    });

    describe("the list", () => {
        const TROLL: BlacklistedUser = {userID: "test-user-9", userName: "troll"};

        it("outlasts the server's run, the next waiting for as long as it can't be read", async () => {
            Object.assign(_stored, {users: [TROLL], reachable: false});
            vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
            let restored = false;
            const restoring = BlacklistUtil.restore().then(() => { restored = true; });

            await vi.advanceTimersByTimeAsync(2 * RESTORE_RETRY_MS);
            expect(restored).toBe(false);

            _stored.reachable = true;
            await vi.advanceTimersByTimeAsync(RESTORE_RETRY_MS);
            await restoring;
            expect(BlacklistUtil.getUsers()).toEqual([TROLL]);
            expect(BlacklistUtil.admits(TROLL.userID, UserTypeEnumMap.Member)).toBe(false);
        });

        it("is kept as it was last, however long the writes take", async () => {
            const {user} = createMockUser({userType: UserTypeEnumMap.Member});
            let finishFirstWrite = () => {};
            vi.mocked(DBServerStateUtil.setBlacklist).mockImplementationOnce(async users => {
                await new Promise<void>(resolve => { finishFirstWrite = resolve; });
                _stored.users = users;
                return true;
            });

            const changes = [BlacklistUtil.add([user]), BlacklistUtil.remove(user.id)];
            await vi.waitFor(() => expect(DBServerStateUtil.setBlacklist).toHaveBeenCalled());
            finishFirstWrite();

            expect(await Promise.all(changes)).toEqual([true, true]);
            expect(_stored.users).toEqual([]);
        });

        it("takes effect with the database out of reach too", async () => {
            const member = await makeUser(UserTypeEnumMap.Member, "member");
            _stored.reachable = false;
            expect(await (await kickOut(member, true)).json()).toEqual({wasPresent: false, stored: false});
            await expectTurnedAway(member);
        });
    });

    describe("going back from the error page", () => {
        // One tab: the game's page left as the client leaves it, and shown again, its own script run as the browser runs it.
        async function openTabOf(userID: string)
        {
            const script = [...(await (await open("/", userID)).text()).matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
                .map(([, code]) => code).find(code => code.includes("sessionStorage"))!;
            const kept = new Map<string, string>();
            const sessionStorage = {getItem: (key: string) => kept.get(key) ?? null,
                setItem: (key: string, value: string) => void kept.set(key, value),
                removeItem: (key: string) => void kept.delete(key)};
            const showGame = (type: string) => {
                const window = Object.assign(new EventTarget(), {location: {replace: vi.fn()}, stop: vi.fn()});
                vm.runInNewContext(script, {window, sessionStorage, performance: {getEntriesByType: () => [{type}]}});
                return window;
            };
            const leaveGame = (noReturn: boolean) => {
                vi.stubGlobal("window", {location: {href: ""}, sessionStorage});
                PageLeaveUtil.followRedirect(PAGE_URL, noReturn);
                expect(window.location.href).toBe(PAGE_URL);
            };
            return {showGame, leaveGame};
        }

        it("leads to it again, before the game loads, until the game is opened anew", async () => {
            const {showGame, leaveGame} = await openTabOf(await makeUser(UserTypeEnumMap.Member, "member"));
            leaveGame(false);
            expect(showGame("back_forward").location.replace).not.toHaveBeenCalled();
            leaveGame(true);

            for (const type of ["back_forward", "reload"])
            {
                const window = showGame(type);
                expect(window.stop).toHaveBeenCalledTimes(1);
                expect(window.location.replace).toHaveBeenCalledExactlyOnceWith(PAGE_URL);
            }

            for (const type of ["navigate", "reload"])
                expect(showGame(type).location.replace).not.toHaveBeenCalled();
        });

        it("leads to it again from a game page the browser kept whole, in place of that page's own reload", async () => {
            const {showGame, leaveGame} = await openTabOf(await makeUser(UserTypeEnumMap.Member, "member"));
            const window = showGame("navigate");
            const reload = vi.fn();
            window.addEventListener("pageshow", reload);
            leaveGame(true);

            window.dispatchEvent(Object.assign(new Event("pageshow"), {persisted: true}));

            expect(window.location.replace).toHaveBeenCalledExactlyOnceWith(PAGE_URL);
            expect(reload).not.toHaveBeenCalled();
        });
    });

    describe("the admin's popups", () => {
        beforeEach(() => {
            (App.getEnv as Mock).mockReturnValue({rest_api_server_url: base});
            vi.stubGlobal("fetch", vi.fn((url: string, init: RequestInit) => realFetch(url,
                {...init, headers: {...init.headers as Record<string, string>, ...headersOf(admin)}})));
            notificationMessageObservable.set("");
        });

        it("show the blacklist as each change leaves it", async () => {
            const troll = {userID: await makeUser(UserTypeEnumMap.Member, "troll"), userName: "troll"};
            expect(await UserModerationUtil.addToBlacklist("troll")).toEqual([troll]);
            expect((await UserAPIClient.getBlacklist()).data.users).toEqual([troll]);
            expect(await UserModerationUtil.removeFromBlacklist(troll)).toEqual([]);
            expect(await UserModerationUtil.kickOut(troll.userID, "troll", true)).toBe(true);
            expect(BlacklistUtil.getUsers()).toEqual([troll]);
        });

        it("say why something wasn't done, or won't last", async () => {
            expect(await UserModerationUtil.kickOut(admin, "admin", true)).toBe(false);
            expect(notificationMessageObservable.peek()).toMatch(/admins can't be blacklisted/);
            expect(await UserModerationUtil.addToBlacklist("nobody by this name")).toBeUndefined();
            expect(notificationMessageObservable.peek()).toMatch(/no such user/);
            await makeUser(UserTypeEnumMap.Member, "troll");
            _stored.reachable = false;
            expect(await UserModerationUtil.addToBlacklist("troll")).toHaveLength(1);
            expect(notificationMessageObservable.peek()).toMatch(/a restart of the server would undo it/);
        });

        it("are told all that a user's document holds, but an agent's key", async () => {
            const {id} = await register("Bot-1");
            const {agentKeyHash, ...rest} = (await DBUserUtil.findUserById(id))!;
            expect(agentKeyHash).toBeTruthy();
            expect((await UserAPIClient.getDetails(id)).data.details).toEqual({...rest, id, agentKeyHash: "(hidden)"});
            expect((await UserAPIClient.getDetails("nobody")).status).toBe(404);
        });

        it("give a document's times in KST, and a map's fields beneath its name", () => {
            expect(UserDetailsUtil.getLines({userName: "Ann", createdAt: Date.UTC(2026, 11, 22, 15, 4, 5), email: "",
                lastLoginRewardAt: 0, loginCount: 0, homeRent: {zoneName: "Room 1", rentEndTime: Date.UTC(2027, 0, 1)},
                chatMemory: {}, playerMetadata: {"10": "b", "2": "a"}})
                .map(({name, value, depth}) => [depth, name, value])).toEqual([
                [0, "chatMemory", "(none)"],
                [0, "createdAt", "2026-12-23 00:04:05 (KST)"],
                [0, "email", "(none)"],
                [0, "homeRent", ""],
                [1, "rentEndTime", "2027-01-01 09:00:00 (KST)"],
                [1, "zoneName", "Room 1"],
                [0, "lastLoginRewardAt", "(none)"],
                [0, "loginCount", "0"],
                [0, "playerMetadata", ""],
                [1, "2", "a"],
                [1, "10", "b"],
                [0, "userName", "Ann"],
            ]);
        });
    });
});
