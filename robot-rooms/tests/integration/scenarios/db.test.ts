/**
 * The DB query layer against the Firestore emulator, since mocks can't reproduce its transaction rules, its writes per
 * commit or its malformed writes. Skips without an emulator; see `test:integration:db`.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from "vitest";
import fc from "fast-check";
import EmulatorDB, { EMULATOR_HOST } from "../helpers/emulatorDB";
import DBQuery from "../../../src/server/db/types/dbQuery";
import DBQueryResponse from "../../../src/server/db/types/dbQueryResponse";
import { DBRow } from "../../../src/server/db/types/row/dbRow";
import DBRoom from "../../../src/server/db/types/row/dbRoom";
import DBUser from "../../../src/server/db/types/row/dbUser";
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import LogUtil from "../../../src/shared/system/util/logUtil";
import DBCacheUtil from "../../../src/server/db/util/dbCacheUtil";
import DBQueryRateMonitorUtil from "../../../src/server/db/util/dbQueryRateMonitorUtil";
import DBMigrationWriteBackUtil from "../../../src/server/db/util/dbMigrationWriteBackUtil";
import DBUserVersionMigration from "../../../src/server/db/types/versionMigration/dbUserVersionMigration";
import DBRoomVersionMigration from "../../../src/server/db/types/versionMigration/dbRoomVersionMigration";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import { HOUR_IN_MS, LOGIN_REWARD_DOLLARS,
    MINUTE_IN_MS, TUTORIAL_SINGLE_PLAYER_MODE, WELCOME_REWARD_DOLLARS } from "../../../src/shared/system/sharedConstants";
import { COLLECTION_HELPER_SPENDING, COLLECTION_ROOMS, COLLECTION_SERVER_STATE, COLLECTION_USERS, DB_MAX_WRITES_PER_COMMIT,
    GUEST_MAX_AGE_BY_TIER_PHASE, LOGIN_COUNT_MIN_GAP_MS, LOGIN_REWARD_INTERVAL_MS } from "../../../src/server/system/serverConstants";
import DBChatMemoryUtil from "../../../src/server/db/util/dbChatMemoryUtil";
import DBHelperSpendingUtil from "../../../src/server/db/util/dbHelperSpendingUtil";
import DBHomeRentUtil from "../../../src/server/db/util/dbHomeRentUtil";
import DBInventoryUtil from "../../../src/server/db/util/dbInventoryUtil";
import DBPetUtil from "../../../src/server/db/util/dbPetUtil";
import DBSearchUtil from "../../../src/server/db/util/dbSearchUtil";
import DBServerStateUtil from "../../../src/server/db/util/dbServerStateUtil";
import DBUserWriteQueueUtil from "../../../src/server/db/util/dbUserWriteQueueUtil";
import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";

const USER_VERSION = DBUserVersionMigration.length;
const ROOM_VERSION = DBRoomVersionMigration.length;

const emulatorAvailable = await EmulatorDB.isAvailable();
if (!emulatorAvailable)
{
    console.warn(
        `\n[db.test.ts] SKIPPED — no Firestore emulator at ${EMULATOR_HOST}.` +
        `\n              Run "npm run test:integration:db" to run this suite with one.\n`);
}

// ─── Fixtures ────────────────────────────────────────────────────────────────

// What the row of a user who has never rented a home says of it.

// Current-schema rows; migration tests override "version" and fields.
function currentUser(overrides: Partial<DBUser> = {}): DBRow
{
    return {
        version: USER_VERSION,
        userName: "user",
        userType: UserTypeEnumMap.Guest,
        email: "",
        singlePlayerMode: "",
        lastRoomID: "",
        lastLoginAt: 1_000,
        lastRegion: {country: "", city: ""},
        createdAt: 1_000,
        loginCount: 1,
        ownedRoomID: "",
        ftue: "",
        playerMetadata: {},
        inventory: {},
        lastLoginRewardAt: 1_000,
        welcomeRewardDue: false,
        chatMemory: {},
        homeRents: [],
        ...overrides,
    } as DBRow;
}

// As stored before users had an inventory, which a value of undefined can't say to Firestore.
function userFromBeforeInventories(overrides: Partial<DBUser> = {}): DBRow
{
    const {inventory, lastLoginRewardAt, welcomeRewardDue, chatMemory, homeRents, ...row} =
        currentUser({version: 6, ...overrides});
    return row;
}

function currentRoom(overrides: Partial<DBRoom> = {}): DBRow
{
    return {
        version: ROOM_VERSION,
        roomName: "",
        roomType: RoomTypeEnumMap.Regular,
        ownerUserID: "",
        ownerUserName: "",
        texturePackPath: "pack",
        prefs: "",
        roomDesc: "",
        ...overrides,
    } as DBRow;
}

function manyRooms(count: number, overrides: Partial<DBRoom> = {}): {[docId: string]: DBRow}
{
    const docs: {[docId: string]: DBRow} = {};
    for (let i = 0; i < count; i++)
        docs[`room${String(i).padStart(4, "0")}`] = currentRoom({ roomName: `r${i}`, ...overrides });
    return docs;
}

// A look, and a pets record (see PetRecordUtil), as a player's metadata holds them.
const PLAYER_METADATA = {"2": "!!#$%&'(", [ObjectMetadataKeyEnumMap.Pets]: "a pet's record"};

const selectRooms = () => new DBQuery<DBRoom>().select().from(COLLECTION_ROOMS);
const selectUsers = () => new DBQuery<DBUser>().select().from(COLLECTION_USERS);

// A promise, and what keeps it.
function defer(): {promise: Promise<void>, resolve: () => void}
{
    let resolve = () => {};
    const promise = new Promise<void>(settle => { resolve = settle; });
    return { promise, resolve };
}

// Has something else happen while Firestore is at work: onAnswer holds up the answer of a document's read, the document
// having been read, and onCommit carries out a commit (a transaction's included) when it likes. Returns the undo.
async function interceptFirestore({onAnswer, onCommit}: {onAnswer?: () => Promise<void>,
    onCommit?: (commit: () => Promise<unknown>) => Promise<unknown>}): Promise<() => void>
{
    const db = await EmulatorDB.getDB();
    const docRefPrototype = Object.getPrototypeOf(db.collection(COLLECTION_ROOMS).doc("any"));
    const batchPrototype = Object.getPrototypeOf(db.batch());
    const { get } = docRefPrototype;
    const { _commit } = batchPrototype;
    docRefPrototype.get = async function (...args: any[]) {
        const answer = await get.apply(this, args);
        await onAnswer?.();
        return answer;
    };
    batchPrototype._commit = function (...args: any[]) {
        const commit = () => _commit.apply(this, args);
        return onCommit ? onCommit(commit) : commit();
    };
    return () => {
        docRefPrototype.get = get;
        batchPrototype._commit = _commit;
    };
}

// Counts commits directly: the emulator accepts oversized commits that real Firestore rejects.
async function countCommits(operation: () => Promise<void>): Promise<{batches: number, transactions: number}>
{
    const db = await EmulatorDB.getDB();
    const batchSpy = vi.spyOn(db, "batch");
    const transactionSpy = vi.spyOn(db, "runTransaction");
    try {
        await operation();
        return { batches: batchSpy.mock.calls.length, transactions: transactionSpy.mock.calls.length };
    }
    finally {
        batchSpy.mockRestore();
        transactionSpy.mockRestore();
    }
}

// Silences per-query logging; tests that check logs capture them directly.
let originalLogLevel: number;

beforeAll(() => {
    originalLogLevel = LogUtil.getThresholdLogLevel();
    LogUtil.setThresholdLogLevel("high");
});

afterAll(() => {
    LogUtil.setThresholdLogLevel(originalLogLevel);
});

describe.skipIf(!emulatorAvailable)("DB query layer (Firestore emulator)", () =>
{
    beforeEach(async () => {
        await EmulatorDB.reset();
    });

    // ─── Insert ──────────────────────────────────────────────────────────────

    describe("insert", () =>
    {
        it("stores the given values under a generated document id", async () => {
            const result = await new DBQuery<DBRow>()
                .insertInto(COLLECTION_ROOMS)
                .values(currentRoom({ roomName: "generated" }))
                .run();

            expect(result.success).toBe(true);
            const docId = result.data[0].id as string;
            expect(docId).toBeTruthy();
            expect((await EmulatorDB.readStored(COLLECTION_ROOMS, docId))?.roomName).toBe("generated");
        });

        it("stamps rows written through the DB utils with the current schema version", async () => {
            const result = await DBUserUtil.createUser("newcomer", UserTypeEnumMap.Guest, "");
            const stored = await EmulatorDB.readStored(COLLECTION_USERS, result.data[0].id);
            expect(stored?.version).toBe(USER_VERSION);
        });
    });

    // ─── Select ──────────────────────────────────────────────────────────────

    describe("select", () =>
    {
        it("ANDs multiple conditions", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, {
                match: currentRoom({ roomType: RoomTypeEnumMap.SinglePlayer, roomName: TUTORIAL_SINGLE_PLAYER_MODE }),
                wrongName: currentRoom({ roomType: RoomTypeEnumMap.SinglePlayer, roomName: "other" }),
                wrongType: currentRoom({ roomType: RoomTypeEnumMap.Regular, roomName: TUTORIAL_SINGLE_PLAYER_MODE }),
            });

            const result = await selectRooms()
                .where("roomName", "==", TUTORIAL_SINGLE_PLAYER_MODE)
                .where("roomType", "==", RoomTypeEnumMap.SinglePlayer)
                .run();
            expect(result.data.map(row => row.id)).toEqual(["match"]);
        });

        it("ORs condition groups", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {
                byName: currentUser({ userName: "wanted", email: "a@x.com" }),
                byEmail: currentUser({ userName: "other", email: "wanted@x.com" }),
                neither: currentUser({ userName: "other", email: "b@x.com" }),
            });

            const result = await selectUsers()
                .where("userName", "==", "wanted")
                .or()
                .where("email", "==", "wanted@x.com")
                .run();
            expect(result.data.map(row => row.id).sort()).toEqual(["byEmail", "byName"]);
        });

        it("pages through rows with limit and offset", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, manyRooms(5));

            const firstPage = await selectRooms().orderBy("roomName", "asc").limit(2).run();
            expect(firstPage.data.map(row => row.roomName)).toEqual(["r0", "r1"]);

            const secondPage = await selectRooms().orderBy("roomName", "asc").limit(2).offset(2).run();
            expect(secondPage.data.map(row => row.roomName)).toEqual(["r2", "r3"]);

            const pastTheEnd = await selectRooms().orderBy("roomName", "asc").limit(2).offset(99).run();
            expect(pastTheEnd.data).toHaveLength(0);
        });

        it("lists the rooms of a type newest first, though an old one was written to since", async () => {
            const hub = currentRoom({ roomType: RoomTypeEnumMap.Hub });
            for (const id of ["b", "c", "a"])
                await EmulatorDB.seed(COLLECTION_ROOMS, { [id]: hub });
            await EmulatorDB.seed(COLLECTION_ROOMS, { b: { ...hub, roomDesc: "Changed" } });

            const result = await DBSearchUtil.rooms.withRoomType(RoomTypeEnumMap.Hub);
            expect(result.data.map(row => row.id)).toEqual(["a", "c", "b"]);
        });
    });

    // ─── Update ──────────────────────────────────────────────────────────────

    describe("update", () =>
    {
        it("writes only the named fields and leaves the rest of the row alone", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, { u1: currentUser({ userName: "before", email: "keep@x.com" }) });

            const result = await new DBQuery<DBRow>()
                .update(COLLECTION_USERS)
                .set({ userName: "after" })
                .where("id", "==", "u1")
                .run();

            expect(result.success).toBe(true);
            const stored = await EmulatorDB.readStored(COLLECTION_USERS, "u1");
            expect(stored?.userName).toBe("after");
            expect(stored?.email).toBe("keep@x.com");
        });

        it("applies a single-match query update to the one document it matched", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, {
                only: currentRoom({ roomType: RoomTypeEnumMap.Hub }),
                other: currentRoom({ roomType: RoomTypeEnumMap.Regular }),
            });

            await new DBQuery<DBRow>()
                .update(COLLECTION_ROOMS)
                .set({ texturePackPath: "applied" })
                .where("roomType", "==", RoomTypeEnumMap.Hub)
                .run();

            const stored = await EmulatorDB.readStoredAll(COLLECTION_ROOMS);
            expect(stored.only.texturePackPath).toBe("applied");
            expect(stored.other.texturePackPath).toBe("pack");
        });

        it("splits a query update spanning more documents than one commit allows", async () => {
            const count = DB_MAX_WRITES_PER_COMMIT + 5;
            await EmulatorDB.seed(COLLECTION_ROOMS, manyRooms(count, { roomType: RoomTypeEnumMap.Hub }));

            let result: DBQueryResponse<DBRow> | undefined;
            const commits = await countCommits(async () => {
                result = await new DBQuery<DBRow>()
                    .update(COLLECTION_ROOMS)
                    .set({ texturePackPath: "bulk" })
                    .where("roomType", "==", RoomTypeEnumMap.Hub)
                    .run();
            });

            expect(commits.batches).toBe(2);
            expect(result?.success).toBe(true);
            const stored = await EmulatorDB.readStoredAll(COLLECTION_ROOMS);
            expect(Object.keys(stored)).toHaveLength(count);
            expect(Object.values(stored).every(row => row.texturePackPath === "bulk")).toBe(true);
        }, 60_000);

        it("counts a visit after a day away as a new login, which the visit reads the same before its update is "
            + "written as after, and a refresh soon after as the same one", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, { u1: currentUser({ loginCount: 3,
                lastLoginAt: Date.now() - 2 * 24 * 60 * 60 * 1000 }) });
            const before = (await DBUserUtil.lookUpUserById("u1")).data[0];
            expect(DBUserUtil.getLoginCount(before)).toBe(4);

            await DBUserUtil.updateLastLogin("u1", before.lastLoginAt);
            const after = await EmulatorDB.readStored(COLLECTION_USERS, "u1") as DBUser;
            expect(after.loginCount).toBe(4);
            expect(DBUserUtil.getLoginCount(after)).toBe(4);

            await DBUserUtil.updateLastLogin("u1", after.lastLoginAt);
            const refreshed = await EmulatorDB.readStored(COLLECTION_USERS, "u1") as DBUser;
            expect(refreshed.loginCount).toBe(4);
            expect(DBUserUtil.getLoginCount(refreshed)).toBe(4);
        });

        it("counts a login once, however many of its requests find the copy of the row kept from before it", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, { u1: currentUser({ loginCount: 3,
                lastLoginAt: Date.now() - 2 * LOGIN_COUNT_MIN_GAP_MS }) });

            for (let i = 0; i < 3; ++i)
            {
                const {lastLoginAt} = (await DBUserUtil.lookUpUserById("u1")).data[0];
                await DBUserUtil.updateLastLogin("u1", lastLoginAt);
            }

            expect((await EmulatorDB.readStored(COLLECTION_USERS, "u1"))?.loginCount).toBe(4);
            expect(DBUserUtil.getLoginCount((await DBUserUtil.lookUpUserById("u1")).data[0])).toBe(4);
        });

        it("keeps where the last visit came from, past one from nowhere known", async () => {
            const region = {country: "South Korea", city: "Seoul"};
            await EmulatorDB.seed(COLLECTION_USERS, { u1: currentUser() });
            await DBUserUtil.updateLastLogin("u1", Date.now(), region);
            await DBUserUtil.updateLastLogin("u1", Date.now());
            expect((await EmulatorDB.readStored(COLLECTION_USERS, "u1"))?.lastRegion).toEqual(region);
        });

        it("migrates an outdated row and applies the update in the same write", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {
                u1: { version: 0, userName: "old", userType: UserTypeEnumMap.Guest, email: "",
                      lastRoomID: "", ownedRoomID: "", lastLoginAt: 1, createdAt: 1, loginCount: 1,
                      tutorialStep: 0, totalPlaytimeMs: 99 },
            });

            await new DBQuery<DBRow>()
                .update(COLLECTION_USERS)
                .set({ userName: "renamed" })
                .where("id", "==", "u1")
                .run();

            const stored = await EmulatorDB.readStored(COLLECTION_USERS, "u1");
            expect(stored?.version).toBe(USER_VERSION);
            expect(stored?.userName).toBe("renamed");
            expect(stored?.playerMetadata).toEqual({});
            expect(stored?.totalPlaytimeMs).toBeUndefined();
        });

        it("gives nobody the reward on the visit they arrive on, however often they come, until its time is up", async () => {
            await DBUserUtil.createUser("new", UserTypeEnumMap.Guest, "");
            const [{id}] = Object.entries(await EmulatorDB.readStoredAll(COLLECTION_USERS)).map(([id]) => ({id}));

            for (let i = 0; i < 3; ++i)
                expect(await DBInventoryUtil.claimLoginReward(id, "dollar", LOGIN_REWARD_DOLLARS)).toBe(false);
            expect((await EmulatorDB.readStored(COLLECTION_USERS, id))?.inventory).toEqual({});

            const {lastLoginRewardAt} = (await EmulatorDB.readStored(COLLECTION_USERS, id)) as DBUser;
            await EmulatorDB.seed(COLLECTION_USERS, {[id]: currentUser({lastLoginRewardAt: lastLoginRewardAt - LOGIN_REWARD_INTERVAL_MS})});
            expect(await DBInventoryUtil.claimLoginReward(id, "dollar", LOGIN_REWARD_DOLLARS)).toBe(true);
        });

        it(`runs ${LOGIN_REWARD_INTERVAL_MS / HOUR_IN_MS} hours from the last reward: not a minute sooner, however many visits come between`, async () => {
            const almostTime = Date.now() - LOGIN_REWARD_INTERVAL_MS + MINUTE_IN_MS;
            await EmulatorDB.seed(COLLECTION_USERS, {
                soon: currentUser({lastLoginRewardAt: almostTime}),
                due: currentUser({lastLoginRewardAt: Date.now() - LOGIN_REWARD_INTERVAL_MS - 1}),
            });

            expect(await DBInventoryUtil.claimLoginReward("soon", "dollar", LOGIN_REWARD_DOLLARS)).toBe(false);
            expect(await DBInventoryUtil.claimLoginReward("due", "dollar", LOGIN_REWARD_DOLLARS)).toBe(true);
            expect(await DBInventoryUtil.claimLoginReward("due", "dollar", LOGIN_REWARD_DOLLARS)).toBe(false);
            expect((await EmulatorDB.readStored(COLLECTION_USERS, "due"))?.lastLoginRewardAt).toBeGreaterThan(almostTime);
        });

        it("spends dollars on an item and gives it in one write, leaving everything else as it was", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser({inventory: {dollar: 12, shape_ear_4: 1}})});

            expect(await DBInventoryUtil.buyItem("u1", "shape_head_3", 10)).toBe("bought");

            const stored = await EmulatorDB.readStored(COLLECTION_USERS, "u1");
            expect(stored?.inventory).toEqual({dollar: 2, shape_ear_4: 1, shape_head_3: 1});
            expect(stored?.userName).toBe(currentUser().userName);
        });

        it("writes nothing at all for someone a dollar short, or with no dollars, or nobody", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {short: currentUser({inventory: {dollar: 9}}), broke: currentUser()});

            expect(await DBInventoryUtil.buyItem("short", "shape_head_3", 10)).toBe("refused");
            expect(await DBInventoryUtil.buyItem("broke", "shape_head_3", 10)).toBe("refused");
            expect(await DBInventoryUtil.buyItem("nobody", "shape_head_3", 10)).toBe("refused");

            expect((await EmulatorDB.readStored(COLLECTION_USERS, "short"))?.inventory).toEqual({dollar: 9});
            expect((await EmulatorDB.readStored(COLLECTION_USERS, "broke"))?.inventory).toEqual({});
            expect(await EmulatorDB.readStored(COLLECTION_USERS, "nobody")).toBeUndefined();
        });

        it("charges nothing for what is held already", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser({inventory: {dollar: 30, shape_head_3: 1}})});
            expect(await DBInventoryUtil.buyItem("u1", "shape_head_3", 10)).toBe("held");
            expect((await EmulatorDB.readStored(COLLECTION_USERS, "u1"))?.inventory).toEqual({dollar: 30, shape_head_3: 1});
        });

        it("adds to what a user holds, losing nothing to writes made together", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser()});
            expect(await Promise.all([1, 2, 3, 4, 5].map(() => DBInventoryUtil.addItem("u1", "dollar", 1))))
                .toEqual([true, true, true, true, true]);
            await DBInventoryUtil.addItem("u1", "somethingElse", 2);
            expect((await EmulatorDB.readStored(COLLECTION_USERS, "u1"))?.inventory)
                .toEqual({dollar: 5, somethingElse: 2});
        });
    });

    // ─── Delete ──────────────────────────────────────────────────────────────

    describe("delete", () =>
    {
        it("deletes every document a query matches", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, {
                a: currentRoom({ roomType: RoomTypeEnumMap.Hub }),
                b: currentRoom({ roomType: RoomTypeEnumMap.Hub }),
                kept: currentRoom({ roomType: RoomTypeEnumMap.Regular }),
            });

            await new DBQuery<DBRow>().delete().from(COLLECTION_ROOMS)
                .where("roomType", "==", RoomTypeEnumMap.Hub).run();

            expect(Object.keys(await EmulatorDB.readStoredAll(COLLECTION_ROOMS))).toEqual(["kept"]);
        });

        it("sweeps stale anonymous guests alone: agents, members and accounts typed a guest's stay, however long they are away", async () => {
            // Past every tier's cutoff.
            const longAgo = Date.now() - 2 * GUEST_MAX_AGE_BY_TIER_PHASE[GUEST_MAX_AGE_BY_TIER_PHASE.length - 1];
            await EmulatorDB.seed(COLLECTION_USERS, {
                staleGuest: currentUser({ userType: UserTypeEnumMap.Guest, lastLoginAt: longAgo, loginCount: 1 }),
                staleAgent: currentUser({ userType: UserTypeEnumMap.Agent, lastLoginAt: longAgo, loginCount: 1 }),
                returningAgent: currentUser({ userType: UserTypeEnumMap.Agent, lastLoginAt: longAgo, loginCount: 5 }),
                staleMember: currentUser({ userType: UserTypeEnumMap.Member, lastLoginAt: longAgo, loginCount: 1 }),
                // A member's row, its type set to a guest's by hand.
                staleAccount: currentUser({ userType: UserTypeEnumMap.Guest, email: "a@x.com", lastLoginAt: longAgo,
                    loginCount: 1 }),
            });

            for (let phase = 0; phase < GUEST_MAX_AGE_BY_TIER_PHASE.length; ++phase)
                await DBUserUtil.deleteStaleGuestsByTier(phase, () => false);
            expect(Object.keys(await EmulatorDB.readStoredAll(COLLECTION_USERS)).sort())
                .toEqual(["returningAgent", "staleAccount", "staleAgent", "staleMember"]);
        });

        it("keeps a stale guest playing now, whose page was loaded long ago, and says how many it deleted", async () => {
            const longAgo = Date.now() - 2 * GUEST_MAX_AGE_BY_TIER_PHASE[0];
            await EmulatorDB.seed(COLLECTION_USERS, {
                away: currentUser({ lastLoginAt: longAgo, loginCount: 1 }),
                playing: currentUser({ lastLoginAt: longAgo, loginCount: 1 }),
            });

            expect(await DBUserUtil.deleteStaleGuestsByTier(0, userID => userID == "playing")).toBe(1);
            expect(Object.keys(await EmulatorDB.readStoredAll(COLLECTION_USERS))).toEqual(["playing"]);
        });

        it("keeps a guest who signs in or comes back between finding the stale and deleting them", async () => {
            const longAgo = Date.now() - 2 * GUEST_MAX_AGE_BY_TIER_PHASE[0];
            await EmulatorDB.seed(COLLECTION_USERS, {
                signingIn: currentUser({ lastLoginAt: longAgo, loginCount: 1, inventory: {dollar: 9} }),
                comingBack: currentUser({ lastLoginAt: longAgo, loginCount: 1 }),
                gone: currentUser({ lastLoginAt: longAgo, loginCount: 1 }),
            });
            const findStaleUsersByTier = DBUserUtil.findStaleUsersByTier;
            const spy = vi.spyOn(DBUserUtil, "findStaleUsersByTier").mockImplementation(async (userType, phase) => {
                const stale = await findStaleUsersByTier(userType, phase);
                await DBUserUtil.upgradeGuestToMember("signingIn", "member", "m@x.com");
                await DBUserUtil.updateLastLogin("comingBack", longAgo);
                return stale;
            });
            try {
                expect(await DBUserUtil.deleteStaleGuestsByTier(0, () => false)).toBe(1);
            }
            finally { spy.mockRestore(); }

            const stored = await EmulatorDB.readStoredAll(COLLECTION_USERS);
            expect(Object.keys(stored).sort()).toEqual(["comingBack", "signingIn"]);
            expect(stored.signingIn.inventory).toEqual({dollar: 9});
            expect(await DBUserUtil.findUserById("gone")).toBeFalsy();
        });
    });

    // ─── Batch ───────────────────────────────────────────────────────────────

    describe("batch", () =>
    {
        it("applies updates and deletions together", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {
                keep: currentUser({ userName: "before" }),
                drop: currentUser(),
            });

            const result = await DBQuery.runAll([
                new DBQuery<DBRow>().update(COLLECTION_USERS).set({ userName: "after" }).where("id", "==", "keep"),
                new DBQuery<DBRow>().delete().from(COLLECTION_USERS).where("id", "==", "drop"),
            ]);

            expect(result.success).toBe(true);
            const stored = await EmulatorDB.readStoredAll(COLLECTION_USERS);
            expect(Object.keys(stored)).toEqual(["keep"]);
            expect(stored.keep.userName).toBe("after");
        });

        it("rejects the whole batch, writing nothing, when a query names no document", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, { u1: currentUser({ userName: "untouched" }) });
            const logs = EmulatorDB.captureLogs();
            try {
                const result = await DBQuery.runAll([
                    new DBQuery<DBRow>().update(COLLECTION_USERS).set({ userName: "changed" }).where("id", "==", "u1"),
                    new DBQuery<DBRow>().update(COLLECTION_USERS).set({ userName: "changed" }).where("userName", "==", "untouched"),
                ]);

                expect(result.success).toBe(false);
                expect(logs.withTitle("DB Batch Query Error")).toHaveLength(1);
            }
            finally { logs.restore(); }

            expect((await EmulatorDB.readStored(COLLECTION_USERS, "u1"))?.userName).toBe("untouched");
        });
    });

    // ─── Read-through cache ──────────────────────────────────────────────────

    describe("read-through cache", () =>
    {
        it("serves a repeated read by id without going back to the DB", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, { r1: currentRoom({ roomName: "first" }) });
            await selectRooms().where("id", "==", "r1").run();

            // Changed behind the cache's back, so a second DB read would be visible.
            await EmulatorDB.seed(COLLECTION_ROOMS, { r1: currentRoom({ roomName: "second" }) });

            const cached = await selectRooms().where("id", "==", "r1").run();
            expect(cached.data[0].roomName).toBe("first");
        });

        it("does not serve a cached row once an update has invalidated it", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, { r1: currentRoom({ roomName: "first" }) });
            await selectRooms().where("id", "==", "r1").run();

            await new DBQuery<DBRow>().update(COLLECTION_ROOMS).set({ roomName: "updated" })
                .where("id", "==", "r1").run();

            const reread = await selectRooms().where("id", "==", "r1").run();
            expect(reread.data[0].roomName).toBe("updated");
        });

        it("keeps nothing of a read that a write overtakes, which found the row as it was before the write", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, { r1: currentRoom({ roomName: "first" }) });
            const found = defer();
            const written = defer();
            let numReads = 0;
            const undo = await interceptFirestore({ onAnswer: async () => {
                if (++numReads > 1)
                    return;
                found.resolve();
                await written.promise;
            } });
            try {
                const read = selectRooms().where("id", "==", "r1").run();
                await found.promise;
                await new DBQuery<DBRow>().update(COLLECTION_ROOMS).set({ roomName: "updated" })
                    .where("id", "==", "r1").run();
                written.resolve();

                expect((await read).data[0].roomName).toBe("first");
                expect(DBCacheUtil.get(COLLECTION_ROOMS, "r1")).toBeNull();
                expect((await selectRooms().where("id", "==", "r1").run()).data[0].roomName).toBe("updated");
            }
            finally { undo(); }
        });

        // What an arrival does (see ServerRoomManager.readPlayerMetadata), without which a player would come back with, and
        // then be saved with, less than they left with.
        it("hands whoever comes back what they last left with, however reads and writes of their row overlapped", async () => {
            const step = fc.constantFrom("load the page", "leave", "buy a pet", "log in", "pick up a bill", "learn",
                "come back");
            let numRuns = 0;
            await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 2, maxLength: 10 }),
                fc.array(fc.integer({ min: 0, max: 12 }), { minLength: 5, maxLength: 20 }), async (steps, delays) => {
                DBQueryRateMonitorUtil.resetWindow();
                const userID = `comer${++numRuns}`;
                await EmulatorDB.seed(COLLECTION_USERS, { [userID]: currentUser({ playerMetadata: { look: "0" } }) });

                let numDelays = 0;
                const wait = () => new Promise<void>(resolve => setTimeout(resolve, delays[numDelays++ % delays.length]));
                const undo = await interceptFirestore({ onAnswer: wait,
                    onCommit: async commit => { await wait(); const result = await commit(); await wait(); return result; } });
                const underWay: Promise<unknown>[] = [];
                let kept: {[key: string]: string} = { look: "0" };
                let ftue = "";
                const comeBack = async () => {
                    await DBUserWriteQueueUtil.settle(userID);
                    const row = (await DBUserUtil.lookUpUserById(userID)).data[0];
                    expect(row.playerMetadata).toEqual(kept);
                    expect(row.ftue).toBe(ftue);
                };
                try {
                    for (const [i, name] of steps.entries())
                    {
                        if (name == "load the page")
                            underWay.push(DBUserUtil.lookUpUserById(userID));
                        else if (name == "leave")
                        {
                            const metadata = kept = { ...kept, look: String(i) };
                            underWay.push(DBUserWriteQueueUtil.run(userID, () => DBUserUtil.savePlayerMetadata(userID, metadata)));
                        }
                        else if (name == "buy a pet")
                        {
                            kept = { ...kept, [ObjectMetadataKeyEnumMap.Pets]: String(i) };
                            underWay.push(DBUserWriteQueueUtil.run(userID, () => DBPetUtil.savePets(userID, String(i), 0)));
                        }
                        else if (name == "log in")
                            underWay.push(DBUserUtil.updateLastLogin(userID, Date.now()));
                        else if (name == "pick up a bill")
                            underWay.push(DBInventoryUtil.addItem(userID, InventoryItemTypeEnumMap.Dollar, 1));
                        else if (name == "learn")
                            underWay.push(DBUserUtil.setFTUE(userID, ftue += "A"));
                        else
                            await comeBack();
                        await wait();
                    }
                    await comeBack();
                }
                finally { await Promise.all(underWay); undo(); }
            }), { numRuns: 25 });
        }, 60_000);
    });

    // ─── Query rate monitor ──────────────────────────────────────────────────

    describe("query rate monitor", () =>
    {
        afterEach(() => {
            DBQueryRateMonitorUtil.resetWindow();
        });

        it("rejects writes once the window is saturated, and keeps serving reads", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, { r1: currentRoom({ roomName: "untouched" }) });
            const logs = EmulatorDB.captureLogs();
            try {
                while (DBQueryRateMonitorUtil.allowQuery("select"))
                {
                    if (!DBQueryRateMonitorUtil.allowQuery("update"))
                        break;
                }

                const write = await new DBQuery<DBRow>().update(COLLECTION_ROOMS)
                    .set({ roomName: "changed" }).where("id", "==", "r1").run();
                expect(write.success).toBe(false);

                const read = await selectRooms().where("id", "==", "r1").run();
                expect(read.success).toBe(true);
                expect(read.data[0].roomName).toBe("untouched");
            }
            finally { logs.restore(); }

            expect((await EmulatorDB.readStored(COLLECTION_ROOMS, "r1"))?.roomName).toBe("untouched");
        });
    });

    // ─── Version migration ───────────────────────────────────────────────────

    describe("version migration", () =>
    {
        it("brings a row written by the oldest schema all the way up to the current one", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {
                u1: { version: 0, userName: "veteran", userType: UserTypeEnumMap.Member, email: "v@x.com",
                      lastRoomID: "", ownedRoomID: "", lastLoginAt: 1, createdAt: 1, loginCount: 5,
                      tutorialStep: 0, totalPlaytimeMs: 12_345 },
            });

            const result = await selectUsers().where("id", "==", "u1").run();

            const row = result.data[0];
            expect(row.version).toBe(USER_VERSION);
            expect(row.playerMetadata).toEqual({});        // v0 -> v1 added it
            expect(row.totalPlaytimeMs).toBeUndefined();   // v0 -> v1 dropped it
            expect(row.singlePlayerMode).toBe(TUTORIAL_SINGLE_PLAYER_MODE); // v1 -> v2 derived it
            expect(row.tutorialStep).toBeUndefined();      // v1 -> v2 dropped it
            expect(row.ftue).toBe("");                     // v2 -> v3 added it
            expect(row.lastRegion).toEqual({country: "", city: ""}); // v12 -> v13 added it
        });

        it("hands a migration step the document's own id, whichever query triggered it", async () => {
            // Every runner must hand migration steps the same row shape (only the select runner once added
            // the id, so a step reading row.id behaved differently on writes).
            const idSeenByTrigger: {[trigger: string]: unknown} = {};
            const originalStep = DBRoomVersionMigration[0];
            DBRoomVersionMigration[0] = async (row: any) => {
                idSeenByTrigger[row.texturePackPath] = row.id;
                return originalStep(row);
            };

            try {
                await EmulatorDB.seed(COLLECTION_ROOMS, {
                    viaSelect: { version: 0, roomType: RoomTypeEnumMap.Hub, ownerUserID: "",
                                 texturePackPath: "select" } as DBRow,
                    viaUpdate: { version: 0, roomType: RoomTypeEnumMap.Hub, ownerUserID: "",
                                 texturePackPath: "update" } as DBRow,
                });

                await selectRooms().where("id", "==", "viaSelect").run();
                await new DBQuery<DBRow>()
                    .update(COLLECTION_ROOMS)
                    .set({ roomName: "touched" })
                    .where("id", "==", "viaUpdate")
                    .run();
            }
            finally { DBRoomVersionMigration[0] = originalStep; }

            expect(idSeenByTrigger).toEqual({ select: "viaSelect", update: "viaUpdate" });
        });

        it("takes from an agent the room it was given, leaves a person's to them, and drops agents' interests", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {
                agent: {...currentUser({version: 9, userType: UserTypeEnumMap.Agent, ownedRoomID: "agentRoom"}),
                    agentInterests: "voxel art"} as DBRow,
                member: {...currentUser({version: 9, userType: UserTypeEnumMap.Member, ownedRoomID: "memberRoom"}),
                    agentInterests: ""} as DBRow,
            });

            const rows = (await selectUsers().run()).data;

            expect(Object.fromEntries(rows.map(row => [row.id, [row.version, row.ownedRoomID, (row as any).agentInterests]])))
                .toEqual({agent: [USER_VERSION, "", undefined], member: [USER_VERSION, "memberRoom", undefined]});
        });

        it("leaves a room an agent owned owned by no one, and a person's, or a gone owner's, as it was", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {
                agent: currentUser({userType: UserTypeEnumMap.Agent, userName: "Bot"}),
                member: currentUser({userType: UserTypeEnumMap.Member, userName: "Person"}),
            });
            await EmulatorDB.seed(COLLECTION_ROOMS, {
                agentRoom: currentRoom({version: 8, ownerUserID: "agent", ownerUserName: "Bot"}),
                memberRoom: currentRoom({version: 8, ownerUserID: "member", ownerUserName: "Person"}),
                goneRoom: currentRoom({version: 8, ownerUserID: "deleted-user", ownerUserName: "Ghost"}),
                hub: currentRoom({version: 8, roomType: RoomTypeEnumMap.Hub}),
            });

            const rows = (await selectRooms().run()).data;

            expect(Object.fromEntries(rows.map(row => [row.id, [row.version, row.ownerUserID, row.ownerUserName]])))
                .toEqual({
                    agentRoom: [ROOM_VERSION, "", ""],
                    memberRoom: [ROOM_VERSION, "member", "Person"],
                    goneRoom: [ROOM_VERSION, "deleted-user", "Ghost"],
                    hub: [ROOM_VERSION, "", ""],
                });
        });
    });

    // ─── Making a guest a member ─────────────────────────────────────────────

    describe("making a guest a member", () =>
    {
        it("keeps all the guest's row holds: their player, pets, dollars and the rest", async () => {
            const guest = currentUser({playerMetadata: PLAYER_METADATA, inventory: {dollar: 7, shape_head_3: 1},
                ftue: "ab", lastRoomID: "hubAAAAAAAAAAAAAAAAA", loginCount: 4, lastLoginRewardAt: 5_000});
            await EmulatorDB.seed(COLLECTION_USERS, {g1: guest});

            expect((await DBUserUtil.upgradeGuestToMember("g1", "member", "m@x.com")).success).toBe(true);

            const {funnel, ...stored} = (await EmulatorDB.readStored(COLLECTION_USERS, "g1"))!;
            expect(stored).toEqual({...guest, userName: "member", userType: UserTypeEnumMap.Member, email: "m@x.com"});
        });

        it("refuses a row that is gone or isn't an anonymous guest's, changing nothing", async () => {
            const member = currentUser({userType: UserTypeEnumMap.Member, userName: "someone"});
            const agent = currentUser({userType: UserTypeEnumMap.Agent, userName: "agent"});
            // A member's row, its type set to a guest's by hand: its email isn't another's to take.
            const account = currentUser({userName: "account", email: "a@x.com"});
            await EmulatorDB.seed(COLLECTION_USERS, {member, agent, account});

            for (const id of ["nobody", "member", "agent", "account"])
                expect((await DBUserUtil.upgradeGuestToMember(id, "taker", "t@x.com")).success).toBe(false);

            const stored = await EmulatorDB.readStoredAll(COLLECTION_USERS);
            expect(stored).toEqual({member, agent, account});
        });
    });

    // ─── Deleting the guest a sign-in leaves behind ──────────────────────────

    describe("deleting the guest a sign-in leaves behind", () =>
    {
        it("deletes an anonymous guest, read past any copy kept from before", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {g1: currentUser()});
            await DBUserUtil.findUserById("g1");

            expect(await DBUserUtil.deleteAnonymousGuest("g1")).toBe(true);

            expect(await EmulatorDB.readStored(COLLECTION_USERS, "g1")).toBeFalsy();
            expect(await DBUserUtil.findUserById("g1")).toBeFalsy();
        });

        it("keeps every other row: a member, an agent, an account typed a guest's, a guest made a member since", async () => {
            const kept = {
                member: currentUser({userType: UserTypeEnumMap.Member, email: "m@x.com"}),
                agent: currentUser({userType: UserTypeEnumMap.Agent}),
                account: currentUser({email: "a@x.com"}),
            };
            await EmulatorDB.seed(COLLECTION_USERS, {...kept, signedIn: currentUser({inventory: {dollar: 9}})});
            // Another tab's sign-in makes the guest a member after this one read it as a guest's.
            await DBUserUtil.findUserById("signedIn");
            await DBUserUtil.upgradeGuestToMember("signedIn", "member", "s@x.com");

            for (const id of ["member", "agent", "account", "signedIn", "nobody"])
                expect(await DBUserUtil.deleteAnonymousGuest(id)).toBe(false);

            const {signedIn, ...stored} = await EmulatorDB.readStoredAll(COLLECTION_USERS);
            expect(stored).toEqual(kept);
            expect([signedIn.userType, signedIn.inventory]).toEqual([UserTypeEnumMap.Member, {dollar: 9}]);
        });
    });

    // ─── Migration write-back ────────────────────────────────────────────────

    describe("migration write-back", () =>
    {
        const outdatedRooms = (count: number): {[docId: string]: DBRow} => {
            const docs: {[docId: string]: DBRow} = {};
            for (let i = 0; i < count; i++)
            {
                // Version 1, so migrating needs no owner lookup — this is about the write-back.
                docs[`room${String(i).padStart(4, "0")}`] = {
                    version: 1, roomType: RoomTypeEnumMap.Hub, ownerUserID: "", ownerUserName: "",
                    texturePackPath: "pack",
                } as DBRow;
            }
            return docs;
        };

        const allRoomsAtCurrentVersion = async (): Promise<boolean> => {
            const stored = await EmulatorDB.readStoredAll(COLLECTION_ROOMS);
            const rows = Object.values(stored);
            return rows.length > 0 && rows.every(row => row.version === ROOM_VERSION);
        };

        it("persists every outdated document a multi-document read returned", async () => {
            // Regression: reads and writes interleaved in one transaction, which Firestore rejects.
            await EmulatorDB.seed(COLLECTION_ROOMS, outdatedRooms(4));
            const logs = EmulatorDB.captureLogs();
            try {
                const result = await selectRooms().where("roomType", "==", RoomTypeEnumMap.Hub).run();
                expect(result.data.map(row => row.version)).toEqual([ROOM_VERSION, ROOM_VERSION, ROOM_VERSION, ROOM_VERSION]);

                await EmulatorDB.waitFor(allRoomsAtCurrentVersion, "all 4 rooms migrated in the DB");
                expect(logs.withTitle("Migration write-back failed")).toHaveLength(0);
            }
            finally { logs.restore(); }
        });

        it("leaves a document alone when someone else has already changed its version", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, { r1: { ...currentRoom(), sentinel: "written by someone else" } as DBRow });
            const db = await EmulatorDB.getDB();

            // A write-back computed from a stale read: the stored row has since moved on.
            await DBMigrationWriteBackUtil.writeBack(db, [{
                ref: db.collection(COLLECTION_ROOMS).doc("r1"),
                originalVersion: 1,
                newDocData: { ...currentRoom(), roomName: "stale rewrite" },
            }]);

            const stored = await EmulatorDB.readStored(COLLECTION_ROOMS, "r1");
            expect(stored?.sentinel).toBe("written by someone else");
            expect(stored?.roomName).toBe("");
        });

        it("never lets a failing write-back fail the read that triggered it", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, outdatedRooms(3));
            const db = await EmulatorDB.getDB();
            const originalRunTransaction = db.runTransaction.bind(db);
            (db as any).runTransaction = async () => { throw new Error("write-back unavailable"); };
            const logs = EmulatorDB.captureLogs();
            try {
                const result = await selectRooms().where("roomType", "==", RoomTypeEnumMap.Hub).run();

                expect(result.success).toBe(true);
                expect(result.data).toHaveLength(3);
                expect(result.data.every(row => row.version === ROOM_VERSION)).toBe(true);
                await EmulatorDB.waitFor(
                    async () => logs.withTitle("Migration write-back failed").length === 1,
                    "the write-back failure to be logged");
            }
            finally {
                logs.restore();
                (db as any).runTransaction = originalRunTransaction;
            }
        });
    });

    // ─── The Helper's spending (written directly, as acquisition counters are) ──

    describe("helpers' spending", () =>
    {
        it("adds up by day, two additions at once included, and reads an untouched day as nothing", async () => {
            const date = "2099-12-31";
            await (await EmulatorDB.getDB()).collection(COLLECTION_HELPER_SPENDING).doc(date).delete();
            expect(await DBHelperSpendingUtil.getSpent(date)).toBe(0);

            expect(await Promise.all([DBHelperSpendingUtil.addSpent(date, 1500),
                DBHelperSpendingUtil.addSpent(date, 250)])).toEqual([true, true]);

            expect(await DBHelperSpendingUtil.getSpent(date)).toBe(1750);
            expect(await DBHelperSpendingUtil.getSpent("2099-12-30")).toBe(0);
        });
    });

    // ─── Whether an admin has the game shut (see MaintenanceUtil) ──

    describe("whether the game is shut", () =>
    {
        it("is kept as it was last set, and is open where it never was", async () => {
            const kept = await (await EmulatorDB.getDB()).collection(COLLECTION_SERVER_STATE).listDocuments();
            await Promise.all(kept.map(doc => doc.delete()));
            expect(await DBServerStateUtil.isUnderMaintenance()).toBe(false);

            for (const on of [true, false, true])
            {
                expect(await DBServerStateUtil.setUnderMaintenance(on)).toBe(true);
                expect(await DBServerStateUtil.isUnderMaintenance()).toBe(on);
            }
        });
    });

    // ─── What an admin bars and reads (see BlacklistUtil, UserRouter) ────────

    describe("the blacklist", () =>
    {
        const USERS = [{userID: "u1", userName: "troll"}, {userID: "u2", userName: "Guest-1"}];

        it("is kept as it was last written, beside whether the game is shut, and is empty where it never was", async () => {
            const kept = await (await EmulatorDB.getDB()).collection(COLLECTION_SERVER_STATE).listDocuments();
            await Promise.all(kept.map(doc => doc.delete()));
            expect(await DBServerStateUtil.getBlacklist()).toEqual([]);

            await DBServerStateUtil.setUnderMaintenance(true);
            for (const users of [USERS, USERS.slice(1), []])
            {
                expect(await DBServerStateUtil.setBlacklist(users)).toBe(true);
                expect(await DBServerStateUtil.getBlacklist()).toEqual(users);
            }
            expect(await DBServerStateUtil.isUnderMaintenance()).toBe(true);
        });
    });

    // ─── The homes a user rents (written with the dollars one cost) ──────────

    describe("the homes a user rents", () =>
    {
        const RENT = {roomID: "roomAAAAAAAAAAAAAAAA", zoneName: "Room 1", rentEndTime: 5_000_000};
        const SECOND = {roomID: "roomBBBBBBBBBBBBBBBB", zoneName: "Room 2", rentEndTime: 5_001_000};

        it("are written with what one cost, leave all else the row holds as it was, and are read back at once", async () => {
            const user = currentUser({userType: UserTypeEnumMap.Member, inventory: {dollar: 40, shape_head_3: 1},
                playerMetadata: {"2": "look"}, chatMemory: {general: "Likes jazz"}});
            await EmulatorDB.seed(COLLECTION_USERS, {u1: user});
            await DBUserUtil.findUserById("u1");

            expect(await DBHomeRentUtil.saveRents("u1", [RENT], -30, [])).toBe(true);

            expect(await EmulatorDB.readStored(COLLECTION_USERS, "u1")).toEqual(
                {...user, homeRents: [RENT], inventory: {dollar: 10, shape_head_3: 1}});
            expect((await DBUserUtil.findUserById("u1"))?.homeRents).toEqual([RENT]);

            // An extension costs nothing.
            const extended = {...RENT, rentEndTime: RENT.rentEndTime + 1000};
            expect(await DBHomeRentUtil.saveRents("u1", [extended], 0, [RENT])).toBe(true);
            const stored = await EmulatorDB.readStored(COLLECTION_USERS, "u1");
            expect([stored?.homeRents, stored?.inventory.dollar]).toEqual([[extended], 10]);
        });

        it("are written only over the rents the asker knows the user to have, so that one paid for unbeknown to them "
            + "is neither lost nor paid for again", async () => {
            const user = currentUser({inventory: {dollar: 40}, homeRents: [RENT]});
            const logs = EmulatorDB.captureLogs();
            try
            {
                for (const held of [[], [RENT, SECOND], [{...RENT, rentEndTime: RENT.rentEndTime - 1}],
                    [{...RENT, zoneName: "Room 3"}], [{...RENT, roomID: SECOND.roomID}]])
                {
                    await EmulatorDB.seed(COLLECTION_USERS, {u1: user});
                    expect(await DBHomeRentUtil.saveRents("u1", [...held, SECOND], -30, held)).toBe(false);
                    expect(await EmulatorDB.readStored(COLLECTION_USERS, "u1")).toEqual(user);
                }
            }
            finally { logs.restore(); }

            expect(await DBHomeRentUtil.saveRents("u1", [RENT, SECOND], -30, [RENT])).toBe(true);
            expect((await EmulatorDB.readStored(COLLECTION_USERS, "u1"))?.homeRents).toEqual([RENT, SECOND]);
        });

        it("hold the one a row kept while a user could rent no other, whether it is read or written over first", async () => {
            const {homeRents, ...row} = currentUser({version: 11, inventory: {dollar: 40}});
            const before = {...row, homeRent: RENT} as unknown as DBRow;
            const none = {...row, homeRent: {roomID: "", zoneName: "", rentEndTime: 0}} as unknown as DBRow;
            await EmulatorDB.seed(COLLECTION_USERS, {read: before, written: before, none});

            expect((await DBUserUtil.findUserById("read"))?.homeRents).toEqual([RENT]);
            expect((await DBUserUtil.findUserById("none"))?.homeRents).toEqual([]);
            expect(await DBHomeRentUtil.saveRents("written", [RENT, SECOND], -30, [RENT])).toBe(true);
            expect(await EmulatorDB.readStored(COLLECTION_USERS, "written")).toEqual(
                {...row, version: USER_VERSION, homeRents: [RENT, SECOND], inventory: {dollar: 10}});
        });
    });

    // ─── What helpers and pets remember of a user (each text written by its own path) ──

    describe("what helpers and pets remember of a user", () =>
    {
        // Keys as ChatMemoryUtil makes them, with what a field path would otherwise read as its own marks.
        const HELPER_KEY = "hubAAAAAAAAAAAAAAAAA/npc.1";
        const PET_KEY = "pet/user.one/pet`A~*[1]";

        it("keeps each text under its key: a write leaves the texts it doesn't name, and all else the row holds, as they "
            + "were, and one given as nothing is removed", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser({inventory: {dollar: 2},
                chatMemory: {general: "Likes jazz", [HELPER_KEY]: "Drives a bus"}})});

            expect(await DBChatMemoryUtil.save("u1", {general: "Likes jazz\nPlays chess", [PET_KEY]: "Gave me a wheel"}))
                .toBe(true);
            let stored = await EmulatorDB.readStored(COLLECTION_USERS, "u1");
            expect(stored?.chatMemory).toEqual({general: "Likes jazz\nPlays chess", [HELPER_KEY]: "Drives a bus",
                [PET_KEY]: "Gave me a wheel"});
            expect([stored?.version, stored?.inventory, stored?.userName]).toEqual([USER_VERSION, {dollar: 2}, "user"]);

            expect(await DBChatMemoryUtil.save("u1", {[HELPER_KEY]: undefined, [PET_KEY]: "Gave me two wheels"})).toBe(true);
            stored = await EmulatorDB.readStored(COLLECTION_USERS, "u1");
            expect(stored?.chatMemory).toEqual({general: "Likes jazz\nPlays chess", [PET_KEY]: "Gave me two wheels"});
            expect(await DBChatMemoryUtil.load("u1")).toEqual(stored?.chatMemory);

            // Nothing to write is no write.
            expect(await DBChatMemoryUtil.save("u1", {})).toBe(true);
            expect((await EmulatorDB.readStored(COLLECTION_USERS, "u1"))?.chatMemory).toEqual(stored?.chatMemory);
        });
    });
});

// Each waits out Firestore's lock on a row of its own, so they run side by side.
describe.skipIf(!emulatorAvailable)("writes of one row that come together (Firestore emulator)", {concurrent: true}, () =>
{
    beforeAll(async () => {
        await EmulatorDB.reset();
    });

    it("gives the reward once, however many claims arrive together", async () => {
        await EmulatorDB.seed(COLLECTION_USERS, {rewarded: currentUser({lastLoginRewardAt: 1, inventory: {dollar: 3}})});

        const claims = await Promise.all([1, 2, 3].map(() => DBInventoryUtil.claimLoginReward("rewarded", "dollar", LOGIN_REWARD_DOLLARS)));

        expect(claims.filter(claimed => claimed)).toHaveLength(1);
        expect((await EmulatorDB.readStored(COLLECTION_USERS, "rewarded"))?.inventory).toEqual({dollar: 3 + LOGIN_REWARD_DOLLARS});
    });

    it("gives a new guest their welcome once, however many claims arrive together, losing no dollar counted meanwhile", async () => {
        const {data: [{id}]} = await DBUserUtil.createUser("new", UserTypeEnumMap.Guest, "");
        await DBInventoryUtil.addItem(id!, "dollar", 3);

        const [claims] = await Promise.all([
            Promise.all([1, 2, 3].map(() => DBInventoryUtil.claimWelcomeReward(id!, "dollar", WELCOME_REWARD_DOLLARS))),
            DBInventoryUtil.addItem(id!, "dollar", 1),
        ]);

        expect(claims.filter(claimed => claimed)).toHaveLength(1);
        const stored = await EmulatorDB.readStored(COLLECTION_USERS, id!);
        expect(stored?.inventory).toEqual({dollar: 3 + 1 + WELCOME_REWARD_DOLLARS});
        expect(stored?.welcomeRewardDue).toBe(false);
        expect(await DBInventoryUtil.claimWelcomeReward(id!, "dollar", WELCOME_REWARD_DOLLARS)).toBe(false);
    });

    it("charges once, however many ask for the one item together", async () => {
        await EmulatorDB.seed(COLLECTION_USERS, {buyer: currentUser({inventory: {dollar: 100}})});

        const outcomes = await Promise.all([1, 2, 3].map(() => DBInventoryUtil.buyItem("buyer", "shape_head_3", 10)));

        expect(outcomes.filter(outcome => outcome == "bought")).toHaveLength(1);
        expect(outcomes.filter(outcome => outcome == "held")).toHaveLength(2);
        expect((await EmulatorDB.readStored(COLLECTION_USERS, "buyer"))?.inventory).toEqual({dollar: 90, shape_head_3: 1});
    });

    it("loses neither a purchase nor a bill counted while it goes through", async () => {
        await EmulatorDB.seed(COLLECTION_USERS, {spender: currentUser({inventory: {dollar: 100}})});

        await Promise.all([1, 2, 3].flatMap(index => [
            DBInventoryUtil.addItem("spender", "dollar", 1),
            DBInventoryUtil.buyItem("spender", `shape_head_${2 + index}`, 10),
        ]));

        const {inventory} = (await EmulatorDB.readStored(COLLECTION_USERS, "spender"))!;
        expect(inventory).toEqual({dollar: 100 + 3 - 30, shape_head_3: 1, shape_head_4: 1, shape_head_5: 1});
    });

    it("makes a guest a member losing no dollar or pet written meanwhile", async () => {
        await EmulatorDB.seed(COLLECTION_USERS, {upgraded: currentUser({inventory: {dollar: 10}, playerMetadata: {"2": "look"}})});

        const [outcome, ...written] = await Promise.all([
            DBUserUtil.upgradeGuestToMember("upgraded", "member", "m@x.com"),
            ...[1, 2, 3].map(() => DBInventoryUtil.addItem("upgraded", "dollar", 1)),
            DBPetUtil.savePets("upgraded", "a pet's record", -4),
        ]);

        expect([outcome.success, ...written]).toEqual([true, true, true, true, true]);
        const stored = (await EmulatorDB.readStored(COLLECTION_USERS, "upgraded"))!;
        expect(stored.userType).toBe(UserTypeEnumMap.Member);
        expect(stored.inventory).toEqual({dollar: 10 + 3 - 4});
        expect(stored.playerMetadata).toEqual({"2": "look", [ObjectMetadataKeyEnumMap.Pets]: "a pet's record"});
    });

    it("makes an outdated guest a member, which no write-back of an earlier read then undoes", async () => {
        await EmulatorDB.seed(COLLECTION_USERS, {outdated: userFromBeforeInventories({playerMetadata: PLAYER_METADATA})});
        // Reads it migrated, starting a write-back of the guest's row as that read had it.
        const {id, ...migrated} = (await selectUsers().where("id", "==", "outdated").run()).data[0];

        expect((await DBUserUtil.upgradeGuestToMember("outdated", "member", "m@x.com")).success).toBe(true);
        await new Promise(resolve => setTimeout(resolve, 300));

        const {funnel, ...stored} = (await EmulatorDB.readStored(COLLECTION_USERS, "outdated"))!;
        expect(stored).toEqual({...migrated, userName: "member", userType: UserTypeEnumMap.Member, email: "m@x.com"});
        expect([stored.version, stored.playerMetadata]).toEqual([USER_VERSION, PLAYER_METADATA]);
    });
});
