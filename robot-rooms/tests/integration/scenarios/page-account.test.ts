/**
 * Which requests for the game's page make an account, a guest counted as an arrival under its tag (see
 * @docs/devOps/analytics.md), and what a visit leaves on it. The server's own pages, on a loopback port.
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

const { regionFilePath } = vi.hoisted(() => ({
    regionFilePath: `${process.env.TMPDIR ?? "/tmp"}/ip-regions-${process.pid}-${Math.random().toString(36).slice(2)}.mmdb` }));
vi.mock("../../../src/server/system/serverConstants", async importOriginal => ({
    ...await importOriginal<object>(), IP_REGION_FILE_PATH: regionFilePath }));

import { harness } from "../helpers/serverHarness";
import buildIpRegionFile from "../helpers/ipRegionFile";
// After the harness, whose mocks the modules these import must be given.
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import Router from "../../../src/server/networking/router/router";
import CookieUtil from "../../../src/server/networking/util/cookieUtil";
import { HUB_ROOM_ID_KEYWORD } from "../../../src/shared/system/sharedConstants";

// A room id as Firestore makes them (twenty letters and digits).
const ROOM_ID = "roomDDDDDDDDDDDDDDDD";
const BROWSER = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const TAG = "some-venue";

let server: http.Server;
let base: string;

// Each from an address of its own, past the limits on what comes from one.
let addressCounter = 0;

function request(method: "GET" | "HEAD", address: string, headers: {[name: string]: string} = {}): Promise<Response>
{
    return fetch(`${base}${address}`, {method, redirect: "manual",
        headers: {"User-Agent": BROWSER, "X-Forwarded-For": `10.3.0.${++addressCounter}`, ...headers}});
}

describe("which requests for the game's page make an account", () => {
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

    it("makes a guest for a browser's GET, under the source its tag names", async () => {
        const response = await request("GET", `/?ref=${TAG}`);
        expect(response.status).toBe(200);
        expect(response.headers.get("set-cookie")).toContain(CookieUtil.getAuthTokenName());
        expect(vi.mocked(DBUserUtil.createUser).mock.calls.map(call => call[4])).toEqual([TAG]);
    });

    it.each([`/?ref=${TAG}`, `/${ROOM_ID}`, `/${HUB_ROOM_ID_KEYWORD}?ref=${TAG}`])(
        "makes none for a browser's HEAD of %s, and answers it as the page", async address => {
            const response = await request("HEAD", address);
            expect([response.status, response.headers.get("content-type")?.split(";")[0]]).toEqual([200, "text/html"]);
            expect(response.headers.get("set-cookie")).toBeNull();
            expect(DBUserUtil.createUser).not.toHaveBeenCalled();
        });

    it("keeps with the account where each visit came from, if that is known", async () => {
        const korea = {country: "South Korea", city: "Seoul"}, france = {country: "France", city: "Paris"};
        fs.writeFileSync(regionFilePath, buildIpRegionFile([
            {prefix: [...new Array(12).fill(0), 175, 45], ...korea}, {prefix: [0x2a, 0x01, 0x0e], ...france}]));
        try
        {
            vi.mocked(DBUserUtil.updateLastLogin).mockClear();
            const response = await request("GET", "/", {"X-Forwarded-For": "175.45.1.2"});
            expect(vi.mocked(DBUserUtil.createUser).mock.calls[0][6]).toEqual(korea);

            const cookie = response.headers.getSetCookie().map(line => line.split(";")[0]).join("; ");
            for (const address of ["2a01:e00::1", "203.0.113.9"])
                await request("GET", "/", {"X-Forwarded-For": address, Cookie: cookie});
            expect(vi.mocked(DBUserUtil.updateLastLogin).mock.calls.map(call => call[2])).toEqual([france, undefined]);
        }
        finally
        {
            fs.rmSync(regionFilePath);
        }
    });
});
