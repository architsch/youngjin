/** Acquisition analytics (see @docs/devOps/analytics.md). */
import { describe, it, expect, beforeEach, vi } from "vitest";

// ─── A stand-in Firestore ────────────────────────────────────────────────
// Implements only the operations the analytics module uses, recording every write.

const _docs = vi.hoisted(() => new Map<string, any>());
const _writes = vi.hoisted(() => [] as Array<{ path: string; op: string; data: any }>);
const _reads = vi.hoisted(() => [] as string[]);

// Makes the next row write fail (a milestone claimed but not carried through).
const _failNextUpdate = vi.hoisted(() => ({ value: false }));

// Merging writes descend into maps: each milestone writes only its own key under "counts".
const mergeLikeFirestore = vi.hoisted(() => (existing: any, incoming: any): any => {
    const isPlainMap = (v: any) => v !== null && typeof v === "object" && !Array.isArray(v)
        && (v.constructor === Object || v.constructor === undefined);

    const merged = { ...existing };
    for (const [key, value] of Object.entries(incoming))
    {
        merged[key] = isPlainMap(value) && isPlainMap(existing?.[key])
            ? { ...existing[key], ...(value as object) }
            : value;
    }
    return merged;
});

const _fakeDB = vi.hoisted(() => ({
    collection(collectionName: string)
    {
        return {
            doc(docID: string)
            {
                const path = `${collectionName}/${docID}`;
                return {
                    async get()
                    {
                        _reads.push(path);
                        const data = _docs.get(path);
                        return { exists: data !== undefined, data: () => data };
                    },
                    async update(data: any)
                    {
                        if (_failNextUpdate.value)
                        {
                            _failNextUpdate.value = false;
                            throw new Error("simulated write failure");
                        }
                        _writes.push({ path, op: "update", data });
                        _docs.set(path, { ...(_docs.get(path) ?? {}), ...data });
                    },
                    async set(data: any, options?: any)
                    {
                        _writes.push({ path, op: options?.merge ? "merge" : "set", data });
                        _docs.set(path, options?.merge ? mergeLikeFirestore(_docs.get(path) ?? {}, data) : data);
                    },
                };
            },
        };
    },
}));

vi.mock("../../../src/server/networking/util/firebaseUtil", () => ({
    default: { getDB: async () => _fakeDB },
}));

vi.mock("../../../src/shared/system/util/logUtil", () => ({
    default: { log: vi.fn(), logRaw: vi.fn() },
}));

vi.mock("../../../src/server/db/util/dbCacheUtil", () => ({
    default: { invalidate: vi.fn(), get: vi.fn(), set: vi.fn() },
}));

import ServerAnalyticsManager from "../../../src/server/analytics/serverAnalyticsManager";
import AcquisitionSourceUtil from "../../../src/server/analytics/util/acquisitionSourceUtil";
import { FunnelMilestoneEnumMap } from "../../../src/server/analytics/types/funnelMilestone";
import {
    ACQUISITION_SOURCE_DIRECT, COLLECTION_ACQUISITION, COLLECTION_USERS,
} from "../../../src/server/system/serverConstants";

let nextUserID = 0;
function seedUser(fields: Record<string, unknown>): string
{
    const userID = `u${++nextUserID}`;
    _docs.set(`${COLLECTION_USERS}/${userID}`, fields);
    return userID;
}

// Stands in for SocketUserContext (which needs a socket); only the funnel string is used.
function fakeSession(funnel: string): any
{
    return { funnel };
}

function cohortDoc(source: string, day: string): any
{
    return _docs.get(`${COLLECTION_ACQUISITION}/${source}__${day}`);
}

beforeEach(() => {
    _docs.clear();
    _writes.length = 0;
    _reads.length = 0;
    _failNextUpdate.value = false;
    vi.clearAllMocks();
});

describe("acquisition source — the ref tag is untrusted input", () => {
    it("drops anything outside the permitted alphabet rather than escaping it", () => {
        // The value becomes part of a document ID, so path syntax must not survive at all.
        expect(AcquisitionSourceUtil.normalize("../../etc/passwd")).toBe("etcpasswd");
        expect(AcquisitionSourceUtil.normalize("a/b")).toBe("ab");
        expect(AcquisitionSourceUtil.normalize("tag with spaces")).toBe("tagwithspaces");
    });

    it("falls back to the direct cohort for anything with nothing usable left", () => {
        expect(AcquisitionSourceUtil.normalize("!!!")).toBe(ACQUISITION_SOURCE_DIRECT);
        expect(AcquisitionSourceUtil.normalize("")).toBe(ACQUISITION_SOURCE_DIRECT);
        expect(AcquisitionSourceUtil.normalize(undefined)).toBe(ACQUISITION_SOURCE_DIRECT);
    });
});

