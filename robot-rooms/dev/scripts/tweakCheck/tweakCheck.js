// The tweak check: no integration test may fail only because a constant under src/ took another value. It gives the
// constants a test file loads other values in memory (nothing on disk changes), runs the file, and where a test then
// fails, halves the constants until it has each one that fails a test alone: a test that restates the value, holds a
// relation between settings, or builds its scene around one.
//
//   npm run test:tweaks                              every test file (minutes once clean; far longer while much fails)
//   npm run test:tweaks -- --tests lamp,fan          only these test files
//   npm run test:tweaks -- --tests pet -t "leash"    only the tests of those files whose names match: what a new or
//                                                    changed test that goes by a constant is run through
//   npm run test:tweaks -- --src lampLightUtil       only the constants of these src files
//   npm run test:tweaks -- --name MAX_LAMP_RANGE     only these constants
//
//   --factor 1.5     how far a value goes, up (x) and down (÷)
//   --mixed 2        rounds in which each constant goes its own way, up or down, beside the two in which all go one
//                    way: a test that compares two settings passes while both grow, and fails once one shrinks
//   --each           every constant alone against the whole file, with no halving (thorough, and very slow)
//   --coarse         stops at the constant: no second run to confirm a failure, and no try of its numbers one by one
//   --limits         re-runs the exemptions listed as limits, to find those that no longer fail anything
//   --debts          re-runs the tests still owed a rewrite (tests/integration/tweakDebts.json) with nothing excused,
//                    and takes off the list each that no longer fails or is gone; --record-debts adds what a run
//                    found to it
//   --resume         goes on from the results of a run that was cut short
//   --concurrency N  vitest runs at once
//
// And the repeat check, which tweaks nothing: the tests as they are, many times over, to name each that fails in some
// of the runs, and to list the numbers compared that changed from run to run and came near failing (see
// .claude/rules/tests-and-luck.md).
//
//   npm run test:repeat -- --tests pet -t "leash"    a new or changed test that draws, waits or overlaps, by its name,
//                                                    or a whole file that is quick
//   --times 1000     how many runs, shared among as many processes as run at once
//   --fresh          a process for each run (100, unless --times says), for a test that can't be run twice in one
//
// What is never tweaked, and why, is in exempt.json beside this file. Results are kept under temp/tweak-check/, in
// a folder named after the test files chosen.
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const { listConstants, tweakLiteral } = require("./lib/constantSites");

const ROOT = path.join(__dirname, "../../..");
const VITEST = path.join(ROOT, "node_modules/vitest/vitest.mjs");
const CONFIG = path.join(__dirname, "vitest.tweak.config.mjs");
const REPORTER = path.join(__dirname, "lib/reporter.mjs");
const EXEMPT = JSON.parse(fs.readFileSync(path.join(__dirname, "exempt.json"), "utf8"));
const TESTS_DIR = "tests";
const DB_TEST = "db.test.ts";
const RUN_TIMEOUT_MS = 15 * 60_000;
// A constant of more numbers than this is a table: it is tried as a whole, never a number at a time.
const MAX_LITERALS_TRIED_ALONE = 24;
// Past these, a run goes over the whole test file rather than name the tests to run.
const MAX_TESTS_NAMED = 300;
const MAX_NAME_PATTERN_LENGTH = 60_000;
const MAX_TESTS_PRINTED = 6;
const MAX_NUMBERS_PRINTED = 20;
// This far from failing, in standard deviations, even a wait that may end at any moment outlasts its limit less than
// once in a million.
const SAFE_DEVIATIONS = 13;
// Spare ports for an emulator of its own, so that a run can last beside `npm run dev`, which takes the usual ones.
const OWN_EMULATOR_PORTS = {firestore: 8086, websocket: 9156, hub: 4406, logging: 4506};

// Inside the emulator's wrapper the arguments come by the environment, where no shell re-reads their quotes.
const argv = process.env.TWEAK_ARGS ? JSON.parse(process.env.TWEAK_ARGS) : process.argv.slice(2);
const option = (name, fallback) => {
    const index = argv.indexOf(name);
    return index >= 0 ? argv[index + 1] : fallback;
};
const list = name => (option(name, "") || "").split(",").filter(Boolean);
const TESTS = list("--tests");
// Each selection of test files keeps its results in a folder of its own, so that runs side by side don't cross.
const WORK = path.join(ROOT, "temp/tweak-check",
    TESTS.length > 0 ? TESTS.join("+").replace(/[^A-Za-z0-9+._-]/g, "_").slice(0, 80) : "all");
const RESULTS_FILE = path.join(WORK, "results.jsonl");
const BASELINE_FILE = path.join(WORK, "baseline.json");
const FINDINGS_FILE = path.join(WORK, "findings.json");
const GREP = option("-t", option("--grep", ""));
const SRC = list("--src");
const NAMES = list("--name");
const USUAL_FACTOR = 1.5;
const FACTOR = parseFloat(option("--factor", String(USUAL_FACTOR)));
const MIXED_ROUNDS = parseInt(option("--mixed", "2"));
const EACH = argv.includes("--each");
const COARSE = argv.includes("--coarse");
const LIMITS = argv.includes("--limits");
const DEBTS = argv.includes("--debts");
const RECORD_DEBTS = argv.includes("--record-debts");
const DEBTS_FILE = path.join(ROOT, "tests/integration/tweakDebts.json");
const DEBTS_ABOUT = "Tests still laid out around a constant's value, by constant, with the value each scene was laid out"
    + " for (see .claude/rules/tests-and-constants.md). One that fails once its constant has changed is reported as skipped,"
    + " not failed (tests/integration/helpers/tweakDebts.ts). \"debts\" fail at the usual change of half as much again, and"
    + " are owed a rewrite: a test is rewritten to follow the constant, and `npm run test:tweaks -- --debts` then takes it"
    + " off. \"wide\" hold at that change and fail only at a threefold one: excused alike, and owed nothing yet. The lists"
    + " only shrink, and no new test goes on either.";
