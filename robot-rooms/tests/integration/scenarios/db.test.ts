/**
 * Integration tests: the DB query layer against the Firestore emulator, since mocks can't reproduce the
 * target defects (transaction rules, writes per commit, malformed writes), and the counters written beside it
 * with atomic increments. Skips without an emulator; see `test:integration:db`.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from "vitest";
import fc from "fast-check";
import { FieldValue } from "firebase-admin/firestore";
import EmulatorDB, { EMULATOR_HOST } from "../helpers/emulatorDB";
import DBQuery from "../../../src/server/db/types/dbQuery";
import DBQueryResponse from "../../../src/server/db/types/dbQueryResponse";
import { DBRow } from "../../../src/server/db/types/row/dbRow";
import DBRoom from "../../../src/server/db/types/row/dbRoom";
import DBRoomUtil from "../../../src/server/db/util/dbRoomUtil";
import DBUser from "../../../src/server/db/types/row/dbUser";
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import LogUtil from "../../../src/shared/system/util/logUtil";
import DBCacheUtil from "../../../src/server/db/util/dbCacheUtil";
import DBQueryRateMonitorUtil from "../../../src/server/db/util/dbQueryRateMonitorUtil";
import DBMigrationWriteBackUtil from "../../../src/server/db/util/dbMigrationWriteBackUtil";
import DBUserVersionMigration from "../../../src/server/db/types/versionMigration/dbUserVersionMigration";
import DBRoomVersionMigration, { LEGACY_MAIN_HUB_ROOM_ID } from "../../../src/server/db/types/versionMigration/dbRoomVersionMigration";
import Room from "../../../src/shared/room/types/room";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import RoomDescUtil from "../../../src/shared/room/util/roomDescUtil";
import RoomPrefsUtil from "../../../src/shared/room/util/roomPrefsUtil";
import { CLOUD_COLOR_CHAR_INDEX, FOG_COLOR_CHAR_INDEX, GROUND_COLOR_CHAR_INDEX, GROUND_PEAK_COLOR_CHAR_INDEX,
    SKY_COLOR_CHAR_INDEX } from "../../../src/shared/room/versionMigration/roomPrefsVersionMigration";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import { ColorPaletteMap } from "../../../src/shared/math/maps/colorPaletteMap";
import StringUtil from "../../../src/shared/math/util/stringUtil";
import { ATMOSPHERE_COLOR_PALETTE_NAME, HOUR_IN_MS, LIGHT_COLOR_PALETTE_NAME, LOGIN_REWARD_DOLLARS,
    MINUTE_IN_MS, TUTORIAL_SINGLE_PLAYER_MODE, WELCOME_REWARD_DOLLARS } from "../../../src/shared/system/sharedConstants";
import { COLLECTION_HELPER_SPENDING, COLLECTION_ROOMS, COLLECTION_SERVER_STATE, COLLECTION_USERS, DB_MAX_WRITES_PER_COMMIT,
    GUEST_MAX_AGE_BY_TIER_PHASE, LOGIN_COUNT_MIN_GAP_MS, LOGIN_REWARD_INTERVAL_MS } from "../../../src/server/system/serverConstants";
import DBChatMemoryUtil from "../../../src/server/db/util/dbChatMemoryUtil";
import DBHelperSpendingUtil from "../../../src/server/db/util/dbHelperSpendingUtil";
import DBHomeRentUtil from "../../../src/server/db/util/dbHomeRentUtil";
import DBInventoryUtil from "../../../src/server/db/util/dbInventoryUtil";
import DBPetUtil from "../../../src/server/db/util/dbPetUtil";
import DBServerStateUtil from "../../../src/server/db/util/dbServerStateUtil";
import DBUserWriteQueueUtil from "../../../src/server/db/util/dbUserWriteQueueUtil";
import FirebaseUtil from "../../../src/server/networking/util/firebaseUtil";
import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import { NUM_FREE_PLAYER_PART_TYPES } from "../../../src/shared/graphics/mesh/composition/types/compositionConstants/playerCompositionConstants";

const USER_VERSION = DBUserVersionMigration.length;
const ROOM_VERSION = DBRoomVersionMigration.length;

// The prefs string generation wrote while a room's air was painted from the "Fog" and "Scenery" palettes.
const LEGACY_DEFAULT_PREFS = "!!_!~~@+XC!X\"$KBY;-[_Z_!&";

const emulatorAvailable = await EmulatorDB.isAvailable();
if (!emulatorAvailable)
{
    console.warn(
        `\n[db.test.ts] SKIPPED — no Firestore emulator at ${EMULATOR_HOST}.` +
        `\n              Run "npm run test:integration:db" to run this suite with one.\n`);
}

// ─── Fixtures ────────────────────────────────────────────────────────────────

// What the row of a user who has never rented a home says of it.
const NO_RENT = {roomID: "", zoneName: "", rentEndTime: 0};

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
        createdAt: 1_000,
        loginCount: 1,
        ownedRoomID: "",
        ftue: "",
        playerMetadata: {},
        inventory: {},
        lastLoginRewardAt: 1_000,
        welcomeRewardDue: false,
        chatMemory: {},
        homeRent: NO_RENT,
        ...overrides,
    } as DBRow;
}

// As stored before users had an inventory, which a value of undefined can't say to Firestore.
function userFromBeforeInventories(overrides: Partial<DBUser> = {}): DBRow
{
    const {inventory, lastLoginRewardAt, welcomeRewardDue, chatMemory, homeRent, ...row} =
        currentUser({version: 6, ...overrides});
    return row;
}

// As stored before a new guest's welcome reward.
function userFromBeforeWelcomes(overrides: Partial<DBUser> = {}): DBRow
{
    const {welcomeRewardDue, chatMemory, homeRent, ...row} = currentUser({version: 7, ...overrides});
    return row;
}

// As stored before helpers and pets remembered whom they talked with.
function userFromBeforeChatMemories(overrides: Partial<DBUser> = {}): DBRow
{
    const {chatMemory, homeRent, ...row} = currentUser({version: 8, ...overrides});
    return row;
}

// As stored before homes were for rent.
function userFromBeforeHomes(overrides: Partial<DBUser> = {}): DBRow
{
    const {homeRent, ...row} = currentUser({version: 10, ...overrides});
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

// As stored before rooms were described.
function roomFromBeforeDescriptions(overrides: Partial<DBRoom> = {}): DBRow
{
    const {roomDesc, ...row} = currentRoom({version: 9, ...overrides});
    return row;
}

function manyRooms(count: number, overrides: Partial<DBRoom> = {}): {[docId: string]: DBRow}
{
    const docs: {[docId: string]: DBRow} = {};
    for (let i = 0; i < count; i++)
        docs[`room${String(i).padStart(4, "0")}`] = currentRoom({ roomName: `r${i}`, ...overrides });
    return docs;
}

const selectRooms = () => new DBQuery<DBRoom>().select().from(COLLECTION_ROOMS);
const selectUsers = () => new DBQuery<DBUser>().select().from(COLLECTION_USERS);

// Slows document writes so a test can tell an awaited write from a started one. Returns the undo.
async function delayDocumentWrites(delayMs: number): Promise<() => void>
{
    const db = await EmulatorDB.getDB();
    const docRefPrototype = Object.getPrototypeOf(db.collection(COLLECTION_ROOMS).doc("any"));
    const originalSet = docRefPrototype.set;
    docRefPrototype.set = function (...args: any[]) {
        return new Promise(resolve => setTimeout(resolve, delayMs)).then(() => originalSet.apply(this, args));
    };
    return () => { docRefPrototype.set = originalSet; };
}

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

describe.skipIf(!emulatorAvailable)("DB query layer (Firestore emulator)", () =>
{
    // Silences per-query logging; tests that check logs capture them directly.
    let originalLogLevel: number;

    beforeAll(() => {
        originalLogLevel = LogUtil.getThresholdLogLevel();
        LogUtil.setThresholdLogLevel("high");
    });

    afterAll(() => {
        LogUtil.setThresholdLogLevel(originalLogLevel);
    });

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

        it("stores the given values under a caller-chosen document id", async () => {
            const result = await new DBQuery<DBRow>()
                .insertIntoWithId(COLLECTION_ROOMS, "chosen-id")
                .values(currentRoom({ roomName: "chosen" }))
                .run();

            expect(result.success).toBe(true);
            expect(result.data[0].id).toBe("chosen-id");
            expect((await EmulatorDB.readStored(COLLECTION_ROOMS, "chosen-id"))?.roomName).toBe("chosen");
        });

        it("writes over a document that already occupies the chosen id", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, { dup: currentRoom({ roomName: "first", texturePackPath: "old" }) });
            await new DBQuery<DBRow>()
                .insertIntoWithId(COLLECTION_ROOMS, "dup")
                .values(currentRoom({ roomName: "second" }))
                .run();

            const stored = await EmulatorDB.readStored(COLLECTION_ROOMS, "dup");
            expect(stored?.roomName).toBe("second");
            expect(stored?.texturePackPath).toBe("pack"); // Replaced wholesale, not merged
        });

        it("stamps rows written through the DB utils with the current schema version", async () => {
            const result = await DBUserUtil.createUser("newcomer", UserTypeEnumMap.Guest, "");
            const stored = await EmulatorDB.readStored(COLLECTION_USERS, result.data[0].id);
            expect(stored?.version).toBe(USER_VERSION);
        });

        it("does not store an id field, even when the caller supplies one", async () => {
            // An inserted row often still carries a (necessarily wrong) "id".
            const result = await new DBQuery<DBRow>()
                .insertInto(COLLECTION_ROOMS)
                .values(currentRoom({ id: "stale-id" } as Partial<DBRoom>))
                .run();

            const docId = result.data[0].id as string;
            expect(docId).not.toBe("stale-id");
            expect((await EmulatorDB.readStored(COLLECTION_ROOMS, docId))?.id).toBeUndefined();
        });

        it("does not store an id field under a caller-chosen document id either", async () => {
            await new DBQuery<DBRow>()
                .insertIntoWithId(COLLECTION_ROOMS, "chosen")
                .values(currentRoom({ id: "chosen" } as Partial<DBRoom>))
                .run();

            // Even an id that agrees with the key is a second copy of it, free to drift later.
            expect((await EmulatorDB.readStored(COLLECTION_ROOMS, "chosen"))?.id).toBeUndefined();
        });
    });

    // ─── Select ──────────────────────────────────────────────────────────────

    describe("select", () =>
    {
        it("reads a document by id and attaches the document's own id to the row", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, { alpha: currentRoom({ roomName: "alpha" }) });

            const result = await selectRooms().where("id", "==", "alpha").run();
            expect(result.success).toBe(true);
            expect(result.data).toHaveLength(1);
            expect(result.data[0].id).toBe("alpha");
            expect(result.data[0].roomName).toBe("alpha");
        });

        it("takes the row's id from the document, never from a stored 'id' field", async () => {
            // Rooms written before the write-back stopped storing it carry a stale "id" field.
            await EmulatorDB.seed(COLLECTION_ROOMS, { real: currentRoom({ id: "stale-id" } as Partial<DBRoom>) });

            const result = await selectRooms().where("id", "==", "real").run();
            expect(result.data[0].id).toBe("real");
        });

        it("succeeds with no rows when the document does not exist", async () => {
            const result = await selectRooms().where("id", "==", "nope").run();
            expect(result.success).toBe(true);
            expect(result.data).toHaveLength(0);
        });

        it("succeeds with no rows when the collection is empty", async () => {
            const result = await selectRooms().where("roomType", "==", RoomTypeEnumMap.Hub).run();
            expect(result.success).toBe(true);
            expect(result.data).toHaveLength(0);
        });

        it("filters on a single equality condition", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, {
                hub: currentRoom({ roomType: RoomTypeEnumMap.Hub }),
                regular: currentRoom({ roomType: RoomTypeEnumMap.Regular }),
            });

            const result = await selectRooms().where("roomType", "==", RoomTypeEnumMap.Hub).run();
            expect(result.data.map(row => row.id)).toEqual(["hub"]);
        });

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

        it("does not match documents that lack the field being filtered on", async () => {
            // Firestore can't match a field that isn't stored, whatever in-memory migration would fill in.
            const { roomName, ...roomWithoutName } = currentRoom({ roomName: "x" }) as any;
            await EmulatorDB.seed(COLLECTION_ROOMS, { legacy: roomWithoutName });

            const equals = await selectRooms().where("roomName", "==", "x").run();
            expect(equals.data).toHaveLength(0);

            const notEquals = await selectRooms().where("roomName", "!=", "y").run();
            expect(notEquals.data).toHaveLength(0);
        });

        it("orders rows ascending and descending", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, {
                b: currentRoom({ roomName: "b" }),
                a: currentRoom({ roomName: "a" }),
                c: currentRoom({ roomName: "c" }),
            });

            const asc = await selectRooms().orderBy("roomName", "asc").run();
            expect(asc.data.map(row => row.roomName)).toEqual(["a", "b", "c"]);

            const desc = await selectRooms().orderBy("roomName", "desc").run();
            expect(desc.data.map(row => row.roomName)).toEqual(["c", "b", "a"]);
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

        it("reports failure instead of throwing when the collection has no migration defined", async () => {
            const unknownCollection = `${COLLECTION_ROOMS}_unknown`;
            await EmulatorDB.seed(unknownCollection, { doc: { version: 0 } });
            const logs = EmulatorDB.captureLogs();
            try {
                const result = await new DBQuery<DBRow>().select().from(unknownCollection).where("id", "==", "doc").run();
                expect(result.success).toBe(false);
                expect(logs.withTitle("DB Query Error")).toHaveLength(1);
            }
            finally {
                logs.restore();
                const db = await EmulatorDB.getDB();
                await db.collection(unknownCollection).doc("doc").delete();
            }
        });

        it("reports failure instead of throwing when a row's version is not a number", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, { broken: currentRoom({ version: "one" } as any) });
            const logs = EmulatorDB.captureLogs();
            try {
                const result = await selectRooms().where("id", "==", "broken").run();
                expect(result.success).toBe(false);
                expect(logs.withTitle("DB Query Error")).toHaveLength(1);
            }
            finally { logs.restore(); }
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

        it("stores what a room is described as, alone or with the rest of its settings, where its next read finds it", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, {
                r1: currentRoom({ texturePackPath: "pack", prefs: "before" }),
                r2: currentRoom({ roomDesc: "Somebody else's." }),
            });
            const room = { id: "r1" } as Room;
            const read = async (roomID: string) => {
                const dbRoom = (await DBRoomUtil.getDBRoom(roomID))!;
                return [dbRoom.texturePackPath, dbRoom.prefs, dbRoom.roomDesc];
            };
            expect(await read("r1")).toEqual(["pack", "before", ""]);

            expect(await DBRoomUtil.changeRoomDesc(room, "A guest room.")).toBe(true);
            expect(await read("r1")).toEqual(["pack", "before", "A guest room."]);

            expect(await DBRoomUtil.changeRoomSettings(room, "garden", "after", "A garden.")).toBe(true);
            expect(await read("r1")).toEqual(["garden", "after", "A garden."]);
            expect(await read("r2")).toEqual(["pack", "", "Somebody else's."]);
        });

        it("reports failure when the document does not exist", async () => {
            const logs = EmulatorDB.captureLogs();
            try {
                const result = await new DBQuery<DBRow>()
                    .update(COLLECTION_USERS)
                    .set({ userName: "x" })
                    .where("id", "==", "ghost")
                    .run();
                expect(result.success).toBe(false);
            }
            finally { logs.restore(); }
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

        it("has already written a single-match query update by the time it reports success", async () => {
            // A single outdated match rewrites the whole row; slowed writes show whether the query awaits it.
            await EmulatorDB.seed(COLLECTION_ROOMS, {
                only: { version: 1, roomType: RoomTypeEnumMap.Hub, ownerUserID: "", ownerUserName: "",
                        texturePackPath: "pack" } as DBRow,
            });
            const restoreDelay = await delayDocumentWrites(300);
            try {
                await new DBQuery<DBRow>()
                    .update(COLLECTION_ROOMS)
                    .set({ texturePackPath: "applied" })
                    .where("roomType", "==", RoomTypeEnumMap.Hub)
                    .run();

                const stored = await EmulatorDB.readStored(COLLECTION_ROOMS, "only");
                expect(stored?.texturePackPath).toBe("applied");
                expect(stored?.version).toBe(ROOM_VERSION);
            }
            finally { restoreDelay(); }
        });

        it("applies a multi-match query update to every matching document", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, {
                a: currentRoom({ roomType: RoomTypeEnumMap.Hub }),
                b: currentRoom({ roomType: RoomTypeEnumMap.Hub }),
                other: currentRoom({ roomType: RoomTypeEnumMap.Regular }),
            });

            await new DBQuery<DBRow>()
                .update(COLLECTION_ROOMS)
                .set({ texturePackPath: "hubs" })
                .where("roomType", "==", RoomTypeEnumMap.Hub)
                .run();

            const stored = await EmulatorDB.readStoredAll(COLLECTION_ROOMS);
            expect(stored.a.texturePackPath).toBe("hubs");
            expect(stored.b.texturePackPath).toBe("hubs");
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

        it("applies field transforms such as increment", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, { u1: currentUser({ loginCount: 4 }) });

            await new DBQuery<DBRow>()
                .update(COLLECTION_USERS)
                .set({ loginCount: FieldValue.increment(1) as any })
                .where("id", "==", "u1")
                .run();

            expect((await EmulatorDB.readStored(COLLECTION_USERS, "u1"))?.loginCount).toBe(5);
        });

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

        it("counts on from what a row holds when a login lands on it as it is being migrated", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, { u1: currentUser({ version: USER_VERSION - 1, loginCount: 7,
                lastLoginAt: Date.now() - 2 * LOGIN_COUNT_MIN_GAP_MS }) });

            await DBUserUtil.updateLastLogin("u1", Date.now() - 2 * LOGIN_COUNT_MIN_GAP_MS);

            const stored = await EmulatorDB.readStored(COLLECTION_USERS, "u1");
            expect(stored?.version).toBe(USER_VERSION);
            expect(stored?.loginCount).toBe(8);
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

        it("gives a migrated user an empty inventory", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: userFromBeforeInventories()});
            await new DBQuery<DBRow>().update(COLLECTION_USERS).set({userName: "renamed"}).where("id", "==", "u1").run();
            const stored = await EmulatorDB.readStored(COLLECTION_USERS, "u1");
            expect(stored?.version).toBe(USER_VERSION);
            expect(stored?.inventory).toEqual({});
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

        it("isn't put off by visits in between, as a count of logins is", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser({lastLoginRewardAt: Date.now() - 2 * LOGIN_REWARD_INTERVAL_MS})});

            await DBUserUtil.updateLastLogin("u1", Date.now());

            expect(await DBInventoryUtil.claimLoginReward("u1", "dollar", LOGIN_REWARD_DOLLARS)).toBe(true);
        });

        it("gives the reward once, however many claims arrive together", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser({lastLoginRewardAt: 1, inventory: {dollar: 3}})});

            const claims = await Promise.all([1, 2, 3, 4, 5].map(() => DBInventoryUtil.claimLoginReward("u1", "dollar", LOGIN_REWARD_DOLLARS)));

            expect(claims.filter(claimed => claimed)).toHaveLength(1);
            expect((await EmulatorDB.readStored(COLLECTION_USERS, "u1"))?.inventory).toEqual({dollar: 3 + LOGIN_REWARD_DOLLARS});
        });

        it("runs a migrated user's day from their last visit, a login landing as they migrate included", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {
                recent: userFromBeforeInventories({lastLoginAt: Date.now() - 1000}),
                longAgo: userFromBeforeInventories({lastLoginAt: Date.now() - 2 * LOGIN_REWARD_INTERVAL_MS}),
                longAgoUnread: userFromBeforeInventories({lastLoginAt: Date.now() - 2 * LOGIN_REWARD_INTERVAL_MS}),
                recentUnread: userFromBeforeInventories({lastLoginAt: Date.now() - 1000}),
            });

            await new DBQuery<DBRow>().update(COLLECTION_USERS).set({userName: "renamed"}).where("id", "==", "recent").run();
            await DBUserUtil.updateLastLogin("longAgo", Date.now() - 2 * LOGIN_REWARD_INTERVAL_MS);

            expect((await EmulatorDB.readStored(COLLECTION_USERS, "recent"))?.lastLoginRewardAt)
                .toBeGreaterThan(Date.now() - LOGIN_REWARD_INTERVAL_MS);
            expect(await DBInventoryUtil.claimLoginReward("recent", "dollar", LOGIN_REWARD_DOLLARS)).toBe(false);
            expect(await DBInventoryUtil.claimLoginReward("longAgo", "dollar", LOGIN_REWARD_DOLLARS)).toBe(true);
            // Not migrated at all yet, as an agent's row can be as it arrives.
            expect(await DBInventoryUtil.claimLoginReward("recentUnread", "dollar", LOGIN_REWARD_DOLLARS)).toBe(false);
            expect(await DBInventoryUtil.claimLoginReward("longAgoUnread", "dollar", LOGIN_REWARD_DOLLARS)).toBe(true);
        });

        it("reads what a claim gave, not the copy of the row kept from before it", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser({lastLoginRewardAt: 1, inventory: {dollar: 3}})});
            await DBUserUtil.lookUpUserById("u1");

            await DBInventoryUtil.claimLoginReward("u1", "dollar", LOGIN_REWARD_DOLLARS);

            expect((await DBUserUtil.lookUpUserById("u1")).data[0].inventory).toEqual({dollar: 3 + LOGIN_REWARD_DOLLARS});
        });

        it("makes the reward due at once when fast-forwarded, once, whatever copy of the row is kept", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser({lastLoginRewardAt: Date.now(), inventory: {dollar: 3}})});
            await DBUserUtil.lookUpUserById("u1");
            expect(await DBInventoryUtil.claimLoginReward("u1", "dollar", LOGIN_REWARD_DOLLARS)).toBe(false);

            await DBInventoryUtil.fastForwardLoginRewardClock("u1");

            expect((await DBUserUtil.lookUpUserById("u1")).data[0].lastLoginRewardAt)
                .toBeLessThanOrEqual(Date.now() - LOGIN_REWARD_INTERVAL_MS);
            expect(await DBInventoryUtil.claimLoginReward("u1", "dollar", LOGIN_REWARD_DOLLARS)).toBe(true);
            expect(await DBInventoryUtil.claimLoginReward("u1", "dollar", LOGIN_REWARD_DOLLARS)).toBe(false);
            expect((await EmulatorDB.readStored(COLLECTION_USERS, "u1"))?.inventory).toEqual({dollar: 3 + LOGIN_REWARD_DOLLARS});
        });

        it("fast-forwards nobody's clock without a fuss", async () => {
            await expect(DBInventoryUtil.fastForwardLoginRewardClock("nobody")).resolves.toBeUndefined();
        });

        it("claims nothing for nobody, and says so", async () => {
            expect(await DBInventoryUtil.claimLoginReward("nobody", "dollar", LOGIN_REWARD_DOLLARS)).toBe(false);
            expect(await DBInventoryUtil.claimWelcomeReward("nobody", "dollar", WELCOME_REWARD_DOLLARS)).toBe(false);
            expect(await EmulatorDB.readStored(COLLECTION_USERS, "nobody")).toBeFalsy();
        });

        it("starts a new guest's row alone with their welcome to come", async () => {
            for (const userType of [UserTypeEnumMap.Guest, UserTypeEnumMap.Member, UserTypeEnumMap.Agent])
            {
                const {data: [{id}]} = await DBUserUtil.createUser(`new${userType}`, userType, "");
                expect((await EmulatorDB.readStored(COLLECTION_USERS, id!))?.welcomeRewardDue)
                    .toBe(userType == UserTypeEnumMap.Guest);
            }
        });

        it("gives a new guest their welcome once, however many claims arrive together, losing no dollar counted meanwhile", async () => {
            const {data: [{id}]} = await DBUserUtil.createUser("new", UserTypeEnumMap.Guest, "");
            await DBInventoryUtil.addItem(id!, "dollar", 3);

            const [claims] = await Promise.all([
                Promise.all([1, 2, 3, 4, 5].map(() => DBInventoryUtil.claimWelcomeReward(id!, "dollar", WELCOME_REWARD_DOLLARS))),
                Promise.all([1, 2].map(() => DBInventoryUtil.addItem(id!, "dollar", 1))),
            ]);

            expect(claims.filter(claimed => claimed)).toHaveLength(1);
            const stored = await EmulatorDB.readStored(COLLECTION_USERS, id!);
            expect(stored?.inventory).toEqual({dollar: 3 + 2 + WELCOME_REWARD_DOLLARS});
            expect(stored?.welcomeRewardDue).toBe(false);
            expect(await DBInventoryUtil.claimWelcomeReward(id!, "dollar", WELCOME_REWARD_DOLLARS)).toBe(false);
        });

        it("gives no welcome to one who signed in before it came, nor to anyone whose row says it has come", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {
                signedIn: currentUser({userType: UserTypeEnumMap.Member, welcomeRewardDue: true}),
                agent: currentUser({userType: UserTypeEnumMap.Agent, welcomeRewardDue: true}),
                welcomed: currentUser({welcomeRewardDue: false}),
            });
            for (const id of ["signedIn", "agent", "welcomed"])
            {
                expect(await DBInventoryUtil.claimWelcomeReward(id, "dollar", WELCOME_REWARD_DOLLARS)).toBe(false);
                expect((await EmulatorDB.readStored(COLLECTION_USERS, id))?.inventory).toEqual({});
            }
        });

        it("reads a row from before welcomes as its migration will: due to a guest never yet in a multiplayer room", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {
                inTutorial: userFromBeforeWelcomes({singlePlayerMode: TUTORIAL_SINGLE_PLAYER_MODE}),
                inHub: userFromBeforeWelcomes({lastRoomID: "hubAAAAAAAAAAAAAAAAA"}),
                member: userFromBeforeWelcomes({userType: UserTypeEnumMap.Member}),
            });

            expect(await DBInventoryUtil.claimWelcomeReward("inTutorial", "dollar", WELCOME_REWARD_DOLLARS)).toBe(true);
            expect(await DBInventoryUtil.claimWelcomeReward("inTutorial", "dollar", WELCOME_REWARD_DOLLARS)).toBe(false);
            expect(await DBInventoryUtil.claimWelcomeReward("inHub", "dollar", WELCOME_REWARD_DOLLARS)).toBe(false);
            expect(await DBInventoryUtil.claimWelcomeReward("member", "dollar", WELCOME_REWARD_DOLLARS)).toBe(false);

            // Migrated after its claim, the row keeps it given.
            const [row] = (await selectUsers().where("id", "==", "inTutorial").run()).data;
            expect([row.version, row.welcomeRewardDue, row.inventory]).toEqual([USER_VERSION, false, {dollar: WELCOME_REWARD_DOLLARS}]);
        });

        it("reads what a welcome gave, not the copy of the row kept from before it", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser({welcomeRewardDue: true, inventory: {dollar: 1}})});
            await DBUserUtil.lookUpUserById("u1");

            await DBInventoryUtil.claimWelcomeReward("u1", "dollar", WELCOME_REWARD_DOLLARS);

            const [row] = (await DBUserUtil.lookUpUserById("u1")).data;
            expect([row.inventory, row.welcomeRewardDue]).toEqual([{dollar: 1 + WELCOME_REWARD_DOLLARS}, false]);
        });

        it("spends dollars on an item and gives it in one write, leaving everything else as it was", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser({inventory: {dollar: 12, shape_ear_4: 1}})});

            expect(await DBInventoryUtil.buyItem("u1", "shape_head_3", 10)).toBe("bought");

            const stored = await EmulatorDB.readStored(COLLECTION_USERS, "u1");
            expect(stored?.inventory).toEqual({dollar: 2, shape_ear_4: 1, shape_head_3: 1});
            expect(stored?.userName).toBe(currentUser().userName);
        });

        it("can spend the very last dollar", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser({inventory: {dollar: 10}})});
            expect(await DBInventoryUtil.buyItem("u1", "shape_head_3", 10)).toBe("bought");
            expect((await EmulatorDB.readStored(COLLECTION_USERS, "u1"))?.inventory).toEqual({dollar: 0, shape_head_3: 1});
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

        it("charges once, however many ask for the one item together", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser({inventory: {dollar: 100}})});

            const outcomes = await Promise.all([1, 2, 3, 4, 5, 6].map(() => DBInventoryUtil.buyItem("u1", "shape_head_3", 10)));

            expect(outcomes.filter(outcome => outcome == "bought")).toHaveLength(1);
            expect(outcomes.filter(outcome => outcome == "held")).toHaveLength(5);
            expect((await EmulatorDB.readStored(COLLECTION_USERS, "u1"))?.inventory).toEqual({dollar: 90, shape_head_3: 1});
        });

        it("never spends what isn't there, however many different items are asked for together", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser({inventory: {dollar: 25}})});
            const items = [3, 4, 5].flatMap(shape => [`shape_head_${shape}`, `shape_ear_${shape}`]);

            const outcomes = await Promise.all(items.map(item => DBInventoryUtil.buyItem("u1", item, 10)));

            expect(outcomes.filter(outcome => outcome == "bought")).toHaveLength(2);
            expect(outcomes.filter(outcome => outcome == "refused")).toHaveLength(4);
            const {inventory} = (await EmulatorDB.readStored(COLLECTION_USERS, "u1"))!;
            expect(inventory.dollar).toBe(5);
            expect(Object.keys(inventory)).toHaveLength(3);
        });

        it("loses neither a purchase nor a bill counted while it goes through", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser({inventory: {dollar: 100}})});

            await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].flatMap(index => [
                DBInventoryUtil.addItem("u1", "dollar", 1),
                DBInventoryUtil.buyItem("u1", `shape_${index % 2 == 0 ? "hat" : "arm"}_${3 + index % 3}`, 10),
            ]));

            const {inventory} = (await EmulatorDB.readStored(COLLECTION_USERS, "u1"))!;
            const numBought = Object.keys(inventory).length - 1;
            expect(numBought).toBe(6);
            expect(inventory.dollar).toBe(100 + 8 - 10 * numBought);
        });

        it("reads a user's purchase back at once, past the cached row", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser({inventory: {dollar: 10}})});
            await selectUsers().where("id", "==", "u1").run();
            await DBInventoryUtil.buyItem("u1", "shape_head_3", 10);
            expect((await selectUsers().where("id", "==", "u1").run()).data[0].inventory).toEqual({dollar: 0, shape_head_3: 1});
        });

        it("buys for a row still waiting to be migrated, and its migration keeps the purchase", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: userFromBeforeInventories({inventory: undefined})});
            await DBInventoryUtil.addItem("u1", "dollar", 10);
            expect(await DBInventoryUtil.buyItem("u1", "shape_head_3", 10)).toBe("bought");

            await new DBQuery<DBRow>().update(COLLECTION_USERS).set({userName: "renamed"}).where("id", "==", "u1").run();

            const stored = await EmulatorDB.readStored(COLLECTION_USERS, "u1");
            expect(stored?.version).toBe(USER_VERSION);
            expect(stored?.inventory).toEqual({dollar: 0, shape_head_3: 1});
        });

        it("keeps a look's locked shapes for whoever wore them as shapes came to be bought", async () => {
            // The first shape for sale on the head, and a free one on every other part.
            const headShape = NUM_FREE_PLAYER_PART_TYPES;
            const look = "!!" + String.fromCharCode(33 + headShape) + String.fromCharCode(33 + 1).repeat(5);
            await EmulatorDB.seed(COLLECTION_USERS, {u1: userFromBeforeInventories({playerMetadata: {"2": look}})});

            await new DBQuery<DBRow>().update(COLLECTION_USERS).set({userName: "renamed"}).where("id", "==", "u1").run();

            const stored = await EmulatorDB.readStored(COLLECTION_USERS, "u1");
            expect(stored?.inventory).toEqual({[`shape_head_${headShape}`]: 1});
            expect(stored?.playerMetadata).toEqual({"2": look});
        });

        it("adds to what a user holds, losing nothing to writes made together", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser()});
            expect(await Promise.all([1, 2, 3, 4, 5].map(() => DBInventoryUtil.addItem("u1", "dollar", 1))))
                .toEqual([true, true, true, true, true]);
            await DBInventoryUtil.addItem("u1", "somethingElse", 2);
            expect((await EmulatorDB.readStored(COLLECTION_USERS, "u1"))?.inventory)
                .toEqual({dollar: 5, somethingElse: 2});
        });

        it("adds to what a row not yet migrated holds, which its migration then keeps", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: userFromBeforeInventories()});
            expect(await DBInventoryUtil.addItem("u1", "dollar", 3)).toBe(true);
            const [row] = (await selectUsers().where("id", "==", "u1").run()).data;
            expect(row.inventory).toEqual({dollar: 3});
        });

        it("reads what a user holds afresh once it changes, whatever was cached", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser({inventory: {dollar: 1}})});
            await selectUsers().where("id", "==", "u1").run();
            await DBInventoryUtil.addItem("u1", "dollar", 1);
            const [row] = (await selectUsers().where("id", "==", "u1").run()).data;
            expect(row.inventory).toEqual({dollar: 2});
        });

        it("says so, and makes no row, for a user who is gone", async () => {
            expect(await DBInventoryUtil.addItem("nobody", "dollar", 1)).toBe(false);
            expect(await EmulatorDB.readStored(COLLECTION_USERS, "nobody")).toBeFalsy();
        });

        it("does not store the row's id when a migration rewrites the document", async () => {
            // This rewrite also replaces the whole document, so it's another place a stored "id" could appear.
            await EmulatorDB.seed(COLLECTION_ROOMS, {
                r1: { version: 1, roomType: RoomTypeEnumMap.Hub, ownerUserID: "", ownerUserName: "",
                      texturePackPath: "pack" } as DBRow,
                r2: { version: 1, roomType: RoomTypeEnumMap.Hub, ownerUserID: "", ownerUserName: "",
                      texturePackPath: "pack" } as DBRow,
            });

            await new DBQuery<DBRow>()
                .update(COLLECTION_ROOMS)
                .set({ texturePackPath: "repainted" })
                .where("roomType", "==", RoomTypeEnumMap.Hub)
                .run();

            const stored = await EmulatorDB.readStoredAll(COLLECTION_ROOMS);
            expect(Object.values(stored).every(row => row.version === ROOM_VERSION)).toBe(true);
            expect(Object.values(stored).every(row => row.id === undefined)).toBe(true);
        });
    });

    // ─── Delete ──────────────────────────────────────────────────────────────

    describe("delete", () =>
    {
        it("deletes a document by id", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, { gone: currentRoom(), kept: currentRoom() });

            const result = await new DBQuery<DBRow>().delete().from(COLLECTION_ROOMS).where("id", "==", "gone").run();

            expect(result.success).toBe(true);
            expect(Object.keys(await EmulatorDB.readStoredAll(COLLECTION_ROOMS))).toEqual(["kept"]);
        });

        it("succeeds when the document does not exist", async () => {
            const result = await new DBQuery<DBRow>().delete().from(COLLECTION_ROOMS).where("id", "==", "ghost").run();
            expect(result.success).toBe(true);
        });

        it("deletes the single document a query matches", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, {
                hub: currentRoom({ roomType: RoomTypeEnumMap.Hub }),
                regular: currentRoom({ roomType: RoomTypeEnumMap.Regular }),
            });

            await new DBQuery<DBRow>().delete().from(COLLECTION_ROOMS)
                .where("roomType", "==", RoomTypeEnumMap.Hub).run();

            expect(Object.keys(await EmulatorDB.readStoredAll(COLLECTION_ROOMS))).toEqual(["regular"]);
        });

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

        it("splits a query deletion spanning more documents than one commit allows", async () => {
            const count = DB_MAX_WRITES_PER_COMMIT + 5;
            await EmulatorDB.seed(COLLECTION_ROOMS, manyRooms(count, { roomType: RoomTypeEnumMap.Hub }));

            let result: DBQueryResponse<DBRow> | undefined;
            const commits = await countCommits(async () => {
                result = await new DBQuery<DBRow>().delete().from(COLLECTION_ROOMS)
                    .where("roomType", "==", RoomTypeEnumMap.Hub).run();
            });

            expect(commits.batches).toBe(2);
            expect(result?.success).toBe(true);
            expect(Object.keys(await EmulatorDB.readStoredAll(COLLECTION_ROOMS))).toHaveLength(0);
        }, 60_000);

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

        it("succeeds without touching the DB when given no queries", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, { u1: currentUser() });

            const result = await DBQuery.runAll([]);

            expect(result.success).toBe(true);
            expect(Object.keys(await EmulatorDB.readStoredAll(COLLECTION_USERS))).toEqual(["u1"]);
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

        it("rejects query types it cannot batch", async () => {
            const logs = EmulatorDB.captureLogs();
            try {
                const result = await DBQuery.runAll([
                    new DBQuery<DBRow>().select().from(COLLECTION_USERS).where("id", "==", "u1"),
                ]);
                expect(result.success).toBe(false);
            }
            finally { logs.restore(); }
        });

        it("splits a batch spanning more queries than one commit allows", async () => {
            const count = DB_MAX_WRITES_PER_COMMIT + 5;
            await EmulatorDB.seed(COLLECTION_ROOMS, manyRooms(count));

            let result: DBQueryResponse<DBRow> | undefined;
            const commits = await countCommits(async () => {
                result = await DBQuery.runAll(
                    Object.keys(manyRooms(count)).map(docId =>
                        new DBQuery<DBRow>().delete().from(COLLECTION_ROOMS).where("id", "==", docId)));
            });

            expect(commits.batches).toBe(2);
            expect(result?.success).toBe(true);
            expect(Object.keys(await EmulatorDB.readStoredAll(COLLECTION_ROOMS))).toHaveLength(0);
        }, 60_000);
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

        it("keeps the cached row when an update opts out of invalidation", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, { r1: currentRoom({ roomName: "first" }) });
            await selectRooms().where("id", "==", "r1").run();

            await new DBQuery<DBRow>().update(COLLECTION_ROOMS).noInvalidate().set({ roomName: "updated" })
                .where("id", "==", "r1").run();

            const reread = await selectRooms().where("id", "==", "r1").run();
            expect(reread.data[0].roomName).toBe("first");
            expect((await EmulatorDB.readStored(COLLECTION_ROOMS, "r1"))?.roomName).toBe("updated");
        });

        it("does not serve a cached row once a delete has invalidated it", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, { r1: currentRoom() });
            await selectRooms().where("id", "==", "r1").run();

            await new DBQuery<DBRow>().delete().from(COLLECTION_ROOMS).where("id", "==", "r1").run();

            const reread = await selectRooms().where("id", "==", "r1").run();
            expect(reread.data).toHaveLength(0);
        });

        it("caches every row a multi-document read returns", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, { a: currentRoom({ roomName: "a" }), b: currentRoom({ roomName: "b" }) });
            await selectRooms().where("roomType", "==", RoomTypeEnumMap.Regular).run();

            expect(DBCacheUtil.get(COLLECTION_ROOMS, "a")?.roomName).toBe("a");
            expect(DBCacheUtil.get(COLLECTION_ROOMS, "b")?.roomName).toBe("b");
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

        const updateRooms = () => new DBQuery<DBRow>().update(COLLECTION_ROOMS).set({ roomName: "updated" });
        const deleteRooms = () => new DBQuery<DBRow>().delete().from(COLLECTION_ROOMS);
        const writes: [string, string | undefined, () => Promise<DBQueryResponse<DBRow>>][] = [
            ["an update by id", "updated", () => updateRooms().where("id", "==", "r1").run()],
            ["an update of the one row a query matches", "updated", () => updateRooms().where("roomName", "==", "first").run()],
            ["an update of all the rows a query matches", "updated",
                () => updateRooms().where("roomType", "==", RoomTypeEnumMap.Regular).run()],
            ["a delete by id", undefined, () => deleteRooms().where("id", "==", "r1").run()],
            ["a delete of all the rows a query matches", undefined,
                () => deleteRooms().where("roomType", "==", RoomTypeEnumMap.Regular).run()],
            ["a batch", "updated", () => DBQuery.runAll([updateRooms().where("id", "==", "r1")])],
        ];
        for (const isAnswerLost of [false, true])
        {
            it.each(writes)(`drops what a read during %s cached, once it has landed${isAnswerLost ? ", its answer lost" : ""}`,
                async (_, expected, write) => {
                await EmulatorDB.seed(COLLECTION_ROOMS, { r1: currentRoom({ roomName: "first" }),
                    r2: currentRoom({ roomName: "second" }) });
                const started = defer();
                const read = defer();
                const logs = EmulatorDB.captureLogs();
                const undo = await interceptFirestore({ onCommit: async commit => {
                    started.resolve();
                    await read.promise;
                    const result = await commit();
                    if (isAnswerLost)
                        throw new Error("The answer was lost");
                    return result;
                } });
                try {
                    const writing = write();
                    await started.promise;
                    expect((await selectRooms().where("id", "==", "r1").run()).data[0].roomName).toBe("first");
                    read.resolve();

                    expect((await writing).success).toBe(!isAnswerLost);
                    expect((await selectRooms().where("id", "==", "r1").run()).data[0]?.roomName).toBe(expected);
                }
                finally { undo(); logs.restore(); }
            });
        }

        // What an arrival does (see ServerRoomManager.readPlayerMetadata), without which a player would come back with, and
        // then be saved with, less than they left with.
        it("hands whoever comes back what they last left with, however reads and writes of their row overlapped", async () => {
            const step = fc.constantFrom("load the page", "leave", "buy a pet", "log in", "pick up a bill", "come back");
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
                const comeBack = async () => {
                    await DBUserWriteQueueUtil.settle(userID);
                    expect((await DBUserUtil.lookUpUserById(userID)).data[0].playerMetadata).toEqual(kept);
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
                        else
                            await comeBack();
                        await wait();
                    }
                    await comeBack();
                }
                finally { await Promise.all(underWay); undo(); }
            }), { numRuns: 60 });
        }, 60_000);

        it("has a new user's row from the moment it is made, just as a read gives it", async () => {
            const created = await DBUserUtil.createUser("Newcomer", UserTypeEnumMap.Guest, "");
            const userID = created.data[0].id;
            const kept = DBCacheUtil.get(COLLECTION_USERS, userID);

            DBCacheUtil.invalidate(COLLECTION_USERS, userID);
            const read = await selectUsers().where("id", "==", userID).run();
            expect(kept).toEqual(read.data[0]);
        });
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

        it("counts no read the cache answers, since it costs Firestore nothing", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, { r1: currentRoom({ roomName: "cached" }) });
            const logs = EmulatorDB.captureLogs();
            try {
                expect((await selectRooms().where("id", "==", "r1").run()).success).toBe(true);
                for (let i = 0; i < 400; ++i)
                    expect((await selectRooms().where("id", "==", "r1").run()).data[0].roomName).toBe("cached");

                const write = await new DBQuery<DBRow>().update(COLLECTION_ROOMS)
                    .set({ roomName: "changed" }).where("id", "==", "r1").run();
                expect(write.success).toBe(true);
            }
            finally { logs.restore(); }
        });

        it("accepts writes again once the window is reset", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, { r1: currentRoom() });
            const logs = EmulatorDB.captureLogs();
            try {
                while (DBQueryRateMonitorUtil.allowQuery("update")) { /* saturate */ }
                DBQueryRateMonitorUtil.resetWindow();

                const write = await new DBQuery<DBRow>().update(COLLECTION_ROOMS)
                    .set({ roomName: "changed" }).where("id", "==", "r1").run();
                expect(write.success).toBe(true);
            }
            finally { logs.restore(); }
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
        });

        it("runs migration steps that themselves read the DB", async () => {
            // The room v0 -> v1 step denormalizes the owner's name, which it has to look up.
            await EmulatorDB.seed(COLLECTION_USERS, { owner: currentUser({ userName: "landlord" }) });
            await EmulatorDB.seed(COLLECTION_ROOMS, {
                r1: { version: 0, roomType: RoomTypeEnumMap.Regular, ownerUserID: "owner", texturePackPath: "pack" },
            });

            const result = await selectRooms().where("id", "==", "r1").run();

            expect(result.data[0].version).toBe(ROOM_VERSION);
            expect(result.data[0].ownerUserName).toBe("landlord");
            expect(result.data[0].editors).toBeUndefined();
            expect(result.data[0].roomName).toBe("");
            // v5 -> v6 adds an empty atmosphere field, which decodes to the unconfigured look (see RoomPrefsUtil).
            expect(result.data[0].prefs).toBe("");
            expect(result.data[0].roomDesc).toBe("");      // v9 -> v10 added it
        });

        it("carries a room's light colors over to the nearest ones the trimmed palette still offers", async () => {
            // v6 -> v7: the first two chars are "Light" palette positions (ambient, then head light); the rest
            // is kept as it was (its fog is black, which v7 -> v8 keeps black). A soft green and a strong blue were
            // dropped; a pure blue was kept.
            const char = StringUtil.convertRawNumberToVisibleASCII;
            await EmulatorDB.seed(COLLECTION_ROOMS, {
                tinted: currentRoom({ version: 6, prefs: char(47) + char(75) + "r!st" }),
                kept: currentRoom({ version: 6, prefs: char(87) }),
                unconfigured: currentRoom({ version: 6, prefs: "" }),
            });

            const result = await selectRooms().where("roomType", "==", RoomTypeEnumMap.Regular).run();
            const prefsByID = Object.fromEntries(result.data.map(row => [row.id, row.prefs]));
            const lightColors = (prefs: string) => {
                const decoded = RoomPrefsUtil.decode(prefs);
                return [decoded.ambientColorIndex, decoded.headLightColorIndex]
                    .map(index => ColorPaletteMap[LIGHT_COLOR_PALETTE_NAME][index]);
            };

            expect(result.data.every(row => row.version === ROOM_VERSION)).toBe(true);
            expect(lightColors(prefsByID.tinted)).toEqual(["#c2ffc2", "#6b6bff"]);
            expect(prefsByID.tinted.substring(2)).toBe("r!st");
            expect(lightColors(prefsByID.kept)).toEqual(["#0000ff", "#ffffff"]);
            expect(prefsByID.kept).toHaveLength(1);
            expect(prefsByID.unconfigured).toBe("");
        });

        it("carries a room's air over to the colors that look nearest it in the palette it is painted from now", async () => {
            // v7 -> v8: the fog, sky, cloud and ground colors were positions in the "Fog" and "Scenery" palettes
            // (see room-prefs.test.ts). The air generation wrote turns black, with a white cloud and a dark grey peak,
            // and the rest of a string is kept as it was. Here a fog with a near-black red cast, and a deep red cloud.
            const char = StringUtil.convertRawNumberToVisibleASCII;
            await EmulatorDB.seed(COLLECTION_ROOMS, {
                generated: currentRoom({ version: 7, prefs: LEGACY_DEFAULT_PREFS }),
                tinted: currentRoom({ version: 7, prefs: "!!_" + char(10) + "~~@" + char(23) }),
                unconfigured: currentRoom({ version: 7, prefs: "" }),
            });

            const result = await selectRooms().where("roomType", "==", RoomTypeEnumMap.Regular).run();
            const prefsByID = Object.fromEntries(result.data.map(row => [row.id, row.prefs]));
            const tinted = RoomPrefsUtil.decode(prefsByID.tinted);

            expect(result.data.every(row => row.version === ROOM_VERSION)).toBe(true);
            const generated = RoomPrefsUtil.decode(prefsByID.generated);
            expect([generated.fogColorIndex, generated.skyColorIndex, generated.cloudColorIndex, generated.groundColorIndex,
                generated.groundPeakColorIndex].map(index => ColorPaletteMap[ATMOSPHERE_COLOR_PALETTE_NAME][index]))
                .toEqual(["#000000", "#000000", "#ffffff", "#000000", "#2a2a2a"]);
            const colorChars = [FOG_COLOR_CHAR_INDEX, SKY_COLOR_CHAR_INDEX, CLOUD_COLOR_CHAR_INDEX, GROUND_COLOR_CHAR_INDEX,
                GROUND_PEAK_COLOR_CHAR_INDEX];
            const withoutColors = (prefs: string) => [...prefs].filter((_, i) => !colorChars.includes(i)).join("");
            expect(withoutColors(prefsByID.generated)).toBe(withoutColors(LEGACY_DEFAULT_PREFS));
            expect([tinted.fogColorIndex, tinted.cloudColorIndex]
                .map(index => ColorPaletteMap[ATMOSPHERE_COLOR_PALETTE_NAME][index])).toEqual(["#000000", "#95002d"]);
            expect(prefsByID.tinted.substring(4, 7)).toBe("~~@");
            expect(prefsByID.unconfigured).toBe("");
        });

        it("drops the id field that rooms written before the rule still carry", async () => {
            // v3 -> v4 changes nothing; the version bump makes the read rewrite the row without its stored id.
            await EmulatorDB.seed(COLLECTION_ROOMS, {
                r1: { ...currentRoom(), version: 3, id: "r1" } as DBRow,
                r2: { ...currentRoom(), version: 3, id: "" } as DBRow,   // What createRoom used to store
            });

            const result = await selectRooms().where("roomType", "==", RoomTypeEnumMap.Regular).run();

            // The caller still gets the identity, taken from the document rather than the field.
            expect(result.data.map(row => row.id).sort()).toEqual(["r1", "r2"]);

            await EmulatorDB.waitFor(
                async () => Object.values(await EmulatorDB.readStoredAll(COLLECTION_ROOMS))
                    .every(row => row.version === ROOM_VERSION && row.id === undefined),
                "both rooms rewritten without a stored id");
        });

        it("drops the id field that migrated user accounts still carry", async () => {
            // Migrated users were stored with an "id"; users created since have none.
            await EmulatorDB.seed(COLLECTION_USERS, { u1: { ...currentUser(), version: 3, id: "u1" } as DBRow });

            const result = await selectUsers().where("id", "==", "u1").run();
            expect(result.data[0].id).toBe("u1");

            await EmulatorDB.waitFor(async () => {
                const stored = await EmulatorDB.readStored(COLLECTION_USERS, "u1");
                return stored?.version === USER_VERSION && stored?.id === undefined;
            }, "the account rewritten without a stored id");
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

        it("leaves the owner's name blank when the owner is gone", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, {
                r1: { version: 0, roomType: RoomTypeEnumMap.Regular, ownerUserID: "deleted-user", texturePackPath: "pack" },
            });

            const result = await selectRooms().where("id", "==", "r1").run();
            expect(result.data[0].ownerUserName).toBe("");
        });

        it("leaves a row that is already current entirely untouched", async () => {
            // A field no schema version knows about: it survives only if nothing rewrote the row.
            await EmulatorDB.seed(COLLECTION_ROOMS, { r1: { ...currentRoom(), sentinel: "intact" } as DBRow });

            await selectRooms().where("id", "==", "r1").run();
            await new Promise(resolve => setTimeout(resolve, 300));

            expect((await EmulatorDB.readStored(COLLECTION_ROOMS, "r1"))?.sentinel).toBe("intact");
        });

        it("leaves a welcome to come only to a guest from before welcomes who has never been in a multiplayer room", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {
                inTutorial: userFromBeforeWelcomes({singlePlayerMode: TUTORIAL_SINGLE_PLAYER_MODE}),
                inHub: userFromBeforeWelcomes({lastRoomID: "hubAAAAAAAAAAAAAAAAA"}),
                member: userFromBeforeWelcomes({userType: UserTypeEnumMap.Member}),
                agent: userFromBeforeWelcomes({userType: UserTypeEnumMap.Agent}),
                beforeInventories: userFromBeforeInventories(),
            });

            const rows = (await selectUsers().run()).data;

            expect(Object.fromEntries(rows.map(row => [row.id, row.welcomeRewardDue]))).toEqual(
                {inTutorial: true, inHub: false, member: false, agent: false, beforeInventories: true});
        });

        it("gives a row from before helpers and pets remembered anyone a memory with nothing in it", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {
                before: userFromBeforeChatMemories(),
                longBefore: userFromBeforeInventories(),
            });

            const rows = (await selectUsers().run()).data;

            expect(Object.fromEntries(rows.map(row => [row.id, [row.version, row.chatMemory]]))).toEqual(
                {before: [USER_VERSION, {}], longBefore: [USER_VERSION, {}]});
        });

        it("gives a row from before homes were for rent none", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {
                before: userFromBeforeHomes({inventory: {dollar: 4}}),
                longBefore: userFromBeforeInventories(),
            });

            const rows = (await selectUsers().run()).data;

            expect(Object.fromEntries(rows.map(row => [row.id, [row.version, row.homeRent, row.inventory]]))).toEqual(
                {before: [USER_VERSION, NO_RENT, {dollar: 4}], longBefore: [USER_VERSION, NO_RENT, {}]});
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

        it("marks as the Main Hub the one hub that was known for it, and leaves every other room undescribed", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, {
                [LEGACY_MAIN_HUB_ROOM_ID]: roomFromBeforeDescriptions({roomType: RoomTypeEnumMap.Hub}),
                otherHub: roomFromBeforeDescriptions({roomType: RoomTypeEnumMap.Hub}),
                theirRoom: roomFromBeforeDescriptions({ownerUserID: "deleted-user"}),
            });

            const rows = (await selectRooms().run()).data;

            expect(rows.every(row => row.version === ROOM_VERSION)).toBe(true);
            expect(Object.fromEntries(rows.map(row => [row.id, RoomDescUtil.getMark(row.roomDesc)]))).toEqual(
                {[LEGACY_MAIN_HUB_ROOM_ID]: "mainHub", otherHub: undefined, theirRoom: undefined});
            expect(rows.filter(row => row.id != LEGACY_MAIN_HUB_ROOM_ID).map(row => row.roomDesc)).toEqual(["", ""]);
        });
    });

    // ─── Making a guest a member ─────────────────────────────────────────────

    describe("making a guest a member", () =>
    {
        // A look, and a pets record (see PetRecordUtil), as a player's metadata holds them.
        const PLAYER_METADATA = {"2": "!!#$%&'(", [ObjectMetadataKeyEnumMap.Pets]: "a pet's record"};

        it("keeps all the guest's row holds: their player, pets, dollars and the rest", async () => {
            const guest = currentUser({playerMetadata: PLAYER_METADATA, inventory: {dollar: 7, shape_head_3: 1},
                ftue: "ab", lastRoomID: "hubAAAAAAAAAAAAAAAAA", loginCount: 4, lastLoginRewardAt: 5_000});
            await EmulatorDB.seed(COLLECTION_USERS, {g1: guest});

            expect((await DBUserUtil.upgradeGuestToMember("g1", "member", "m@x.com")).success).toBe(true);

            const {funnel, ...stored} = (await EmulatorDB.readStored(COLLECTION_USERS, "g1"))!;
            expect(stored).toEqual({...guest, userName: "member", userType: UserTypeEnumMap.Member, email: "m@x.com"});
        });

        it("loses no dollar or pet written while it goes through", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {g1: currentUser({inventory: {dollar: 10}, playerMetadata: {"2": "look"}})});

            const [upgraded, ...written] = await Promise.all([
                DBUserUtil.upgradeGuestToMember("g1", "member", "m@x.com"),
                ...[1, 2, 3].map(() => DBInventoryUtil.addItem("g1", "dollar", 1)),
                DBPetUtil.savePets("g1", "a pet's record", -4),
            ]);

            expect([upgraded.success, ...written]).toEqual([true, true, true, true, true]);
            const stored = (await EmulatorDB.readStored(COLLECTION_USERS, "g1"))!;
            expect(stored.userType).toBe(UserTypeEnumMap.Member);
            expect(stored.inventory).toEqual({dollar: 10 + 3 - 4});
            expect(stored.playerMetadata).toEqual({"2": "look", [ObjectMetadataKeyEnumMap.Pets]: "a pet's record"});
        });

        it("keeps the player saved as the guest leaves the game for the sign-in's trip", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {g1: currentUser({playerMetadata: {"2": "look before"}})});

            await Promise.all([DBUserUtil.upgradeGuestToMember("g1", "member", "m@x.com"),
                DBUserUtil.savePlayerMetadata("g1", PLAYER_METADATA)]);

            const stored = (await EmulatorDB.readStored(COLLECTION_USERS, "g1"))!;
            expect([stored.userType, stored.userName]).toEqual([UserTypeEnumMap.Member, "member"]);
            expect(stored.playerMetadata).toEqual(PLAYER_METADATA);
        });

        it("migrates an outdated guest's row with it, which no write-back of an earlier read then undoes", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {g1: userFromBeforeInventories({playerMetadata: PLAYER_METADATA})});
            // Reads it migrated, starting a write-back of the guest's row as that read had it.
            const {id, ...migrated} = (await selectUsers().where("id", "==", "g1").run()).data[0];

            expect((await DBUserUtil.upgradeGuestToMember("g1", "member", "m@x.com")).success).toBe(true);
            await new Promise(resolve => setTimeout(resolve, 300));

            const {funnel, ...stored} = (await EmulatorDB.readStored(COLLECTION_USERS, "g1"))!;
            expect(stored).toEqual({...migrated, userName: "member", userType: UserTypeEnumMap.Member, email: "m@x.com"});
            expect([stored.version, stored.playerMetadata]).toEqual([USER_VERSION, PLAYER_METADATA]);
        });

        it("is read at once as a member's, past the copy of the guest's row kept from before", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {g1: currentUser()});
            await DBUserUtil.findUserById("g1");

            await DBUserUtil.upgradeGuestToMember("g1", "member", "m@x.com");

            expect((await DBUserUtil.findUserById("g1"))?.userType).toBe(UserTypeEnumMap.Member);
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

        it("persists the one outdated document a multi-document read returned", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, outdatedRooms(1));

            await selectRooms().where("roomType", "==", RoomTypeEnumMap.Hub).run();

            await EmulatorDB.waitFor(allRoomsAtCurrentVersion, "the single room migrated in the DB");
        });

        it("persists an outdated document read by id", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, outdatedRooms(1));

            await selectRooms().where("id", "==", "room0000").run();

            await EmulatorDB.waitFor(allRoomsAtCurrentVersion, "the room migrated in the DB");
        });

        it("leaves nothing to migrate for the next read of the same documents", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, outdatedRooms(4));
            await selectRooms().where("roomType", "==", RoomTypeEnumMap.Hub).run();
            await EmulatorDB.waitFor(allRoomsAtCurrentVersion, "the first read's write-back to land");

            // A per-row sentinel would be wiped by a second (wholesale) write-back.
            const stored = await EmulatorDB.readStoredAll(COLLECTION_ROOMS);
            for (const docId of Object.keys(stored))
                await EmulatorDB.seed(COLLECTION_ROOMS, { [docId]: { ...stored[docId], sentinel: "intact" } });

            DBCacheUtil.invalidateAll();
            const logs = EmulatorDB.captureLogs();
            try {
                await selectRooms().where("roomType", "==", RoomTypeEnumMap.Hub).run();
                await new Promise(resolve => setTimeout(resolve, 300));
                expect(logs.withTitle("Migration write-back failed")).toHaveLength(0);
            }
            finally { logs.restore(); }

            const after = await EmulatorDB.readStoredAll(COLLECTION_ROOMS);
            expect(Object.values(after).every(row => row.sentinel === "intact")).toBe(true);
        });

        it("does not store the row's id inside the document", async () => {
            await EmulatorDB.seed(COLLECTION_ROOMS, outdatedRooms(2));

            await selectRooms().where("roomType", "==", RoomTypeEnumMap.Hub).run();
            await EmulatorDB.waitFor(allRoomsAtCurrentVersion, "both rooms migrated in the DB");

            const stored = await EmulatorDB.readStoredAll(COLLECTION_ROOMS);
            expect(Object.values(stored).every(row => row.id === undefined)).toBe(true);
        });

        it("persists outdated documents spanning more than one commit's worth", async () => {
            const count = DB_MAX_WRITES_PER_COMMIT + 5;
            await EmulatorDB.seed(COLLECTION_ROOMS, outdatedRooms(count));

            let result: DBQueryResponse<DBRoom> | undefined;
            const commits = await countCommits(async () => {
                result = await selectRooms().where("roomType", "==", RoomTypeEnumMap.Hub).run();
                // The write-back is fire-and-forget; wait for the documents before counting commits.
                await EmulatorDB.waitFor(async () => {
                    const stored = await EmulatorDB.readStoredAll(COLLECTION_ROOMS);
                    return Object.values(stored).filter(row => row.version === ROOM_VERSION).length === count;
                }, `all ${count} rooms migrated in the DB`, 30_000);
            });

            expect(commits.transactions).toBe(2);
            expect(result?.data).toHaveLength(count);

            await EmulatorDB.waitFor(async () => {
                const stored = await EmulatorDB.readStoredAll(COLLECTION_ROOMS);
                return Object.values(stored).filter(row => row.version === ROOM_VERSION).length === count;
            }, `all ${count} rooms migrated in the DB`, 30_000);
        }, 90_000);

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

        it("skips a document that has been deleted since it was read", async () => {
            const db = await EmulatorDB.getDB();

            await DBMigrationWriteBackUtil.writeBack(db, [{
                ref: db.collection(COLLECTION_ROOMS).doc("deleted"),
                originalVersion: 1,
                newDocData: currentRoom(),
            }]);

            expect(await EmulatorDB.readStored(COLLECTION_ROOMS, "deleted")).toBeUndefined();
        });

        it("reports a failed write-back with a usable description of the failure", async () => {
            // Firestore rejects undefined values, which gives a failure to report on.
            await EmulatorDB.seed(COLLECTION_ROOMS, { r1: { version: 1, roomType: RoomTypeEnumMap.Hub } as DBRow });
            const db = await EmulatorDB.getDB();
            const logs = EmulatorDB.captureLogs();
            try {
                await DBMigrationWriteBackUtil.writeBack(db, [{
                    ref: db.collection(COLLECTION_ROOMS).doc("r1"),
                    originalVersion: 1,
                    newDocData: { version: ROOM_VERSION, roomName: undefined },
                }]);

                const failures = logs.withTitle("Migration write-back failed");
                expect(failures).toHaveLength(1);
                expect(failures[0].desc.errorMessage).toEqual(expect.stringContaining("undefined"));
                expect(failures[0].desc.numDocs).toBe(1);
            }
            finally { logs.restore(); }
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

        it("is neither where it can't be read, and says when it can't be written", async () => {
            const logs = EmulatorDB.captureLogs();
            const unreachable = vi.spyOn(FirebaseUtil, "getDB").mockRejectedValue(new Error("unreachable"));
            try {
                expect(await DBServerStateUtil.isUnderMaintenance()).toBeUndefined();
                expect(await DBServerStateUtil.setUnderMaintenance(true)).toBe(false);
            }
            finally {
                unreachable.mockRestore();
                logs.restore();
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

        it("is no list where it can't be read, and says when it can't be written", async () => {
            const logs = EmulatorDB.captureLogs();
            const unreachable = vi.spyOn(FirebaseUtil, "getDB").mockRejectedValue(new Error("unreachable"));
            try {
                expect(await DBServerStateUtil.getBlacklist()).toBeUndefined();
                expect(await DBServerStateUtil.setBlacklist(USERS)).toBe(false);
            }
            finally {
                unreachable.mockRestore();
                logs.restore();
            }
        });
    });

    describe("a user's document, as an admin reads it", () =>
    {
        it("is what is stored just now, whatever the cache still holds, and nothing where there is none", async () => {
            const user = currentUser({userType: UserTypeEnumMap.Member, lastLoginAt: 1_000});
            await EmulatorDB.seed(COLLECTION_USERS, {u1: user});
            await DBUserUtil.findUserById("u1");
            await (await EmulatorDB.getDB()).collection(COLLECTION_USERS).doc("u1").update({lastLoginAt: 2_000});

            expect(await DBUserUtil.readDocument("u1")).toEqual({...user, lastLoginAt: 2_000});
            expect(await DBUserUtil.readDocument("nobody")).toBeUndefined();
        });
    });

    // ─── The home a user rents (written with the dollars it cost) ────────────

    describe("the home a user rents", () =>
    {
        const RENT = {roomID: "roomAAAAAAAAAAAAAAAA", zoneName: "Room 1", rentEndTime: 5_000_000};

        it("is written with what it cost, leaves all else the row holds as it was, and is read back at once", async () => {
            const user = currentUser({userType: UserTypeEnumMap.Member, inventory: {dollar: 40, shape_head_3: 1},
                playerMetadata: {"2": "look"}, chatMemory: {general: "Likes jazz"}});
            await EmulatorDB.seed(COLLECTION_USERS, {u1: user});
            await DBUserUtil.findUserById("u1");

            expect(await DBHomeRentUtil.saveRent("u1", RENT, -30, NO_RENT)).toBe(true);

            expect(await EmulatorDB.readStored(COLLECTION_USERS, "u1")).toEqual(
                {...user, homeRent: RENT, inventory: {dollar: 10, shape_head_3: 1}});
            expect((await DBUserUtil.findUserById("u1"))?.homeRent).toEqual(RENT);

            // An extension costs nothing.
            const extended = {...RENT, rentEndTime: RENT.rentEndTime + 1000};
            expect(await DBHomeRentUtil.saveRent("u1", extended, 0, RENT)).toBe(true);
            const stored = await EmulatorDB.readStored(COLLECTION_USERS, "u1");
            expect([stored?.homeRent, stored?.inventory.dollar]).toEqual([extended, 10]);
        });

        it("is written only over the rent the asker knows the user to have, so that one paid for unbeknown to them "
            + "is neither lost nor paid for again", async () => {
            const user = currentUser({inventory: {dollar: 40}, homeRent: RENT});
            const other = {roomID: "roomBBBBBBBBBBBBBBBB", zoneName: "Room 2", rentEndTime: RENT.rentEndTime + 1000};
            const logs = EmulatorDB.captureLogs();
            try
            {
                for (const held of [undefined, NO_RENT, {...RENT, rentEndTime: RENT.rentEndTime - 1},
                    {...RENT, zoneName: "Room 3"}, {...RENT, roomID: other.roomID}])
                {
                    await EmulatorDB.seed(COLLECTION_USERS, {u1: user});
                    expect(await DBHomeRentUtil.saveRent("u1", other, -30, held)).toBe(false);
                    expect(await EmulatorDB.readStored(COLLECTION_USERS, "u1")).toEqual(user);
                }
            }
            finally { logs.restore(); }

            // A user who rents nothing is known to have no rent, or an empty one.
            for (const held of [undefined, NO_RENT])
            {
                await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser({inventory: {dollar: 40}})});
                expect(await DBHomeRentUtil.saveRent("u1", other, -30, held)).toBe(true);
                expect((await EmulatorDB.readStored(COLLECTION_USERS, "u1"))?.homeRent).toEqual(other);
            }
        });

        it("loses no dollar to what is earned and spent meanwhile", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser({inventory: {dollar: 40}})});

            expect(await Promise.all([DBHomeRentUtil.saveRent("u1", RENT, -30, NO_RENT),
                ...[1, 2, 3].map(() => DBInventoryUtil.addItem("u1", "dollar", 1)),
                DBPetUtil.savePets("u1", "a pet's record", -4)])).toEqual([true, true, true, true, true]);

            const stored = await EmulatorDB.readStored(COLLECTION_USERS, "u1");
            expect([stored?.homeRent, stored?.inventory]).toEqual([RENT, {dollar: 40 - 30 + 3 - 4}]);
        });

        it("is written into a row not yet migrated, which is migrated with it", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: userFromBeforeHomes({inventory: {dollar: 40}, userName: "old"})});

            // (Whoever read such a row knows the user to have the empty rent its migration gives them.)
            expect(await DBHomeRentUtil.saveRent("u1", RENT, -30, NO_RENT)).toBe(true);

            const stored = await EmulatorDB.readStored(COLLECTION_USERS, "u1");
            expect([stored?.version, stored?.homeRent, stored?.inventory, stored?.userName]).toEqual(
                [USER_VERSION, RENT, {dollar: 10}, "old"]);
        });

        it("says so, and makes no row, for a user who is gone", async () => {
            const logs = EmulatorDB.captureLogs();
            try { expect(await DBHomeRentUtil.saveRent("nobody", RENT, -30, NO_RENT)).toBe(false); }
            finally { logs.restore(); }
            expect(await EmulatorDB.readStored(COLLECTION_USERS, "nobody")).toBeFalsy();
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

        it("loses nothing to writes made together, each of a text of its own", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser({chatMemory: {general: "Likes jazz"}})});
            const keys = ["a", "b", "c", "d", "e"].map(name => `room/${name}`);

            expect(await Promise.all(keys.map(key => DBChatMemoryUtil.save("u1", {[key]: `Met at ${key}`}))))
                .toEqual(keys.map(() => true));

            expect((await EmulatorDB.readStored(COLLECTION_USERS, "u1"))?.chatMemory).toEqual(
                {general: "Likes jazz", ...Object.fromEntries(keys.map(key => [key, `Met at ${key}`]))});
        });

        it("writes into a row not yet migrated, which is migrated with it, keeping what it held", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {
                before: userFromBeforeChatMemories({inventory: {dollar: 4}}),
                longBefore: userFromBeforeInventories({userName: "old"}),
            });

            expect(await DBChatMemoryUtil.save("before", {general: "Likes jazz"})).toBe(true);
            expect(await DBChatMemoryUtil.save("longBefore", {[HELPER_KEY]: "Drives a bus"})).toBe(true);

            const before = await EmulatorDB.readStored(COLLECTION_USERS, "before");
            expect([before?.version, before?.chatMemory, before?.inventory]).toEqual(
                [USER_VERSION, {general: "Likes jazz"}, {dollar: 4}]);
            const longBefore = await EmulatorDB.readStored(COLLECTION_USERS, "longBefore");
            expect([longBefore?.version, longBefore?.chatMemory, longBefore?.inventory, longBefore?.userName]).toEqual(
                [USER_VERSION, {[HELPER_KEY]: "Drives a bus"}, {}, "old"]);
            const [row] = (await selectUsers().where("id", "==", "longBefore").run()).data;
            expect(row.chatMemory).toEqual({[HELPER_KEY]: "Drives a bus"});
        });

        it("reads what is remembered afresh once it changes, whatever was cached, and only its texts", async () => {
            await EmulatorDB.seed(COLLECTION_USERS, {u1: currentUser({chatMemory: {general: "Likes jazz",
                [HELPER_KEY]: 7 as unknown as string}})});
            expect(await DBChatMemoryUtil.load("u1")).toEqual({general: "Likes jazz"});

            await DBChatMemoryUtil.save("u1", {general: "Likes blues"});

            expect(await DBChatMemoryUtil.load("u1")).toEqual({general: "Likes blues"});
            expect((await DBUserUtil.lookUpUserById("u1")).data[0].chatMemory.general).toBe("Likes blues");
        });

        it("says so, and makes no row, for a user who is gone, whose memory is not read as an empty one", async () => {
            const logged = vi.spyOn(LogUtil, "log").mockImplementation(() => {});

            expect(await DBChatMemoryUtil.save("nobody", {general: "Likes jazz"})).toBe(false);

            expect(await EmulatorDB.readStored(COLLECTION_USERS, "nobody")).toBeUndefined();
            expect(await DBChatMemoryUtil.load("nobody")).toBeUndefined();
            expect(logged.mock.calls.some(([message]) => String(message).startsWith("DBChatMemoryUtil"))).toBe(true);
            logged.mockRestore();
        });
    });
});
