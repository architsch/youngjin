import Vec3 from "../../math/types/vec3";
import ChatTask from "./chatTask";
import { ChatTellWay } from "./chatTellWay";

// What an answer of its own has set a pet about (see ChatTask, and PetBehaviorUtil, which plays it), as it goes. Times
// are whoever plays it's own clock, in milliseconds.
type PetTask = ChatTask & {
    // Whoever's line set it on it, by their player's object: whom it leads, follows or keeps from, and hugs, where the
    // hug has no target of its own.
    personObjectId: string,
    // From when it is about it (once the answer that set it on it has been read), and when it gives it up.
    from: number,
    until: number,
    // The floor it goes to, once it has looked for it; whether it has got there, or come up to whom it went to; and
    // whether it has said its remark.
    goal: Vec3 | undefined,
    arrived: boolean,
    said: boolean,
    // When it next looks for a way, and how many times it has found none.
    nextMoveAt: number,
    failedWays: number,
    // Leading: whether it stands waiting for whoever it leads, and when it may next call them on.
    waiting: boolean,
    nextCallAt: number,
    // Telling: whether it can go to them, once it has looked (see ChatTellUtil), or looks about for them first; and
    // until when it looks about at most (0 for one that never did).
    way: ChatTellWay | "searching" | undefined,
    searchUntil: number,
};

export default PetTask;