const RESUME = argv.includes("--resume");
const REPEAT = argv.includes("--repeat");
const FRESH = argv.includes("--fresh");
const TIMES = parseInt(option("--times", FRESH ? "100" : "1000"));
const CONCURRENCY = parseInt(option("--concurrency", String(Math.max(1, os.cpus().length - 2))));

function listTestFiles(dir = TESTS_DIR)
{
    return fs.readdirSync(path.join(ROOT, dir), {withFileTypes: true}).flatMap(entry => {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory())
            return entry.name == "e2e" ? [] : listTestFiles(file);
        return entry.name.endsWith(".test.ts") ? [file] : [];
    }).sort();
}

// Runs: one vitest process each, a few at a time, in the order they were asked for.

const waiting = [];
const turnOf = new Map();
const freeSlots = Array.from({length: CONCURRENCY}, (_, slot) => slot);
const children = new Set();
const earlierRuns = new Map();
let baselineFailures = new Set();
let numRuns = 0;

// The lowest turn waiting goes first: a test file's place in the list, so that the files finish one after another
// and each one's findings come as soon as they can.
function takeSlot(turn)
{
    if (freeSlots.length > 0)
        return Promise.resolve(freeSlots.shift());
    return new Promise(resolve => {
        const index = waiting.findIndex(other => other.turn > turn);
        waiting.splice(index < 0 ? waiting.length : index, 0, {turn, resolve});
    });
}

function giveSlot(slot)
{
    if (waiting.length > 0)
        waiting.shift().resolve(slot);
    else
        freeSlots.push(slot);
}

// Every run of this script on the machine shares one set of slots, so that several of them side by side don't
// overload it (a loaded machine times slow tests out, which would pass for failures): a file each, holding its
// holder's process id, which a holder that died leaves behind for the next to clear.
const MACHINE_SLOTS_DIR = path.join(ROOT, "temp/tweak-check/.slots");
const NUM_MACHINE_SLOTS = Math.max(1, os.cpus().length - 2);
const machineSlotsHeld = new Set();

function isProcessAlive(pid)
{
    try
    {
        process.kill(pid, 0);
        return true;
    }
    catch (error)
    {
        return error.code == "EPERM";
    }
}

async function takeMachineSlot()
{
    fs.mkdirSync(MACHINE_SLOTS_DIR, {recursive: true});
    for (;;)
    {
        for (let number = 0; number < NUM_MACHINE_SLOTS; ++number)
        {
            const file = path.join(MACHINE_SLOTS_DIR, String(number));
            try
            {
                fs.writeFileSync(file, String(process.pid), {flag: "wx"});
                machineSlotsHeld.add(file);
                return file;
            }
            catch
            {
                const holder = parseInt(fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "");
                if (!isNaN(holder) && !isProcessAlive(holder))
                    fs.rmSync(file, {force: true});
            }
        }
        await new Promise(resolve => setTimeout(resolve, 200 + 300 * Math.random()));
    }
}

function giveMachineSlot(file)
{
    machineSlotsHeld.delete(file);
    fs.rmSync(file, {force: true});
}

// Ends a run with its workers, which a vitest killed alone leaves running.
function killRun(child)
{
    const workers = spawnSync("pgrep", ["-P", String(child.pid)], {encoding: "utf8"}).stdout ?? "";
    child.kill("SIGKILL");
    for (const pid of workers.split("\n").filter(Boolean))
    {
        try
        {
            process.kill(parseInt(pid), "SIGKILL");
        }
        catch {}
    }
}

