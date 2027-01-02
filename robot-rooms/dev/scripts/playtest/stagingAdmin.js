// Direct database manipulation for the playtest skill's "server admin" role, producing states normal
// play can't (e.g. rows at outdated versions, which exercise migration and its write-back).
//
// SAFETY: handles come only from lib/dbGuard.js, which resolves `staging` or `local` (there is no live
// target) and confines them to that namespace.
//
// Two versioning schemes are seeded:
//   - Firestore rows carry a `version` field, migrated by the DBVersionMigration arrays.
//   - Room content blobs in Cloud Storage carry a leading version byte, migrated by the
//     decoder/converter chains in VoxelGridVersionMigration and ObjectGroupVersionMigration.
//
// Usage (every command takes an optional --target staging|local, defaulting to staging):
//   node dev/scripts/playtest/stagingAdmin.js inspect
//   node dev/scripts/playtest/stagingAdmin.js seed-users --version 0 --count 3
//   node dev/scripts/playtest/stagingAdmin.js seed-rooms --version 1 --count 2 [--owner <userID>] [--with-content]
//   node dev/scripts/playtest/stagingAdmin.js seed-population --version 4 --count 25 [--with-content] [--persist]
//   node dev/scripts/playtest/stagingAdmin.js seed-agents --count 50 --run <runID>
//   node dev/scripts/playtest/stagingAdmin.js set-user-type --user <userID> --type admin|member|guest [--run <runID>]
//   node dev/scripts/playtest/stagingAdmin.js restore-user-type --user <userID>
//   node dev/scripts/playtest/stagingAdmin.js inspect-user --user <userID>
//   node dev/scripts/playtest/stagingAdmin.js set-inventory --user <userID> --dollars 25 [--items shape_head_3,shape_hat_5] [--run <runID>]
//   node dev/scripts/playtest/stagingAdmin.js set-reward-clock --user <userID> --hours-ago 21 [--run <runID>]
//   node dev/scripts/playtest/stagingAdmin.js downgrade-user --user <userID> [--look <composition>] [--run <runID>]
//   node dev/scripts/playtest/stagingAdmin.js verify-migration
//   node dev/scripts/playtest/stagingAdmin.js verify-funnel [--run <runID>]
//   node dev/scripts/playtest/stagingAdmin.js inspect-content
//   node dev/scripts/playtest/stagingAdmin.js downgrade-content --room <roomID> [--to 0]
//   node dev/scripts/playtest/stagingAdmin.js restore-content [--room <roomID>]
//   node dev/scripts/playtest/stagingAdmin.js list
//   node dev/scripts/playtest/stagingAdmin.js cleanup
//
// Every command prints JSON on stdout, naming the target it addressed.

const zlib = require("zlib");
const crypto = require("crypto");
const DBGuard = require("./lib/dbGuard");
const { generateRoomContent } = require("./generateRoomContent");
const { MILESTONES } = require("../analytics/funnelReport");

// Stamped on every document written here; `cleanup` deletes by it alone. Migrations copy unknown fields,
// so it survives write-backs (letting `verify-migration` identify seeds).
const MARKER = "__playtestSeed";

// The resolved target's prefix; names are composed from it and checked by the guard.
let PREFIX = null;

function collection(name) { return `${PREFIX}${name}`; }

// Downgrades back up the original blob under this tool's own path, for `restore-content`.
function backupRoot() { return `${PREFIX}playtest_backup`; }

// Current versions (migration array lengths), as literals since those modules are TypeScript. Nothing
// here detects drift — `inspect` and `verify-migration` both measure against these numbers, so a stale
// one reports migrated rows as outdated and hides real staleness. Bump alongside
// src/server/db/types/versionMigration/.
const CURRENT_VERSION = { users: 14, rooms: 10 };

const ROOM_TYPE_REGULAR = 1;

// ─── Row builders ───────────────────────────────────────────────────────
// Rows exactly as each version's schema had them (later-added fields absent, later-dropped fields
// present); merely setting `version: 0` on a current row would migrate as a no-op.

// Pre-v4 rows carry a copy of their key as a field, which v3 -> v4 drops; seeds include it so that step
// has work. The value deliberately differs from the key, proving callers get the key, not the field.
function addLegacyStoredID(row, version, currentVersion, runID)
{
    if (version < currentVersion)
        row.id = `stale-${runID}`;
    return row;
}

