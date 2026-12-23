import { HOUR_IN_MS } from "../../../shared/system/sharedConstants";
import UserDetailLine from "../types/userDetailLine";

// Korea keeps no daylight saving time.
const KST_OFFSET_MS = 9 * HOUR_IN_MS;

// How the document's times are named, all in milliseconds (see DBUser): createdAt, rentEndTime.
const TIME_FIELD_NAME = /(At|Time)$/;

const NOTHING = "(none)";

// A user's document in words, for an admin to read (see UserDetailsForm): whatever fields it has, by name.
const UserDetailsUtil =
{
    getLines: (fields: object, depth: number = 0): UserDetailLine[] =>
    {
        return Object.entries(fields)
            .sort(([a], [b]) => a.localeCompare(b, undefined, {numeric: true}))
            .flatMap(([name, value]) => {
                if (typeof value != "object" || value == null || Object.keys(value).length == 0)
                    return [{name, value: describeValue(name, value), depth}];
                return [{name, value: "", depth}, ...UserDetailsUtil.getLines(value, depth + 1)];
            });
    },
}

function describeValue(name: string, value: unknown): string
{
    if (typeof value == "number" && TIME_FIELD_NAME.test(name))
        return (value > 0) ? describeTime(value) : NOTHING;
    if (value == undefined || value === "" || typeof value == "object")
        return NOTHING;
    return String(value);
}

function describeTime(timeMs: number): string
{
    return `${new Date(timeMs + KST_OFFSET_MS).toISOString().slice(0, 19).replace("T", " ")} (KST)`;
}

export default UserDetailsUtil;