// spec: {"<absolute src path>": [{start, end, from, to}]}. Gives {numTests, failed: [{file, name, pattern, message}],
// imports, crashed, ms}, with the tests that fail untweaked left out. A run already in RESULTS_FILE is not made again.
async function runVitest(spec, tests,
    {namePattern = GREP, workers = 1, wantImports = false, label = "", attempt = 1, excusing = true, repeats = 0} = {})
{
    const key = crypto.createHash("sha1").update(JSON.stringify([tests, namePattern, spec, attempt, excusing, repeats])).digest("hex");
    if (earlierRuns.has(key))
        return earlierRuns.get(key);

    const slot = await takeSlot(turnOf.get(tests[0]) ?? 0);
    const machineSlot = await takeMachineSlot();
    const id = `run${++numRuns}_${process.pid}`;
    const specFile = path.join(WORK, `${id}.spec.json`);
    const reportFile = path.join(WORK, `${id}.report.json`);
    fs.writeFileSync(specFile, JSON.stringify(spec));
    const started = Date.now();
    const stderr = [];
    let timedOut = false;
    await new Promise(resolve => {
        const child = spawn(process.execPath, [VITEST, "run", "--config", CONFIG, "--reporter", REPORTER,
            `--maxWorkers=${Math.max(1, Math.min(workers, tests.length))}`, ...(namePattern ? ["-t", namePattern] : []), ...tests], {
            cwd: ROOT,
            env: {...process.env, TWEAK_SPEC: specFile, TWEAK_REPORT: reportFile, TWEAK_IMPORTS: wantImports ? "1" : "",
                TWEAK_DB_PREFIX: `dbtweak${slot}_`, TWEAK_DEBTS_OFF: excusing ? "" : "1",
                TWEAK_REPEATS: repeats > 0 ? String(repeats) : "", FORCE_COLOR: "0"},
            stdio: ["ignore", "ignore", "pipe"],
        });
        children.add(child);
        child.stderr.on("data", data => {
            stderr.push(String(data));
            if (stderr.length > 100)
                stderr.shift();
        });
        const timer = setTimeout(() => {
            timedOut = true;
            killRun(child);
        }, RUN_TIMEOUT_MS);
        child.on("close", () => {
            clearTimeout(timer);
            children.delete(child);
            resolve();
        });
    });
    giveMachineSlot(machineSlot);
    giveSlot(slot);

    const result = {key, label, numTests: 0, failed: [], comparisons: [], imports: undefined, crashed: undefined,
        ms: Date.now() - started};
    // A run killed for taking too long may leave no report, or half of one.
    let report = undefined;
    try
    {
        report = JSON.parse(fs.readFileSync(reportFile, "utf8"));
    }
    catch {}
    if (report)
    {
        if (wantImports)
            result.imports = {};
        for (const file of report.files)
        {
            result.numTests += file.numTests;
            result.comparisons.push(...file.comparisons);
            if (wantImports)
                result.imports[file.file] = file.imports ?? [];
            for (const failure of file.failed)
                if (!baselineFailures.has(`${file.file}::${failure.name}`) && !isCommittedCopyTest(file.file, failure.name))
                    result.failed.push({file: file.file, ...failure});
        }
        for (const message of report.unhandled)
            if (!baselineFailures.has(`(run)::${message}`))
                result.failed.push({file: "(run)", name: "(unhandled error)", message});
    }
    else
        result.crashed = timedOut ? `stopped after ${RUN_TIMEOUT_MS / 60_000} minutes: too many tests at once, or too many --times`
            : stderr.join("").replace(/\x1b\[[0-9;]*m/g, "").trim().slice(-600) || "vitest wrote no report";
    fs.rmSync(specFile, {force: true});
    fs.rmSync(reportFile, {force: true});
    if (!wantImports)
        fs.appendFileSync(RESULTS_FILE, JSON.stringify(result) + "\n");
    earlierRuns.set(key, result);
    return result;
}

const failedSomething = result => result.failed.length > 0 || !!result.crashed;

// The pattern that runs only the tests a failed run failed, or the one it ran under where they can't be named: the
// file failed as a whole, a hook failed (which fails no test of its own), or they are too many.
function narrowTo(result, namePattern)
{
    if (result.crashed || result.failed.some(failure => !failure.pattern) || result.failed.length > MAX_TESTS_NAMED)
        return namePattern;
    const names = [...new Set(result.failed.map(failure => failure.pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))];
    const pattern = `^(?:${names.join("|")})$`;
    return pattern.length > MAX_NAME_PATTERN_LENGTH ? namePattern : pattern;
}

// Exemptions (see exempt.json).

const definitions = {
    names: new Set(EXEMPT.definitions.flatMap(group => group.names)),
    patterns: EXEMPT.definitions.flatMap(group => group.patterns).map(pattern => new RegExp(pattern)),
    files: EXEMPT.definitions.flatMap(group => group.files),
};

// A definition by its name, or one number of it by its name and place ("Config.scaling.minScale.x").
function isDefinition(constant, literal)
{
    const name = literal ? `${constant.name}.${literal.path}` : constant.name;
    return definitions.names.has(name) || definitions.patterns.some(pattern => pattern.test(name))
        || definitions.files.some(part => constant.file.includes(part));
}

// A test that compares a committed, generated file with what the constants give now: stale until the build runs.
function isCommittedCopyTest(file, name)
{
    return EXEMPT.committedCopies.tests.some(test => file.endsWith(test.file) && name == test.name);
}

function limitOn(constant, dir, literal)
{
    return EXEMPT.limits.find(limit => (!limit.file || constant.file.endsWith(limit.file))
        && (!limit.dirs || limit.dirs.includes(dir))
        && (limit.name == constant.name || (literal && limit.name == `${constant.name}.${literal.path}`)));
}

// A constant going one way: the numbers of it that take another value, each with the text it becomes. One quantity
// written as a product goes by its first number alone, or the factor would be applied twice.
function unitOf(constant, dir, withLimits = false)
{
    if (!withLimits && limitOn(constant, dir))
        return undefined;
    const tweaks = constant.literals
        .filter(literal => !isDefinition(constant, literal) && (withLimits || !limitOn(constant, dir, literal)))
        .map(literal => ({literal, to: tweakLiteral(literal, dir, FACTOR)}))
        .filter(tweak => tweak.to != undefined);
    if (tweaks.length == 0)
        return undefined;
    return {constant, dir, tweaks: constant.arithmetic ? tweaks.slice(0, 1) : tweaks};
}

// A src file's constants as the file holds them now: one edited since it was read (a constant exported for a test,
// say) has its numbers elsewhere.
const constantsNow = new Map();

function readConstantsNow(file)
{
    const modified = fs.statSync(path.join(ROOT, file)).mtimeMs;
    const known = constantsNow.get(file);
    if (known?.modified == modified)
        return known.constants;
    const constants = listConstants(ROOT, file);
    constantsNow.set(file, {modified, constants});
    return constants;
}

// A number that is no longer where it was, or no longer what it was, is left as it is.
function specOf(units)
{
    const spec = {};
    for (const {constant, tweaks} of units)
    {
        const now = readConstantsNow(constant.file).find(other => other.name == constant.name);
        for (const {literal, to} of tweaks)
        {
            const place = now?.literals[literal.index];
            if (place && place.text == literal.text)
                (spec[path.join(ROOT, constant.file)] ??= []).push(
                    {name: constant.name, start: place.start, end: place.end, from: place.text, to});
        }
    }
    return spec;
}

const STALE_SPEC = "TWEAK NOT APPLIED";
const STALE_SPEC_RETRIES = 2;

// A run of one test file with these units tweaked. Where a src file changed between reading it and loading it,
// the run says nothing, and is made again.
async function runUnits(test, units, options)
{
    for (let retry = 0; ; ++retry)
    {
        const result = await runVitest(specOf(units), [test], options);
        const stale = (result.crashed ?? "").includes(STALE_SPEC)
            || result.failed.some(failure => failure.message.includes(STALE_SPEC));
        if (!stale || retry == STALE_SPEC_RETRIES)
            return result;
        await new Promise(resolve => setTimeout(resolve, 1000));
    }
}

function describeChange(unit)
{
    const signed = (literal, text) => (literal.value < 0 ? "-" : "") + text;
    const parts = unit.tweaks.map(({literal, to}) =>
        `${unit.tweaks.length > 1 ? literal.path + ": " : ""}${signed(literal, literal.text)} → ${signed(literal, to)}`);
    return parts.length > 3 ? `${parts.slice(0, 3).join(", ")}, and ${parts.length - 3} more` : parts.join(", ");
}

// Which way a constant goes in a round: all one way, or each its own (and in a round's second half, the other).
function dirIn(round, constant)
{
    if (round == "up" || round == "down")
        return round;
    const [salt, half] = round.split("/");
    const up = crypto.createHash("sha1").update(`${salt}:${constant.file}:${constant.name}`).digest()[0] % 2 == 0;
    return up == (half == "a") ? "up" : "down";
}

// What was found: the constants that fail a test alone, and the sets that fail one only together.

const culprits = [];
const togetherOnly = [];
const culpritKey = (test, constant, dir) => `${test}|${constant.file}|${constant.name}|${dir}`;
const knownCulprits = new Set();

function addCulprit(test, unit, result, literal)
{
    knownCulprits.add(culpritKey(test, unit.constant, unit.dir));
    const finding = {test, file: unit.constant.file, name: unit.constant.name, line: unit.constant.line, dir: unit.dir,
        path: literal?.path, change: describeChange(unit), failed: result.failed, crashed: result.crashed};
    culprits.push(finding);
    const what = [finding.name, finding.path].filter(Boolean).join(".");
    console.log(`  ✗ ${path.basename(test)}  ${what} ${unit.dir} (${finding.change}): `
        + `${result.crashed ? "the run failed" : result.failed.length + " failed"}`);
}

// A unit that fails alone is run once more, so that a test failing by chance is not laid to the constant.
async function failsAlone(test, unit, namePattern)
{
    const first = await runUnits(test, [unit], {namePattern, label: `${unit.constant.name} ${unit.dir}`});
    if (!failedSomething(first))
        return undefined;
    if (COARSE)
        return first;
    const again = await runUnits(test, [unit], {namePattern: narrowTo(first, namePattern), attempt: 2,
        label: `${unit.constant.name} ${unit.dir} again`});
    if (!failedSomething(again))
        return undefined;
    return again.crashed ? again : {...again, failed: again.failed.filter(failure =>
        first.crashed || first.failed.some(other => other.name == failure.name))};
}

// Halves a set of units that fails a test file together, down to each that fails it alone. Tells whether the set
// failed at all; one that fails with no part of it failing is noted once, at its smallest.
async function bisect(test, units, namePattern, round)
{
    if (units.length == 1)
    {
        const unit = units[0];
        const result = await failsAlone(test, unit, namePattern);
        if (!result || !failedSomething(result))
            return false;
        // One number of a constant that holds several, where one alone does it.
        const numbers = !COARSE && unit.tweaks.length > 1 && unit.tweaks.length <= MAX_LITERALS_TRIED_ALONE
            ? unit.tweaks.map(tweak => ({...unit, tweaks: [tweak]})) : [];
        let foundNumber = false;
        const narrowed = narrowTo(result, namePattern);
        await Promise.all(numbers.map(async number => {
            const alone = await failsAlone(test, number, narrowed);
            if (alone && failedSomething(alone))
            {
                foundNumber = true;
                addCulprit(test, number, alone, number.tweaks[0].literal);
            }
        }));
        if (!foundNumber)
            addCulprit(test, unit, result);
        return true;
    }

    const together = await runUnits(test, units, {namePattern, label: `${round} ${units.length}`});
    if (!failedSomething(together))
        return false;
    const narrowed = narrowTo(together, namePattern);
    const middle = Math.ceil(units.length / 2);
    const failed = await Promise.all([units.slice(0, middle), units.slice(middle)]
        .map(half => bisect(test, half, narrowed, round)));
    if (!failed.some(Boolean))
        togetherOnly.push({test, round, constants: units.map(unit => `${unit.constant.name} ${unit.dir}`),
            failed: together.failed, crashed: together.crashed});
    return true;
}

// One test file: every constant it loads, all one way, then the other, then each its own way.
async function checkTestFile(test, constants)
{
    if (EACH)
    {
        await Promise.all(["up", "down"].flatMap(dir => constants.map(async constant => {
            const unit = unitOf(constant, dir);
            const result = unit && await failsAlone(test, unit, GREP);
            if (result && failedSomething(result))
                addCulprit(test, unit, result);
        })));
        return;
    }
    const rounds = ["up", "down"];
    for (let round = 1; round <= MIXED_ROUNDS; ++round)
        rounds.push(`mixed${round}/a`, `mixed${round}/b`);
    // The two plain rounds side by side; the mixed ones after them, without what those have found already.
    const runRound = round => bisect(test, constants
        .map(constant => unitOf(constant, dirIn(round, constant)))
        .filter(unit => unit && !knownCulprits.has(culpritKey(test, unit.constant, unit.dir))), GREP, round);
    await Promise.all(rounds.slice(0, 2).map(runRound));
    for (const round of rounds.slice(2))
        await runRound(round);
    console.log(`  ${path.basename(test)}: done`);
}

function printFindings()
{
    const byConstant = new Map();
    for (const finding of culprits)
    {
        const key = [finding.file, finding.name, finding.path ?? "", finding.dir].join("|");
        const entry = byConstant.get(key) ?? {...finding, failed: [], crashedIn: []};
        entry.failed.push(...finding.failed);
        if (finding.crashed)
            entry.crashedIn.push(finding.test);
        byConstant.set(key, entry);
    }
    const found = [...byConstant.values()].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.dir.localeCompare(b.dir));
    for (const finding of found)
    {
        const name = [finding.name, finding.path].filter(Boolean).join(".");
        console.log(`\n✗ ${name}  ${finding.dir == "up" ? "x" : "÷"}${FACTOR}  (${finding.change})   ${finding.file}:${finding.line}`);
        for (const test of finding.crashedIn)
            console.log(`    ${path.basename(test)}: the run failed`);
        for (const failure of finding.failed.slice(0, MAX_TESTS_PRINTED))
            console.log(`    ${path.basename(failure.file)} > ${failure.name}\n        ${failure.message.slice(0, 260)}`);
        if (finding.failed.length > MAX_TESTS_PRINTED)
            console.log(`    and ${finding.failed.length - MAX_TESTS_PRINTED} more tests`);
    }
    if (togetherOnly.length > 0)
        console.log(`\n(${togetherOnly.length} sets of constants fail a test only when tweaked together, none of them alone: not counted.)`);
    fs.writeFileSync(FINDINGS_FILE, JSON.stringify({factor: FACTOR, culprits: found, togetherOnly}, null, 1));
    return new Set(found.map(finding => `${finding.file}|${finding.name}`)).size;
}