function buildUser(version, runID, index)
{
    const now = Date.now();
    const row = {
        version,
        userName: `Playtest-${runID}-${index}`,
        userType: 2,                       // Guest
        email: "",
        lastRoomID: "",
        lastLoginAt: now,
        createdAt: now,
        loginCount: 0,
        ownedRoomID: "",
        [MARKER]: runID,
    };

    // v0 -> v1 adds playerMetadata and drops totalPlaytimeMs.
    if (version < 1) row.totalPlaytimeMs = 0;
    else row.playerMetadata = {};

    // v1 -> v2 drops tutorialStep and derives singlePlayerMode from it.
    if (version < 2) row.tutorialStep = 0;
    else row.singlePlayerMode = "tutorial";

    // v2 -> v3 adds ftue.
    if (version >= 3) row.ftue = "";

    // v4 -> v5 adds acquisitionSource and funnel; v5 -> v6 agentKeyHash and agentInterests; v6 -> v7 inventory and
    // lastLoginRewardAt; v7 -> v8 welcomeRewardDue (a guest never yet in a multiplayer room); v8 -> v9 chatMemory;
    // v9 -> v10 drops agentInterests (and an agent's ownedRoomID); v10 -> v11 homeRent;
    // v11 -> v12 makes it homeRents; v12 -> v13 lastRegion; v13 -> v14 drops welcomeRewardDue.
    if (version >= 5) { row.acquisitionSource = ""; row.funnel = ""; }
    if (version >= 6) row.agentKeyHash = "";
    if (version >= 6 && version < 10) row.agentInterests = "";
    if (version >= 7) { row.inventory = {}; row.lastLoginRewardAt = now; }
    if (version >= 8 && version < 14) row.welcomeRewardDue = true;
    if (version >= 9) row.chatMemory = {};
    if (version == 11) row.homeRent = { roomID: "", zoneName: "", rentEndTime: 0 };
    if (version >= 12) row.homeRents = [];
    if (version >= 13) row.lastRegion = { country: "", city: "" };

    return addLegacyStoredID(row, version, CURRENT_VERSION.users, runID);
}

function buildRoom(version, runID, index, ownerUserID)
{
    const row = {
        version,
        roomType: ROOM_TYPE_REGULAR,
        ownerUserID: ownerUserID || "",
        texturePackPath: "default",        // Overwritten by generation when content is seeded.
        [MARKER]: runID,
    };

    // Absent so v0 -> v1 performs its owner lookup (concurrent reads across stale rooms sharing an owner).
    if (version >= 1) row.ownerUserName = `Playtest-${runID}-owner`;
    if (version >= 2) row.editors = [];
    if (version >= 3) row.roomName = "";
    // A soft green ambient and a strong blue head light: colors v6 -> v7 moves to the nearest ones left.
    if (version >= 6) row.prefs = "Pl";
    if (version >= 10) row.roomDesc = "";

    return addLegacyStoredID(row, version, CURRENT_VERSION.rooms, runID);
}

// ─── Room content ───────────────────────────────────────────────────────
// Content comes from the real generator, which also decides room-level parameters (the texture pack), so
// those are returned with the bytes for the row: a row and blob built against different packs describe
// an unreachable state.
function generateContentFor(roomName, ownerUserID, ownerUserName)
{
    return generateRoomContent(roomName, ROOM_TYPE_REGULAR, ownerUserID, ownerUserName);
}

// Writes the blob to Cloud Storage and the generated parameters to the row.
function applyGeneratedContent(row, generated)
{
    row.texturePackPath = generated.texturePackPath;
    if (row.version >= 3) row.roomName = generated.roomName;
    return row;
}

// ─── Commands ───────────────────────────────────────────────────────────

async function inspect(db)
{
    const report = {};
    for (const name of ["users", "rooms"])
    {
        const snap = await db.collection(collection(name)).get();
        const byVersion = {};
        let seeded = 0;
        let withStoredID = 0;
        snap.docs.forEach(doc => {
            const data = doc.data();
            const v = String(data.version);
            byVersion[v] = (byVersion[v] || 0) + 1;
            if (data[MARKER]) seeded++;
            // Rows still holding a stored id show how far the v3 -> v4 sweep has got through organic data.
            if (data.id !== undefined) withStoredID++;
        });
        // Rows below the current version migrate on their next read (driving the write-back path).
        const outdated = Object.entries(byVersion)
            .filter(([v]) => Number(v) < CURRENT_VERSION[name])
            .reduce((sum, [, count]) => sum + count, 0);

        report[collection(name)] = {
            total: snap.size,
            currentVersion: CURRENT_VERSION[name],
            byVersion,
            outdated,
            withStoredID,
            playtestSeeded: seeded,
        };
    }
    return report;
}

async function seedUsers(db, version, count, runID)
{
    const created = [];
    const batch = db.batch();
    for (let i = 0; i < count; i++)
    {
        const ref = db.collection(collection("users")).doc();
        batch.set(ref, buildUser(version, runID, i));
        created.push(ref.id);
    }
    await batch.commit();
    return { collection: collection("users"), version, count, runID, docIDs: created };
}

