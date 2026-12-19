/**
 * Telling search engines of changed pages (`npm run ping`): which of the sitemap's pages a publish is told of, and what
 * is asked of a page's host and of IndexNow as they are told. Nothing here reaches the network. `npm test` runs it.
 */
import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import SearchPingUtil, { ASK_ATTEMPTS, ASK_PAUSE_MS, INDEXNOW_ENDPOINT, SHARED_CHANGE_SHARE } from "../util/searchPingUtil.ts";
import type { PageChange, PingIO } from "../util/searchPingUtil.ts";
import SitemapBuilder from "../builder/sitemapBuilder.ts";
import FileUtil from "../util/fileUtil.ts";
import { PUBLIC_DIR, URL_ROBOT_ROOMS, URL_STATIC } from "../siteConstants.ts";

const KEY = "0123456789abcdef0123456789abcdef";
const KEY_URL = `${URL_STATIC}/${KEY}.txt`;
const SERVES_KEY: Answer = {status: 200, text: `${KEY}\n`};
const HOME = `${URL_STATIC}/`;
const POST = `${URL_STATIC}/essays/page-1.html`;

// What an address answers: a status with its text, or nothing at all, as a host that is down.
type Answer = {status: number, text?: string} | "down";
type Call = {url: string, method: string, contentType: string | null, body: string | undefined};

let siteDir: string | undefined;

function makeSiteDir(): string
{
    siteDir = fs.mkdtempSync(path.join(os.tmpdir(), "site-"));
    return siteDir;
}

// The sitemap the generator writes for a home page and so many posts.
async function makeSitemap(postCount: number): Promise<string>
{
    FileUtil.configure({rootDir: makeSiteDir()});
    const sitemapBuilder = new SitemapBuilder();
    sitemapBuilder.addEntry("", "2026-01-01");
    for (let i = 1; i <= postCount; ++i)
        sitemapBuilder.addEntry(`essays/page-${i}.html`, "2026-01-01");
    await sitemapBuilder.build();
    return fs.readFileSync(path.join(siteDir!, "sitemap.xml"), "utf8");
}

// A network of the test's own. Each address answers what is given for it, a list one answer after another and then its
// last for good, and any other address 404.
function makeIO(answers: {[url: string]: Answer | Answer[]}): {io: PingIO, calls: Call[], pauses: number[]}
{
    const calls: Call[] = [];
    const pauses: number[] = [];
    const askedCounts: {[url: string]: number} = {};
    const fetchAnswer = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
        const url = String(input);
        calls.push({
            url,
            method: init?.method ?? "GET",
            contentType: new Headers(init?.headers).get("content-type"),
            body: (typeof init?.body == "string") ? init.body : undefined,
        });
        const given = answers[url] ?? {status: 404};
        const sequence = Array.isArray(given) ? given : [given];
        const answer = sequence[Math.min(askedCounts[url] ?? 0, sequence.length - 1)];
        askedCounts[url] = (askedCounts[url] ?? 0) + 1;
        if (answer == "down")
            throw new TypeError("fetch failed");
        return new Response(answer.text ?? null, {status: answer.status});
    };
    return {
        io: {fetch: fetchAnswer as typeof fetch, pause: async (ms: number) => { pauses.push(ms); }},
        calls, pauses,
    };
}

function sent(calls: Call[]): {host: string, key: string, urlList: string[]}[]
{
    return calls.filter(call => call.url == INDEXNOW_ENDPOINT).map(call => JSON.parse(call.body!));
}

afterEach(() => {
    if (siteDir != undefined)
        fs.rmSync(siteDir, {recursive: true, force: true});
    siteDir = undefined;
    FileUtil.configure();
});

describe("the site's IndexNow key", () => {
    it("is the name of the one text file at the site's root that holds its own name", () => {
        const dir = makeSiteDir();
        fs.writeFileSync(path.join(dir, `${KEY}.txt`), `${KEY}\n`);
        fs.writeFileSync(path.join(dir, "robots.txt"), "User-agent: *\n");
        fs.writeFileSync(path.join(dir, "fedcba9876543210.txt"), "Some other text.\n");

        assert.equal(SearchPingUtil.findKey(dir), KEY);
    });

    it("is refused where the site holds none, or more than one", () => {
        const dir = makeSiteDir();
        assert.throws(() => SearchPingUtil.findKey(dir));

        for (const key of [KEY, Array.from(KEY).reverse().join("")])
            fs.writeFileSync(path.join(dir, `${key}.txt`), key);
        assert.throws(() => SearchPingUtil.findKey(dir));
    });

    it("is in the site as it is published", () => {
        assert.doesNotThrow(() => SearchPingUtil.findKey(PUBLIC_DIR));
    });
});

