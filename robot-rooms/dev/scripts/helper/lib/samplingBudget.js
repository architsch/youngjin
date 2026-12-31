// What the samplers may spend of the helpers' API credit in a day (UTC), all of them together on this machine. They ask
// outside the helpers' daily budget (see HelperChatUtil), so each reply is priced here as the server prices one and
// written down in the day's ledger, and none is asked for once the day's total has reached the budget:
// HELPER_SAMPLING_BUDGET_DOLLARS sets another for one run, only for a round the user has agreed to pay for.

const fs = require("fs");
const os = require("os");
const path = require("path");

const BUDGET_DOLLARS = 1;
// In flight at once from one process: the key's per-minute limit is shared with the live game.
const MAX_IN_FLIGHT = 12;
// Outside the checkout, so that runs from a worktree or another copy of the repository count against the same day.
const LEDGER_DIR = path.join(os.homedir(), ".robot-rooms", "helperSampling");
const STOPPED_EXIT_CODE = 3;
// Dollars a million tokens of each kind, by the beginning of a model's id, for one asked in place of the helpers' own.
const OTHER_MODEL_PRICES = {"claude-sonnet-5-6": {input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1}};

let guarded = false;

// From now on, every request this process sends to the model waits its turn, is written down once paid for, and is
// never sent once the day's budget is spent: the run then ends as soon as those in flight are back. helperPrices: dollars
// a million tokens of each kind, as HelperChatUtil is given them (HELPER_MODEL_PRICES).
function guardSpending(helperPrices)
{
    if (guarded)
        return;
    guarded = true;
    const budgetDollars = Number(process.env.HELPER_SAMPLING_BUDGET_DOLLARS ?? BUDGET_DOLLARS);
    if (!Number.isFinite(budgetDollars) || budgetDollars < 0)
        throw new Error("HELPER_SAMPLING_BUDGET_DOLLARS takes a number of dollars");
    const budget = budgetDollars * 1_000_000;
    fs.mkdirSync(LEDGER_DIR, {recursive: true});
    // Micro-dollars: the day's total as read so far from its ledger (every process writes there), and this run's.
    const ledger = {date: "", read: 0, spent: 0};
    let spentThisRun = 0;
    let inFlight = 0;
    let stopping = false;
    const waiting = [];

    const today = () => new Date().toISOString().slice(0, 10);
    const ledgerOf = date => path.join(LEDGER_DIR, `${date}.txt`);
    const spentToday = () => {
        const date = today();
        if (date != ledger.date)
            Object.assign(ledger, {date, read: 0, spent: 0});
        let text = "";
        try
        {
            const fd = fs.openSync(ledgerOf(date), "r");
            try
            {
                const buffer = Buffer.alloc(Math.max(0, fs.fstatSync(fd).size - ledger.read));
                fs.readSync(fd, buffer, 0, buffer.length, ledger.read);
                text = buffer.toString("latin1");
            }
            finally
            {
                fs.closeSync(fd);
            }
        }
        catch (err)
        {
            if (err.code != "ENOENT")
                throw err;
        }
        // Whole lines only: another process may be halfway through writing one.
        const whole = text.slice(0, text.lastIndexOf("\n") + 1);
        ledger.read += whole.length;
        for (const line of whole.split("\n"))
            ledger.spent += Number(line.split(" ")[1]) || 0;
        return ledger.spent;
    };
    const priceOf = (usage, model) => {
        const prices = Object.entries(OTHER_MODEL_PRICES).find(([id]) => model.startsWith(id))?.[1] ?? helperPrices;
        return Math.ceil((usage.input_tokens ?? 0) * prices.input + (usage.output_tokens ?? 0) * prices.output
            + (usage.cache_creation_input_tokens ?? 0) * prices.cacheWrite
            + (usage.cache_read_input_tokens ?? 0) * prices.cacheRead);
    };
    const dollars = micro => `$${(micro / 1_000_000).toFixed(4)}`;
    const report = () => `${dollars(spentThisRun)} in this run, ${dollars(spentToday())} of today's (UTC) `
        + `${dollars(budget)} by every sampler on this machine`;
    const stop = () => {
        console.error(`\nToday's sampling budget is spent: ${report()}. No more replies are asked for. Only the user `
            + "may raise it, for a round they agree to pay for: HELPER_SAMPLING_BUDGET_DOLLARS=<dollars>.");
        process.exit(STOPPED_EXIT_CODE);
    };
    process.on("exit", () => {
        if (spentThisRun > 0 && !stopping)
            console.error(`\nSampling spent ${report()}.`);
    });

    const realFetch = global.fetch;
    global.fetch = async (url, init) => {
        if (!String(url).endsWith("/v1/messages"))
            return realFetch(url, init);
        while (inFlight >= MAX_IN_FLIGHT || stopping)
            await new Promise(resolve => waiting.push(resolve));
        if (spentToday() >= budget)
        {
            stopping = true;
            if (inFlight == 0)
                stop();
            return new Promise(() => {});
        }
        ++inFlight;
        try
        {
            const response = await realFetch(url, init);
            const {usage, model = ""} = await response.clone().json().catch(() => ({}));
            const price = (usage == undefined) ? 0 : priceOf(usage, model);
            if (price > 0)
            {
                spentThisRun += price;
                fs.appendFileSync(ledgerOf(today()), `${Date.now()} ${price}\n`);
            }
            return response;
        }
        finally
        {
            --inFlight;
            if (stopping && inFlight == 0)
                stop();
            else
                waiting.shift()?.();
        }
    };
}

module.exports = { guardSpending };