// Seeds Member accounts paired with owned rooms. Staging can only mint guests (no dev OAuth bypass) and
// guests can't own rooms, so this is how the room list gets filled (at outdated versions too).
// `--with-content` generates each room (usually wanted): without a blob, entering falls back to a hub and
// logs a load error that later baselines would inherit.
async function seedPopulation(db, bucket, version, count, runID, options)
{
    const batch = db.batch();
    const created = [];
    const blobs = [];

    // Users and rooms version separately, so --version means "no newer than" (a future version can't
    // migrate).
    const userVersion = Math.min(version, CURRENT_VERSION.users);
    const roomVersion = Math.min(version, CURRENT_VERSION.rooms);

    for (let i = 0; i < count; i++)
    {
        const userRef = db.collection(collection("users")).doc();
        const roomRef = db.collection(collection("rooms")).doc();

        const user = buildUser(userVersion, runID, i);
        user.userType = 1;                                  // Member — guests cannot own a room.
        user.userName = `Playtest-${runID}-${i}`;
        user.email = `${runID}-${i}@playtest.local`;
        user.ownedRoomID = roomRef.id;
        if (options.persist) user.__playtestPersist = true;
        batch.set(userRef, user);

        const room = buildRoom(roomVersion, runID, i, userRef.id);
        // The list renders the denormalized owner name, so it must match the user document.
        if (roomVersion >= 1) room.ownerUserName = user.userName;
        if (options.persist) room.__playtestPersist = true;

        const entry = { userID: userRef.id, roomID: roomRef.id, userName: user.userName };

        if (options.withContent)
        {
            const generated = generateContentFor(`Playtest-${runID}-${i}`, userRef.id, user.userName);
            applyGeneratedContent(room, generated);
            blobs.push({ roomID: roomRef.id, content: generated.content });

            entry.texturePackPath = generated.texturePackPath;
            entry.voxelCount = generated.voxelCount;
            entry.objectCount = generated.objectCount;
            entry.contentBytes = generated.content.length;
        }

        batch.set(roomRef, room);
        created.push(entry);
    }

    await batch.commit();

    for (const blob of blobs)
        await bucket.file(contentPath(blob.roomID)).save(blob.content,
            { metadata: { contentType: "application/octet-stream" }, resumable: false });

    return {
        collection: `${collection("users")} + ${collection("rooms")}`,
        userVersion, roomVersion, count, runID,
        withContent: Boolean(options.withContent),
        contentSource: options.withContent ? "room generation (RoomGenerationUtil)" : "none",
        persist: Boolean(options.persist),
        owners: created,
    };
}

async function seedRooms(db, bucket, version, count, runID, ownerUserID, options)
{
    const created = [];
    const blobs = [];
    const batch = db.batch();

    for (let i = 0; i < count; i++)
    {
        const ref = db.collection(collection("rooms")).doc();
        const room = buildRoom(version, runID, i, ownerUserID);
        const entry = { roomID: ref.id };

        if (options.withContent)
        {
            const generated = generateContentFor(`Playtest-${runID}-${i}`, ownerUserID || "",
                room.ownerUserName || "");
            applyGeneratedContent(room, generated);
            blobs.push({ roomID: ref.id, content: generated.content });
            entry.texturePackPath = generated.texturePackPath;
            entry.objectCount = generated.objectCount;
        }

        batch.set(ref, room);
        created.push(entry);
    }
    await batch.commit();

    for (const blob of blobs)
        await bucket.file(contentPath(blob.roomID)).save(blob.content,
            { metadata: { contentType: "application/octet-stream" }, resumable: false });

    return {
        collection: collection("rooms"),
        version, count, runID,
        ownerUserID: ownerUserID || "",
        withContent: Boolean(options.withContent),
        rooms: created,
    };
}

// ─── Agents ─────────────────────────────────────────────────────────────
// Agents register through the MCP endpoint, capped per IP as guests are, so a crowd of them (a load test) is
// seeded: the row registration writes, with a key printed only here (as AgentKeyUtil makes and checks one).
const USER_TYPE_AGENT = 3;
const FUNNEL_ARRIVED = "a";
const AGENT_NAME_MAX_LENGTH = 24;

// The source registration gives an agent whose ref is the run's playtest ref (agent prefix, capped at 32).
function agentSource(runID)
{
    return `agent-${playtestRef(runID)}`.slice(0, 32);
}

