/**
 * Integration tests: what the game's page tells search engines the game is, as structured data in its head — to a crawler
 * and to a browser, at the front door and at a room's address, among what the public site's page alone carries — and that
 * the site's own page of the game says the same of it; and the key the server answers with when a search engine checks a
 * ping for the game's address (IndexNow), the site's own. The server's own pages, on a loopback port.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import fs from "fs";
import http from "http";
import path from "path";
import { AddressInfo } from "net";
import express from "express";
import cookieParser from "cookie-parser";

// Analytics write to Firestore directly.
vi.mock("../../../src/server/analytics/serverAnalyticsManager", () => ({ default: {
    recordArrival: vi.fn(async () => {}),
    recordReturnVisit: vi.fn(async () => {}),
    recordMilestone: vi.fn(async () => {}),
} }));

import { harness } from "../helpers/serverHarness";
// After the harness, whose mocks the modules these import must be given.
import Router from "../../../src/server/networking/router/router";
import { INDEXNOW_KEY, URL_DYNAMIC } from "../../../src/server/system/serverConstants";

// The site's folder, at the repository's root.
const SITE_DIR = path.resolve(__dirname, "../../../../public");
// The site's own page of the game, as its generator built it from the game's entry (the repository's ssg/data/arcadeData.ts).
const SITE_PAGE_PATH = path.join(SITE_DIR, "RobotRooms/page.html");
// What each of the two pages says of itself alone: its own words, its own address, the pictures it shows.
const OWN_PROPERTIES = ["description", "mainEntityOfPage", "screenshot"];

// A room id as Firestore makes them (twenty letters and digits).
const ROOM_ID = "roomEEEEEEEEEEEEEEEE";
const BROWSER = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const CRAWLER = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

type StructuredData = {[property: string]: unknown};

let server: http.Server;
let base: string;

// Each from an address of its own, past the limits on what comes from one.
let addressCounter = 0;

async function open(address: string, userAgent: string): Promise<string>
{
    const response = await fetch(`${base}${address}`, {redirect: "manual",
        headers: {"User-Agent": userAgent, "X-Forwarded-For": `10.4.0.${++addressCounter}`}});
    expect(response.status).toBe(200);
    return await response.text();
}

// A page's one block of structured data, which no "<" in it could cut short.
function getStructuredData(html: string): StructuredData
{
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(match => match[1]);
    expect(blocks.length).toBe(1);
    expect(blocks[0]).not.toContain("<");
    return JSON.parse(blocks[0]);
}

function getDescription(html: string): string
{
    return /<meta name="description" content="([^"]*)">/.exec(html)![1].replaceAll("&#34;", "\"").replaceAll("&#39;", "'")
        .replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
}

describe("what the game's page tells search engines the game is", () => {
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
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each([
        ["a crawler", CRAWLER, "/"],
        ["a browser", BROWSER, "/"],
        ["a crawler at a room's address", CRAWLER, `/${ROOM_ID}`],
    ])("tells %s of the game at its front door, in the page's own words", async (_label, userAgent, address) => {
        const html = await open(address, userAgent);
        const data = getStructuredData(html);

        expect(data["@type"]).toContain("VideoGame");
        // A room's page too: rooms come and go, and the game is at one address.
        expect([data.url, data["@id"]]).toEqual([URL_DYNAMIC, `${URL_DYNAMIC}/#game`]);
        expect(data.description).toBe(getDescription(html));
    });

    it("says so on the public site alone, among what a staging or local page leaves out", async () => {
        const html = await open("/", CRAWLER);
        const at = html.indexOf("application/ld+json");
        expect(html.indexOf("PROD_CODE_BEGIN")).toBeGreaterThanOrEqual(0);
        expect(at).toBeGreaterThan(html.indexOf("PROD_CODE_BEGIN"));
        expect(at).toBeLessThan(html.indexOf("PROD_CODE_END"));
    });

    it("says of the game what the site's own page of it says", async () => {
        const facts = (data: StructuredData): StructuredData =>
            Object.fromEntries(Object.entries(data).filter(([property]) => !OWN_PROPERTIES.includes(property)));

        const game = getStructuredData(await open("/", CRAWLER));
        const site = getStructuredData(fs.readFileSync(SITE_PAGE_PATH, "utf8"));

        expect(facts(game)).toEqual(facts(site));
    });

    it("answers a search engine checking a ping for its address with its key, the one the site serves for its own", async () => {
        const response = await fetch(`${base}/${INDEXNOW_KEY}.txt`, {headers: {"User-Agent": CRAWLER,
            "X-Forwarded-For": `10.4.0.${++addressCounter}`}});
        expect([response.status, response.headers.get("content-type")?.split(";")[0], await response.text()])
            .toEqual([200, "text/plain", INDEXNOW_KEY]);
        expect(fs.readFileSync(path.join(SITE_DIR, `${INDEXNOW_KEY}.txt`), "utf8").trim()).toBe(INDEXNOW_KEY);
    });
});
