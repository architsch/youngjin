import FirebaseUtil from "../../networking/util/firebaseUtil";
import ErrorUtil from "../../../shared/system/util/errorUtil";
import LogUtil from "../../../shared/system/util/logUtil";
import BlacklistedUser from "../../../shared/user/types/blacklistedUser";
import { COLLECTION_SERVER_STATE } from "../../system/serverConstants";

const MAINTENANCE_DOC_ID = "maintenance";
const BLACKLIST_DOC_ID = "blacklist";

// What the server keeps of itself, a document for each thing, so that a restart or a deployment doesn't forget it.
const DBServerStateUtil =
{
    // Whether an admin has the game shut (see MaintenanceUtil). Undefined if it couldn't be read.
    isUnderMaintenance: async (): Promise<boolean | undefined> =>
    {
        try
        {
            const db = await FirebaseUtil.getDB();
            const doc = await db.collection(COLLECTION_SERVER_STATE).doc(MAINTENANCE_DOC_ID).get();
            return doc.data()?.on === true;
        }
        catch (err)
        {
            LogUtil.log("DBServerStateUtil - failed to read whether the game is shut",
                {errorMessage: ErrorUtil.getErrorMessage(err)}, "high", "error");
            return undefined;
        }
    },
    // False if it couldn't be written.
    setUnderMaintenance: async (on: boolean): Promise<boolean> =>
    {
        try
        {
            const db = await FirebaseUtil.getDB();
            await db.collection(COLLECTION_SERVER_STATE).doc(MAINTENANCE_DOC_ID).set({on, updatedAt: Date.now()});
            return true;
        }
        catch (err)
        {
            LogUtil.log("DBServerStateUtil - failed to keep whether the game is shut",
                {on, errorMessage: ErrorUtil.getErrorMessage(err)}, "high", "error");
            return false;
        }
    },
    // Whom admins have barred from the game (see BlacklistUtil). Undefined if it couldn't be read.
    getBlacklist: async (): Promise<BlacklistedUser[] | undefined> =>
    {
        try
        {
            const db = await FirebaseUtil.getDB();
            const doc = await db.collection(COLLECTION_SERVER_STATE).doc(BLACKLIST_DOC_ID).get();
            return doc.data()?.users ?? [];
        }
        catch (err)
        {
            LogUtil.log("DBServerStateUtil - failed to read the blacklist",
                {errorMessage: ErrorUtil.getErrorMessage(err)}, "high", "error");
            return undefined;
        }
    },
    // False if it couldn't be written.
    setBlacklist: async (users: BlacklistedUser[]): Promise<boolean> =>
    {
        try
        {
            const db = await FirebaseUtil.getDB();
            await db.collection(COLLECTION_SERVER_STATE).doc(BLACKLIST_DOC_ID).set({users, updatedAt: Date.now()});
            return true;
        }
        catch (err)
        {
            LogUtil.log("DBServerStateUtil - failed to keep the blacklist",
                {count: users.length, errorMessage: ErrorUtil.getErrorMessage(err)}, "high", "error");
            return false;
        }
    },
}

export default DBServerStateUtil;
