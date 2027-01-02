import VisitedRoom from "../../../shared/user/types/visitedRoom";
import VisitorLogEntry from "../../../shared/user/types/visitorLogEntry";
import VisitorLogPart from "../types/visitorLogPart";
import KstTimeUtil from "./kstTimeUtil";

// Something a user did in words, for an admin to read (see UserDetailsForm).
const VisitorLogWordsUtil =
{
    getParts: (entry: VisitorLogEntry): VisitorLogPart[] =>
    {
        return [{text: `${KstTimeUtil.describe(entry.at)} `, kind: "time"}, ...describe(entry)];
    },
}

function describe(entry: VisitorLogEntry): VisitorLogPart[]
{
    switch (entry.kind)
    {
        case "joined":
            return [{text: "Joined the app", kind: "joined"},
                ...(entry.room == null) ? [] : [plain(" and entered room "), ...describeRoom(entry.room)]];
        case "exited":
            return [{text: "Exited the app", kind: "exited"}];
        case "roomChange":
            return [{text: "Moved", kind: "roomChange"}, plain(" from room "), ...describeRoom(entry.from),
                plain(" to "), ...describeRoom(entry.to)];
        case "chat":
            return [{text: "Sent a chat message", kind: "chat"}, plain(" to "), ...describeRecipients(entry.recipients),
                plain(": "), {text: `"${entry.text}"`, kind: "message"}];
        case "reply":
        case "standIn":
            return [{text: (entry.kind == "reply") ? "Received a reply" : "Received a non-AI reply", kind: entry.kind},
                plain(" from "), ...describeWho(entry.speaker), plain(": "), {text: `"${entry.text}"`, kind: "message"}];
    }
}

function describeRoom({id, desc}: VisitedRoom): VisitorLogPart[]
{
    return [{text: id, kind: "room"}, {text: ` (${desc || "No description"})`, kind: "roomDesc"}];
}

function describeRecipients(recipients: {name: string, kind: string}[]): VisitorLogPart[]
{
    return (recipients.length == 0) ? [plain("(nobody)")]
        : recipients.flatMap((recipient, i) => [...(i > 0) ? [plain(", ")] : [], ...describeWho(recipient)]);
}

function describeWho({name, kind}: {name: string, kind: string}): VisitorLogPart[]
{
    return [{text: name || "(nameless)", kind: "name"}, plain(` (${kind})`)];
}

function plain(text: string): VisitorLogPart
{
    return {text, kind: "plain"};
}

export default VisitorLogWordsUtil;
