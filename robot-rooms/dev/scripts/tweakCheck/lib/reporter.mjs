// Vitest reporter of the tweak check (see ../tweakCheck.js): writes what one run found to the file TWEAK_REPORT names,
// as each test file's failed tests and, when TWEAK_IMPORTS is set, the src files it loaded.
import fs from "node:fs";
import path from "node:path";

const MESSAGE_LINES = 6;
const MESSAGE_LENGTH = 500;

function describe(error)
{
    const text = String(error?.stack || error?.message || error || "").replace(/\x1b\[[0-9;]*m/g, "");
    return text.split("\n").slice(0, MESSAGE_LINES).join(" | ").slice(0, MESSAGE_LENGTH);
}

// A test's name as vitest matches `-t` against it: its suites' names and its own, a space between.
function nameAsMatched(test)
{
    const names = [test.name];
    for (let parent = test.parent; parent.type == "suite"; parent = parent.parent)
        names.unshift(parent.name);
    return names.join(" ");
}

export default class TweakReporter
{
    onInit(vitest)
    {
        this.root = vitest.config.root;
    }

    onTestRunEnd(testModules, unhandledErrors)
    {
        const srcDir = path.join(this.root, "src") + path.sep;
        const files = testModules.map(module => {
            const failed = [];
            let numTests = 0;
            for (const test of module.children.allTests())
            {
                numTests++;
                const result = test.result();
                if (result.state == "failed")
                    failed.push({name: test.fullName, pattern: nameAsMatched(test), message: describe(result.errors?.[0])});
            }
            // A file that could not be loaded, or a hook that threw, fails without any test of its own failing.
            for (const suite of [module, ...module.children.allSuites()])
                for (const error of suite.errors())
                    failed.push({name: suite.type == "module" ? "(file)" : `${suite.fullName} (hook)`, message: describe(error)});
            const imports = process.env.TWEAK_IMPORTS
                ? Object.keys(module.diagnostic().importDurations)
                    .filter(file => file.startsWith(srcDir))
                    .map(file => path.relative(this.root, file))
                : undefined;
            return {file: path.relative(this.root, module.moduleId), numTests, failed, imports};
        });
        fs.writeFileSync(process.env.TWEAK_REPORT, JSON.stringify({files, unhandled: unhandledErrors.map(describe)}));
    }
}