// The emulator the DB suite needs: one already up is used, as `npm run test:integration` does; otherwise one of its own.

function isEmulatorListening()
{
    const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080").split(":");
    return new Promise(resolve => {
        const request = http.get({host, port: parseInt(port), path: "/", timeout: 1500}, response => {
            response.resume();
            resolve(response.statusCode === 200);
        });
        request.on("timeout", () => { request.destroy(); resolve(false); });
        request.on("error", () => resolve(false));
    });
}

function runInsideOwnEmulator()
{
    const config = path.join(WORK, "firebase.json");
    // The emulator reads its rules only from the folder its config is in.
    fs.copyFileSync(path.join(ROOT, "firestore.rules"), path.join(WORK, "firestore.rules"));
    fs.writeFileSync(config, JSON.stringify({
        firestore: {rules: "firestore.rules"},
        emulators: {
            firestore: {port: OWN_EMULATOR_PORTS.firestore, websocketPort: OWN_EMULATOR_PORTS.websocket},
            hub: {port: OWN_EMULATOR_PORTS.hub},
            logging: {port: OWN_EMULATOR_PORTS.logging},
            ui: {enabled: false},
            singleProjectMode: true,
        },
    }, null, 2));
    const project = JSON.parse(fs.readFileSync(path.join(ROOT, ".firebaserc"), "utf8")).projects.default;
    console.log("🚀 Starting a Firestore emulator of its own for the DB suite...");
    const child = spawn(`firebase emulators:exec --config "${config}" --project ${project} --only firestore "node dev/scripts/tweakCheck/tweakCheck.js"`,
        {cwd: ROOT, stdio: "inherit", shell: true, env: {...process.env, TWEAK_ARGS: JSON.stringify([...argv, "--inner"])}});
    child.on("close", code => process.exit(code ?? 1));
}

