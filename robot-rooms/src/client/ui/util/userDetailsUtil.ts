import UserDetailLine from "../types/userDetailLine";
import VisitorLogPart from "../types/visitorLogPart";
import KstTimeUtil from "./kstTimeUtil";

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
    // Both of the form's tabs as text, to be copied: the lines of each, or the words shown in their place.
    toText: (profile: UserDetailLine[] | string, log: VisitorLogPart[][] | string): string =>
    {
        const profileLines = (typeof profile == "string") ? [profile]
            : profile.map(({name, value, depth}) => `${"    ".repeat(depth)}${name}: ${value}`.trimEnd());
        const logLines = (typeof log == "string") ? [log] : log.map(parts => parts.map(({text}) => text).join(""));
        return ["[Profile]", ...profileLines, "", "[Log]", ...logLines].join("\n");
    },
}

function describeValue(name: string, value: unknown): string
{
    if (typeof value == "number" && TIME_FIELD_NAME.test(name))
        return (value > 0) ? KstTimeUtil.describe(value) : NOTHING;
    if (value == undefined || value === "" || typeof value == "object")
        return NOTHING;
    return String(value);
}

export default UserDetailsUtil;
