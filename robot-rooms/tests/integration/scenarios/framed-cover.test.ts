/**
 * Integration tests: the cover another site's frame gets in place of the game (see FramedCoverUtil) — which requests get
 * it, the address its button opens, and that it makes no account. The server's own pages, on a loopback port.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import http from "http";
import path from "path";
import { AddressInfo } from "net";
import express from "express";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";

// Analytics write to Firestore directly.
vi.mock("../../../src/server/analytics/serverAnalyticsManager", () => ({ default: {
    recordArrival: vi.fn(async () => {}),
    recordReturnVisit: vi.fn(async () => {}),
    recordMilestone: vi.fn(async () => {}),
} }));

import { harness } from "../helpers/serverHarness";
// After the harness, whose mocks the modules these import must be given.
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import Router from "../../../src/server/networking/router/router";
import CookieUtil from "../../../src/server/networking/util/cookieUtil";
import { URL_DYNAMIC } from "../../../src/server/system/serverConstants";
import { HUB_ROOM_ID_KEYWORD } from "../../../src/shared/system/sharedConstants";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";

// A room id as Firestore makes them (twenty letters and digits).
const ROOM_ID = "roomCCCCCCCCCCCCCCCC";
const BROWSER = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const CRAWLER = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

let server: http.Server;
let base: string;

// Each from an address of its own, past the limits on what comes from one.
let addressCounter = 0;

// A page as a browser asks for it, for a frame or (a "document") for a tab of its own.
async function open(address: string, destination?: string, {userID, userAgent = BROWSER}:
    {userID?: string, userAgent?: string} = {}): Promise<{response: Response, html: string}>
{
    const headers: Record<string, string> = {"User-Agent": userAgent, "X-Forwarded-For": `10.2.0.${++addressCounter}`};
    if (destination != undefined)
        headers["Sec-Fetch-Dest"] = destination;
    if (userID != undefined)
        headers["Cookie"] = `${CookieUtil.getAuthTokenName()}=${jwt.sign(userID, process.env.JWT_SECRET_KEY!)}`;
    const response = await fetch(`${base}${address}`, {redirect: "manual", headers});
    return {response, html: await response.text()};
}

// The same with the address sent as it is, where a browser (and fetch) would encode it.
function openUnencoded(address: string, destination: string): Promise<string>
{
    return new Promise((resolve, reject) => {
        http.get({host: "127.0.0.1", port: (server.address() as AddressInfo).port, path: address, headers: {
            "User-Agent": BROWSER, "X-Forwarded-For": `10.2.0.${++addressCounter}`, "Sec-Fetch-Dest": destination,
        }}, response => {
            let html = "";
            response.setEncoding("utf8").on("data", chunk => html += chunk).on("end", () => resolve(html));
        }).on("error", reject);
    });
}

// What the cover's button opens, and where, or undefined for any other page.
function getPlayLink(html: string): {address: string, tab: string} | undefined
{
    const link = /<a href="([^"]*)" target="([^"]*)"[^>]*>Play<\/a>/.exec(html);
    return link ? {address: link[1].replaceAll("&#34;", "\"").replaceAll("&lt;", "<").replaceAll("&gt;", ">")
        .replaceAll("&amp;", "&"), tab: link[2]} : undefined;
}

const isGame = (html: string): boolean => html.includes("thingspool_env");

describe("the cover another site's frame gets", () => {
    beforeAll(async () => {
        vi.stubEnv("JWT_SECRET_KEY", "test-secret");
        // As Server sets it up.
        const app = express();
        app.set("view engine", "ejs");
        app.set("views", path.resolve(__dirname, "../../../views"));
        app.set("trust proxy", 1);
        app.use(cookieParser());
        Router(app);
        server = http.createServer(app);
        await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
        base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });

    afterAll(async () => {
        server.closeAllConnections();
        await new Promise<void>(resolve => server.close(() => resolve()));
        vi.unstubAllEnvs();
    });

    beforeEach(() => {
        for (const method of ["log", "warn", "error", "trace"] as const)
            vi.spyOn(console, method).mockImplementation(() => {});
        harness.reset();
        vi.mocked(DBUserUtil.createUser).mockClear();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each(["iframe", "frame", "embed", "object"])("stands in for the game in <%s>, making no account",
        async destination => {
            const {response, html} = await open("/", destination);
            expect([response.status, response.headers.get("cache-control")]).toEqual([200, "no-store"]);
            expect(getPlayLink(html)).toEqual({address: `${URL_DYNAMIC}/`, tab: "_blank"});
            expect(isGame(html)).toBe(false);
            expect(response.headers.get("set-cookie")).toBeNull();
            expect(DBUserUtil.createUser).not.toHaveBeenCalled();
        });

    it("opens the very address the frame was given, its room and its source kept", async () => {
        for (const address of ["/?ref=some-portal", `/${ROOM_ID}`, `/${ROOM_ID}?ref=a&b=2`,
            `/${HUB_ROOM_ID_KEYWORD}?ref=a`])
        {
            expect(getPlayLink((await open(address, "iframe")).html)?.address).toBe(`${URL_DYNAMIC}${address}`);
        }
    });

    it("writes an address out as text, whatever is in it", async () => {
        const address = "/?ref=\"><script>alert(1)</script>";
        const html = await openUnencoded(address, "iframe");
        expect(getPlayLink(html)?.address).toBe(`${URL_DYNAMIC}${address}`);
        expect(html).not.toContain("<script");
    });

    it("is no visit, nor a page to be indexed", async () => {
        const {html} = await open("/", "iframe");
        expect(html).toContain("noindex");
        expect(html).not.toContain("gtag");
        expect((await open("/", "document")).html).toContain("gtag");
    });

    it("leaves the game to a frame that carries a session, as a page of the site shown over the game does", async () => {
        const userID = (await DBUserUtil.createUser("someone", UserTypeEnumMap.Guest, "", "")).data[0].id;
        vi.mocked(DBUserUtil.createUser).mockClear();
        for (const address of ["/", `/${ROOM_ID}`])
        {
            const {html} = await open(address, "iframe", {userID});
            expect([isGame(html), getPlayLink(html)]).toEqual([true, undefined]);
        }
        expect(DBUserUtil.createUser).not.toHaveBeenCalled();
    });

    it("leaves the game to a page of its own, and to a browser that doesn't say which it is", async () => {
        for (const destination of ["document", undefined])
        {
            const {response, html} = await open("/", destination);
            expect([isGame(html), getPlayLink(html)]).toEqual([true, undefined]);
            expect(response.headers.get("set-cookie")).toContain(CookieUtil.getAuthTokenName());
        }
        expect(DBUserUtil.createUser).toHaveBeenCalledTimes(2);
    });

    it("leaves a crawler the page it gets outside a frame", async () => {
        const framed = await open("/", "iframe", {userAgent: CRAWLER});
        expect(framed.html).toBe((await open("/", undefined, {userAgent: CRAWLER})).html);
        expect(getPlayLink(framed.html)).toBeUndefined();
        expect(framed.html).not.toContain("noindex");
    });

    it("stands in for no page that isn't there", async () => {
        const {response, html} = await open("/not-a-room", "iframe");
        expect([response.status, getPlayLink(html)]).toEqual([404, undefined]);
    });
});