async function seedAgents(db, count, runID)
{
    const agents = [];
    // A batch holds at most 500 writes.
    for (let start = 0; start < count; start += 400)
    {
        const batch = db.batch();
        for (let i = start; i < Math.min(count, start + 400); i++)
        {
            const userName = `Load-${runID}-${i}`;
            if (userName.length > AGENT_NAME_MAX_LENGTH)
                throw new Error(`"${userName}" is longer than an agent's name may be; use a shorter --run.`);

            const ref = db.collection(collection("users")).doc();
            const secret = crypto.randomBytes(32).toString("base64url");
            const row = buildUser(CURRENT_VERSION.users, runID, i);
            Object.assign(row, {
                userName,
                userType: USER_TYPE_AGENT,
                singlePlayerMode: "",
                acquisitionSource: agentSource(runID),
                funnel: FUNNEL_ARRIVED,
                agentKeyHash: crypto.createHash("sha256").update(secret).digest("hex"),
            });
            batch.set(ref, row);
            agents.push({ userID: ref.id, userName, key: `${ref.id}.${secret}` });
        }
        await batch.commit();
    }
    return { collection: collection("users"), count, runID, source: agentSource(runID), agents };
}

// ─── Who a session is allowed to be ─────────────────────────────────────
// Staging sessions can only be guests (production mode), which puts admin- and member-only checks out of
// reach. As in production (admins are promoted by hand in the DB), a run mints a guest through the real
// page, changes its type here, and reloads; the server reads user type on every request and socket
// handshake, so nothing restarts. Safety: accounts with an email address are refused, and the seed
// marker makes `cleanup` delete the promoted account.

const PRIOR_USER_TYPE_FIELD = "__playtestPriorUserType";
const USER_TYPE_BY_NAME = { admin: 0, member: 1, guest: 2 };

async function setUserType(db, userID, typeName, runID)
{
    if (!userID)
        throw new Error("set-user-type needs --user <userID> (the guest minted by the run's own browser).");

    const userType = USER_TYPE_BY_NAME[String(typeName).toLowerCase()];
    if (userType === undefined)
        throw new Error(`--type must be one of: ${Object.keys(USER_TYPE_BY_NAME).join(", ")}.`);

    const ref = db.collection(collection("users")).doc(userID);
    const snap = await ref.get();
    if (!snap.exists)
        throw new Error(`No user "${userID}" in ${collection("users")}.`);

    const before = snap.data();
    if (before.email)
        throw new Error(
            `Refusing to change the type of "${userID}" — it carries an email address, so it is a ` +
            `registered account belonging to a person. Use a guest this run minted instead.`);

    if (before.userType === userType)
        return { userID, userName: before.userName, userType, unchanged: true };

    await ref.update({
        userType,
        // Only the first change records the original type, so repeated promotions still restore correctly.
        ...(before[PRIOR_USER_TYPE_FIELD] === undefined
            ? { [PRIOR_USER_TYPE_FIELD]: before.userType } : {}),
        [MARKER]: runID,
    });

    return {
        userID,
        userName: before.userName,
        priorUserType: before[PRIOR_USER_TYPE_FIELD] ?? before.userType,
        userType,
        runID,
        note: "Reload the page for this to take effect (the type is re-read per request and per " +
            "socket handshake).",
    };
}

async function restoreUserType(db, userID)
{
    if (!userID)
        throw new Error("restore-user-type needs --user <userID>.");

    const ref = db.collection(collection("users")).doc(userID);
    const snap = await ref.get();
    if (!snap.exists)
        throw new Error(`No user "${userID}" in ${collection("users")}.`);

    const before = snap.data();
    if (before[PRIOR_USER_TYPE_FIELD] === undefined)
        throw new Error(
            `Refusing to change "${userID}" — it carries no record of a prior type, so it was not ` +
            `promoted by this tool and its type is not this tool's to restore.`);

    await ref.update({
        userType: before[PRIOR_USER_TYPE_FIELD],
        [PRIOR_USER_TYPE_FIELD]: DBGuard.FieldValue.delete(),
    });

    return { userID, userName: before.userName, userType: before[PRIOR_USER_TYPE_FIELD] };
}

// ─── Inventory ──────────────────────────────────────────────────────────
// What only a write can set up on staging: dollars to spend, a reward that is due, and a row from before users held
// anything. Each refuses an account with an email (a person's), and marks the row for `cleanup`. The server keeps a
// user's row in a cache for a while after reading it, so leave a user out that long before their next connection.

// The player's look, under its metadata key (see ObjectMetadataKeyEnumMap.InstancedMeshComposition).
const LOOK_KEY = "2";

