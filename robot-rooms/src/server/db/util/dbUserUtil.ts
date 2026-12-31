import { UserType, UserTypeEnumMap } from "../../../shared/user/types/userType";
import DBQuery from "../types/dbQuery";
import DBUser from "../types/row/dbUser";
import User from "../../../shared/user/types/user";
import DBUserVersionMigration from "../types/versionMigration/dbUserVersionMigration";
import LogUtil from "../../../shared/system/util/logUtil";
import DBQueryResponse from "../types/dbQueryResponse";
import { DBRow } from "../types/row/dbRow";
import { DocumentData, FieldValue } from "firebase-admin/firestore";
import { ACQUISITION_SOURCE_DIRECT, COLLECTION_USERS, DB_MAX_WRITES_PER_COMMIT, GUEST_MAX_AGE_BY_TIER_PHASE,
    LOGIN_COUNT_MIN_GAP_MS } from "../../system/serverConstants";
import { TUTORIAL_SINGLE_PLAYER_MODE } from "../../../shared/system/sharedConstants";
import ErrorUtil from "../../../shared/system/util/errorUtil";
import ServerAnalyticsManager from "../../analytics/serverAnalyticsManager";
import { FunnelMilestoneEnumMap } from "../../analytics/types/funnelMilestone";
import FirebaseUtil from "../../networking/util/firebaseUtil";
import runQueryVersionMigration from "../runners/runQueryVersionMigration";
import DBCacheUtil from "./dbCacheUtil";
import DBRowIdentityUtil from "./dbRowIdentityUtil";
import DBUserWriteQueueUtil from "./dbUserWriteQueueUtil";
import AnonymousGuestUtil from "../../user/util/anonymousGuestUtil";
import UserRegion from "../../user/types/userRegion";

