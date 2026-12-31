import VisitorLogEntry from "../../../shared/user/types/visitorLogEntry";

// Part of something a user did, as VisitorLogWordsUtil words it, and what it tells, which its color goes by.
export default interface VisitorLogPart
{
    text: string;
    kind: "time" | VisitorLogEntry["kind"] | "room" | "roomDesc" | "recipient" | "message" | "plain";
}