describe("the pages a publish is told of", () => {
    it("are the sitemap's pages whose files it added or changed, the home page by its index file", async () => {
        const changes = SearchPingUtil.readChanges([
            "A", "public/essays/page-2.html",
            "M", "public/essays/page-1.html",
            "M", "public/index.html",
            "M", "public/feed.atom",
            "A", "public/error/404.html",
            "D", "public/essays/page-3.html",
            "M", "ssg/essays/page-4.html",
            "",
        ].join("\0"), "public");
        const changedCount = Array.from(changes.values()).filter(change => change == "changed").length;
        const sitemapXML = await makeSitemap(Math.ceil(changedCount / SHARED_CHANGE_SHARE));

        const {urls, sharedChange} = SearchPingUtil.choosePages(sitemapXML, changes);

        assert.deepEqual(urls.toSorted(), [HOME, `${URL_STATIC}/essays/page-1.html`, `${URL_STATIC}/essays/page-2.html`]);
        assert.equal(sharedChange, 0);
    });

    it("are the new ones alone, where it changed a larger share of the pages than a template's change is told by", async () => {
        const postCount = 39;
        const sitemapXML = await makeSitemap(postCount);
        const shareCount = Math.floor((postCount + 1) * SHARED_CHANGE_SHARE);
        const pagesWith = (changedCount: number): Map<string, PageChange> => {
            const changes = new Map<string, PageChange>([[`essays/page-${postCount}.html`, "added"]]);
            for (let i = 1; i <= changedCount; ++i)
                changes.set(`essays/page-${i}.html`, "changed");
            return changes;
        };

        const within = SearchPingUtil.choosePages(sitemapXML, pagesWith(shareCount));
        assert.equal(within.urls.length, shareCount + 1);
        assert.equal(within.sharedChange, 0);

        const beyond = SearchPingUtil.choosePages(sitemapXML, pagesWith(shareCount + 1));
        assert.deepEqual(beyond.urls, [`${URL_STATIC}/essays/page-${postCount}.html`]);
        assert.equal(beyond.sharedChange, shareCount + 1);
    });
});

