// Server-side observation for the playtest skill. A public server's error log is mostly background noise
// (scanners, deprecations, socket replacement), so this separates the existing backlog (`history`) from
// what a run added (a byte-offset `baseline` / `diff`).
//
// Usage:
//   node dev/scripts/playtest/serverMonitor.js history  [--app staging|live] [--top 20]
//   node dev/scripts/playtest/serverMonitor.js baseline  [--app staging|live]
//   node dev/scripts/playtest/serverMonitor.js diff      [--app staging|live]
//   node dev/scripts/playtest/serverMonitor.js arrivals  [--app staging|live]
//   node dev/scripts/playtest/serverMonitor.js tutorial  [--app staging|live] [--since YYYY-MM-DD]
//   node dev/scripts/playtest/serverMonitor.js newcomers [--app staging|live] [--since YYYY-MM-DD]
//   node dev/scripts/playtest/serverMonitor.js drops     [--app staging|live]
//   node dev/scripts/playtest/serverMonitor.js frames    [--app staging|live]
//   node dev/scripts/playtest/serverMonitor.js metrics
//
// Every command prints JSON on stdout.

const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const { ssh } = require("../vps/ssh");

const LOG_DIR = "/root/.pm2/logs";
const STATE_DIR = path.join(__dirname, "../../../temp/playtest");
const HEALTH_URL = { staging: "https://staging.thingspool.net/health", live: "https://app.thingspool.net/health" };

// PM2 logs are `<app>-<stream>-<id>.log`, rotated `<app>-<stream>-<id>__<date>.log`; ids vary, hence globs.
// pm2-logrotate compresses rotated logs to `.log.gz`, so matching `.log` alone silently misses the backlog.
function retainedLogGlob(app, stream)
{
    return `${LOG_DIR}/${app}-${stream}-*.log ${LOG_DIR}/${app}-${stream}-*.log.gz`;
}

// Only appendable (uncompressed, current) logs, since baseline and diff use byte offsets.
function growingLogGlob(app, stream)
{
    return `${LOG_DIR}/${app}-${stream}-*.log`;
}

// An unmatched glob stays literal in the shell, so loops skip non-files.
const SKIP_UNMATCHED = `[ -f "$f" ] || continue;`;

