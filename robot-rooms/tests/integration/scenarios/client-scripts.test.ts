/**
 * Integration tests: the game's client scripts on the site's CDN — what is added to the site as it is published (see
 * addClientScriptsToSite.js), what a server then finds there of its own build (see ClientScriptUtil), and the game page,
 * which loads those from there and the rest from its own server. The server's own page, on a loopback port; the site is a
 * folder.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import crypto from "crypto";
import fs from "fs";
import http from "http";
import { createRequire } from "module";
import os from "os";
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
import ClientScriptUtil from "../../../src/server/networking/util/clientScriptUtil";
import EJSUtil from "../../../src/server/ssg/util/ejsUtil";
import { CLIENT_SCRIPT_CHECK_INTERVAL_MS, URL_DYNAMIC, URL_STATIC } from "../../../src/server/system/serverConstants";

const { addClientScriptsToSite } = createRequire(__filename)("../../../dev/scripts/addClientScriptsToSite.js") as {
    addClientScriptsToSite: (clientDir: string, siteDir: string, serverURLs: string[], retryPauseMs: number) => Promise<void>,
};

const BROWSER = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const NAMES = ["vendor.three", "vendor.react", "vendor.misc", "bundle"];
const STAGING = "https://staging.test";
const LIVE = "https://live.test";

const sha256 = (contents: string | Buffer): Buffer => crypto.createHash("sha256").update(contents).digest();
const publishedName = (name: string, contents: string): string => `${name}.${sha256(contents).toString("hex").slice(0, 16)}.js`;

// A build's scripts, by their names: the bundle its own, and the rest the same from build to build.
const build = (version: string): {[name: string]: string} => ({"vendor.three": "three", "vendor.react": "react",
    "vendor.misc": "misc", bundle: `bundle of ${version}`});

// The game's folder, as the checkout and each server have it, and the site's.
let gameDir: string;
let siteDir: string;

function writeScripts(scripts: {[name: string]: string}, suffix: string = ""): void
{
    for (const [name, contents] of Object.entries(scripts))
        fs.writeFileSync(path.join(gameDir, "dist/client", `${name}${suffix}.js`), contents);
}

async function publish(serverURLs: string[] = []): Promise<void>
{
    await addClientScriptsToSite(path.join(gameDir, "dist/client"), siteDir, serverURLs, 0);
}

const listPublished = (): string[] => fs.readdirSync(path.join(siteDir, "app/js")).sort();

// What the site answers, as the CDN would.
function askSite(url: string): Response
{
    const file = path.join(siteDir, url.slice(URL_STATIC.length));
    return fs.existsSync(file) ? new Response(fs.readFileSync(file)) : new Response("", {status: 404});
}

beforeEach(() => {
    gameDir = fs.mkdtempSync(path.join(os.tmpdir(), "client-scripts-"));
    siteDir = path.join(gameDir, "site");
    fs.mkdirSync(path.join(gameDir, "dist/client"), {recursive: true});
    for (const method of ["log", "warn", "error", "trace"] as const)
        vi.spyOn(console, method).mockImplementation(() => {});
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    fs.rmSync(gameDir, {recursive: true, force: true});
});

describe("the client scripts added to the site", () => {
    // What each server is serving at an address, or a function that says.
    let served: {[url: string]: string | (() => string)};

    function serve(serverURL: string, scripts: {[name: string]: string | (() => string)}): void
    {
        for (const [name, contents] of Object.entries(scripts))
            served[`${serverURL}/app/${name}.js`] = contents;
    }

    beforeEach(() => {
        served = {};
        vi.stubGlobal("fetch", async (url: string) => {
            const contents = served[url];
            return contents == undefined ? new Response("", {status: 404})
                : new Response(typeof contents == "string" ? contents : contents());
        });
    });

    it("are this build's and those each server still serves, each named by its contents, with their licenses", async () => {
        writeScripts(build("today"));
        writeScripts(build("a promotion not made yet"), ".live");
        fs.writeFileSync(path.join(gameDir, "dist/client/vendor.three.js.LICENSE.txt"), "MIT");
        serve(STAGING, build("yesterday"));
        serve(LIVE, build("last week"));

        await publish([STAGING, LIVE]);

        expect(listPublished()).toEqual([
            ...["vendor.three", "vendor.react", "vendor.misc"].map(name => publishedName(name, build("")[name])),
            ...["today", "yesterday", "last week"].map(version => publishedName("bundle", `bundle of ${version}`)),
            "vendor.three.js.LICENSE.txt",
        ].sort());
        for (const version of ["today", "yesterday", "last week"])
        {
            const file = path.join(siteDir, "app/js", publishedName("bundle", `bundle of ${version}`));
            expect(fs.readFileSync(file, "utf8")).toBe(`bundle of ${version}`);
        }
    });

    it("are asked for again where a deploy has taken them away, and left out, the rest added, if they stay away", async () => {
        writeScripts(build("today"));
        let numAsked = 0;
        serve(STAGING, {...build("yesterday"), bundle: () => {
            if (++numAsked == 1)
                throw new Error("being deployed");
            return "bundle of yesterday";
        }});
        const {bundle, ...rest} = build("last week");
        serve(LIVE, {...rest, "vendor.misc": "misc of last week"});

        await publish([STAGING, LIVE]);

        expect(numAsked).toBe(2);
        expect(listPublished()).toEqual(expect.arrayContaining([publishedName("bundle", "bundle of today"),
            publishedName("bundle", "bundle of yesterday"), publishedName("vendor.misc", "misc of last week")]));
        expect(listPublished()).not.toContain(publishedName("bundle", bundle));
        expect(vi.mocked(console.log).mock.calls.flat().filter(line => line.startsWith("::warning::")))
            .toEqual([expect.stringContaining(`${LIVE}/app/bundle.js`)]);
    });
});

describe("what a server finds of its scripts on the site", () => {
    // The util as a process of that server begins with it.
    async function start(dbPrefix: string = ""): Promise<typeof ClientScriptUtil>
    {
        vi.resetModules();
        vi.stubEnv("DB_PREFIX", dbPrefix);
        vi.stubEnv("PWD", gameDir);
        const util = (await import("../../../src/server/networking/util/clientScriptUtil")).default;
        await util.start();
        return util;
    }

    const found = (util: typeof ClientScriptUtil): string[] => Object.keys(util.getSiteCopies()).sort();

    beforeEach(() => {
        vi.stubGlobal("fetch", vi.fn(async (url: string) => askSite(url)));
    });

    it("is each at its address there, with what tells a browser that it is the very file", async () => {
        writeScripts(build("today"));
        await publish();
        const util = await start("staging_");

        expect(found(util)).toEqual([...NAMES].sort());
        for (const [name, {url, integrity}] of Object.entries(util.getSiteCopies()))
        {
            const contents = Buffer.from(await askSite(url).arrayBuffer());
            expect(contents.toString()).toBe(build("today")[name]);
            expect(integrity).toBe(`sha256-${sha256(contents).toString("base64")}`);
        }
    });

    it("is, for live, the files live serves, which a promotion copies from staging's", async () => {
        writeScripts(build("last week"), ".live");
        writeScripts(build("today"));
        await publish();

        expect(found(await start("staging_"))).toEqual([...NAMES].sort());
        expect(found(await start())).toEqual(NAMES.filter(name => name != "bundle").sort());
    });

    it("is looked for again and again, as a site is published after a server starts, and may lose some", async () => {
        writeScripts(build("today"), ".live");
        fs.mkdirSync(siteDir);
        vi.useFakeTimers({toFake: ["setInterval", "clearInterval"]});
        const util = await start();
        expect(found(util)).toEqual([]);

        writeScripts(build("today"));
        await publish();
        await vi.advanceTimersByTimeAsync(CLIENT_SCRIPT_CHECK_INTERVAL_MS);
        await vi.waitFor(() => expect(found(util)).toEqual([...NAMES].sort()));

        fs.rmSync(path.join(siteDir, "app/js", publishedName("bundle", "bundle of today")));
        await vi.advanceTimersByTimeAsync(CLIENT_SCRIPT_CHECK_INTERVAL_MS);
        await vi.waitFor(() => expect(found(util)).toEqual(NAMES.filter(name => name != "bundle").sort()));
    });

    it("is what this process serves, whatever a deploy has put in its place since", async () => {
        writeScripts(build("today"), ".live");
        vi.useFakeTimers({toFake: ["setInterval", "clearInterval"]});
        const util = await start();

        writeScripts(build("tomorrow"), ".live");
        writeScripts(build("tomorrow"));
        await publish();
        await vi.advanceTimersByTimeAsync(CLIENT_SCRIPT_CHECK_INTERVAL_MS);

        await vi.waitFor(() => expect(found(util)).toEqual(NAMES.filter(name => name != "bundle").sort()));
    });

    it("is nothing while the site can't be reached, and nothing of a script that can't be read", async () => {
        const {"vendor.react": react, ...rest} = build("today");
        writeScripts(rest);
        await publish();
        expect(found(await start("staging_"))).toEqual(Object.keys(rest).sort());

        vi.stubGlobal("fetch", async () => { throw new Error("unreachable"); });
        expect(found(await start("staging_"))).toEqual([]);
    });
});

describe("the game page", () => {
    const realFetch = globalThis.fetch;
    let server: http.Server;
    let base: string;
    let numOpened = 0;

    // The game's scripts as the page has them, and the function it falls back on.
    async function open(): Promise<{tags: string[], loadOwnScript: string}>
    {
        const response = await realFetch(`${base}/`, {headers: {"User-Agent": BROWSER,
            "X-Forwarded-For": `10.3.0.${++numOpened}`}});
        const html = await response.text();
        expect(response.status).toBe(200);
        return {
            tags: [...html.matchAll(/<script[^>]*\ssrc="[^"]*\/(?:vendor\.|bundle\.)[^>]*>/g)].map(([tag]) => tag),
            loadOwnScript: /function loadOwnScript[\s\S]*?(?=<\/script>)/.exec(html)![0],
        };
    }

    const attribute = (tag: string, name: string): string | undefined =>
        new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1].replaceAll("&#39;", "'").replaceAll("&#43;", "+");

    const ownURL = (name: string): string => `${URL_DYNAMIC}/app/${name}.js`;

    beforeAll(async () => {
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
    });

    beforeEach(() => {
        vi.stubEnv("JWT_SECRET_KEY", "test-secret");
        harness.reset();
    });

    it("loads those the site has from there, checked, and its own server's of one that fails", async () => {
        const copies = {
            "vendor.three": {url: `${URL_STATIC}/app/js/vendor.three.0123.js`, integrity: "sha256-ab+/c=="},
            bundle: {url: `${URL_STATIC}/app/js/bundle.4567.js`, integrity: "sha256-def="},
        };
        vi.spyOn(ClientScriptUtil, "getSiteCopies").mockReturnValue(copies);

        const {tags, loadOwnScript} = await open();

        expect(tags.map(tag => attribute(tag, "src"))).toEqual([copies["vendor.three"].url, ownURL("vendor.react"),
            ownURL("vendor.misc"), copies.bundle.url]);
        expect(tags.map(tag => attribute(tag, "integrity"))).toEqual([copies["vendor.three"].integrity, undefined, undefined,
            copies.bundle.integrity]);
        // Without it, a script from another address can't be checked, and a browser refuses it.
        expect(tags.map(tag => attribute(tag, "crossorigin"))).toEqual(["anonymous", undefined, undefined, "anonymous"]);

        const added: object[] = [];
        const page = {createElement: (name: string) => ({name}), body: {appendChild: (element: object) => {
            added.push(element);
            return element;
        }}};
        for (const tag of [tags[0], tags[3]])
            new Function("document", `${loadOwnScript}; ${attribute(tag, "onerror")}`)(page);
        expect(added).toEqual([{name: "script", src: ownURL("vendor.three")}, {name: "script", src: ownURL("bundle")}]);
    });

    it("loads all of them from its own server where the site has none", async () => {
        const {tags} = await open();
        expect(tags.map(tag => attribute(tag, "src"))).toEqual(NAMES.map(ownURL));
        expect(tags.map(tag => attribute(tag, "integrity"))).toEqual(NAMES.map(() => undefined));
    });

    // A push puts the page's template on the server at once, and the build that fills it in waits for its promotion.
    it("does so with a build from before it was told of any", async () => {
        const {makeEJSParams} = EJSUtil;
        vi.spyOn(EJSUtil, "makeEJSParams").mockImplementation((...args) => {
            const {siteScripts, ...params} = makeEJSParams(...args);
            return params;
        });
        expect((await open()).tags.map(tag => attribute(tag, "src"))).toEqual(NAMES.map(ownURL));
    });
});
