import AgentBox from "./agentBox";
import AgentUserContext from "./agentUserContext";

// One of a dev server's fake players (see FakePlayerUtil), and what it is in the middle of.
export default interface FakePlayer
{
    ctx: AgentUserContext;
    // The rooms it moves among, and the seconds until it leaves the one it is in for another.
    roomIDs: string[];
    stay: number;
    // While something it does is under way, which the next thing waits for.
    busy: boolean;
    // Seconds until it does something again.
    rest: number;
    // A wait within what it is doing, and what goes on after it.
    pause?: {left: number, resume: () => void};
    // Seconds there has been nobody real in any room.
    alone: number;
    // Whether it has given itself a look since it came in.
    dressed: boolean;
    // What it built that it has yet to take away again, oldest first, and in which room: blocks by their box, a thing by
    // its id.
    pieces: {roomID: string, box?: AgentBox, objectId?: string}[];
}
