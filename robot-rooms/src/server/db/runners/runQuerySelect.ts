import * as admin from "firebase-admin";
import DBQuery from "../types/dbQuery";
import DBQueryResponse from "../types/dbQueryResponse";
import { DBRow } from "../types/row/dbRow";
import runQueryVersionMigration from "./runQueryVersionMigration";
import LogUtil from "../../../shared/system/util/logUtil";
import DBCacheUtil from "../util/dbCacheUtil";
import DBMigrationWriteBackUtil from "../util/dbMigrationWriteBackUtil";
import DBRowIdentityUtil from "../util/dbRowIdentityUtil";
import MigratedDocRewrite from "../types/migratedDocRewrite";

export default async function runQuerySelect<T extends DBRow>(
    dbQuery: DBQuery<T>,
    docRef: admin.firestore.DocumentReference | undefined,
    collectionQuery: admin.firestore.Query
): Promise<DBQueryResponse<T>>
{
    let data: T[] = [];
    const readAt = performance.now();

    // (A cached document never gets here; see DBQuery.run.)
    if (docRef) // Access a single document by its ID
    {
        const doc = await docRef.get();
        if (doc.exists)
        {
            const docData = doc.data();
            if (!docData)
            {
                LogUtil.log(`DB Query Failed - doc.data() not found (docId = ${doc.id})`, dbQuery.getStateAsObject(), "high", "error");
                return { success: false, data: [] };
            }
            DBRowIdentityUtil.fromDocument(docData, doc.id);

            const originalVersion = docData.version;
            const newDocData = await runQueryVersionMigration(dbQuery, docData);
            if (newDocData.version !== originalVersion)
            {
                // Write back the updated data to the DB (Note: This is a fire-and-forget operation. Don't await, don't block the read)
                DBMigrationWriteBackUtil.writeBack(docRef.firestore, [{ ref: docRef, originalVersion, newDocData }]);
            }
            data.push(newDocData as T);
        }
    }
    else // Access multiple documents
    {
        const querySnapshot = await collectionQuery.get();
        const docs = dbQuery.newestFirstCommand
            ? [...querySnapshot.docs].sort(compareNewestFirst)
            : querySnapshot.docs;
        const versionMigratedDocRewrites: MigratedDocRewrite[] = [];

        const migrated = await Promise.all(docs.map(async (doc: admin.firestore.QueryDocumentSnapshot) => {
            if (!doc.exists)
                return null;
            let docData = doc.data();
            if (!docData)
            {
                LogUtil.log(`DB Query Failed - doc.data() not found (docId = ${doc.id})`, dbQuery.getStateAsObject(), "high", "error");
                return null;
            }
            DBRowIdentityUtil.fromDocument(docData, doc.id);
            const originalVersion = docData.version;
            const newDocData = await runQueryVersionMigration(dbQuery, docData);
            return { ref: doc.ref, originalVersion, newDocData };
        }));

        for (const entry of migrated)
        {
            if (!entry) continue;
            if (entry.newDocData.version !== entry.originalVersion)
                versionMigratedDocRewrites.push(entry);
            data.push(entry.newDocData as T);
        }

        if (versionMigratedDocRewrites.length > 0)
        {
            // Write back the updated data to the DB (Note: This is a fire-and-forget operation. Don't await, don't block the read)
            DBMigrationWriteBackUtil.writeBack(collectionQuery.firestore, versionMigratedDocRewrites);
        }
    }

    // Cache all returned documents
    for (const row of data)
    {
        if (row.id && typeof row.id === "string")
            DBCacheUtil.set(dbQuery.tableId, row.id, row, readAt);
    }

    LogUtil.log("DB Query Succeeded", dbQuery.getStateAsObject(), "medium");
    return { success: true, data };
}

// By Timestamp's own comparison, which is finer than its milliseconds.
function compareNewestFirst(a: admin.firestore.QueryDocumentSnapshot, b: admin.firestore.QueryDocumentSnapshot): number
{
    if (a.createTime > b.createTime)
        return -1;
    return (a.createTime < b.createTime) ? 1 : 0;
}