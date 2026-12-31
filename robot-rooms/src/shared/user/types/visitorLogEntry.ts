import VisitedRoom from "./visitedRoom";

// Something a user did, for admins alone to read (see VisitorLogUtil), and when, by the server's clock.
type VisitorLogEntry = {at: number} & (
    {kind: "joined"}
    | {kind: "exited"}
    // null for no room: where they come from as they join the game, and where they go as they exit it.
    | {kind: "roomChange", from: VisitedRoom | null, to: VisitedRoom | null}
    // Links are written as MessageLinkUtil has them, address and all. A recipient without a name has "".
    | {kind: "chat", text: string, recipients: {name: string, kind: "NPC" | "pet" | "player"}[]}
);

export default VisitorLogEntry;
