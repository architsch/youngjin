import { HOUR_IN_MS } from "../../../shared/system/sharedConstants";

// Korea keeps no daylight saving time.
const KST_OFFSET_MS = 9 * HOUR_IN_MS;

const KstTimeUtil =
{
    // As "2026-12-31 14:03:22 (KST)".
    describe: (timeMs: number): string =>
    {
        return `${new Date(timeMs + KST_OFFSET_MS).toISOString().slice(0, 19).replace("T", " ")} (KST)`;
    },
}

export default KstTimeUtil;
