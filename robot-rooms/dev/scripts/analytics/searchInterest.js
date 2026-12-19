// What people type into a search engine, and how often one phrase against another: the evidence the
// listings' copy is built on (see .claude/skills/distribution-push/reference/search-copy.md).
// Read-only, and sends nothing but the phrases given. Both sources are Google's own pages' unofficial
// endpoints, so either may change or refuse without notice.
//
// Usage:
//   node dev/scripts/analytics/searchInterest.js suggest "<phrase>" ["<phrase>" ...] [--geo US]
//   node dev/scripts/analytics/searchInterest.js compare "<phrase>" ["<phrase>" ...] [--anchor "sandbox games"] [--geo US] [--time "today 12-m"]
//
// `suggest` prints what autocomplete offers after each phrase: the words people add to it.
// `compare` prints each phrase's search interest as a multiple of the anchor's (Google Trends, worldwide
// unless --geo, over --time). Trends rounds to whole points out of 100, so a group marked `coarse`
// (its anchor under COARSE_ANCHOR_POINTS) gives the order of size only. A broad phrase ("virtual world",
// "ai pet") counts every meaning it has, not only people looking for a game.
//
// Both print JSON on stdout.

const CLIENT_NAME = "robot-rooms-search-interest";
const DEFAULT_ANCHOR = "sandbox games";
const DEFAULT_TIME = "today 12-m";
// Trends compares five phrases at most: the anchor and four others.
const PHRASES_PER_GROUP = 4;
const COARSE_ANCHOR_POINTS = 5;
const PAUSE_MS = 2500;
const MAX_ATTEMPTS = 4;

const OPTIONS_WITH_VALUE = ["--geo", "--anchor", "--time"];

function arg(name, fallback)
{
    const i = process.argv.indexOf(name);
    return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback;
}

function phrases()
{
    const found = [];
    for (let i = 3; i < process.argv.length; i++)
    {
        if (OPTIONS_WITH_VALUE.includes(process.argv[i]))
            i++;
        else
            found.push(process.argv[i]);
    }
    return found;
}

function sleep(ms)
{
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function suggest(phrase, geo)
{
    const url = "https://suggestqueries.google.com/complete/search?client=firefox&hl=en&oe=utf-8"
        + `&gl=${encodeURIComponent(geo.toLowerCase())}&q=${encodeURIComponent(phrase)}`;
    const res = await fetch(url, { headers: { "User-Agent": CLIENT_NAME } });
    if (!res.ok)
        throw new Error(`suggestions for "${phrase}": HTTP ${res.status}`);
    return JSON.parse(await res.text())[1];
}

function cookiesOf(res)
{
    return res.headers.getSetCookie().map(cookie => cookie.split(";")[0]).join("; ");
}

// Trends answers 429 to a request without the cookie its own page sets.
async function trendsCookie()
{
    const res = await fetch("https://trends.google.com/trends/explore?geo=US",
        { headers: { "User-Agent": CLIENT_NAME }, redirect: "manual" });
    return cookiesOf(res);
}

async function trendsJson(url, session)
{
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++)
    {
        const res = await fetch(url, { headers: { "User-Agent": CLIENT_NAME, "Cookie": session.cookie } });
        if (res.ok)
        {
            // The body opens with a guard line before its JSON.
            const text = await res.text();
            return JSON.parse(text.slice(text.indexOf("{")));
        }
        if (res.status != 429)
            throw new Error(`Google Trends: HTTP ${res.status}`);
        const cookie = cookiesOf(res);
        if (cookie)
            session.cookie = cookie;
        await sleep(PAUSE_MS * 2 * attempt);
    }
    throw new Error("Google Trends keeps answering 429 (too many requests): try again later");
}

async function averagePoints(group, geo, time, session)
{
    const req = { comparisonItem: group.map(keyword => ({ keyword, geo, time })), category: 0, property: "" };
    const explore = await trendsJson("https://trends.google.com/trends/api/explore?hl=en-US&tz=0&req="
        + encodeURIComponent(JSON.stringify(req)), session);
    const widget = explore.widgets.find(w => w.id == "TIMESERIES");
    const series = await trendsJson("https://trends.google.com/trends/api/widgetdata/multiline?hl=en-US&tz=0&req="
        + encodeURIComponent(JSON.stringify(widget.request)) + "&token=" + encodeURIComponent(widget.token), session);
    const points = series.default.timelineData;
    return group.map((_, i) => points.reduce((sum, point) => sum + point.value[i], 0) / points.length);
}

async function runSuggest()
{
    const geo = arg("--geo", "US");
    const result = {};
    for (const phrase of phrases())
    {
        result[phrase] = await suggest(phrase, geo);
        await sleep(PAUSE_MS / 8);
    }
    console.log(JSON.stringify({ source: "Google autocomplete", geo, suggestions: result }, null, 2));
}

async function runCompare()
{
    const anchor = arg("--anchor", DEFAULT_ANCHOR);
    const geo = arg("--geo", "");
    const time = arg("--time", DEFAULT_TIME);
    const others = phrases().filter(phrase => phrase != anchor);
    const session = { cookie: await trendsCookie() };
    const rows = [];
    for (let i = 0; i < others.length; i += PHRASES_PER_GROUP)
    {
        const group = [anchor, ...others.slice(i, i + PHRASES_PER_GROUP)];
        const points = await averagePoints(group, geo, time, session);
        const coarse = points[0] < COARSE_ANCHOR_POINTS;
        for (let j = 1; j < group.length; j++)
        {
            rows.push({
                phrase: group[j],
                timesAnchor: points[0] > 0 ? Number((points[j] / points[0]).toFixed(2)) : null,
                ...(coarse ? { coarse: true } : {}),
            });
        }
        await sleep(PAUSE_MS);
    }
    rows.sort((a, b) => (b.timesAnchor ?? 0) - (a.timesAnchor ?? 0));
    console.log(JSON.stringify({
        source: "Google Trends", geo: geo || "worldwide", time, anchor, anchorIs: 1, interest: rows,
    }, null, 2));
}

async function main()
{
    const command = process.argv[2];
    if (command == "suggest" && phrases().length > 0)
        await runSuggest();
    else if (command == "compare" && phrases().length > 0)
        await runCompare();
    else
    {
        console.error("Usage: searchInterest.js suggest|compare \"<phrase>\" [\"<phrase>\" ...] [--geo US] [--anchor \"sandbox games\"] [--time \"today 12-m\"]");
        process.exit(1);
    }
}

main().catch(error =>
{
    console.error(error.message);
    process.exit(1);
});