describe("telling the search engines", () => {
    it("sends a host's pages to IndexNow in one request, once the host has served the key and each page has answered", async () => {
        const {io, calls} = makeIO({
            [KEY_URL]: SERVES_KEY, [HOME]: {status: 200}, [POST]: {status: 200}, [INDEXNOW_ENDPOINT]: {status: 200},
        });

        const results = await SearchPingUtil.tell([HOME, POST], KEY, io);

        assert.deepEqual(results, [{origin: URL_STATIC, told: [HOME, POST], untold: []}]);
        assert.deepEqual(calls.map(call => `${call.method} ${call.url}`).toSorted(),
            [`GET ${KEY_URL}`, `HEAD ${HOME}`, `HEAD ${POST}`, `POST ${INDEXNOW_ENDPOINT}`].toSorted());
        const request = calls[calls.length - 1];
        assert.equal(request.url, INDEXNOW_ENDPOINT);
        assert.equal(request.contentType, "application/json; charset=utf-8");
        assert.deepEqual(JSON.parse(request.body!), {host: new URL(URL_STATIC).host, key: KEY, urlList: [HOME, POST]});
    });

    it("takes IndexNow's word that a ping was received, and any other answer or none as not told", async () => {
        const answersWith = (indexNow: Answer) => ({[KEY_URL]: SERVES_KEY, [HOME]: {status: 200}, [INDEXNOW_ENDPOINT]: indexNow});

        const [pending] = await SearchPingUtil.tell([HOME], KEY, makeIO(answersWith({status: 202})).io);
        assert.deepEqual(pending.told, [HOME]);

        const [refused] = await SearchPingUtil.tell([HOME], KEY, makeIO(answersWith({status: 403})).io);
        assert.deepEqual(refused.told, []);
        assert.deepEqual(refused.untold.map(page => page.url), [HOME]);
        assert.match(refused.untold[0].why, /403/);

        const [unanswered] = await SearchPingUtil.tell([HOME], KEY, makeIO(answersWith("down")).io);
        assert.deepEqual(unanswered.told, []);
        assert.deepEqual(unanswered.untold.map(page => page.url), [HOME]);
    });

    it("asks each host for the key, and sends each its own pages", async () => {
        const game = `${URL_ROBOT_ROOMS}/`;
        const {io, calls} = makeIO({
            [KEY_URL]: SERVES_KEY, [HOME]: {status: 200},
            [`${URL_ROBOT_ROOMS}/${KEY}.txt`]: SERVES_KEY, [game]: {status: 200},
            [INDEXNOW_ENDPOINT]: {status: 200},
        });

        const results = await SearchPingUtil.tell([HOME, game], KEY, io);

        assert.deepEqual(results.map(result => result.told), [[HOME], [game]]);
        assert.deepEqual(sent(calls), [
            {host: new URL(URL_STATIC).host, key: KEY, urlList: [HOME]},
            {host: new URL(URL_ROBOT_ROOMS).host, key: KEY, urlList: [game]},
        ]);
    });

    it("tells nothing of a host that does not serve the key", async () => {
        for (const keyAnswer of [{status: 404}, {status: 200, text: "Some other text."}, {status: 302}])
        {
            const {io, calls} = makeIO({[KEY_URL]: keyAnswer, [HOME]: {status: 200}, [INDEXNOW_ENDPOINT]: {status: 200}});

            const [result] = await SearchPingUtil.tell([HOME], KEY, io);

            assert.deepEqual(result.told, []);
            assert.deepEqual(result.untold.map(page => page.url), [HOME]);
            assert.ok(result.untold[0].why.includes(KEY_URL));
            assert.deepEqual(calls.map(call => call.url), [KEY_URL]);
        }
    });

    it("leaves out a page that does not answer as itself, and tells of the rest", async () => {
        const {io, calls} = makeIO({
            [KEY_URL]: SERVES_KEY, [HOME]: {status: 302}, [POST]: {status: 200}, [INDEXNOW_ENDPOINT]: {status: 200},
        });

        const [result] = await SearchPingUtil.tell([HOME, POST], KEY, io);

        assert.deepEqual(result.told, [POST]);
        assert.deepEqual(result.untold.map(page => page.url), [HOME]);
        assert.match(result.untold[0].why, /302/);
        assert.deepEqual(sent(calls).map(request => request.urlList), [[POST]]);
    });

    it("sends IndexNow nothing where no page answers", async () => {
        const {io, calls} = makeIO({[KEY_URL]: SERVES_KEY, [HOME]: {status: 302}, [INDEXNOW_ENDPOINT]: {status: 200}});

        const [result] = await SearchPingUtil.tell([HOME], KEY, io);

        assert.deepEqual(result.told, []);
        assert.deepEqual(sent(calls), []);
    });

    it("asks a host that is restarting again, after a pause, until it answers", async () => {
        const {io, pauses} = makeIO({
            [KEY_URL]: [{status: 502}, "down", SERVES_KEY], [HOME]: [{status: 503}, {status: 200}],
            [INDEXNOW_ENDPOINT]: {status: 200},
        });

        const [result] = await SearchPingUtil.tell([HOME], KEY, io);

        assert.deepEqual(result.told, [HOME]);
        assert.deepEqual(pauses, [ASK_PAUSE_MS, ASK_PAUSE_MS, ASK_PAUSE_MS]);
    });

    it("gives up on a host that goes on failing to answer", async () => {
        const {io, calls, pauses} = makeIO({[KEY_URL]: {status: 502}, [INDEXNOW_ENDPOINT]: {status: 200}});

        const [result] = await SearchPingUtil.tell([HOME], KEY, io);

        assert.deepEqual(result.told, []);
        assert.deepEqual(result.untold.map(page => page.url), [HOME]);
        assert.equal(calls.length, ASK_ATTEMPTS);
        assert.equal(pauses.length, ASK_ATTEMPTS - 1);
        assert.deepEqual(sent(calls), []);
    });

    it("asks the hosts all the same on a dry run, and IndexNow nothing", async () => {
        const {io, calls} = makeIO({
            [KEY_URL]: SERVES_KEY, [HOME]: {status: 200}, [POST]: {status: 404}, [INDEXNOW_ENDPOINT]: {status: 200},
        });

        const [result] = await SearchPingUtil.tell([HOME, POST], KEY, io, true);

        assert.deepEqual(result.told, [HOME]);
        assert.deepEqual(result.untold.map(page => page.url), [POST]);
        assert.deepEqual(calls.map(call => call.url).toSorted(), [KEY_URL, HOME, POST].toSorted());
    });
});

describe("the workflows", () => {
    it("run the generator's scripts where they are", () => {
        const repoDir = path.dirname(PUBLIC_DIR);
        const workflowsDir = path.join(repoDir, ".github/workflows");
        const scripts = fs.readdirSync(workflowsDir)
            .flatMap(fileName => Array.from(
                fs.readFileSync(path.join(workflowsDir, fileName), "utf8").matchAll(/\bnode (ssg\/[\w./-]+\.ts)\b/g),
                match => match[1]));

        assert.ok(scripts.length > 0);
        for (const script of scripts)
            assert.ok(fs.existsSync(path.join(repoDir, script)), `${script} is run by a workflow`);
    });
});
