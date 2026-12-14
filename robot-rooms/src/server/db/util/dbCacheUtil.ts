import { DBRow } from "../types/row/dbRow";

// Short-lived document cache, keyed "tableId:docId".
const cache: {[key: string]: { data: DBRow, expiry: number }} = {};
// When each document was last written, by performance.now(), which never steps back (see set).
const writeTimes: {[key: string]: number} = {};
const keysToRemove: string[] = [];
const CACHE_TTL_MS = 30_000; // 30 seconds

// Periodic sweep of expired entries. Unref'd so it never keeps the process alive (e.g. the one-shot
// SSG run).
setInterval(() => {
    const now = Date.now();
    keysToRemove.length = 0;
    for (const [key, entry] of Object.entries(cache))
    {
        if (now > entry.expiry)
            keysToRemove.push(key);
    }
    for (const key of keysToRemove)
        delete cache[key];

    // A read begun before such a write is too old to be kept by now.
    for (const [key, writeTime] of Object.entries(writeTimes))
    {
        if (performance.now() - writeTime > CACHE_TTL_MS)
            delete writeTimes[key];
    }
}, CACHE_TTL_MS).unref();

function getCacheKey(tableId: string, docId: string): string
{
    return `${tableId}:${docId}`;
}

const DBCacheUtil =
{
    get: (tableId: string, docId: string): DBRow | null =>
    {
        const key = getCacheKey(tableId, docId);
        const entry = cache[key];
        if (!entry) return null;
        if (Date.now() > entry.expiry)
        {
            delete cache[key];
            return null;
        }
        return entry.data;
    },
    // readAt: when the read that returned the document began, by performance.now(). Nothing is kept of a read begun before
    // the document's last write, which may have returned what the write replaced.
    set: (tableId: string, docId: string, data: DBRow, readAt: number): void =>
    {
        const key = getCacheKey(tableId, docId);
        if (writeTimes[key] >= readAt || performance.now() - readAt > CACHE_TTL_MS)
            return;
        cache[key] = { data, expiry: Date.now() + CACHE_TTL_MS };
    },
    // For whoever writes the document, once the write is over (before it too, if what it replaces should go at once).
    invalidate: (tableId: string, docId: string): void =>
    {
        const key = getCacheKey(tableId, docId);
        delete cache[key];
        writeTimes[key] = performance.now();
    },
    // For when the underlying documents all changed at once.
    invalidateAll: (): void =>
    {
        for (const key of Object.keys(cache))
            delete cache[key];
    },
};

export default DBCacheUtil;
