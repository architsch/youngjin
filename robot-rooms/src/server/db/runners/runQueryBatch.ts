import FirebaseUtil from "../../networking/util/firebaseUtil";
import DBQuery from "../types/dbQuery";
import DBQueryResponse from "../types/dbQueryResponse";
import { DBRow } from "../types/row/dbRow";
import LogUtil from "../../../shared/system/util/logUtil";
import ErrorUtil from "../../../shared/system/util/errorUtil";
import LatencySimUtil from "../../system/util/latencySimUtil";
import { DB_MAX_WRITES_PER_COMMIT } from "../../system/serverConstants";

export default async function runQueryBatch<T extends DBRow>(
    queries: DBQuery<T>[]
): Promise<DBQueryResponse<T>>
{
    try {
        await LatencySimUtil.simulateDBLatency();
        const db = await FirebaseUtil.getDB();
        for (let i = 0; i < queries.length; i += DB_MAX_WRITES_PER_COMMIT)
        {
            const batch = db.batch();
            const chunk = queries.slice(i, i + DB_MAX_WRITES_PER_COMMIT);
            for (const query of chunk)
            {
                if (!query.docId)
                    throw new Error("runQueryBatch :: Each query must target a specific document (where id == ...).");

                query._beginWrite(query.docId);

                const docRef = db.collection(query.tableId).doc(query.docId);
                switch (query.type)
                {
                    case "update":
                        batch.update(docRef, query.columnValues);
                        break;
                    case "delete":
                        batch.delete(docRef);
                        break;
                    default:
                        throw new Error(`runQueryBatch :: Unsupported query type "${query.type}". Only "update" and "delete" are supported.`);
                }
            }
            await batch.commit();
        }
        LogUtil.log(`DB Batch Query Succeeded (numQueries = ${queries.length})`, {}, "medium");
        return { success: true, data: [] };
    }
    catch (err) {
        LogUtil.log("DB Batch Query Error", {errorMessage: ErrorUtil.getErrorMessage(err)}, "high", "error");
        return { success: false, data: [] };
    }
    finally {
        for (const query of queries)
            query._endWrites();
    }
}
