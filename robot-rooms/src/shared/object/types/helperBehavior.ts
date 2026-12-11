import Vec3 from "../../math/types/vec3";
import BehaviorPrefs from "./behaviorPrefs";
import { FaceExpression } from "./faceExpression";
import HelperSmallTalk from "./helperSmallTalk";
import HelperTask from "./helperTask";

// A helper as its behavior has it, wherever it is played (see HelperBehaviorUtil). Its home is where it was put; where it
// is, the way it faces, what it says and the face it shows are shown, and never kept.
type HelperBehavior = {
    // Its NPC, by its object's id.
    objectId: string,
    // As an admin set them: its name, and how it is played.
    name: string,
    prefs: BehaviorPrefs,
    home: Vec3,
    homeQuarterTurns: number,
    at: Vec3,
    // How far over its floor it is shown, mid-hop (see HelperBehaviorUtil.getShownAt).
    lift: number,
    // As shown (see NpcFacingUtil).
    facing: number,
    saying: string,
    // Floor points still to walk, the next first: each a grid vertex, but for home at the end of a way there. The vertex
    // that way was found from, if it was. What the walk is for, and since when it has stood blocked on its way, if it has.
    path: Vec3[],
    pathFrom: Vec3 | undefined,
    walk: "wander" | "home" | "meet" | "see" | "task",
    blockedSince: number | undefined,
    // What an answer of its own has set it about, if anything.
    task: HelperTask | undefined,
    // Whom it talks with, whom it looks at, and since when.
    talkingWith: string[],
    talkingSince: number,
    // Still until then, after it was moved or let go of.
    frozenUntil: number,
    // When it next wanders off, and when it heads home again once away.
    nextWanderAt: number,
    returnHomeAt: number,
    // When it last spoke with someone, or was spoken to (or typed to).
    lastTalkAt: number,
    // Whom it is thinking of an answer to, and whom it stands waiting on as they type it a line.
    answering: string | undefined,
    waitingFor: string | undefined,
    // Whether it is shown thinking of an answer (see Thinking): from when it hears a line until it says its answer,
    // or has none to say.
    thinking: boolean,
    // What it has still to say, bubble by bubble, whom each is for, whether it is an answer, and the face it is said with,
    // if any.
    bubbles: {text: string, to: string[], answer: boolean, face?: FaceExpression}[],
    nextBubbleAt: number,
    // As shown. The face a bubble was said with lasts until then, or for as long as what an answer it came with set it
    // about.
    face: FaceExpression,
    feeling: {expression: FaceExpression, until: number, task: HelperTask | undefined} | undefined,
    // The chat it is having with another helper, if it is, and when it may begin another.
    smallTalk: HelperSmallTalk | undefined,
    nextSmallTalkAt: number,
    // The thing it has gone to look at, if it has: where the thing was when it set off, the point it faces, what it says
    // of it and with what face, when it says it (none while still on its way), and whether it has. When it may go and
    // look at another.
    sight: {objectId: string, at: Vec3, point: Vec3, remark: string, face: FaceExpression | undefined,
        saysAt: number | undefined, said: boolean} | undefined,
    nextSightAt: number,
};

export default HelperBehavior;