async function guestRow(db, userID, command)
{
    if (!userID)
        throw new Error(`${command} needs --user <userID> (the guest minted by the run's own browser).`);
    const ref = db.collection(collection("users")).doc(userID);
    const snap = await ref.get();
    if (!snap.exists)
        throw new Error(`No user "${userID}" in ${collection("users")}.`);
    if (snap.data().email)
        throw new Error(`Refusing to change "${userID}" — it carries an email address, so it belongs to a person.`);
    return { ref, data: snap.data() };
}

async function inspectUser(db, userID)
{
    const snap = await db.collection(collection("users")).doc(userID).get();
    if (!snap.exists)
        throw new Error(`No user "${userID}" in ${collection("users")}.`);
    const data = snap.data();
    return {
        userID, userName: data.userName, userType: data.userType, version: data.version, inventory: data.inventory,
        lastLoginRewardAt: data.lastLoginRewardAt, hoursSinceReward: data.lastLoginRewardAt == undefined ? null
            : Math.round((Date.now() - data.lastLoginRewardAt) / 36_000) / 100,
        loginCount: data.loginCount, look: data.playerMetadata?.[LOOK_KEY] ?? null,
    };
}

async function setInventory(db, userID, dollars, items, runID)
{
    const { ref } = await guestRow(db, userID, "set-inventory");
    const inventory = { dollar: dollars };
    for (const item of items)
        inventory[item] = 1;
    await ref.update({ inventory, [MARKER]: runID });
    return { userID, inventory };
}

async function setRewardClock(db, userID, hoursAgo, runID)
{
    const { ref } = await guestRow(db, userID, "set-reward-clock");
    const lastLoginRewardAt = Date.now() - hoursAgo * 3_600_000;
    await ref.update({ lastLoginRewardAt, [MARKER]: runID });
    return { userID, lastLoginRewardAt, hoursAgo };
}

// Rewrites the row as version 6 had it: no inventory or reward clock, and the look given, so that the next read
// migrates it and its write-back is what is under test.
async function downgradeUser(db, userID, look, runID)
{
    const { ref, data } = await guestRow(db, userID, "downgrade-user");
    const playerMetadata = { ...(data.playerMetadata ?? {}) };
    if (look)
        playerMetadata[LOOK_KEY] = look;
    await ref.update({
        version: 6,
        inventory: DBGuard.FieldValue.delete(),
        lastLoginRewardAt: DBGuard.FieldValue.delete(),
        playerMetadata,
        [MARKER]: runID,
    });
    return { userID, version: 6, look: playerMetadata[LOOK_KEY] ?? null };
}

// Reports whether each seeded document was migrated and written back in storage; a row still at its
// seeded version after a server read means the write-back failed silently.
async function verifyMigration(db)
{
    const results = {};
    for (const name of ["users", "rooms"])
    {
        const snap = await db.collection(collection(name)).where(MARKER, "!=", null).get();
        const docs = snap.docs.map(doc => {
            const data = doc.data();
            return {
                docID: doc.id,
                runID: data[MARKER],
                version: data.version,
                migrated: data.version === CURRENT_VERSION[name],
                // A current row still carrying its stored id means the write-back reintroduced it.
                storedIDRemains: data.id !== undefined,
            };
        });
        results[collection(name)] = {
            seeded: docs.length,
            migrated: docs.filter(d => d.migrated).length,
            stillOutdated: docs.filter(d => !d.migrated).length,
            storedIDRemains: docs.filter(d => d.storedIDRemains).length,
            docs,
        };
    }
    return results;
}

async function list(db)
{
    const results = {};
    for (const name of ["users", "rooms"])
    {
        const snap = await db.collection(collection(name)).where(MARKER, "!=", null).get();
        results[collection(name)] = snap.docs.map(doc => ({
            docID: doc.id,
            runID: doc.data()[MARKER],
            version: doc.data().version,
        }));
    }
    return results;
}

// A batch holds at most 500 writes.
async function deleteDocs(db, docs)
{
    for (let i = 0; i < docs.length; i += 400)
    {
        const batch = db.batch();
        docs.slice(i, i + 400).forEach(doc => batch.delete(doc.ref));
        await batch.commit();
    }
}