async function main()
{
    fs.mkdirSync(WORK, {recursive: true});
    const tests = listTestFiles().filter(file => TESTS.length == 0 || TESTS.some(part => file.includes(part)));
    if (tests.length == 0)
    {
        console.error(`No test file matches --tests ${TESTS.join(",")}.`);
        process.exit(1);
    }
    if (!argv.includes("--inner") && tests.some(file => file.endsWith(DB_TEST)) && !(await isEmulatorListening()))
    {
        if (spawnSync("firebase --version", {stdio: "ignore", shell: true}).status === 0)
            return runInsideOwnEmulator();
        console.warn(`⚠️  No Firestore emulator is up and the Firebase CLI is missing: ${DB_TEST} will skip itself.`);
    }

    if (REPEAT)
        return repeatTests(tests);

    // The tests as they are, untweaked: which fail anyway, and which src files each loads.
    let baseline;
    if (RESUME && fs.existsSync(BASELINE_FILE))
    {
        baseline = JSON.parse(fs.readFileSync(BASELINE_FILE, "utf8"));
        if (fs.existsSync(RESULTS_FILE))
            for (const line of fs.readFileSync(RESULTS_FILE, "utf8").split("\n").filter(Boolean))
                earlierRuns.set(JSON.parse(line).key, JSON.parse(line));
    }
    else
    {
        console.log(`Running ${tests.length} test file${tests.length == 1 ? "" : "s"} untweaked...`);
        baseline = await runVitest({}, tests, {workers: Math.max(1, os.cpus().length - 2), wantImports: true});
        if (baseline.crashed)
        {
            console.error(`The untweaked run failed:\n${baseline.crashed}`);
            process.exit(1);
        }
        fs.writeFileSync(BASELINE_FILE, JSON.stringify(baseline));
        fs.rmSync(RESULTS_FILE, {force: true});
    }
    baselineFailures = new Set(baseline.failed.map(failure => `${failure.file}::${failure.file == "(run)" ? failure.message : failure.name}`));
    if (baseline.failed.length > 0)
    {
        console.log(`${baseline.failed.length} fail with nothing tweaked, and are left out:`);
        for (const failure of baseline.failed)
            console.log(`    ${failure.file} > ${failure.name}`);
    }

    const constantsBySrc = {};
    const constantsOf = file => constantsBySrc[file] ??= !/\.tsx?$/.test(file) || (SRC.length > 0 && !SRC.some(part => file.includes(part)))
        ? []
        : listConstants(ROOT, file).filter(constant => (LIMITS || !isDefinition(constant)) && (NAMES.length == 0 || NAMES.includes(constant.name)));
    const constantsByTest = {};
    for (const test of tests)
        constantsByTest[test] = (baseline.imports[test] ?? []).sort().flatMap(constantsOf);
    const numConstants = Object.values(constantsBySrc).reduce((sum, constants) => sum + constants.length, 0);

    if (LIMITS)
        return checkLimits(tests, constantsByTest);
    if (DEBTS)
        return settleDebts(tests);

    console.log(`${numConstants} constants, x${FACTOR} and ÷${FACTOR}, ${EACH ? "each alone" : `with ${MIXED_ROUNDS} mixed rounds`}, `
        + `${CONCURRENCY} runs at once:`);
    // The files that load the least first: they are done soonest.
    [...tests].sort((a, b) => constantsByTest[a].length - constantsByTest[b].length).forEach((test, turn) => turnOf.set(test, turn));
    await Promise.all(tests.map(test => checkTestFile(test, constantsByTest[test])));

    const numFound = printFindings();
    if (RECORD_DEBTS)
        return recordDebts();
    const registry = readRegistry();
    if (registry.debts.length + registry.wide.length > 0)
        console.log(`\n(${countTests(registry.debts)} tests laid out around ${registry.debts.length} constants are still owed a`
            + ` rewrite, and are excused meanwhile, with ${countTests(registry.wide)} more that fail only at a wider change:`
            + " tests/integration/tweakDebts.json.)");
    console.log(numFound == 0
        ? `\n✅ No test fails for a constant's value (${numRuns} runs).`
        : `\n❌ ${numFound} constant${numFound == 1 ? "" : "s"} fail a test at another value (${numRuns} runs). A test reads the`
            + " constant and follows it, and holds no setting to a value or to another setting (see"
            + " docs/testing/integration/workflow.md). What the game itself cannot take is listed, with the reason, in"
            + " dev/scripts/tweakCheck/exempt.json.");
    process.exit(numFound == 0 ? 0 : 1);
}

