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

// The homes a user rents, in their row's "homeRents" (see HomeRentServerUtil).
const DBHomeRentUtil =
{
    // Writes which homes a user rents, and until when, and a change in their dollars with it, as one write: a rent is
    // never paid for and not kept. Only over the rents whoever asks knows them to have (heldRents): a row that holds
    // others was paid into unbeknown to them (by another session of the user's, or a write whose answer was lost), and
    // is left as it is. False if nothing was written. Swallows errors, so gameplay is never interrupted.
    saveRents: async (userID: string, homeRents: HomeRent[], dollarsChange: number,
        heldRents: HomeRent[]): Promise<boolean> =>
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
                if (!areSameRents((migrated ?? stored).homeRents, heldRents))
                    throw new Error("The user's row holds other rents than those they are known to have");
                if (migrated != undefined)
                    transaction.set(doc, DBRowIdentityUtil.forStorage(migrated), {merge: false});
                transaction.update(doc, {homeRents: homeRents.map(rent => ({...rent})), ...((dollarsChange == 0) ? {}
                    : {[`inventory.${InventoryItemTypeEnumMap.Dollar}`]: FieldValue.increment(dollarsChange)})});
            });
            DBCacheUtil.invalidate(COLLECTION_USERS, userID);
            return true;
        }
        catch (err)
        {
            LogUtil.log("DBHomeRentUtil - failed to save a user's rents",
                {userID, homeRents, dollarsChange, errorMessage: ErrorUtil.getErrorMessage(err)}, "high", "error");
            return false;
        }
    },
}

function areSameRents(a: HomeRent[], b: HomeRent[]): boolean
{
    return a.length == b.length && a.every((rent, i) => rent.roomID == b[i].roomID && rent.zoneName == b[i].zoneName
        && rent.rentEndTime == b[i].rentEndTime);
}

export default DBHomeRentUtil;
