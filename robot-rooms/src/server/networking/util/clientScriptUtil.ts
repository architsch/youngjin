import crypto from "crypto";
import fs from "fs/promises";
import LogUtil from "../../../shared/system/util/logUtil";
import FileUtil from "../../ssg/util/fileUtil";
import { CLIENT_SCRIPT_CHECK_INTERVAL_MS, IS_PUBLIC_SITE, URL_STATIC } from "../../system/serverConstants";

type SiteCopy = {url: string, integrity: string};

// The scripts the game page loads (see mypage.ejs).
const SCRIPT_NAMES = ["vendor.three", "vendor.react", "vendor.misc", "bundle"];
const CHECK_TIMEOUT_MS = 10000;

// This build's scripts as the site would have them, and those it was last seen to have.
const expectedCopies: {[scriptName: string]: SiteCopy} = {};
let foundCopies: {[scriptName: string]: SiteCopy} = {};
let lastReport: string | undefined;

// The site, on a CDN near most players, has the client scripts too, each named by its contents (see
// addClientScriptsToSite.js). The game page loads from there those seen there, and the others from this server.
const ClientScriptUtil =
{
    getSiteCopies: (): {[scriptName: string]: SiteCopy} => foundCopies,
    start: async (): Promise<void> =>
    {
        // Once: a deploy or a promotion replaces the files while this process still runs.
        for (const name of SCRIPT_NAMES)
        {
            const fileName = `${name}${IS_PUBLIC_SITE ? ".live" : ""}.js`;
            try
            {
                const contents = await fs.readFile(FileUtil.getAbsoluteFilePath(fileName, "dist/client"));
                const digest = crypto.createHash("sha256").update(contents).digest();
                expectedCopies[name] = {
                    url: `${URL_STATIC}/app/js/${name}.${digest.toString("hex").slice(0, 16)}.js`,
                    integrity: `sha256-${digest.toString("base64")}`,
                };
            }
            catch (err)
            {
                LogUtil.log("Failed to read client script", {fileName, err}, "high", "error");
            }
        }
        await look();
        setInterval(look, CLIENT_SCRIPT_CHECK_INTERVAL_MS).unref();
    },
}

async function look(): Promise<void>
{
    const found: {[scriptName: string]: SiteCopy} = {};
    await Promise.all(Object.entries(expectedCopies).map(async ([name, copy]) => {
        if (await isServed(copy.url))
            found[name] = copy;
    }));
    foundCopies = found;

    // Some may be missing for a while after a push, which publishes the site and restarts the server at once.
    const missing = SCRIPT_NAMES.filter(name => !found[name]);
    const report = missing.join();
    if (report != lastReport)
        LogUtil.log("Client scripts on the site", {found: Object.keys(found), missing}, "medium", "info");
    lastReport = report;
}

async function isServed(url: string): Promise<boolean>
{
    try
    {
        return (await fetch(url, {method: "HEAD", signal: AbortSignal.timeout(CHECK_TIMEOUT_MS)})).ok;
    }
    catch
    {
        return false;
    }
}

export default ClientScriptUtil;
