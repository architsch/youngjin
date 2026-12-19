import fs from "node:fs";
import path from "node:path";

export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";

// A publish that changes more of the sitemap's pages than this share at once has changed what they share (a template),
// and IndexNow is for the pages that changed, never a whole site: only the new ones are told of then.
export const SHARED_CHANGE_SHARE = 0.25;

// How often, and how far apart, a host that fails to answer is asked again: it may be restarting.
export const ASK_ATTEMPTS = 12;
export const ASK_PAUSE_MS = 5000;
const ASK_TIMEOUT_MS = 10000;
const PAGES_ASKED_AT_ONCE = 16;

const KEY_FILE_PATTERN = /^([A-Za-z0-9-]{8,128})\.txt$/;

const REFUSALS: {[status: number]: string} = {
    400: "the request was not in its format",
    403: "the key was not accepted",
    422: "a page is not of this host, or the key does not fit",
    429: "too many requests",
};

export type PageChange = "added" | "changed";

// What reaches outside, so that a test can stand in for it.
export type PingIO = {
    fetch: typeof fetch,
    pause: (ms: number) => Promise<void>,
};

export type PingResult = {
    origin: string,
    // The pages IndexNow took (on a dry run, those it would have been sent).
    told: string[],
    untold: {url: string, why: string}[],
};

async function ask(io: PingIO, url: string, method: "GET" | "HEAD"): Promise<Response | undefined>
{
    for (let attempt = 1; ; ++attempt)
    {
        let response: Response | undefined;
        try
        {
            response = await io.fetch(url, {method, redirect: "manual", signal: AbortSignal.timeout(ASK_TIMEOUT_MS)});
        }
        catch
        {
            response = undefined;
        }
        if ((response != undefined && response.status < 500) || attempt >= ASK_ATTEMPTS)
            return response;
        await io.pause(ASK_PAUSE_MS);
    }
}

function answerOf(response: Response | undefined): string
{
    return (response == undefined) ? "gave no answer" : `answered ${response.status}`;
}

async function tellOfOrigin(origin: string, urls: string[], key: string, io: PingIO, dryRun: boolean): Promise<PingResult>
{
    const result: PingResult = {origin, told: [], untold: []};

    // An engine takes a ping for a page only where the page's own host serves the key.
    const keyURL = `${origin}/${key}.txt`;
    const keyAnswer = await ask(io, keyURL, "GET");
    if (keyAnswer?.status != 200 || (await keyAnswer.text()).trim() != key)
    {
        const why = `its host does not serve the key (${keyURL} ${answerOf(keyAnswer)})`;
        result.untold = urls.map(url => ({url, why}));
        return result;
    }

    // A page that is not answering as itself (a closed game sends everyone elsewhere) would be read as moved or gone.
    const answering: string[] = [];
    for (let i = 0; i < urls.length; i += PAGES_ASKED_AT_ONCE)
    {
        const batch = urls.slice(i, i + PAGES_ASKED_AT_ONCE);
        const answers = await Promise.all(batch.map(url => ask(io, url, "HEAD")));
        batch.forEach((url, j) => {
            if (answers[j]?.status == 200)
                answering.push(url);
            else
                result.untold.push({url, why: `it ${answerOf(answers[j])}`});
        });
    }
    if (answering.length == 0)
        return result;
    if (dryRun)
    {
        result.told = answering;
        return result;
    }

    let status: number | undefined;
    try
    {
        const response = await io.fetch(INDEXNOW_ENDPOINT, {
            method: "POST",
            headers: {"content-type": "application/json; charset=utf-8"},
            body: JSON.stringify({host: new URL(origin).host, key, urlList: answering}),
            signal: AbortSignal.timeout(ASK_TIMEOUT_MS),
        });
        status = response.status;
    }
    catch
    {
        status = undefined;
    }
    if (status == 200 || status == 202)
    {
        result.told = answering;
    }
    else
    {
        const why = (status == undefined)
            ? "IndexNow gave no answer"
            : `IndexNow answered ${status}` + ((REFUSALS[status] != undefined) ? ` (${REFUSALS[status]})` : "");
        result.untold.push(...answering.map(url => ({url, why})));
    }
    return result;
}

// Telling the search engines that take IndexNow (Bing, Naver, Yandex and others; Google takes no pings) which pages
// have changed (see https://www.indexnow.org/documentation).
const SearchPingUtil =
{
    // The site's IndexNow key: the name of the one text file at its root that holds its own name.
    findKey: (siteDir: string): string =>
    {
        const keys = fs.readdirSync(siteDir)
            .map(fileName => KEY_FILE_PATTERN.exec(fileName)?.[1])
            .filter(key => key != undefined)
            .filter(key => fs.readFileSync(path.join(siteDir, `${key}.txt`), "utf8").trim() == key);
        if (keys.length != 1)
            throw new Error(`${siteDir} holds ${keys.length} IndexNow key files, where one is expected.`);
        return keys[0];
    },
    // The files a commit added or changed in one folder, by their paths in it, as `git diff --name-status -z` lists them.
    readChanges: (nameStatus: string, folder: string): Map<string, PageChange> =>
    {
        const changes = new Map<string, PageChange>();
        const fields = nameStatus.split("\0");
        for (let i = 0; i + 1 < fields.length; i += 2)
        {
            const [status, filePath] = [fields[i], fields[i + 1]];
            if (status != "D" && filePath.startsWith(`${folder}/`))
                changes.set(filePath.substring(folder.length + 1), (status == "A") ? "added" : "changed");
        }
        return changes;
    },
    // The sitemap's pages, each with its file in the site's folder.
    listSitemapPages: (sitemapXML: string): {url: string, file: string}[] =>
    {
        return Array.from(sitemapXML.matchAll(/<loc>([^<]+)<\/loc>/g), match => {
            const url = match[1].trim();
            const pagePath = decodeURIComponent(new URL(url).pathname).substring(1);
            return {url, file: (pagePath == "" || pagePath.endsWith("/")) ? `${pagePath}index.html` : pagePath};
        });
    },
    // Which of the sitemap's pages the engines are told of, given the files a publish added or changed, and how many
    // changed pages were left out as a change to what they share.
    choosePages: (sitemapXML: string, changes: Map<string, PageChange>): {urls: string[], sharedChange: number} =>
    {
        const pages = SearchPingUtil.listSitemapPages(sitemapXML);
        const changed = pages.filter(page => changes.get(page.file) == "changed");
        if (changed.length > pages.length * SHARED_CHANGE_SHARE)
        {
            return {
                urls: pages.filter(page => changes.get(page.file) == "added").map(page => page.url),
                sharedChange: changed.length,
            };
        }
        return {urls: pages.filter(page => changes.has(page.file)).map(page => page.url), sharedChange: 0};
    },
    // Tells the engines of these pages, each host's in one request. A dry run asks the hosts but not IndexNow.
    tell: async (urls: string[], key: string, io: PingIO, dryRun: boolean = false): Promise<PingResult[]> =>
    {
        const urlsByOrigin = new Map<string, string[]>();
        for (const url of urls)
        {
            const origin = new URL(url).origin;
            urlsByOrigin.set(origin, [...(urlsByOrigin.get(origin) ?? []), url]);
        }
        const results: PingResult[] = [];
        for (const [origin, originURLs] of urlsByOrigin)
            results.push(await tellOfOrigin(origin, originURLs, key, io, dryRun));
        return results;
    },
}

export default SearchPingUtil;
