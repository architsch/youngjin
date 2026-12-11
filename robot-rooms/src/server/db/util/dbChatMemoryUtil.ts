import { FieldPath, FieldValue } from "firebase-admin/firestore";
import FirebaseUtil from "../../networking/util/firebaseUtil";
import LogUtil from "../../../shared/system/util/logUtil";
import ErrorUtil from "../../../shared/system/util/errorUtil";
import { COLLECTION_USERS } from "../../system/serverConstants";
import runQueryVersionMigration from "../runners/runQueryVersionMigration";
import DBQuery from "../types/dbQuery";
import DBUser from "../types/row/dbUser";
import DBUserVersionMigration from "../types/versionMigration/dbUserVersionMigration";
import DBCacheUtil from "./dbCacheUtil";
import DBRowIdentityUtil from "./dbRowIdentityUtil";
import DBUserUtil from "./dbUserUtil";

const FIELD = "chatMemory";

// What helpers and pets remember of a user, in their row's "chatMemory" map (see ChatMemoryUtil). Each text is written
// by its own path, in a transaction, so that a write neither touches the texts it doesn't name nor depends on what was
// last read of the map. Every entry point swallows errors, so a talk is never interrupted.
const DBChatMemoryUtil =
{
    // Every text the user's row keeps, by its key. Undefined if the row couldn't be read, which is not an empty memory:
    // nothing may then be written over what it still keeps.
    load: async (userID: string): Promise<{[key: string]: string} | undefined> =>
    {
        const result = await DBUserUtil.lookUpUserById(userID);
        if (!result.success || result.data.length == 0)
            return undefined;
        const stored = result.data[0].chatMemory ?? {};
        return Object.fromEntries(Object.entries(stored).filter(([, text]) => typeof text == "string"));
    },
    // Writes the texts given, each under its key, and removes those given as undefined. False if it couldn't be written.
    save: async (userID: string, texts: {[key: string]: string | undefined}): Promise<boolean> =>
    {
        const keys = Object.keys(texts);
        if (keys.length == 0)
            return true;
        try
        {
            const db = await FirebaseUtil.getDB();
            const doc = db.collection(COLLECTION_USERS).doc(userID);
            await db.runTransaction(async transaction => {
                const stored = (await transaction.get(doc)).data();
                if (stored == undefined)
                    throw new Error("The user's row doesn't exist");
                // A row not migrated yet is migrated with it (see DBPetUtil.savePets).
                if (stored.version !== DBUserVersionMigration.length)
                {
                    const migrated = await runQueryVersionMigration(new DBQuery<DBUser>().update(COLLECTION_USERS),
                        DBRowIdentityUtil.fromDocument(stored, userID));
                    transaction.set(doc, DBRowIdentityUtil.forStorage(migrated), {merge: false});
                }
                const [first, ...rest] = keys;
                transaction.update(doc, new FieldPath(FIELD, first), texts[first] ?? FieldValue.delete(),
                    ...rest.flatMap(key => [new FieldPath(FIELD, key), texts[key] ?? FieldValue.delete()]));
            });
            DBCacheUtil.invalidate(COLLECTION_USERS, userID);
            return true;
        }
        catch (err)
        {
            LogUtil.log("DBChatMemoryUtil - failed to save a user's chat memory",
                {userID, keys: keys.length, errorMessage: ErrorUtil.getErrorMessage(err)}, "high", "error");
            return false;
        }
    },
}

export default DBChatMemoryUtil;
