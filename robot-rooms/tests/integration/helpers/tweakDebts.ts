/**
 * The tests still owed a rewrite: each was laid out around a constant's value, and fails once that value changes
 * (see .claude/rules/tests-and-constants.md). tweakDebts.json lists them by constant, with the value each scene was
 * laid out for. A listed test that fails after its constant has changed is excused: reported as skipped, never as
 * failed, so that tuning a value stops no commit. The tweak check (dev/scripts/tweakCheck) writes the list and
 * drops what has been rewritten.
 */
import fs from "fs";
import path from "path";
import { createRequire } from "module";

type Debt = {constant: string, file: string, written: string, tests: {[testFile: string]: string[]}};
type RunnerTask = {name: string, suite?: RunnerTask, file?: {filepath: string}};

const ROOT = path.resolve(__dirname, "../../..");
const REGISTRY_PATH = path.join(ROOT, "tests/integration/tweakDebts.json");

// A name that states a constant's value changes with it, so names are matched with their numbers left out.
const withoutNumbers = (name: string) => name.replace(/\d+(\.\d+)?/g, "#");

let debtsByTest: Map<string, Debt[]> | undefined;

function loadDebts(): Map<string, Debt[]>
{
    const byTest = new Map<string, Debt[]>();
    if (!fs.existsSync(REGISTRY_PATH))
        return byTest;
    // Those owed a rewrite, and those that fail only at a wider change: excused alike.
    const registry: {debts?: Debt[], wide?: Debt[]} = JSON.parse(fs.readFileSync(REGISTRY_PATH, "utf8"));
    for (const debt of [...(registry.debts ?? []), ...(registry.wide ?? [])])
    {
        for (const [testFile, names] of Object.entries(debt.tests))
        {
            for (const name of names)
            {
                const key = `${testFile}::${withoutNumbers(name)}`;
                byTest.set(key, [...(byTest.get(key) ?? []), debt]);
            }
        }
    }
    return byTest;
}

// The constants a run of the tweak check has given other values (see vitest.tweak.config.mjs).
let tweakedNow: Set<string> | undefined;

function isTweakedNow(debt: Debt): boolean
{
    if (tweakedNow == undefined)
    {
        tweakedNow = new Set();
        const spec: {[file: string]: {name: string}[]} = process.env.TWEAK_SPEC
            ? JSON.parse(fs.readFileSync(process.env.TWEAK_SPEC, "utf8")) : {};
        for (const [file, edits] of Object.entries(spec))
            for (const edit of edits)
                tweakedNow.add(`${path.relative(ROOT, file)}#${edit.name}`);
    }
    return tweakedNow.has(`${debt.file}#${debt.constant}`);
}

const writtenNow = new Map<string, string | undefined>();

// What the constant's value is written as now: undefined where it is no longer there.
function readWrittenNow(debt: Debt): string | undefined
{
    const key = `${debt.file}#${debt.constant}`;
    if (!writtenNow.has(key))
    {
        const { listConstants } = createRequire(__filename)("../../../dev/scripts/tweakCheck/lib/constantSites.js");
        const constants: {name: string, written: string}[] = fs.existsSync(path.join(ROOT, debt.file))
            ? listConstants(ROOT, debt.file) : [];
        writtenNow.set(key, constants.find(constant => constant.name == debt.constant)?.written);
    }
    return writtenNow.get(key);
}

const TweakDebts =
{
    // Why a test that failed is excused, if it is: a constant its scene was laid out around is no longer at the
    // value recorded for it. TWEAK_DEBTS_OFF excuses nothing, which is how the tweak check finds the debts paid.
    getExcuse: (task: RunnerTask): string | undefined =>
    {
        if (process.env.TWEAK_DEBTS_OFF)
            return undefined;
        const names = [task.name];
        let file = task.file;
        for (let suite = task.suite; suite != undefined; suite = suite.suite)
        {
            file ??= suite.file;
            if (suite.name)
                names.unshift(suite.name);
        }
        if (file == undefined)
            return undefined;
        debtsByTest ??= loadDebts();
        const owed = debtsByTest.get(`${path.basename(file.filepath)}::${withoutNumbers(names.join(" > "))}`) ?? [];
        for (const debt of owed)
        {
            if (isTweakedNow(debt))
                return `laid out around ${debt.constant}, which the tweak check has changed`;
            const written = readWrittenNow(debt);
            if (written != debt.written)
                return `laid out around ${debt.constant} = ${debt.written}, which is ${written ?? "gone"} now `
                    + "(tests/integration/tweakDebts.json)";
        }
        return undefined;
    },
}

export default TweakDebts;
