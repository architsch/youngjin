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
            return [{text: "Joined the app", kind: "joined"}];
        case "exited":
            return [{text: "Exited the app", kind: "exited"}];
        case "roomChange":
            return [{text: "Changed the room", kind: "roomChange"}, plain(" from "), ...describeRoom(entry.from),
                plain(" to "), ...describeRoom(entry.to)];
        case "chat":
            return [{text: "Sent a chat message", kind: "chat"}, plain(" to "), ...describeRecipients(entry.recipients),
                plain(": "), {text: `"${entry.text}"`, kind: "message"}];
    }
}

function describeRoom(room: VisitedRoom | null): VisitorLogPart[]
{
    return (room == null) ? [plain("(none)")]
        : [{text: room.id, kind: "room"}, {text: ` (${room.desc || "No description"})`, kind: "roomDesc"}];
}

function describeRecipients(recipients: {name: string, kind: string}[]): VisitorLogPart[]
{
    return (recipients.length == 0) ? [plain("(nobody)")] : recipients.flatMap(({name, kind}, i) => [
        ...(i > 0) ? [plain(", ")] : [], {text: name || "(nameless)", kind: "recipient" as const}, plain(` (${kind})`)]);
}

function plain(text: string): VisitorLogPart
{
    return {text, kind: "plain"};
}

export default VisitorLogWordsUtil;