// ─── Classification ─────────────────────────────────────────────────────
// Background noise this server produces regardless of playtests. Explicit (and counted in the output) so
// a pattern that stops being benign stays visible.
const BENIGN = [
    { pattern: /^Page rate limit exceeded .*\.php/i,   why: "Vulnerability scanner probing for PHP endpoints" },
    { pattern: /^API rate limit exceeded/i,            why: "Rate limiter doing its job (may be self-inflicted during a playtest)" },
    { pattern: /^Page rate limit exceeded/i,           why: "Rate limiter doing its job (may be self-inflicted during a playtest)" },
    { pattern: /DeprecationWarning/i,                  why: "Node.js deprecation notice from a dependency" },
    { pattern: /Use `node --trace-deprecation/i,       why: "Continuation of a deprecation notice" },
    { pattern: /Replacing existing socket for userID/i,why: "Normal page refresh — old socket superseded" },
    { pattern: /Skipping stale disconnect handler/i,   why: "Normal consequence of a socket replacement" },
];

function classify(title)
{
    const hit = BENIGN.find(b => b.pattern.test(title));
    return hit ? { benign: true, why: hit.why } : { benign: false, why: null };
}

// Entries are `<title> :: <json>`, optionally prefixed "Trace: " (console.trace). Grouping by title makes
// many occurrences of one bug read as one problem.
function normalize(line)
{
    let text = line.replace(/^Trace:\s*/, "").trim();
    const sep = text.indexOf(" :: ");
    if (sep >= 0) text = text.substring(0, sep);
    // Collapse the identifiers that would otherwise split one recurring message into many.
    return text
        .replace(/\b[0-9a-fA-F]{16,}\b/g, "<id>")
        .replace(/\b[A-Za-z0-9_-]{20}\b/g, "<id>")
        .replace(/\b\d+\b/g, "<n>")
        .substring(0, 160);
}

// Stack frames belong to the entry above them, not to entries of their own.
function isStackFrame(line)
{
    return /^\s+at\s/.test(line) || /^\s*\.\.\./.test(line);
}

function summarize(text, topN)
{
    const groups = new Map();
    let stackFrames = 0;

    for (const raw of text.split("\n"))
    {
        const line = raw.replace(/\r$/, "");
        if (line.trim().length === 0) continue;
        if (isStackFrame(line)) { stackFrames++; continue; }
        // pm2 prints a banner naming the file when several are tailed at once.
        if (/^==>.*<==$/.test(line.trim())) continue;

        const title = normalize(line);
        if (!groups.has(title))
            groups.set(title, { title, count: 0, sample: line.substring(0, 300), ...classify(title) });
        groups.get(title).count++;
    }

    const all = [...groups.values()].sort((a, b) => b.count - a.count);
    return {
        distinctMessages: all.length,
        stackFrameLines: stackFrames,
        needsAttention: all.filter(g => !g.benign).slice(0, topN),
        benignNoise: all.filter(g => g.benign).map(g => ({ title: g.title, count: g.count, why: g.why })),
    };
}

// ─── Commands ───────────────────────────────────────────────────────────

// The pre-playtest survey of what this server has been logging; run before seeding or playtesting.
function history(app, topN)
{
    // `zcat -f` reads compressed and uncompressed logs alike.
    const raw = ssh(`zcat -f ${retainedLogGlob(app, "error")} 2>/dev/null || true`);
    const summary = summarize(raw, topN);

    // Per-day counts show regressions as rate changes.
    const perFile = ssh(`for f in ${retainedLogGlob(app, "error")}; do ` +
        `${SKIP_UNMATCHED} echo "$(basename $f)|$(zcat -f "$f" | wc -l)"; done 2>/dev/null || true`)
        .split("\n").filter(Boolean).map(l => {
            const [file, lines] = l.split("|");
            return { file, lines: parseInt(lines, 10) };
        })
        .sort((a, b) => a.file.localeCompare(b.file));

    return { app, scope: "all retained error logs, compressed ones included", perFile, ...summary };
}

function statePath(app) { return path.join(STATE_DIR, `${app}-baseline.json`); }

function baseline(app)
{
    fs.mkdirSync(STATE_DIR, { recursive: true });

    // Per-file sizes, since pm2 may rotate a log mid-run.
    const sizes = ssh(`for f in ${growingLogGlob(app, "error")} ${growingLogGlob(app, "out")}; do ` +
        `${SKIP_UNMATCHED} echo "$f|$(stat -c %s "$f")"; done 2>/dev/null || true`)
        .split("\n").filter(Boolean).reduce((acc, l) => {
            const [file, size] = l.split("|");
            acc[file] = parseInt(size, 10);
            return acc;
        }, {});

    const state = { app, capturedAt: new Date().toISOString(), sizes, metrics: metrics() };
    fs.writeFileSync(statePath(app), JSON.stringify(state, null, 2));
    return { baselineWritten: statePath(app), files: Object.keys(sizes).length, capturedAt: state.capturedAt };
}

function diff(app)
{
    if (!fs.existsSync(statePath(app)))
        throw new Error(`No baseline for "${app}". Run: serverMonitor.js baseline --app ${app}`);

    const state = JSON.parse(fs.readFileSync(statePath(app), "utf8"));

    // `tail -c +N` is 1-indexed. A file smaller than its baseline was rotated or truncated, so it's read
    // from the start.
    const tailFrom = ([file, size]) =>
        `if [ -f "${file}" ]; then ` +
        `cur=$(stat -c %s "${file}"); ` +
        `if [ "$cur" -lt "${size}" ]; then tail -c +1 "${file}"; else tail -c +${size + 1} "${file}"; fi; ` +
        `fi`;

    // stderr (warnings, errors) and stdout (routine commentary like every DB query) are kept apart, so real
    // errors aren't buried.
    const read = (stream) => {
        const entries = Object.entries(state.sizes).filter(([file]) => file.includes(`-${stream}-`));
        return entries.length > 0 ? ssh(entries.map(tailFrom).join("; ")) : "";
    };

    const appendedErr = read("error");
    const appendedOut = read("out");
    const now = metrics();
    const before = state.metrics;

    // Restarts (a crash or the memory ceiling) are surfaced separately from the logs.
    const restarts = {};
    for (const name of Object.keys(now.pm2 || {}))
    {
        const wasRestarts = before.pm2?.[name]?.restarts;
        if (wasRestarts !== undefined && now.pm2[name].restarts !== wasRestarts)
            restarts[name] = { before: wasRestarts, after: now.pm2[name].restarts };
    }

    const errors = summarize(appendedErr, 50);
    const activity = summarize(appendedOut, 50);

    return {
        app,
        since: state.capturedAt,
        appendedBytes: { error: Buffer.byteLength(appendedErr), out: Buffer.byteLength(appendedOut) },
        // What a playtest is looking for.
        needsAttention: errors.needsAttention,
        benignNoise: errors.benignNoise,
        distinctErrorMessages: errors.distinctMessages,
        stackFrameLines: errors.stackFrameLines,
        // Context, not findings: evidence the server did the work, and events surrounding any error.
        activity: [...activity.needsAttention, ...activity.benignNoise]
            .map(g => ({ title: g.title, count: g.count })),
        restartsDuringWindow: restarts,
        metricsBefore: before,
        metricsAfter: now,
    };
}

// UserTypeEnumMap.Admin in src/shared/user/types/userType.ts (TypeScript, so not requirable).
const ADMIN_USER_TYPE = 0;

// How long people waited to get into a room, in the out logs still kept (see ArrivalLogUtil for what each wait is): by
// build and device, how many waits were logged, their median and what nine in ten stayed under. A page left hidden waits
// for as long as it is, so the longest say little.
function arrivals(app)
{
    const entries = ssh(`zcat -f ${retainedLogGlob(app, "out")} 2>/dev/null | grep -a '^Arrival :: ' || true`)
        .split("\n").filter(line => line.endsWith("}")) // Rotation may cut one short.
        .map(line => JSON.parse(line.slice("Arrival :: ".length)))
        .filter(entry => entry.userType !== ADMIN_USER_TYPE);

    const waits = {};
    for (const { build, mobile, ...entry } of entries)
    {
        const group = ((waits[build] ??= {})[mobile ? "mobile" : "desktop"] ??= {});
        for (const name of ["pageMs", "joinMs", "stepMs", "leftMs"])
        {
            if (entry[name] !== undefined)
                (group[name] ??= []).push(entry[name]);
        }
    }

    const at = (sorted, share) => sorted[Math.floor(share * (sorted.length - 1))];
    for (const group of Object.values(waits).flatMap(byDevice => Object.values(byDevice)))
    {
        for (const [name, values] of Object.entries(group))
        {
            values.sort((a, b) => a - b);
            group[name] = { count: values.length, median: at(values, 0.5), p90: at(values, 0.9) };
        }
    }
    return { app, arrivals: entries.length, waits };
}

// How far people got in the tutorial, in the out logs still kept (see ArrivalLogUtil), by device: how many finished it,
// skipped the rest or left the game, and, for each step somebody stopped at, how many had come to it, how many left or
// skipped there, how many of those never gave the page any input, and how long they had been at it (the median). Each
// person counts once, at the furthest step they came to, however many connections it took them, and a script's page not at
// all (it is only counted apart). With `since` (a date, UTC), only what was logged from then on.
function tutorial(app, since)
{
    const entries = ssh(`zcat -f ${retainedLogGlob(app, "out")} 2>/dev/null | grep -a '^Tutorial :: ' || true`)
        .split("\n").filter(line => line.endsWith("}")) // Rotation may cut one short.
        .map(line => JSON.parse(line.slice("Tutorial :: ".length)))
        .filter(entry => entry.userType !== ADMIN_USER_TYPE && entry.at >= since)
        .sort((a, b) => a.at.localeCompare(b.at));
    const automated = new Set(entries.filter(entry => entry.automated).map(entry => entry.userID));

    const personByID = {};
    for (const entry of entries)
    {
        if (automated.has(entry.userID))
            continue;
        const before = personByID[entry.userID];
        const furthest = (before === undefined || entry.stepNumber >= before.stepNumber) ? entry : before;
        // One who has finished it may be playing it again.
        personByID[entry.userID] = { ...furthest, end: (before?.end === "finished") ? before.end : entry.end,
            acted: entry.acted || before?.acted === true };
    }
    const people = Object.values(personByID);

    const count = (some, end) => some.filter(person => person.end === end).length;
    const sumUp = group => {
        const steps = {};
        for (const stepNumber of [...new Set(group.map(person => person.stepNumber))].sort((a, b) => a - b))
        {
            const stopped = group.filter(person => person.stepNumber === stepNumber);
            const stays = stopped.map(person => person.stayedMs).sort((a, b) => a - b);
            steps[`${stepNumber} ${stopped[0].step ?? "(loading)"}`] = {
                came: group.filter(person => person.stepNumber >= stepNumber).length,
                left: count(stopped, "left"), skipped: count(stopped, "skipped"),
                untouched: stopped.filter(person => !person.acted).length,
                medianStayMs: stays[Math.floor((stays.length - 1) / 2)],
            };
        }
        return { people: group.length, finished: count(group, "finished"), skipped: count(group, "skipped"),
            left: count(group, "left"), steps };
    };
    const builds = {};
    for (const { build } of people)
        builds[build] = (builds[build] ?? 0) + 1;
    return { app, people: people.length, setAside: { automated: automated.size }, builds,
        desktop: sumUp(people.filter(person => !person.mobile)), mobile: sumUp(people.filter(person => person.mobile)) };
}

// How long after arriving a newcomer still giving input counts as having stayed, in minutes.
const STAY_MINUTES = [3, 5];
// How many people each start needs before a difference of 10 points at 5 minutes shows, 4 times out of 5.
const PEOPLE_NEEDED_EACH = 230;

// How the A/B test of where newcomers start is going, in the out logs still kept (see NewcomerLogUtil): of the people
// started in the tutorial and in a hub, and of those by device, how many never gave their page any input, were still
// giving it 3 and 5 minutes after arriving, and got to a multiplayer room, and how many did each thing the game teaches;
// then, at each of those minutes, how many points higher the share of the hub's is, and the range the true difference
// lies in 19 times out of 20: a range with 0 in it tells no difference. Everyone counts who was started somewhere, once,
// by their first visit, but for a script's page. With `since` (a date, UTC), only those who first came from then on.
function newcomers(app, since)
{
    const entries = ssh(`zcat -f ${retainedLogGlob(app, "out")} 2>/dev/null | grep -a '^Newcomer :: ' || true`)
        .split("\n").filter(line => line.endsWith("}")) // Rotation may cut one short.
        .map(line => JSON.parse(line.slice("Newcomer :: ".length)))
        .sort((a, b) => a.at.localeCompare(b.at));

    const personByID = {};
    for (const entry of entries)
    {
        // The last line of a visit tells all of it.
        if (personByID[entry.userID] === undefined || personByID[entry.userID].arrivedAt === entry.arrivedAt)
            personByID[entry.userID] = entry;
    }
    const everyone = Object.values(personByID).filter(person => person.arrivedAt >= since);
    const people = everyone.filter(person => !person.automated);
    const stayed = (person, minutes) => person.inputMs >= minutes * 60 * 1000;

    const sumUp = group => {
        const tell = test => {
            const count = group.filter(test).length;
            return { count, percent: Math.round(100 * count / Math.max(1, group.length)) };
        };
        return { people: group.length, untouched: tell(person => person.inputMs === undefined),
            stayed: Object.fromEntries(STAY_MINUTES.map(minutes => [`${minutes} min`, tell(person => stayed(person, minutes))])),
            reachedRoom: tell(person => person.roomMs !== undefined),
            did: Object.fromEntries([...new Set(group.flatMap(person => person.did))].sort()
                .map(name => [name, tell(person => person.did.includes(name))])) };
    };
    const [tutorial, hub] = ["tutorial", "hub"].map(start => people.filter(person => person.start === start));
    const sumUpByDevice = group => ({ ...sumUp(group), desktop: sumUp(group.filter(person => !person.mobile)),
        mobile: sumUp(group.filter(person => person.mobile)) });

    // Agresti and Caffo's interval, which holds for small groups too.
    const compare = minutes => {
        const [a, b] = [hub, tutorial].map(group => {
            const share = (group.filter(person => stayed(person, minutes)).length + 1) / (group.length + 2);
            return { share, variance: share * (1 - share) / (group.length + 2) };
        });
        const points = share => Math.round(1000 * share) / 10;
        const margin = 1.96 * Math.sqrt(a.variance + b.variance);
        return { points: points(a.share - b.share), range: [points(a.share - b.share - margin), points(a.share - b.share + margin)] };
    };

    const builds = {};
    for (const { build } of people)
        builds[build] = (builds[build] ?? 0) + 1;
    return { app, people: people.length, setAside: { automated: everyone.length - people.length }, builds,
        tutorial: sumUpByDevice(tutorial), hub: sumUpByDevice(hub),
        hubOverTutorial: Object.fromEntries(STAY_MINUTES.map(minutes => [`${minutes} min`, compare(minutes)])),
        enoughPeople: Math.min(tutorial.length, hub.length) >= PEOPLE_NEEDED_EACH, peopleNeededEach: PEOPLE_NEEDED_EACH };
}

// How pages' connections dropped, in the out logs still kept (see DropLogUtil): by build and device, how many pages came
// back, how many of them took their player up again and how many were in a single-player mode (which a page goes on with
// by itself), the reasons the page and the server gave, the close codes, how many were hidden or offline as they
// dropped, and how long they were down.
function drops(app)
{
    const entries = ssh(`zcat -f ${retainedLogGlob(app, "out")} 2>/dev/null | grep -a '^Drop :: ' || true`)
        .split("\n").filter(line => line.endsWith("}")) // Rotation may cut one short.
        .map(line => JSON.parse(line.slice("Drop :: ".length)))
        .filter(entry => entry.userType !== ADMIN_USER_TYPE);

    const tally = (counts, key) => { counts[key] = (counts[key] ?? 0) + 1; };
    const groups = {};
    for (const entry of entries)
    {
        const group = ((groups[entry.build] ??= {})[entry.device] ??= { count: 0, resumed: 0, singlePlayer: 0, hidden: 0,
            offline: 0, reasons: {}, serverReasons: {}, closeCodes: {}, downMs: [] });
        group.count += 1;
        group.resumed += entry.resumed ? 1 : 0;
        group.singlePlayer += (entry.mode !== undefined) ? 1 : 0;
        group.hidden += entry.hidden ? 1 : 0;
        group.offline += entry.offline ? 1 : 0;
        tally(group.reasons, entry.reason ?? "(none)");
        if (entry.serverReason !== undefined)
            tally(group.serverReasons, entry.serverReason);
        if (entry.closeCode !== undefined)
            tally(group.closeCodes, entry.closeCode);
        if (entry.downMs !== undefined)
            group.downMs.push(entry.downMs);
    }

    const at = (sorted, share) => sorted[Math.floor(share * (sorted.length - 1))];
    for (const group of Object.values(groups).flatMap(byDevice => Object.values(byDevice)))
    {
        const downMs = group.downMs.sort((a, b) => a - b);
        group.downMs = { median: at(downMs, 0.5), p90: at(downMs, 0.9) };
    }
    return { app, drops: entries.length, groups };
}

// UserTypeEnumMap's names, by its numbers.
const USER_TYPE_NAMES = ["admin", "member", "guest", "agent"];
// What a browser draws with when it has no GPU to use: a playtest's headless browser, or a page whose GPU was refused.
const SOFTWARE_RENDERER = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

// The reports of pages whose frame rate stayed too low, in the out logs still kept (see FrameRateLogUtil). Those of pages a
// script drives and of browsers drawing without a GPU are set aside, as they say nothing of the game; the rest are summed
// up by build and device (how many from how many users, the frame rates, the page's own work in a frame, the resolution,
// how many were unplugged, in edit mode or single-player, and the browsers, GPUs and rooms), then by room and by day (KST),
// with the latest in full.
function frames(app)
{
    const entries = ssh(`zcat -f ${retainedLogGlob(app, "out")} 2>/dev/null | grep -a '^Low frame rate :: ' || true`)
        .split("\n").filter(line => line.endsWith("}")) // Rotation may cut one short.
        .map(line => JSON.parse(line.slice("Low frame rate :: ".length)))
        .sort((a, b) => a.at.localeCompare(b.at));

    const tally = (counts, key) => { counts[key] = (counts[key] ?? 0) + 1; };
    const at = (sorted, share) => sorted[Math.floor(share * (sorted.length - 1))];
    const median = values => at([...values].sort((a, b) => a - b), 0.5);
    const kst = iso => new Date(Date.parse(iso) + KST_OFFSET_MS).toISOString().slice(0, 16).replace("T", " ");
    const place = entry => entry.roomID ?? entry.mode ?? "(none)";

    const setAside = { automated: { reports: 0, users: new Set() },
        softwareRenderer: { reports: 0, users: new Set(), renderers: {} } };
    const kept = [];
    for (const entry of entries)
    {
        const aside = entry.automated ? setAside.automated :
            SOFTWARE_RENDERER.test(entry.renderer ?? "") ? setAside.softwareRenderer : undefined;
        if (aside === undefined)
        {
            kept.push(entry);
            continue;
        }
        aside.reports += 1;
        aside.users.add(entry.userID);
        if (aside.renderers !== undefined)
            tally(aside.renderers, entry.renderer);
    }
    for (const aside of Object.values(setAside))
        aside.users = aside.users.size;

    const groups = {};
    const rooms = {};
    const days = {};
    for (const entry of kept)
    {
        const group = ((groups[entry.build] ??= {})[entry.device] ??= { reports: 0, users: new Set(), userTypes: {},
            fps: [], busyMs: [], resolutionPercent: [], unplugged: 0, editing: 0, singlePlayer: 0, browsers: {},
            renderers: {}, rooms: {}, lastAt: "" });
        group.reports += 1;
        group.users.add(entry.userID);
        tally(group.userTypes, USER_TYPE_NAMES[entry.userType] ?? entry.userType);
        group.fps.push(entry.fps);
        group.busyMs.push(entry.busyMs);
        group.resolutionPercent.push(entry.resolutionPercent);
        group.unplugged += (entry.charging === false) ? 1 : 0;
        group.editing += entry.editing ? 1 : 0;
        group.singlePlayer += (entry.mode !== undefined) ? 1 : 0;
        tally(group.browsers, entry.browser);
        tally(group.renderers, entry.renderer || "(unnamed)");
        tally(group.rooms, place(entry));
        group.lastAt = kst(entry.at);

        const room = (rooms[place(entry)] ??= { reports: 0, users: new Set(), devices: {} });
        room.reports += 1;
        room.users.add(entry.userID);
        tally(room.devices, entry.device);
        tally(days, kst(entry.at).slice(0, 10));
    }
    for (const group of Object.values(groups).flatMap(byDevice => Object.values(byDevice)))
    {
        group.users = group.users.size;
        group.fps = { median: median(group.fps), min: Math.min(...group.fps) };
        group.busyMs = { median: median(group.busyMs) };
        group.resolutionPercent = { median: median(group.resolutionPercent) };
    }
    for (const room of Object.values(rooms))
        room.users = room.users.size;

    return { app, reports: entries.length, setAside, groups, rooms, days,
        latest: kept.slice(-10).map(entry => ({ ...entry, at: kst(entry.at) })) };
}

function metrics()
{
    let pm2 = {};
    try {
        const raw = ssh(`pm2 jlist`);
        JSON.parse(raw).forEach(proc => {
            pm2[proc.name] = {
                status: proc.pm2_env?.status,
                restarts: proc.pm2_env?.restart_time,
                unstableRestarts: proc.pm2_env?.unstable_restarts,
                uptimeMs: proc.pm2_env?.pm_uptime ? Date.now() - proc.pm2_env.pm_uptime : null,
                memoryMB: proc.monit?.memory ? Math.round(proc.monit.memory / 1048576) : null,
                cpu: proc.monit?.cpu,
            };
        });
    } catch (err) {
        pm2 = { error: err.message.substring(0, 200) };
    }

    const health = {};
    for (const [name, url] of Object.entries(HEALTH_URL))
    {
        try {
            health[name] = execFileSync("curl",
                ["-s", "-o", "/dev/null", "-w", "%{http_code}", "--max-time", "10", url],
                { encoding: "utf8" }).trim();
        } catch { health[name] = "unreachable"; }
    }

    return { pm2, health };
}

// ─── Entry point ────────────────────────────────────────────────────────

function flag(name, fallback)
{
    const i = process.argv.indexOf(`--${name}`);
    return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback;
}

function main()
{
    const command = process.argv[2];
    const app = flag("app", "staging");
    if (!["staging", "live"].includes(app))
        throw new Error(`--app must be "staging" or "live" (got "${app}")`);

    let output;
    switch (command)
    {
        case "history":  output = history(app, parseInt(flag("top", "20"), 10)); break;
        case "baseline": output = baseline(app); break;
        case "diff":     output = diff(app); break;
        case "arrivals": output = arrivals(app); break;
        case "tutorial": output = tutorial(app, flag("since", "")); break;
        case "newcomers": output = newcomers(app, flag("since", "")); break;
        case "drops":    output = drops(app); break;
        case "frames":   output = frames(app); break;
        case "metrics":  output = metrics(); break;
        default:
            console.error(`Unknown command: ${command || "(none)"}\n` +
                `Commands: history | baseline | diff | arrivals | tutorial | newcomers | drops | frames | metrics`);
            process.exit(2);
    }

    console.log(JSON.stringify(output, null, 2));
}

try { main(); }
catch (err) {
    console.error(JSON.stringify({ error: err.message }, null, 2));
    process.exit(1);
}