// The tests owed a rewrite (see tests/integration/helpers/tweakDebts.ts), by the constant each is laid out around.

// Two lists: "debts", the tests that fail at the usual change and are owed a rewrite, and "wide", those that hold
// at it and fail only at a wider one (--factor above the usual), which are excused alike but owed nothing yet.
const DEBTS_LIST = FACTOR > USUAL_FACTOR ? "wide" : "debts";

function readRegistry()
{
    const registry = fs.existsSync(DEBTS_FILE) ? JSON.parse(fs.readFileSync(DEBTS_FILE, "utf8")) : {};
    return {debts: registry.debts ?? [], wide: registry.wide ?? []};
}

function readDebts()
{
    return readRegistry()[DEBTS_LIST];
}

function writeDebts(debts)
{
    const registry = {...readRegistry(), [DEBTS_LIST]: debts};
    for (const list of [registry.debts, registry.wide])
    {
        for (const debt of list)
            debt.tests = Object.fromEntries(Object.entries(debt.tests).sort().map(([test, names]) => [test, [...new Set(names)].sort()]));
        list.sort((a, b) => a.file.localeCompare(b.file) || a.constant.localeCompare(b.constant));
    }
    fs.writeFileSync(DEBTS_FILE, JSON.stringify({about: DEBTS_ABOUT, debts: registry.debts, wide: registry.wide}, null, 1) + "\n");
}

const countTests = list => new Set(list.flatMap(debt =>
    Object.entries(debt.tests).flatMap(([test, names]) => names.map(name => `${test}::${name}`)))).size;