// `--persist` documents are kept unless `--all`: current-version seeds are reusable fixtures, while
// outdated seeds migrate on first read and so are never persistent.
async function cleanup(db, bucket, runID, includePersistent)
{
    const results = {};
    const roomIDs = [];
    const userIDs = [];

    for (const name of ["users", "rooms"])
    {
        const snap = await db.collection(collection(name)).where(MARKER, "!=", null).get();
        // Filtered from the marker query's results, so unmarked documents are never deleted here.
        const targets = snap.docs.filter(doc => {
            const data = doc.data();
            if (runID && data[MARKER] !== runID) return false;
            if (data.__playtestPersist && !includePersistent) return false;
            return true;
        });

        await deleteDocs(db, targets);

        if (name === "users") targets.forEach(doc => userIDs.push(doc.id));
        if (name === "rooms") targets.forEach(doc => roomIDs.push(doc.id));

        const kept = snap.docs.filter(doc => !targets.includes(doc));
        results[collection(name)] = {
            deleted: targets.length,
            keptPersistent: kept.filter(d => d.data().__playtestPersist).length,
            docIDs: targets.map(d => d.id),
        };
    }

    // Agents a run registered through the endpoint carry no marker, since the server wrote them, so they're
    // selected by the playtest ref in their source, as cohort documents are.
    const agentSnap = await db.collection(collection("users")).where("userType", "==", USER_TYPE_AGENT).get();
    const registered = agentSnap.docs.filter(doc => {
        const source = String(doc.data().acquisitionSource || "");
        return runID ? source === agentSource(runID) : source.startsWith(agentSource(""));
    });
    await deleteDocs(db, registered);
    registered.forEach(doc => userIDs.push(doc.id));
    results.registeredAgents = { deleted: registered.length, docIDs: registered.map(d => d.id) };

    // Rooms still owned by a user deleted here would otherwise outlive their owner.
    const owned = [];
    for (let i = 0; i < userIDs.length; i += 30)
    {
        const snap = await db.collection(collection("rooms"))
            .where("ownerUserID", "in", userIDs.slice(i, i + 30)).get();
        owned.push(...snap.docs);
    }
    await deleteDocs(db, owned);
    owned.forEach(doc => roomIDs.push(doc.id));
    results.ownedRooms = { deleted: owned.length, docIDs: owned.map(d => d.id) };

    // A deleted room's content blob would otherwise be orphaned in the bucket forever.
    let blobsDeleted = 0;
    for (const roomID of roomIDs)
    {
        const file = bucket.file(contentPath(roomID));
        if ((await file.exists())[0]) { await file.delete(); blobsDeleted++; }
    }
    results.contentBlobsDeleted = blobsDeleted;

    return results;
}

// ─── Acquisition analytics ──────────────────────────────────────────────
// Playtests drive real guests through the funnel ServerAnalyticsManager records, exercising analytics
// end to end. A run's visitors carry a ref tag with a reserved prefix, and cleanup deletes only that prefix.
const PLAYTEST_REF_PREFIX = "playtest-";

// Composed with the server's sanitizing rule (a-z0-9_- only, capped at 32 chars), so the sent and
// read-back tags match.
function playtestRef(runID)
{
    const cleaned = String(runID || "").toLowerCase().replace(/[^a-z0-9_-]/g, "");
    return `${PLAYTEST_REF_PREFIX}${cleaned}`.slice(0, 32);
}

// Reports the milestones the run's visitors reached under the run's own source. No verdict: the expected
// milestones depend on the plan, which only its agent knows.
async function verifyFunnel(db, runID)
{
    const refTag = runID ? playtestRef(runID) : null;
    const snap = await db.collection(collection("acquisition")).get();

    const all = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    const cohorts = (refTag ? all.filter(c => c.source === refTag) : all)
        .sort((a, b) => String(a.id).localeCompare(String(b.id)));

    const totals = {};
    for (const cohort of cohorts)
    {
        for (const [code, value] of Object.entries(cohort.counts || {}))
            totals[code] = (totals[code] || 0) + (typeof value === "number" ? value : 0);
    }

    return {
        refTag: refTag || "(all sources)",
        cohortDocuments: cohorts.length,
        cohorts: cohorts.map(c => ({ id: c.id, source: c.source, cohortDay: c.cohortDay, counts: c.counts || {} })),
        // Named via the report tool's table, so there's one milestone list.
        reached: MILESTONES
            .filter(m => totals[m.code] > 0)
            .map(m => ({ code: m.code, key: m.key, label: m.label, count: totals[m.code] })),
        notReached: MILESTONES.filter(m => !totals[m.code]).map(m => m.key),
    };
}

// Deletes only cohort documents with the reserved prefix (an agent's too); organic traffic can't be named.
async function cleanupAcquisition(db)
{
    const snap = await db.collection(collection("acquisition")).get();
    const targets = snap.docs.filter(doc => {
        const source = String(doc.data().source || "");
        return source.startsWith(PLAYTEST_REF_PREFIX) || source.startsWith(agentSource(""));
    });

    await deleteDocs(db, targets);

    return { deleted: targets.length, docIDs: targets.map(d => d.id) };
}

