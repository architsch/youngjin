// The checks a finished change gets, in one command with a short report (see .claude/rules/work-fits-the-change.md):
// the three type-checks side by side, then the integration suite.
//   npm run test:change                         the type-checks, then the whole suite
//   npm run test:change -- <vitest arguments>   the type-checks, then only those tests (files, -t "<name>")
//   npm run test:change -- --types              the type-checks alone
// Each one's whole output stays in temp/check-change/. Exits non-zero when anything failed.

const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "../..");
const OUT_DIR = path.join(ROOT, "temp/check-change");
const TYPE_CHECKS = [
    { name: "client", project: "dev/config/tsconfig.client.json" },
    { name: "server", project: "dev/config/tsconfig.server.json" },
    { name: "tests", project: "tests/tsconfig.json" },
];
const MAX_TYPE_ERRORS_SHOWN = 8;
const MAX_FAILED_TESTS_SHOWN = 12;
const MAX_MESSAGE_LINES_SHOWN = 6;
const LOG_TAIL_LINES_SHOWN = 30;
const ANSI = /\x1b\[[0-9;]*m/g;

function run(command, args, logName)
{
    const logPath = path.join(OUT_DIR, logName);
    return new Promise(resolve => {
        const log = fs.createWriteStream(logPath);
        const child = spawn(command, args, { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
        child.stdout.pipe(log, { end: false });
        child.stderr.pipe(log, { end: false });
        child.on("error", () => log.end(() => resolve({ code: 1, logPath })));
        child.on("close", code => log.end(() => resolve({ code: code ?? 1, logPath })));
    });
}

function seconds(since)
{
    return `${Math.round((Date.now() - since) / 1000)} s`;
}

function shown(logPath)
{
    return path.relative(ROOT, logPath);
}

async function checkTypes()
{
    const since = Date.now();
    const results = await Promise.all(TYPE_CHECKS.map(check =>
        run("npx", ["tsc", "-p", check.project, "--noEmit"], `types-${check.name}.log`)));
    const failed = TYPE_CHECKS.filter((_, i) => results[i].code != 0);
    if (failed.length == 0)
    {
        console.log(`✅ types: ${TYPE_CHECKS.map(check => check.name).join(", ")} (${seconds(since)})`);
        return true;
    }
    console.log(`❌ types: ${failed.map(check => check.name).join(", ")} (${seconds(since)})`);
    for (const check of failed)
    {
        const logPath = results[TYPE_CHECKS.indexOf(check)].logPath;
        const errors = fs.readFileSync(logPath, "utf8").split("\n").filter(line => line.includes("error TS"));
        for (const error of errors.slice(0, MAX_TYPE_ERRORS_SHOWN))
            console.log(`    ${error}`);
        // A run that died before checking anything has no error line to show.
        if (errors.length > MAX_TYPE_ERRORS_SHOWN || errors.length == 0)
            console.log(`    ${errors.length} in all: ${shown(logPath)}`);
    }
    return false;
}

async function checkTests(vitestArgs)
{
    const since = Date.now();
    const reportPath = path.join(OUT_DIR, "tests.json");
    fs.rmSync(reportPath, { force: true });
    const { code, logPath } = await run("node", ["dev/scripts/runIntegrationTests.js", "--reporter=default",
        "--reporter=json", `--outputFile.json=${reportPath}`, ...vitestArgs], "tests.log");

    const report = fs.existsSync(reportPath) ? JSON.parse(fs.readFileSync(reportPath, "utf8")) : undefined;
    const failures = [];
    for (const file of report?.testResults ?? [])
    {
        const name = path.relative(ROOT, file.name);
        const failedTests = file.assertionResults.filter(test => test.status == "failed");
        for (const test of failedTests)
            failures.push({ name: `${name} > ${test.fullName}`, message: test.failureMessages.join("\n") });
        // A file that could not be loaded fails with no test of its own.
        if (file.status == "failed" && failedTests.length == 0)
            failures.push({ name, message: file.message });
    }
    const counts = report == undefined ? "no report" :
        `${report.numFailedTests} failed, ${report.numPassedTests} passed, ${report.numPendingTests} skipped`
        + ` in ${report.testResults.length} files`;
    // A name that matches no test leaves every test skipped, which vitest calls a success.
    const noneRan = report != undefined && report.numPassedTests == 0 && failures.length == 0;
    const passed = code == 0 && failures.length == 0 && report != undefined && !noneRan;
    console.log(`${passed ? "✅" : "❌"} tests: ${noneRan ? "none ran, " : ""}${counts} (${seconds(since)})`);
    if (passed)
        return true;
    if (noneRan)
        return false;

    for (const failure of failures.slice(0, MAX_FAILED_TESTS_SHOWN))
    {
        console.log(`    ${failure.name}`);
        const lines = failure.message.replace(ANSI, "").split("\n").filter(line => line.trim() != ""
            && !line.includes("node_modules"));
        for (const line of lines.slice(0, MAX_MESSAGE_LINES_SHOWN))
            console.log(`        ${line.trim()}`);
    }
    if (failures.length > MAX_FAILED_TESTS_SHOWN)
        console.log(`    ... and ${failures.length - MAX_FAILED_TESTS_SHOWN} more`);
    // No failed test, yet not passed: an error outside any test, no test matched, or the run never started.
    if (failures.length == 0)
    {
        const tail = fs.readFileSync(logPath, "utf8").replace(ANSI, "").split("\n").filter(line => line.trim() != "");
        for (const line of tail.slice(-LOG_TAIL_LINES_SHOWN))
            console.log(`    ${line}`);
    }
    console.log(`    whole output: ${shown(logPath)}`);
    return false;
}

async function main()
{
    const args = process.argv.slice(2);
    const typesOnly = args.includes("--types");
    fs.mkdirSync(OUT_DIR, { recursive: true });

    const typesPassed = await checkTypes();
    const testsPassed = typesOnly || await checkTests(args);
    process.exit(typesPassed && testsPassed ? 0 : 1);
}

main();