describe("milestones are counted once per account", () => {
    it("records the first time, and appends to the funnel already on the row", async () => {
        const userID = seedUser({ funnel: "a", acquisitionSource: "reddit", createdAt: Date.UTC(2026, 7, 20) });

        await ServerAnalyticsManager.recordMilestone(userID, FunnelMilestoneEnumMap.Built);

        expect(_docs.get(`${COLLECTION_USERS}/${userID}`).funnel).toBe("ab");
        expect(cohortDoc("reddit", "2026-08-20").counts).toHaveProperty(FunnelMilestoneEnumMap.Built);
    });

    it("does not repeat the write when the milestone is already on the row", async () => {
        const userID = seedUser({ funnel: "a", acquisitionSource: "reddit", createdAt: Date.UTC(2026, 7, 20) });

        await ServerAnalyticsManager.recordMilestone(userID, FunnelMilestoneEnumMap.Built);
        const writesAfterFirst = _writes.length;

        await ServerAnalyticsManager.recordMilestone(userID, FunnelMilestoneEnumMap.Built);

        expect(_writes.length).toBe(writesAfterFirst);
        expect(_docs.get(`${COLLECTION_USERS}/${userID}`).funnel).toBe("ab");
    });

    it("credits the cohort the visitor arrived in, not the day the milestone happened", async () => {
        // A late milestone still counts toward the arrival cohort, so sources are judged on retention.
        const userID = seedUser({ funnel: "a", acquisitionSource: "hn", createdAt: Date.UTC(2026, 6, 1) });

        await ServerAnalyticsManager.recordMilestone(userID, FunnelMilestoneEnumMap.Built);

        expect(cohortDoc("hn", "2026-07-01")).toBeDefined();
        expect(cohortDoc("hn", AcquisitionSourceUtil.cohortDay(Date.now()))).toBeUndefined();
    });
});

describe("return visits", () => {
    it("records a first return, then a repeat", async () => {
        const userID = seedUser({ funnel: "a", acquisitionSource: "reddit", createdAt: Date.UTC(2026, 7, 20) });

        await ServerAnalyticsManager.recordReturnVisit(userID);
        expect(_docs.get(`${COLLECTION_USERS}/${userID}`).funnel).toContain(FunnelMilestoneEnumMap.Returned);

        await ServerAnalyticsManager.recordReturnVisit(userID);
        expect(_docs.get(`${COLLECTION_USERS}/${userID}`).funnel).toContain(FunnelMilestoneEnumMap.RetainedRepeat);

        const counts = cohortDoc("reddit", "2026-08-20").counts;
        expect(counts).toHaveProperty(FunnelMilestoneEnumMap.Returned);
        expect(counts).toHaveProperty(FunnelMilestoneEnumMap.RetainedRepeat);
    });
});

describe("a live session answers the repeat calls", () => {
    it("collapses a burst of simultaneous calls into a single count", async () => {
        // A burst of edits: claiming only after the write would credit the cohort once per block.
        const userID = seedUser({ funnel: "a", acquisitionSource: "reddit", createdAt: Date.UTC(2026, 7, 20) });
        const session = fakeSession("a");

        await Promise.all(Array.from({ length: 8 },
            () => ServerAnalyticsManager.recordMilestone(userID, FunnelMilestoneEnumMap.Built, session)));

        expect(_writes.filter(w => w.path.startsWith(COLLECTION_ACQUISITION))).toHaveLength(1);
        expect(_docs.get(`${COLLECTION_USERS}/${userID}`).funnel).toBe("ab");
    });

    it("gives back its claim when the write fails, so a later call tries again", async () => {
        const userID = seedUser({ funnel: "a", acquisitionSource: "reddit", createdAt: Date.UTC(2026, 7, 20) });
        const session = fakeSession("a");

        _failNextUpdate.value = true;
        await ServerAnalyticsManager.recordMilestone(userID, FunnelMilestoneEnumMap.Built, session);
        expect(_docs.get(`${COLLECTION_USERS}/${userID}`).funnel).toBe("a");
        expect(session.funnel).toBe("a");

        // A failed attempt left claimed would lose the milestone for the whole connection.
        await ServerAnalyticsManager.recordMilestone(userID, FunnelMilestoneEnumMap.Built, session);
        expect(_docs.get(`${COLLECTION_USERS}/${userID}`).funnel).toBe("ab");
    });
});