// Adds what this run found to the list. A test file that fails as a whole can't be excused test by test, so the
// constant that does that to it is a limit to list or a fault to mend, and is said so here.
function recordDebts()
{
    const debts = readDebts();
    const notRecorded = new Set();
    let numAdded = 0;
    for (const finding of culprits)
    {
        const written = readConstantsNow(finding.file).find(constant => constant.name == finding.name)?.written;
        const names = finding.failed.filter(failure => failure.pattern).map(failure => failure.name);
        if (written == undefined || finding.crashed || names.length < finding.failed.length)
            notRecorded.add(`${finding.name} (${path.basename(finding.test)})`);
        if (written == undefined || names.length == 0)
            continue;
        // What already fails at the usual change is owed, and not listed again for a wider one.
        const owedAlready = (DEBTS_LIST == "wide" ? readRegistry().debts : [])
            .find(other => other.file == finding.file && other.constant == finding.name)?.tests[path.basename(finding.test)] ?? [];
        const toAdd = names.filter(name => !owedAlready.includes(name));
        if (toAdd.length == 0)
            continue;
        let debt = debts.find(other => other.file == finding.file && other.constant == finding.name);
        if (!debt)
            debts.push(debt = {constant: finding.name, file: finding.file, written, tests: {}});
        const owed = debt.tests[path.basename(finding.test)] ??= [];
        for (const name of toAdd)
        {
            if (!owed.includes(name))
            {
                owed.push(name);
                ++numAdded;
            }
        }
    }
    writeDebts(debts);
    console.log(`\n${numAdded} tests added to the "${DEBTS_LIST}" list of tests/integration/tweakDebts.json, which now holds`
        + ` ${debts.length} constants.`);
    if (notRecorded.size > 0)
        console.log(`Not recorded, since the test file fails as a whole: ${[...notRecorded].join(", ")}.`);
    process.exit(0);
}

// Each debt again, with nothing excused: a test that no longer fails for its constant, either way, is paid and
// leaves the list, and a constant changed since is recorded at its new value where its tests hold at it.
async function settleDebts(tests)
{
    const debts = readDebts();
    const byBaseName = Object.fromEntries(tests.map(test => [path.basename(test), test]));
    const escape = name => name.replace(/ > /g, " ").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    let numPaid = 0;
    await Promise.all(debts.map(async debt => {
        const constant = fs.existsSync(path.join(ROOT, debt.file))
            ? readConstantsNow(debt.file).find(other => other.name == debt.constant) : undefined;
        const tweaked = !!constant && !isDefinition(constant);
        const changed = tweaked && constant.written != debt.written;
        // (With some of its tests left out by --tests, whether they all hold at the new value can't be told.)
        if (changed && Object.keys(debt.tests).some(baseName => !byBaseName[baseName]))
            return;
        let holdsAsItIs = true;
        for (const [baseName, names] of Object.entries(debt.tests))
        {
            const test = byBaseName[baseName];
            if (!test)
                continue;
            const namePattern = `^(?:${names.map(escape).join("|")})$`;
            if (changed)
            {
                // Changed since its scenes were laid out: they stay owed, at the new value where they all hold at it.
                const asItIs = await runVitest({}, [test], {namePattern, excusing: false, label: `debt ${debt.constant} as it is`});
                holdsAsItIs &&= !failedSomething(asItIs);
                continue;
            }
            const stillOwed = new Set();
            const runs = !tweaked ? [] : ["up", "down"].map(dir => unitOf(constant, dir, true)).filter(Boolean).map(unit =>
                runUnits(test, [unit], {namePattern, excusing: false, label: `debt ${debt.constant} ${unit.dir}`}));
            for (const result of await Promise.all(runs))
            {
                if (result.crashed)
                    names.forEach(name => stillOwed.add(name));
                for (const failure of result.failed)
                    stillOwed.add(failure.name);
            }
            numPaid += names.filter(name => !stillOwed.has(name)).length;
            debt.tests[baseName] = names.filter(name => stillOwed.has(name));
            if (debt.tests[baseName].length == 0)
                delete debt.tests[baseName];
        }
        if (changed && holdsAsItIs)
        {
            console.log(`  ${debt.constant}: its tests hold at ${constant.written}, which is recorded now in place of ${debt.written}`);
            debt.written = constant.written;
        }
        else if (changed)
            console.log(`  ${debt.constant}: changed from ${debt.written} to ${constant.written}, at which some of its tests fail and stay excused`);
    }));
    const left = debts.filter(debt => Object.keys(debt.tests).length > 0);
    writeDebts(left);
    console.log(`\n${numPaid} tests are paid and off the list; ${left.reduce((sum, debt) => sum + Object.values(debt.tests).flat().length, 0)}`
        + ` tests around ${left.length} constants are still owed.`);
    process.exit(0);
}

