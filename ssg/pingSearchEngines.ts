// Tells the search engines that take IndexNow which pages have changed (`npm run ping`): the sitemap's pages whose
// files changed since a commit (--since, as the workflow that follows each publish runs it), and any address named.
// With --dry-run it asks the pages' hosts all it would, and tells the engines nothing.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import SearchPingUtil from "./util/searchPingUtil.ts";
import type { PingIO } from "./util/searchPingUtil.ts";
import { PUBLIC_DIR } from "./siteConstants.ts";

const USAGE = "Usage: npm run ping -- [--dry-run] [--since <commit>] [<address>...]";
const GIT_OUTPUT_MAX_BYTES = 16 * 1024 * 1024;

function fail(message: string): never
{
    console.error(`❌ ${message}`);
    process.exit(1);
}

function readArgs(): {since: string | undefined, dryRun: boolean, addresses: string[]}
{
    try
    {
        const {values, positionals} = parseArgs({
            options: {since: {type: "string"}, "dry-run": {type: "boolean", default: false}},
            allowPositionals: true,
        });
        return {since: values.since, dryRun: values["dry-run"], addresses: positionals};
    }
    catch (err)
    {
        fail(`${(err instanceof Error) ? err.message : String(err)}\n${USAGE}`);
    }
}

// The sitemap's pages that the engines are told of for what changed in the site's folder since a commit.
function listChangedPages(since: string): string[]
{
    const repoDir = path.dirname(PUBLIC_DIR);
    const siteFolder = path.basename(PUBLIC_DIR);
    let nameStatus: string;
    try
    {
        nameStatus = execFileSync("git",
            ["-C", repoDir, "diff", "--name-status", "-z", "--no-renames", "--end-of-options", since, "--", siteFolder],
            {encoding: "utf8", maxBuffer: GIT_OUTPUT_MAX_BYTES, stdio: ["ignore", "pipe", "pipe"]});
    }
    catch (err)
    {
        fail(`The site's files could not be compared with [${since}]: ${(err instanceof Error) ? err.message : String(err)}`);
    }
    const sitemapXML = fs.readFileSync(path.join(PUBLIC_DIR, "sitemap.xml"), "utf8");
    const {urls, sharedChange} = SearchPingUtil.choosePages(sitemapXML, SearchPingUtil.readChanges(nameStatus, siteFolder));
    if (sharedChange > 0)
    {
        console.log(`${sharedChange} of the sitemap's pages changed together, which is a change to what they share: `
            + `only the new ones among them are told of.`);
    }
    return urls;
}

const {since, dryRun, addresses} = readArgs();
if (since == undefined && addresses.length == 0)
    fail(USAGE);
for (const address of addresses)
{
    if (!URL.canParse(address))
        fail(`[${address}] is no address.\n${USAGE}`);
}

const urls = [...addresses, ...((since == undefined) ? [] : listChangedPages(since))];
if (urls.length == 0)
{
    console.log("✅ No page to tell the search engines of.");
    process.exit(0);
}

let key: string;
try
{
    key = SearchPingUtil.findKey(PUBLIC_DIR);
}
catch (err)
{
    fail((err instanceof Error) ? err.message : String(err));
}

const io: PingIO = {fetch, pause: ms => new Promise(resolve => setTimeout(resolve, ms))};
const results = await SearchPingUtil.tell(urls, key, io, dryRun);

let untoldCount = 0;
for (const result of results)
{
    if (result.told.length > 0)
    {
        console.log(`✅ The search engines ${dryRun ? "would be" : "were"} told of ${result.told.length} of `
            + `${result.origin}'s pages:\n${result.told.map(url => `   ${url}`).join("\n")}`);
    }
    for (const {url, why} of result.untold)
        console.error(`❌ They were not told of ${url}: ${why}.`);
    untoldCount += result.untold.length;
}
process.exit((untoldCount > 0) ? 1 : 0);
