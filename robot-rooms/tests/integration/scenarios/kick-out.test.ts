/**
 * An admin kicking a user out of the game and keeping the blacklist (see KickOutUtil and BlacklistUtil). The server's
 * own pages, calls and sockets, on a loopback port.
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
import { Client } from "@modelcontextprotocol/client";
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
import AgentAccountUtil from "../../../src/server/agent/util/agentAccountUtil";
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import Router from "../../../src/server/networking/router/router";
import AddressUtil from "../../../src/server/networking/util/addressUtil";
import CookieUtil from "../../../src/server/networking/util/cookieUtil";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import SocketsServer from "../../../src/server/sockets/socketsServer";
import { RESTORE_RETRY_MS } from "../../../src/server/system/util/maintenanceUtil";
import ServerUserManager from "../../../src/server/user/serverUserManager";
import BlacklistUtil from "../../../src/server/user/util/blacklistUtil";
import { UserType, UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import { createMockUser } from "../helpers/mockUser";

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

    it("are an admin's alone, as a user's details and log are", async () => {
        const member = await makeUser(UserTypeEnumMap.Member, "member");
        const {socket} = await enter(member);
        const requests: [string, object][] = [["user/details", {userID: member}], ["user/log", {userID: member}],
            ["user/blacklist", {}], ["user/kick_out", {userID: member, blacklisting: true}],
            ["user/blacklist_add", {userName: "member"}], ["user/blacklist_remove", {userID: member}]];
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
    });

    describe("the admin's popups", () => {
        beforeEach(() => {
            (App.getEnv as Mock).mockReturnValue({rest_api_server_url: base});
            vi.stubGlobal("fetch", vi.fn((url: string, init: RequestInit) => realFetch(url,
                {...init, headers: {...init.headers as Record<string, string>, ...headersOf(admin)}})));
            notificationMessageObservable.set("");
        });

        it("are told all that a user's document holds, but an agent's key", async () => {
            const {id} = await register("Bot-1");
            const {agentKeyHash, ...rest} = (await DBUserUtil.findUserById(id))!;
            expect(agentKeyHash).toBeTruthy();
            expect((await UserAPIClient.getDetails(id)).data.details).toEqual({...rest, id, agentKeyHash: "(hidden)"});
            expect((await UserAPIClient.getDetails("nobody")).status).toBe(404);
        });
    });
});
