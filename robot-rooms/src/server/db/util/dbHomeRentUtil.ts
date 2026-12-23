import { FieldValue } from "firebase-admin/firestore";
import FirebaseUtil from "../../networking/util/firebaseUtil";
import LogUtil from "../../../shared/system/util/logUtil";
import ErrorUtil from "../../../shared/system/util/errorUtil";
import { InventoryItemTypeEnumMap } from "../../../shared/inventory/types/inventoryItemType";
import HomeRent from "../../object/types/homeRent";
import { COLLECTION_USERS } from "../../system/serverConstants";
import runQueryVersionMigration from "../runners/runQueryVersionMigration";
import DBQuery from "../types/dbQuery";
import DBUser from "../types/row/dbUser";
import DBUserVersionMigration from "../types/versionMigration/dbUserVersionMigration";
import DBCacheUtil from "./dbCacheUtil";
import DBRowIdentityUtil from "./dbRowIdentityUtil";

// The home a user rents, in their row's "homeRent" (see HomeRentServerUtil).
const DBHomeRentUtil =
{
    // Writes which home a user rents, and until when, and a change in their dollars with it, as one write: a rent is
    // never paid for and not kept. Only over the rent whoever asks knows them to have (heldRent): a row that holds
    // another was paid into unbeknown to them (by another session of the user's, or a write whose answer was lost), and
    // is left as it is. False if nothing was written. Swallows errors, so gameplay is never interrupted.
    saveRent: async (userID: string, homeRent: HomeRent, dollarsChange: number,
        heldRent: HomeRent | undefined): Promise<boolean> =>
    {
        try
        {
            const db = await FirebaseUtil.getDB();
            const doc = db.collection(COLLECTION_USERS).doc(userID);
            await db.runTransaction(async transaction => {
                const stored = (await transaction.get(doc)).data();
                if (stored == undefined)
                    throw new Error("The user's row doesn't exist");
                // A row not migrated yet is migrated with it (see DBPetUtil.savePets).
                const migrated = (stored.version === DBUserVersionMigration.length) ? undefined
                    : await runQueryVersionMigration(new DBQuery<DBUser>().update(COLLECTION_USERS),
                        DBRowIdentityUtil.fromDocument(stored, userID));
                if (!isSameRent((migrated ?? stored).homeRent, heldRent))
                    throw new Error("The user's row holds another rent than the one they are known to have");
                if (migrated != undefined)
                    transaction.set(doc, DBRowIdentityUtil.forStorage(migrated), {merge: false});
                transaction.update(doc, {homeRent: {...homeRent}, ...((dollarsChange == 0) ? {}
                    : {[`inventory.${InventoryItemTypeEnumMap.Dollar}`]: FieldValue.increment(dollarsChange)})});
            });
            DBCacheUtil.invalidate(COLLECTION_USERS, userID);
            return true;
        }
        catch (err)
        {
            LogUtil.log("DBHomeRentUtil - failed to save a user's rent",
                {userID, homeRent, dollarsChange, errorMessage: ErrorUtil.getErrorMessage(err)}, "high", "error");
            return false;
        }
    },
}

// No rent is the same as an empty one.
function isSameRent(a: HomeRent | undefined, b: HomeRent | undefined): boolean
{
    return (a?.roomID ?? "") == (b?.roomID ?? "") && (a?.zoneName ?? "") == (b?.zoneName ?? "")
        && (a?.rentEndTime ?? 0) == (b?.rentEndTime ?? 0);
}

export default DBHomeRentUtil;
