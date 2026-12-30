import Vec3 from "../../math/types/vec3";
import BehaviorPrefs from "./behaviorPrefs";
import HelperTask from "./helperTask";

// A helper as its behavior has it, wherever it is played (see HelperBehaviorUtil). Its home is where it was put; where it
// is, the way it faces and what it says are shown, and never kept.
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
    // As shown (see NpcFacingUtil): the way it faces, and how far up its head looks (below zero, down).
    facing: number,
    pitch: number,
    saying: string,
    // Whom those words are for, by user id: nobody, for its words to another helper or a pet.
    spokenTo: string[],
    // Whose line those words answer, by user id: "" for words that answer nobody (a greeting, a word about a task).
    sayingTo: string,
    // Floor points still to walk, the next first: each a grid vertex, but for home at the end of a way there. The vertex
    // that way was found from, if it was. What the walk is for, and since when it has stood blocked on its way, if it has.
    path: Vec3[],
    pathFrom: Vec3 | undefined,
    walk: "wander" | "home" | "meet" | "task",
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
    // What it has still to say, bubble by bubble, whom each is for, and whether it is an answer.
    bubbles: {text: string, to: string[], answer: boolean}[],
    nextBubbleAt: number,
};

export default HelperBehavior;
