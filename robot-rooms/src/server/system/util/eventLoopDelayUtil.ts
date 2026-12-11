import { monitorEventLoopDelay, PerformanceObserver } from "perf_hooks";
import LogUtil from "../../../shared/system/util/logUtil";
import { MINUTE_IN_MS } from "../../../shared/system/sharedConstants";

const NS_PER_MS = 1e6;
const BYTES_PER_MB = 1024 * 1024;

// How long the event loop was held up, logged once a minute: every room runs on this one loop, so this is
// the baseline any server-side work is measured against. Beside it, what may have held it up: the longest
// garbage collection, and the pages the process had to read back from disk or swap.
const EventLoopDelayUtil =
{
    start: (): void =>
    {
        const histogram = monitorEventLoopDelay();
        histogram.enable();

        let longestGcMs = 0;
        new PerformanceObserver(list => {
            for (const entry of list.getEntries())
                longestGcMs = Math.max(longestGcMs, entry.duration);
        }).observe({ entryTypes: ["gc"] });

        let majorPageFaultsBefore = process.resourceUsage().majorPageFault;

        setInterval(() => {
            const toMs = (ns: number) => (ns / NS_PER_MS).toFixed(1);
            const memory = process.memoryUsage();
            const majorPageFaults = process.resourceUsage().majorPageFault;
            LogUtil.log(`Event loop delay (ms) :: p50 = ${toMs(histogram.percentile(50))}, ` +
                `p99 = ${toMs(histogram.percentile(99))}, max = ${toMs(histogram.max)}`, {
                    longestGcMs: Math.round(longestGcMs),
                    majorPageFaults: majorPageFaults - majorPageFaultsBefore,
                    rssMB: Math.round(memory.rss / BYTES_PER_MB),
                    heapUsedMB: Math.round(memory.heapUsed / BYTES_PER_MB),
                }, "low", "info");
            histogram.reset();
            longestGcMs = 0;
            majorPageFaultsBefore = majorPageFaults;
        }, MINUTE_IN_MS);
    },
}

export default EventLoopDelayUtil;