// ─── Room content versioning (Cloud Storage binary) ─────────────────────
// A content blob is VoxelGrid's encoding then ObjectGroup's, each with a version byte; only VoxelGrid's
// is at a fixed offset (byte 0), so these commands address it. Rewriting it downward yields a genuine old
// room only between versions sharing a decoder (identical body layout); across decoders it yields
// corruption, so that downgrade is refused. Cross-decoder migration is covered by
// tests/integration/scenarios/voxel-grid-migration.test.ts instead.
//
// The server stores a blob gzipped and reads one stored either way (see DBFileStorageUtil), so a blob is
// unpacked before its bytes are read here, and one rewritten here is stored plain, as old rooms are.
const CONTENT_FILE = "content.bin";

function unpackContent(stored)
{
    return (stored[0] === 0x1f && stored[1] === 0x8b) ? zlib.gunzipSync(stored) : stored;
}

// Voxel-grid format version -> decoder. Versions sharing a decoder share a body layout. Versions 4 and 5
// share one though they differ in the spare bit of each quad (drawn in 4, unused in 5): a version-5 body
// stamped as 4 reads back the same room. Version 6 is laid out like them, but spells block shapes with
// that bit, so a room holding a shrunk block is no version-5 room and the downgrade is refused. Version 7
// holds four voxels for each of their cells, so nothing older reads its body, and writes the room's
// restricted zones after them, which version 8 no longer does: its body ends where version 7's zones began.
const VOXEL_GRID_DECODER_BY_VERSION = {
    0: "decodeHalfHeightFormat", 1: "decodeHalfHeightFormat",
    2: "decodeCellsOnlyFormat", 3: "decodeCellsOnlyFormat",
    4: "decodeCellsAndZonesFormat", 5: "decodeCellsAndZonesFormat",
    6: "decodeShapedBlocksFormat",
    7: "decodeCubesAndZonesFormat",
    8: "VoxelGrid's decodeBody",
};

function contentPath(roomID) { return `${collection("rooms")}/${roomID}/${CONTENT_FILE}`; }
function backupPath(roomID) { return `${backupRoot()}/${roomID}/${CONTENT_FILE}`; }

async function inspectContent(bucket)
{
    const [files] = await bucket.getFiles({ prefix: `${collection("rooms")}/` });
    const [backups] = await bucket.getFiles({ prefix: `${backupRoot()}/` });
    const backedUp = new Set(backups.map(f => f.name.split("/")[1]));

    const rooms = [];
    for (const file of files)
    {
        if (!file.name.endsWith(CONTENT_FILE)) continue;
        const roomID = file.name.split("/")[1];
        const [stored] = await file.download();
        const buffer = unpackContent(stored);
        rooms.push({
            roomID,
            bytes: buffer.length,
            storedBytes: stored.length,
            voxelGridVersion: buffer[0],
            hasBackup: backedUp.has(roomID),
        });
    }
    return { bucket: bucket.name, rooms };
}

async function downgradeContent(bucket, roomID, toVersion)
{
    if (!roomID)
        throw new Error("downgrade-content requires --room <roomID>");

    const file = bucket.file(contentPath(roomID));
    const [exists] = await file.exists();
    if (!exists)
        throw new Error(`No content blob at ${contentPath(roomID)}`);

    const [stored] = await file.download();
    const buffer = unpackContent(stored);
    const originalVersion = buffer[0];
    if (toVersion >= originalVersion)
        throw new Error(`--to ${toVersion} is not below the current version (${originalVersion}); nothing to downgrade.`);

    const fromDecoder = VOXEL_GRID_DECODER_BY_VERSION[originalVersion];
    const toDecoder = VOXEL_GRID_DECODER_BY_VERSION[toVersion];
    if (fromDecoder === undefined || toDecoder === undefined)
    {
        throw new Error(`No decoder is recorded for voxel-grid version ` +
            `${fromDecoder === undefined ? originalVersion : toVersion}. ` +
            `Add it to VOXEL_GRID_DECODER_BY_VERSION before downgrading across it.`);
    }
    if (fromDecoder !== toDecoder)
    {
        throw new Error(
            `Refusing to downgrade version ${originalVersion} to ${toVersion}: they are read by ` +
            `different decoders (${fromDecoder} vs ${toDecoder}), so rewriting the version byte ` +
            `would leave the header claiming a layout the body is not written in. That is a corrupt ` +
            `blob, not an old room. Cross-decoder migration is covered by ` +
            `tests/integration/scenarios/voxel-grid-migration.test.ts against real old-encoder fixtures.`);
    }

    // Back up the original first, never overwriting an existing backup with a downgraded copy.
    const backup = bucket.file(backupPath(roomID));
    const [backupExists] = await backup.exists();
    if (!backupExists)
        await backup.save(stored, { metadata: { contentType: "application/octet-stream" }, resumable: false });

    const downgraded = Buffer.from(buffer);
    downgraded[0] = toVersion;
    await file.save(downgraded, { metadata: { contentType: "application/octet-stream" }, resumable: false });

    return {
        roomID,
        path: contentPath(roomID),
        originalVersion,
        newVersion: toVersion,
        bytes: downgraded.length,
        backupPath: backupPath(roomID),
        backupCreated: !backupExists,
    };
}

