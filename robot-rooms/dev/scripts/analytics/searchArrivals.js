// The game's page loads that a search engine sent, read from the server's nginx access log: per day and
// per engine, with what each landed on. A visitor from a search carries no `?ref=` tag, so the funnel
// counts them under `direct`, and the referer of their page load is the only trace they leave.
// Read-only: one fixed command over SSH, and no address of a visitor is printed.
//
// Usage:
//   node dev/scripts/analytics/searchArrivals.js
//
// Prints JSON. The log covers the days the server keeps (its rotation), has no host column (live and
// staging share it), and a browser names only the engine's site, never the words searched. The site's
// own pages (thingspool.net) are served elsewhere and are not in it.

const { execFileSync } = require("child_process");

const SSH_TARGET = "root@222.239.251.208";
const ACCESS_LOGS = "/var/log/nginx/access.log*";

// A host's label as it appears in a referer, and the name it is counted under.
const ENGINES = [
    ["google", "google"], ["bing", "bing"], ["duckduckgo", "duckduckgo"], ["yahoo", "yahoo"],
    ["yandex", "yandex"], ["baidu", "baidu"], ["ecosia", "ecosia"], ["brave", "brave"],
    ["startpage", "startpage"], ["naver", "naver"], ["daum", "daum"], ["kagi", "kagi"],
    ["qwant", "qwant"], ["sogou", "sogou"], ["seznam", "seznam"],
];
const ENGINE_LABELS = ENGINES.map(([label]) => label).join("|");

const LINE = /^(\S+) \S+ \S+ \[([^\]]+)\] "([A-Z]+) (\S+) [^"]*" (\d{3}) \S+ "([^"]*)" "([^"]*)"/;
const ROOM_ADDRESS = /^\/[A-Za-z0-9]{20}$/;
// What no page of the game is named: an address that asks for one of these is a scanner, and scanners
// send a search engine's referer with everything they try.
const SCANNER_TARGET = /^\/(\.|wp-|config|secrets|credentials)|\.(php|bak|ya?ml|json|gz|save|old|sql|zip)$/i;
// A sign-in comes back from the provider's own pages, and a search engine's own checker is no visitor.
const SIGN_IN_HOST = /^accounts\./;
const BOT_AGENT = /bot|crawl|spider|slurp|inspectiontool|headless|lighthouse|python|curl|wget/i;
const MONTHS = { Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06",
    Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12" };

function ssh(command)
{
    // BatchMode fails fast without an agent key instead of prompting.
    return execFileSync("ssh",
        ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "-o", "LogLevel=ERROR", SSH_TARGET, command],
        { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function engineOf(host)
{
    const labels = host.split(".");
    const match = ENGINES.find(([label]) => labels.includes(label));
    return match ? match[1] : undefined;
}

// "19/Dec/2026:10:33:01 +0900" -> "2026-12-19", in the server's own time zone.
function dayOf(time)
{
    const [day, month, year] = time.slice(0, 11).split("/");
    return `${year}-${MONTHS[month]}-${day}`;
}

function landingOf(path)
{
    if (path === "/")
        return "frontDoor";
    if (path === "/hub")
        return "hub";
    return ROOM_ADDRESS.test(path) ? "room" : undefined;
}

function count(tally, key)
{
    tally[key] = (tally[key] || 0) + 1;
}

function read()
{
    const refererPattern = `"https?://([a-z0-9-]+\\.)*(${ENGINE_LABELS})\\.[a-z.]+(/[^"]*)?" "`;
    const raw = ssh(`zcat -f ${ACCESS_LOGS} 2>/dev/null | grep -a -i -E '${refererPattern}' || true`);
    const span = ssh(`zcat -f ${ACCESS_LOGS} 2>/dev/null | awk '{print substr($4, 2, 11)}' | sort -u`);
    const days = span.split("\n").filter(Boolean).map(dayOf).sort();

    const rows = [];
    for (const line of raw.split("\n"))
    {
        const match = LINE.exec(line);
        if (!match)
            continue;
        const [, address, time, method, target, status, referer, agent] = match;
        let host;
        try { host = new URL(referer).hostname.toLowerCase(); }
        catch { continue; }
        rows.push({ address, day: dayOf(time), method, path: target.split("?")[0],
            tagged: /[?&]ref=/.test(target), status, host, agent });
    }

    const scanners = new Set(rows.filter(row => SCANNER_TARGET.test(row.path)).map(row => row.address));
    const left = { signIn: 0, scanner: 0, bot: 0, notAPage: 0 };
    const byDay = {}, byEngine = {}, byLanding = {};
    const visitors = new Set();
    let arrivals = 0, tagged = 0;

    for (const row of rows)
    {
        const engine = engineOf(row.host);
        const landing = landingOf(row.path);
        if (SIGN_IN_HOST.test(row.host))
            left.signIn++;
        else if (scanners.has(row.address))
            left.scanner++;
        else if (BOT_AGENT.test(row.agent))
            left.bot++;
        else if (!engine || !landing || row.method !== "GET" || (row.status !== "200" && row.status !== "304"))
            left.notAPage++;
        else
        {
            arrivals++;
            visitors.add(row.address);
            count(byDay, row.day);
            count(byEngine, engine);
            count(byLanding, landing);
            if (row.tagged)
                tagged++;
        }
    }

    return {
        logCovers: { from: days[0], to: days[days.length - 1], days: days.length },
        arrivals,
        visitors: visitors.size,
        tagged,
        byEngine,
        byLanding,
        byDay: Object.fromEntries(Object.entries(byDay).sort()),
        leftOut: left,
    };
}

try
{
    console.log(JSON.stringify(read(), null, 2));
}
catch (e)
{
    console.error(JSON.stringify({ error: e.message, target: SSH_TARGET }, null, 2));
    process.exit(1);
}
