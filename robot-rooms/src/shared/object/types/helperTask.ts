import Vec3 from "../../math/types/vec3";
import ChatTask from "./chatTask";
import { ChatTellWay } from "./chatTellWay";

// What an answer of its own has set a helper about (see ChatTask, and HelperBehaviorUtil, which plays it), as it goes.
type HelperTask = ChatTask & {
    // Whoever's line set it on it: whom it leads, follows or keeps away from.
    userID: string,
    // When it gives it up, wherever it has got to; none until it begins, once the answer that set it on it is up.
    until: number | undefined,
    // The point it faces once it has gone somewhere, if any (a thing it went to see).
    point: Vec3 | undefined,
    // When it says its remark: once it is there (going, leading), has come up to whom it joins or tells, or stops
    // (following); none before. Whether it has, and whether whoever plays it has had the one it joined or told answer
    // (see takeAddressed).
    saysAt: number | undefined,
    said: boolean,
    answered: boolean,
    // Telling: whether it can go to them, once it has looked (see ChatTellUtil); where it can't, it says so instead.
    way: ChatTellWay | undefined,
    // Where the way it last found ends (none once it stood by, or waited), when it next looks for one, how near what it
    // goes to it has yet looked for one from, and how many times since it got nearer its way was cut short.
    goal: Vec3 | undefined,
    nextPlanAt: number,
    nearest: number,
    failedPlans: number,
    // Leading: whether it stands waiting for whoever it leads, when it may next call them on, when it next looks back at
    // them as it goes, and until when it does.
    waiting: boolean,
    nextCallAt: number,
    nextGlanceAt: number,
    glanceUntil: number,
    // Hopping: since when.
    hopsFrom: number | undefined,
    // Running about: where it began, which it keeps near.
    from: Vec3,
};

export default HelperTask;