const DBUserUtil =
{
    createUser: async (userName: string, userType: UserType,
        email: string, singlePlayerMode: string = TUTORIAL_SINGLE_PLAYER_MODE,
        acquisitionSource: string = ACQUISITION_SOURCE_DIRECT,
        agentKeyHash: string = "",
        lastRegion: UserRegion = {country: "", city: ""}): Promise<DBQueryResponse<{id: string}>> =>
    {
        LogUtil.log("DBUserUtil.createUser", {userName, userType, email, singlePlayerMode, acquisitionSource}, "low", "info");
        const createdAt = Date.now();
        const user: DBUser = {
            version: DBUserVersionMigration.length,
            userName,
            userType,
            email,
            singlePlayerMode,
            lastRoomID: "",
            lastLoginAt: createdAt,
            lastRegion,
            createdAt,
            loginCount: 0,
            ownedRoomID: "",
            ftue: "",
            acquisitionSource,
            // Stamped at creation, so a concurrent milestone can't append to an empty funnel and lose Arrived.
            funnel: FunnelMilestoneEnumMap.Arrived,
            playerMetadata: {},
            inventory: {},
            lastLoginRewardAt: createdAt,
            welcomeRewardDue: userType == UserTypeEnumMap.Guest,
            agentKeyHash,
            chatMemory: {},
            homeRents: [],
        };
        const result = await new DBQuery<{id: string}>()
            .insertInto(COLLECTION_USERS)
            .values(user)
            .run();

        if (result.success)
        {
            // The new user's page connects a moment later, and is spared the wait for this row to be read back.
            const id = result.data[0].id;
            DBCacheUtil.set(COLLECTION_USERS, id, {...user, id}, performance.now());
            void ServerAnalyticsManager.recordArrival(acquisitionSource, createdAt);
        }
        return result;
    },
    // Distinguishes a failed query from an absent user. Callers that act on absence must use this, or a
    // failed lookup could replace a signed-in user with a new guest.
    lookUpUserById: async (userID: string): Promise<DBQueryResponse<DBUser>> =>
    {
        LogUtil.log("DBUserUtil.lookUpUserById", {userID}, "low", "info");
        return await new DBQuery<DBUser>()
            .select()
            .from(COLLECTION_USERS)
            .where("id", "==", userID)
            .run();
    },
    // For callers that treat failure and absence the same (see lookUpUserById).
    findUserById: async (userID: string): Promise<DBUser | null> =>
    {
        const result = await DBUserUtil.lookUpUserById(userID);
        if (!result.success || result.data.length == 0)
            return null;
        return result.data[0];
    },
    // The user's document as it is stored just now, for an admin to read: past the cache, whose copy a login leaves behind
    // (see updateLastLogin). Undefined if there is none, or it couldn't be read.
    readDocument: async (userID: string): Promise<DocumentData | undefined> =>
    {
        try
        {
            const db = await FirebaseUtil.getDB();
            return (await db.collection(COLLECTION_USERS).doc(userID).get()).data();
        }
        catch (err)
        {
            LogUtil.log("DBUserUtil.readDocument failed", {userID, errorMessage: ErrorUtil.getErrorMessage(err)},
                "high", "error");
            return undefined;
        }
    },
    setSinglePlayerMode: async (userID: string, singlePlayerMode: string): Promise<DBQueryResponse<DBRow>> =>
    {
        LogUtil.log("DBUserUtil.setSinglePlayerMode", {userID, singlePlayerMode}, "low", "info");
        const result = await new DBQuery<DBRow>()
            .update(COLLECTION_USERS)
            .set({"singlePlayerMode": singlePlayerMode})
            .where("id", "==", userID)
            .run();

        // Clearing the mode (finish or skip) is the TutorialDone milestone.
        if (result.success && singlePlayerMode == "")
            await ServerAnalyticsManager.recordMilestone(userID, FunnelMilestoneEnumMap.TutorialDone);

        return result;
    },
    // In turn with the user's other writes: each writes the whole record, so an older one landing last would lose an
    // element.
    setFTUE: async (userID: string, ftue: string): Promise<void> =>
    {
        LogUtil.log("DBUserUtil.setFTUE", {userID, ftue}, "low", "info");
        await DBUserWriteQueueUtil.run(userID, () => new DBQuery<DBRow>()
            .update(COLLECTION_USERS)
            .set({"ftue": ftue})
            .where("id", "==", userID)
            .run());
    },
    setLastRoomID: async (userID: string, roomID: string): Promise<void> =>
    {
        LogUtil.log("DBUserUtil.setLastRoomID", {userID, roomID}, "low", "info");
        await new DBQuery<DBRow>()
            .update(COLLECTION_USERS)
            .set({ lastRoomID: roomID })
            .where("id", "==", userID)
            .run();

        // Only multiplayer rooms are stored as last room (see ServerRoomManager), so this marks
        // entering the shared world.
        await ServerAnalyticsManager.recordMilestone(userID, FunnelMilestoneEnumMap.EnteredRoom);
    },
    savePlayerMetadata: async (userID: string, playerMetadata: {[key: string]: string}): Promise<void> =>
    {
        LogUtil.log("DBUserUtil.savePlayerMetadata", {userID}, "low", "info");
        await new DBQuery<DBRow>()
            .update(COLLECTION_USERS)
            .set({ playerMetadata })
            .where("id", "==", userID)
            .run();
    },
    saveMultipleUsersPlayerMetadata: async (
        updates: Array<{userID: string; playerMetadata: {[key: string]: string}}>
    ): Promise<void> =>
    {
        if (updates.length == 0)
            return;
        LogUtil.log("DBUserUtil.saveMultipleUsersPlayerMetadata", {count: updates.length}, "low", "info");
        const userQueries = updates.map(u =>
            new DBQuery<DBRow>()
                .update(COLLECTION_USERS)
                .set({ playerMetadata: u.playerMetadata })
                .where("id", "==", u.userID)
        );
        await DBQuery.runAll(userQueries);
    },
    // Makes a guest a member in place, the row keeping all else it holds (their player, pets and inventory). Fails for a
    // row that is gone or not an anonymous guest's (see AnonymousGuestUtil). One transaction, which migrates an outdated
    // row with it (see DBPetUtil.savePets), so that it undoes no write landing meanwhile, nor does a write-back of an
    // earlier read undo it.
    upgradeGuestToMember: async (userID: string, userName: string, email: string): Promise<DBQueryResponse<DBRow>> =>
    {
        LogUtil.log("DBUserUtil.upgradeGuestToMember", {userID, userName, email}, "low", "info");
        try
        {
            const db = await FirebaseUtil.getDB();
            const doc = db.collection(COLLECTION_USERS).doc(userID);
            const upgraded = await db.runTransaction(async transaction => {
                const stored = (await transaction.get(doc)).data();
                if (stored == undefined || !AnonymousGuestUtil.isAnonymousGuest(stored))
                    return false;
                if (stored.version !== DBUserVersionMigration.length)
                {
                    const migrated = await runQueryVersionMigration(new DBQuery<DBUser>().update(COLLECTION_USERS),
                        DBRowIdentityUtil.fromDocument(stored, userID));
                    transaction.set(doc, DBRowIdentityUtil.forStorage(migrated), {merge: false});
                }
                transaction.update(doc, {userName, userType: UserTypeEnumMap.Member, email});
                return true;
            });
            // After the commit too: a read while it went on could have kept the guest's row.
            DBCacheUtil.invalidate(COLLECTION_USERS, userID);
            if (!upgraded)
            {
                LogUtil.log("DBUserUtil.upgradeGuestToMember - not an anonymous guest's row", {userID}, "high", "error");
                return {success: false, data: []};
            }
        }
        catch (err)
        {
            LogUtil.log("DBUserUtil.upgradeGuestToMember failed", {userID, errorMessage: ErrorUtil.getErrorMessage(err)},
                "high", "error");
            return {success: false, data: []};
        }

        await ServerAnalyticsManager.recordMilestone(userID, FunnelMilestoneEnumMap.SignedUp);
        return {success: true, data: []};
    },
    // Without a region, the row keeps the one it has.
    updateLastLogin: async (userID: string, prevLastLoginAt: number, lastRegion?: UserRegion): Promise<void> =>
    {
        // No cache invalidation here: it would evict users mid-login, which is why getLoginCount reads either copy
        // alike. loginCount counts distinct logins (gap >= LOGIN_COUNT_MIN_GAP_MS), not requests.
        const isDistinctLogin = startsLogin(prevLastLoginAt);
        await new DBQuery<DBRow>()
            .update(COLLECTION_USERS)
            .noInvalidate()
            .set({
                lastLoginAt: Date.now(),
                ...(isDistinctLogin ? {loginCount: FieldValue.increment(1)} : {}),
                ...(lastRegion != undefined ? {lastRegion} : {}),
            })
            .where("id", "==", userID)
            .run();

        // Distinct login (a day's gap) counts as a return, never a refresh.
        if (isDistinctLogin)
            await ServerAnalyticsManager.recordReturnVisit(userID);
    },
    // The login a visit now belongs to, by its row as read before updateLastLogin or after it: the visit that starts a
    // login is counted in, whether or not its update has been written yet.
    getLoginCount: (dbUser: DBUser): number =>
    {
        return (dbUser.loginCount ?? 0) + (startsLogin(dbUser.lastLoginAt) ? 1 : 0);
    },
    // Deletes the anonymous guests (see AnonymousGuestUtil) inactive for longer than their tier allows, but for any
    // connected now: a page's last load dates a session, which can go on for days. How many it deleted.
    deleteStaleGuestsByTier: async (phase: number, isConnected: (userID: string) => boolean): Promise<number> =>
    {
        const stale = await DBUserUtil.findStaleUsersByTier(UserTypeEnumMap.Guest, phase);
        if (stale == undefined)
            return 0;
        return await deleteGuestsStillStale(stale.map(dbUser => dbUser.id as string).filter(userID => !isConnected(userID)),
            Date.now() - GUEST_MAX_AGE_BY_TIER_PHASE[phase]);
    },
    // Users of the type inactive for longer than their engagement tier allows (see GUEST_MAX_AGE_BY_TIER_PHASE);
    // undefined if the query failed.
    findStaleUsersByTier: async (userType: UserType, phase: number): Promise<DBUser[] | undefined> =>
    {
        const cutoffTime = Date.now() - GUEST_MAX_AGE_BY_TIER_PHASE[phase];

        const selectResult = await new DBQuery<DBUser>()
            .select()
            .from(COLLECTION_USERS)
            .where("userType", "==", userType)
            .where("lastLoginAt", "<", cutoffTime)
            .run();

        if (!selectResult.success)
        {
            // Log failures (e.g. a missing userType + lastLoginAt composite index) instead of looking healthy.
            LogUtil.log("DBUserUtil.findStaleUsersByTier - stale-user query failed",
                { userType, phase }, "high", "error");
            return undefined;
        }

        // Filter in-memory by tier engagement criteria (loginCount only).
        return selectResult.data.filter(doc => {
            const loginCount = doc.loginCount ?? 0;

            let tierPhase = 0; // 0 = disposable, 1 = casual, 2 = dedicated
            if (loginCount > 3)
                tierPhase = 2;
            else if (loginCount > 1)
                tierPhase = 1;

            return phase == tierPhase && doc.id != undefined;
        });
    },
    // Deletes the guest a sign-in left behind, if the transaction that deletes it still reads an anonymous guest (see
    // AnonymousGuestUtil): one another tab's sign-in made a member meanwhile stays. Whether it deleted it.
    deleteAnonymousGuest: async (userID: string): Promise<boolean> =>
    {
        try
        {
            const db = await FirebaseUtil.getDB();
            const doc = db.collection(COLLECTION_USERS).doc(userID);
            const deleted = await db.runTransaction(async transaction => {
                const stored = (await transaction.get(doc)).data();
                if (stored == undefined || !AnonymousGuestUtil.isAnonymousGuest(stored))
                    return false;
                transaction.delete(doc);
                return true;
            });
            DBCacheUtil.invalidate(COLLECTION_USERS, userID);
            LogUtil.log("DBUserUtil.deleteAnonymousGuest", {userID, deleted}, "low", "info");
            return deleted;
        }
        catch (err)
        {
            LogUtil.log("DBUserUtil.deleteAnonymousGuest failed", {userID, errorMessage: ErrorUtil.getErrorMessage(err)},
                "high", "error");
            return false;
        }
    },
    setAgentKeyHash: async (userID: string, agentKeyHash: string): Promise<DBQueryResponse<DBRow>> =>
    {
        LogUtil.log("DBUserUtil.setAgentKeyHash", {userID}, "low", "info");
        return await new DBQuery<DBRow>()
            .update(COLLECTION_USERS)
            .set({ agentKeyHash })
            .where("id", "==", userID)
            .run();
    },
    fromDBType(dbUser: DBUser): User
    {
        return new User(
            dbUser.id,
            dbUser.userName,
            dbUser.userType,
            dbUser.email,
            dbUser.singlePlayerMode,
            dbUser.lastRoomID ?? "",
            dbUser.ownedRoomID ?? "",
            dbUser.ftue ?? ""
        );
    },
}