async function restoreContent(bucket, roomID)
{
    const [backups] = await bucket.getFiles({ prefix: `${backupRoot()}/` });
    const targets = backups.filter(f => f.name.endsWith(CONTENT_FILE) && (!roomID || f.name.split("/")[1] === roomID));

    const restored = [];
    for (const backup of targets)
    {
        const id = backup.name.split("/")[1];
        const [stored] = await backup.download();
        await bucket.file(contentPath(id)).save(stored,
            { metadata: { contentType: "application/octet-stream" }, resumable: false });
        await backup.delete();
        const buffer = unpackContent(stored);
        restored.push({ roomID: id, bytes: buffer.length, voxelGridVersion: buffer[0] });
    }
    return { restored };
}

// ─── Entry point ────────────────────────────────────────────────────────

function flag(name, fallback)
{
    const i = process.argv.indexOf(`--${name}`);
    return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback;
}

async function main()
{
    const command = process.argv[2];

    // The guard resolves the target and returns handles confined to it.
    const { db, bucket, target, describe } = DBGuard.connect(process.argv);
    PREFIX = target.prefix;

    const runID = flag("run", `r${Date.now().toString(36)}`);
    const version = parseInt(flag("version", "0"), 10);
    const count = parseInt(flag("count", "1"), 10);
    const withContent = process.argv.includes("--with-content");

    let output;
    switch (command)
    {
        case "inspect":            output = await inspect(db); break;
        case "seed-users":         output = await seedUsers(db, version, count, runID); break;
        case "seed-rooms":
            output = await seedRooms(db, bucket, version, count, runID, flag("owner", ""), { withContent });
            break;
        case "seed-population":
            output = await seedPopulation(db, bucket, version, count, runID, {
                withContent,
                persist: process.argv.includes("--persist"),
            });
            break;
        case "seed-agents":        output = await seedAgents(db, count, runID); break;
        case "set-user-type":
            output = await setUserType(db, flag("user", ""), flag("type", ""), runID);
            break;
        case "restore-user-type":  output = await restoreUserType(db, flag("user", "")); break;
        case "inspect-user":       output = await inspectUser(db, flag("user", "")); break;
        case "set-inventory":
            output = await setInventory(db, flag("user", ""), parseInt(flag("dollars", "0"), 10),
                flag("items", "").split(",").filter(item => item.length > 0), runID);
            break;
        case "set-reward-clock":
            output = await setRewardClock(db, flag("user", ""), parseFloat(flag("hours-ago", "21")), runID);
            break;
        case "downgrade-user":     output = await downgradeUser(db, flag("user", ""), flag("look", ""), runID); break;
        case "verify-migration":   output = await verifyMigration(db); break;
        case "verify-funnel":      output = await verifyFunnel(db, flag("run", "")); break;
        case "inspect-content":    output = await inspectContent(bucket); break;
        case "downgrade-content":  output = await downgradeContent(bucket, flag("room", ""), parseInt(flag("to", "0"), 10)); break;
        case "restore-content":    output = await restoreContent(bucket, flag("room", "")); break;
        case "list":               output = await list(db); break;
        case "cleanup":
            // Content is restored first, even if the Firestore cleanup finds nothing.
            output = {
                content: await restoreContent(bucket, ""),
                rows: await cleanup(db, bucket, flag("run", ""), process.argv.includes("--all")),
                // Not per run: a cohort document aggregates every playtest on its arrival day, so the prefix selects.
                acquisition: await cleanupAcquisition(db),
            };
            break;
        default:
            console.error(`Unknown command: ${command || "(none)"}\n` +
                `Commands: inspect | seed-users | seed-rooms | seed-population | seed-agents | set-user-type |\n` +
                `          restore-user-type | inspect-user | set-inventory | set-reward-clock | downgrade-user |\n` +
                `          verify-migration | verify-funnel | inspect-content |\n` +
                `          downgrade-content | restore-content | list | cleanup\n` +
                `Targets:  --target staging (default) | --target local`);
            process.exit(2);
    }

    // Every command reports the namespace it addressed.
    console.log(JSON.stringify({ ...describe(), command, result: output }, null, 2));
    process.exit(0);
}

main().catch(err => {
    console.error(JSON.stringify({ error: err.message }, null, 2));
    process.exit(1);
});
