import FirebaseUtil from "../../networking/util/firebaseUtil";
import ErrorUtil from "../../../shared/system/util/errorUtil";
import LogUtil from "../../../shared/system/util/logUtil";
import { COLLECTION_SERVER_STATE } from "../../system/serverConstants";

const MAINTENANCE_DOC_ID = "maintenance";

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
}

export default DBServerStateUtil;
