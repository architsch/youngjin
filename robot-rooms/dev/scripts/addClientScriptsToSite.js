// Adds the game's client scripts to the site about to be published (see static.yml), each named by its contents, so
// that the game page can load them from the site's CDN. ClientScriptUtil looks for them there by the same names.
//
//   node dev/scripts/addClientScriptsToSite.js <client folder> <site folder> [server URL...]
//
// They are those of the build in the client folder, and those each given server is serving now: live stays on an older
// build until the next is promoted to it. What a server doesn't hand over is only left out, and its pages load that
// from the server itself. Runs with what Node.js brings alone, as the workflow installs nothing.

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

// As Nginx serves them (see nginx_default.txt).
const SCRIPT_PATTERN = /^(bundle|vendor\.[a-z]+)\.js$/;

// A deploy to the server takes its files away for a moment.
const MAX_ATTEMPTS = 4;
const RETRY_PAUSE_MS = 20000;
const TIMEOUT_MS = 30000;

async function addClientScriptsToSite(clientDir, siteDir, serverURLs, retryPauseMs = RETRY_PAUSE_MS)
{
    const outDir = path.join(siteDir, "app/js");
    fs.mkdirSync(outDir, { recursive: true });

    const add = (fileName, contents, origin) =>
    {
        const hash = crypto.createHash("sha256").update(contents).digest("hex").slice(0, 16);
        const publishedName = fileName.replace(/\.js$/, `.${hash}.js`);
        fs.writeFileSync(path.join(outDir, publishedName), contents);
        console.log(`  ${origin}: ${fileName} -> ${publishedName}`);
    };

    const fileNames = fs.readdirSync(clientDir);
    const scriptNames = fileNames.filter(fileName => SCRIPT_PATTERN.test(fileName));
    for (const fileName of scriptNames)
        add(fileName, fs.readFileSync(path.join(clientDir, fileName)), "this build");

    // The scripts' first lines name these.
    for (const fileName of fileNames.filter(fileName => fileName.endsWith(".js.LICENSE.txt")))
        fs.copyFileSync(path.join(clientDir, fileName), path.join(outDir, fileName));

    await Promise.all(serverURLs.flatMap(serverURL => scriptNames.map(async fileName =>
    {
        const url = `${serverURL}/app/${fileName}`;
        try
        {
            add(fileName, await download(url, retryPauseMs), serverURL);
        }
        catch (err)
        {
            console.log(`::warning::Left out of the site: ${url} (${err.message})`);
        }
    })));
}

async function download(url, retryPauseMs)
{
    for (let attempt = 1; ; ++attempt)
    {
        try
        {
            const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
            if (!response.ok)
                throw new Error(`HTTP ${response.status}`);
            return Buffer.from(await response.arrayBuffer());
        }
        catch (err)
        {
            if (attempt == MAX_ATTEMPTS)
                throw err;
            await new Promise(resolve => setTimeout(resolve, retryPauseMs));
        }
    }
}

if (require.main === module)
{
    const [clientDir, siteDir, ...serverURLs] = process.argv.slice(2);
    if (siteDir === undefined)
    {
        console.error("Usage: node dev/scripts/addClientScriptsToSite.js <client folder> <site folder> [server URL...]");
        process.exit(1);
    }
    console.log(`Adding the game's client scripts to [${siteDir}]:`);
    void addClientScriptsToSite(clientDir, siteDir, serverURLs);
}

module.exports = { addClientScriptsToSite };