// The tests as they are, many times over: one that fails in some of the runs is left to luck, the clock or the machine.
async function repeatTests(tests)
{
    const processes = FRESH ? TIMES : Math.min(CONCURRENCY, TIMES);
    const repeats = Math.ceil(TIMES / processes);
    const times = processes * repeats;
    console.log(`${tests.length} test file${tests.length == 1 ? "" : "s"}, each test ${times} times over, in ${processes} processes:`);
    const failures = new Map();
    const comparisons = new Map();
    let numRan = 0;
    await Promise.all(tests.flatMap(test => Array.from({length: processes}, async (_, i) => {
        const result = await runVitest({}, [test], {attempt: i + 1, repeats, label: `repeat ${i + 1}`});
        numRan += result.numTests;
        for (const seen of result.comparisons)
        {
            const title = `${seen.name} ${seen.place}`;
            const known = comparisons.get(title);
            comparisons.set(title, !known ? seen : {...known, times: known.times + seen.times, sum: known.sum + seen.sum,
                squares: known.squares + seen.squares, least: seen.least.margin < known.least.margin ? seen.least : known.least,
                most: seen.most.margin > known.most.margin ? seen.most : known.most});
        }
        const failed = result.crashed ? [{name: "(the whole run)", message: result.crashed, times: repeats}] : result.failed;
        for (const failure of failed)
        {
            const title = `${path.basename(test)} > ${failure.name}`;
            const known = failures.get(title) ?? {counts: [], messages: new Set(), crashed: !!result.crashed};
            known.counts.push(Math.min(failure.times ?? 1, repeats));
            known.messages.add(failure.message);
            failures.set(title, known);
        }
    })));
    if (numRan == 0 && failures.size == 0)
    {
        console.error(`❌ No test ran${GREP ? `: none is named like -t "${GREP}"` : ""}.`);
        process.exit(1);
    }
    const total = counts => counts.reduce((sum, count) => sum + count, 0);
    for (const [title, {counts, messages, crashed}] of [...failures].sort((a, b) => total(a[1].counts) - total(b[1].counts)))
    {
        console.log(`\n✗ in ${total(counts)} of ${times} runs: ${title}\n    ${[...messages].slice(0, 3).join("\n    ")}`);
        // (Luck would hardly fail it as often in every process.)
        if (!crashed && repeats > 1 && processes > 2 && counts.length == processes && counts.every(count => count == counts[0]))
            console.log(counts[0] == repeats
                ? "    (In every run: it is broken, or meets what a test before it left behind.)"
                : `    (${counts[0]} of ${repeats} in every process, so not by luck: it meets what it, or a test before it, left behind in`
                    + " the process. With --fresh, each run has a process of its own.)");
    }
    printNearComparisons([...comparisons.values()]);
    // (1 - 3 / n) to the n-th is about 1 in 20.
    console.log(failures.size == 0
        ? `\n✅ No test failed in ${times} runs. A test that fails 1 run in ${Math.max(1, Math.round(times / 3))} is caught so 19 times out of 20, and a`
            + " rarer one less often: read the test too, for what it leaves to luck (see .claude/rules/tests-and-luck.md)."
        : `\n❌ ${failures.size} test${failures.size == 1 ? "" : "s"} failed. One that fails in some runs only is left to luck, the clock or`
            + " the machine (see .claude/rules/tests-and-luck.md).");
    process.exit(failures.size == 0 ? 0 : 1);
}

// The comparisons whose numbers changed from run to run and came near enough to failing that luck might take them there:
// what fails too rarely for the runs to show. (Whether the code itself keeps one from failing is the reader's to tell.)
function printNearComparisons(comparisons)
{
    const near = comparisons.map(seen => {
        const mean = seen.sum / seen.times;
        return {...seen, deviations: mean / Math.sqrt(Math.max(0, seen.squares / seen.times - mean * mean))};
    }).filter(({least, most, deviations}) => deviations < SAFE_DEVIATIONS
        && most.margin - least.margin > 1e-6 * Math.max(1, Math.abs(most.margin))).sort((a, b) => a.deviations - b.deviations);
    if (near.length == 0)
        return;
    const show = number => String(parseFloat(number.toPrecision(5)));
    console.log("\nNumbers compared that changed from run to run, the nearest to failing first. For each, either the code itself"
        + " keeps it from failing, or its odds are worked out (see .claude/rules/tests-and-luck.md):");
    for (const {place, least, most, deviations} of near.slice(0, MAX_NUMBERS_PRINTED))
        console.log(`    ${place}(${show(least.bound)}): ${show(least.value)} at the nearest, ${show(most.value)} at the farthest;`
            + ` ${deviations.toFixed(1)} standard deviations from failing`);
    if (near.length > MAX_NUMBERS_PRINTED)
        console.log(`    ...and ${near.length - MAX_NUMBERS_PRINTED} more: -t "<name>" shows one test's.`);
}

// Each limit again, alone, against every test file that loads it: one that fails nothing any more is no limit.
async function checkLimits(tests, constantsByTest)
{
    const stale = [];
    await Promise.all(EXEMPT.limits.flatMap(limit => (limit.dirs ?? ["up", "down"]).map(async dir => {
        let applies = false;
        let fails = false;
        await Promise.all(tests.map(async test => {
            for (const constant of constantsByTest[test])
            {
                const literal = constant.literals.find(candidate => limit.name == `${constant.name}.${candidate.path}`);
                if ((limit.file && !constant.file.endsWith(limit.file)) || (limit.name != constant.name && !literal))
                    continue;
                const whole = unitOf(constant, dir, true);
                const unit = whole && literal ? {...whole, tweaks: whole.tweaks.filter(tweak => tweak.literal == literal)} : whole;
                if (!unit || unit.tweaks.length == 0)
                    continue;
                applies = true;
                if (!fails && failedSomething(await runUnits(test, [unit], {label: `limit ${limit.name} ${dir}`})))
                    fails = true;
            }
        }));
        console.log(`  ${limit.name} ${dir}: ${!applies ? "matches no constant these tests load" : fails ? "still fails a test" : "fails nothing"}`);
        if (!fails)
            stale.push(`${limit.name} (${dir})`);
    })));
    console.log(stale.length == 0 ? "\n✅ Every limit still fails a test."
        : `\n❌ No test fails for these any more, so they are no limits: ${stale.join(", ")}. Take them out of exempt.json.`);
    process.exit(stale.length == 0 ? 0 : 1);
}

process.on("exit", () => {
    for (const file of machineSlotsHeld)
        fs.rmSync(file, {force: true});
});

for (const signal of ["SIGINT", "SIGTERM"])
{
    process.on(signal, () => {
        children.forEach(killRun);
        process.exit(128 + os.constants.signals[signal]);
    });
}

main();