// Whether a visit after the last login at that time begins a new one.
function startsLogin(prevLastLoginAt: number | undefined): boolean
{
    return Date.now() - (prevLastLoginAt ?? 0) >= LOGIN_COUNT_MIN_GAP_MS;
}

// Deletes those of the users who are still anonymous guests last seen before the cutoff, each read again in the
// transaction that deletes it: one who has signed in or come back since the sweep found them stays. How many it deleted.
async function deleteGuestsStillStale(userIDs: string[], cutoffTime: number): Promise<number>
{
    const db = await FirebaseUtil.getDB();
    let numDeleted = 0;
    for (let i = 0; i < userIDs.length; i += DB_MAX_WRITES_PER_COMMIT)
    {
        const refs = userIDs.slice(i, i + DB_MAX_WRITES_PER_COMMIT).map(userID => db.collection(COLLECTION_USERS).doc(userID));
        numDeleted += await db.runTransaction(async transaction => {
            const docs = await transaction.getAll(...refs);
            const stale = docs.filter(doc => {
                const stored = doc.data();
                return stored != undefined && AnonymousGuestUtil.isAnonymousGuest(stored) && stored.lastLoginAt < cutoffTime;
            });
            for (const doc of stale)
                transaction.delete(doc.ref);
            return stale.length;
        });
        for (const ref of refs)
            DBCacheUtil.invalidate(COLLECTION_USERS, ref.id);
    }
    return numDeleted;
}

export default DBUserUtil;
