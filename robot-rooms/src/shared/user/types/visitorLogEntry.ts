import VisitedRoom from "./visitedRoom";

// Something a user did, for admins alone to read (see VisitorLogUtil), and when, by the server's clock.
type VisitorLogEntry = {at: number} & (
    // The first room they came into, null while they have come into none.
    {kind: "joined", room: VisitedRoom | null}
    | {kind: "exited"}
    | {kind: "roomChange", from: VisitedRoom, to: VisitedRoom}
    // Links are written as MessageLinkUtil has them, address and all. Whoever has no name has "".
    | {kind: "chat", text: string, recipients: {name: string, kind: "NPC" | "pet" | "player"}[]}
    // What the model had a helper or a pet answer them, or the fixed words it said where no such answer could be had.
    | {kind: "reply" | "standIn", text: string, speaker: {name: string, kind: "NPC" | "pet"}}
);

export default VisitorLogEntry;
