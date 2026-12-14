// The integration suite's own vitest config, plus a plugin that gives number literals of src/ files other values as
// they are loaded, as the file TWEAK_SPEC names says: {"<absolute path>": [{start, end, from, to}]}. Nothing on disk
// changes. See tweakCheck.js.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, mergeConfig } from "vitest/config";
import base from "../../../vitest.config.ts";

const spec = process.env.TWEAK_SPEC ? JSON.parse(fs.readFileSync(process.env.TWEAK_SPEC, "utf8")) : {};
const repeating = !!process.env.TWEAK_REPEATS;

export default mergeConfig(base, defineConfig({
    test: {
        setupFiles: repeating ? ["./lib/repeatSetup.mjs", "./lib/comparisonWatch.mjs"]
            .map(file => fileURLToPath(new URL(file, import.meta.url))) : [],
        // (Else the mocks' records of their calls, kept run after run, fill the machine's memory.)
        clearMocks: repeating,
        // Runs side by side keep apart in the emulator.
        env: {DB_PREFIX: process.env.TWEAK_DB_PREFIX ?? "dbtest_"},
        // Many runs share the machine, and a test that is only slow must not pass for one that fails a tweak. Repeated,
        // it keeps to the suite's own limits, where coming near them is a way to fail now and then.
        ...(repeating ? {} : {testTimeout: 180_000, hookTimeout: 90_000}),
    },
    plugins: [{
        name: "tweak-constants",
        enforce: "pre",
        transform(code, id)
        {
            const edits = spec[id.split("?")[0]];
            if (!edits)
                return null;
            let tweaked = code;
            for (const edit of [...edits].sort((a, b) => b.start - a.start))
            {
                const found = tweaked.slice(edit.start, edit.end);
                if (found !== edit.from)
                    throw new Error(`TWEAK NOT APPLIED in ${id} at ${edit.start}: found "${found}", expected "${edit.from}"`
                        + " (the file changed during the run)");
                tweaked = tweaked.slice(0, edit.start) + edit.to + tweaked.slice(edit.end);
            }
            return tweaked;
        },
    }],
}));
