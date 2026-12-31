import Vec3 from "../../math/types/vec3";
import ChatTask from "./chatTask";
import { PetAction } from "./petAction";
import { PetEditKind } from "./petEditKind";
import PetEditSite from "./petEditSite";
import { FaceExpression } from "./faceExpression";
import { PetFrightCause } from "./petFrightCause";
import PetIdentity from "./petIdentity";
import PetLine from "./petLine";
import PetNeeds from "./petNeeds";
import PetNotice from "./petNotice";
import { PetSpeechTone } from "./petSpeechTone";
import PetTask from "./petTask";
import { PetUpset } from "./petUpset";

// A pet as its behavior has it, wherever it is played (see PetBehaviorUtil). Times are whoever plays it's own clock, in
// milliseconds.
type PetBehavior = {
    objectId: string,
    // Whose it is (see PetOwnerUtil.getOwnerUserID): nobody's ("") for one the room keeps.
    ownerUserID: string,
    identity: PetIdentity,
    needs: PetNeeds,
    // Where its feet are and the way it looks across the floor (see NpcFacingUtil), as whoever plays it last moved it.
    at: Vec3,
    facing: number,

    // What it is doing, since when, and until when if that ends by itself; and what it is about (see PetShownState).
    action: PetAction,
    actionSince: number,
    actionUntil: number,
    targetId: string,
    // Out of health: nothing is left to play.
    dead: boolean,

    // Its way: the points of the floor still to go to, the next first, and how fast; counted up each time it sets off
    // another way, so that whoever plays it can tell. backingOff: it goes there without turning to it. standFacing: the
    // way it turns to while it stands, if any.
    path: Vec3[],
    speed: number,
    pathRevision: number,
    // The share of its speed it goes at for whoever has it in front of them (see NpcPaceUtil).
    facedPace: number,
    // Where the way it last set off on ends, by which a way set again is told from another (see PetBehaviorUtil).
    pathEnd: Vec3 | undefined,
    backingOff: boolean,
    standFacing: number | undefined,
    // Whether it stands turning to its way before it goes on, and the way that lies; and whether the next point of its
    // way is a drop from the last, which it is at only once it has come down (see PetBehaviorUtil.steer).
    turning: boolean,
    wayFacing: number | undefined,
    dropping: boolean,
    // Where and when it last got anywhere on its way, by which it gives a way up; and whether it has just done so.
    progressFrom: Vec3,
    progressAt: number,
    stuck: boolean,

    // What it says, how that is colored, until when it is still being read (which paces what it does), until when it
    // stays up, and whom it is said to: a person's player object, or "" for nobody in particular.
    saying: string,
    tone: PetSpeechTone,
    sayingUntil: number,
    bubbleUntil: number,
    addressee: string,
    // The face it shows, which follows from the rest: the mood of what it says or does (see PetLine) until a time, the
    // face its last line was said with, if any, until another or for as long as what that line set it about, and a start
    // it gives until a third. Likewise whether it hops: in a panic, and for joy until a time.
    expression: FaceExpression,
    mood: number,
    moodUntil: number,
    feeling: {expression: FaceExpression, until: number, task: PetTask | undefined} | undefined,
    startledUntil: number,
    excited: boolean,
    joyUntil: number,
    // How many times it has struck what it attacks (see PetShownState.hits).
    hits: number,

    // When it may next do each of the things it does of its own accord.
    nextWanderAt: number,
    nextFollowAt: number,
    nextTalkAt: number,
    nextRemarkAt: number,
    nextEditRemarkAt: number,
    nextHugAt: number,
    nextAttackAt: number,
    nextPersonRemarkAt: number,
    nextNeedWordsAt: number,
    nextRompAt: number,
    nextPlayAt: number,
    // Likewise of what falls in the room: when it next makes something of it, and when it next looks whether to get out
    // from under it.
    nextWeatherAt: number,
    nextShelterAt: number,
    // Until when it begins none of those of its own accord, having just been at one.
    quietUntil: number,
    // Until when it may still be on its way into the room, doing nothing else (see PetBehaviorUtil.enter); 0 once it is
    // in.
    enteringUntil: number,
    // What has happened to it that it is still to react to (see PetNotice).
    notices: PetNotice[],

    // A chat with another pet: which, how many of its lines have been said, whether this one began it, when it speaks
    // next (once the last line has been read), and when it gives up waiting on the other.
    topic: number,
    turn: number,
    talkStarter: boolean,
    talkNextAt: number,
    talkDeadline: number,
    // Whom it last chatted with, whose asking it passes over until then: one whose own player has stopped playing it goes
    // on asking for good.
    talkedWith: string,
    talkedWithUntil: number,
    // The pet that asks it to chat, and when it takes that up.
    invitation: {byId: string, due: number} | undefined,
    // An attack: whether it is closing in (or backing off for another go), and until when it backs off.
    charging: boolean,
    backOffUntil: number,
    // A hug: until when it keeps by them, once it has reached them.
    pressUntil: number,
    // When it was last attacked, and which pets it has seen attacking, so that it notices one begin; and the pet that
    // has just set on it, with when it starts at that.
    lastAttackedAt: number,
    seenAttacking: {[objectId: string]: boolean},
    setOn: {byId: string, due: number} | undefined,
    // Where what last frightened it was, which it runs from, and what it was.
    frightAt: Vec3 | undefined,
    frightCause: PetFrightCause,
    // Its last spell of bouncing in a fan's wind that holds it up where it stands: how many times it has come down and
    // gone up again, of how many it lets itself, whether it was on its way down at its height when last seen bouncing,
    // and when that was; until when it may bounce at most (see PetBehaviorUtil); and when it last looked for a way out
    // of it.
    windSpell: {bounces: number, wanted: number, falling: boolean, y: number, seenAt: number, until: number,
        triedAt: number} | undefined,
    // Whom it keeps to for now (see PetCompanion), by their user's id: until when before it thinks again, and who else
    // was about to keep to as it chose, any other coming to be about having it think again.
    companion: {userID: string, until: number, among: string[]} | undefined,
    // Whether whoever it keeps to was farther off than it lets them be when it last looked.
    strayed: boolean,
    // Where people have lately been building, by whose doing it was ("" for someone it doesn't know); and, watching one of
    // them at it, whom, whether it has had its first word on it yet, whether it is on its way there from afar, whether it
    // has looked for where to watch from since it came near, the last of their doings it has reacted to, when it next
    // looks for where to see it from, reacts and has a word, and until when it romps about where it watches from.
    editSites: {[userID: string]: PetEditSite},
    watch: {userID: string, arrived: boolean, approaching: boolean, placed: boolean, seenAt: number, nextMoveAt: number,
        nextReactionAt: number, nextWordAt: number, rompUntil: number, rompFrom: Vec3} | undefined,
    // A happy moment that may yet set it romping about for joy, until then; where a romp began; and whether it is one in
    // the rain or snow, which keeps to where that comes down.
    gleeUntil: number,
    rompFrom: Vec3 | undefined,
    rompInWeather: boolean,
    // A game with another pet (see PetAction): until when it plays at most, whether it began it, whether the other has
    // taken it up, since when the other has shown no part in it; in a chase, whether the other was last seen chasing it,
    // until when it stands having been caught, when it next looks again for where to run or how to get to the other, and
    // until when, having just begun to give chase, it may not catch it yet; in a dance, when it next moves, which move it
    // is at, and how many quarter turns of a spin are left.
    game: {until: number, began: boolean, joined: boolean, missedSince: number | undefined, partnerChased: boolean,
        caughtUntil: number, nextMoveAt: number, noTagUntil: number, move: number, spins: number} | undefined,
    // Another pet asking it to play, when it takes that up, and whether it will; and whom it last played with, whose asking
    // it passes over until then.
    playInvitation: {byId: string, due: number, accepted: boolean} | undefined,
    playedWith: string,
    playedWithUntil: number,
    // Where its feet were bound the last few times it went somewhere by itself, the latest last: the places it knows.
    visited: Vec3[],
    // Something someone has just done near it, which it means to say a word on, from when it has taken it in until then,
    // with where they watch it from, if that is known; and once it has set off to say it, where the thing is, its word,
    // and until when it may still be on its way there.
    pendingEdit: {kind: PetEditKind, at: Vec3, byUserID: string, viewFrom: Vec3 | undefined, from: number,
        until: number} | undefined,
    editVisit: {at: Vec3, line: PetLine, until: number} | undefined,
    // Who has just said its name, whom it means to go to, likewise; and, once it has got to them, until when it stays.
    calledBy: {userID: string, from: number, until: number} | undefined,
    stayUntil: number,
    // Those who have just spoken to it, or the one typing it a line, by their player's object, in the order it turns to
    // them: from when it has taken that in, until when it still means to turn to them, how long it then stands waiting on
    // them, and its answer to them, if that has come by then. Its answer to whoever it is turned to, still to be said, with
    // what that sets it about, if anything. And when it last answered anyone.
    heard: {personObjectId: string, from: number, until: number, wait: number, reply: PetBehavior["reply"]}[],
    reply: {line: PetLine, task: ChatTask | undefined} | undefined,
    answeredAt: number,
    // Whoever it is waiting on as they type it a line, by their player's object, while it owes them no answer (see
    // PetBehaviorUtil.getTypist).
    typist: string | undefined,
    // Turned to someone, until when nothing else takes it from them (Infinity while it owes them an answer, then till that
    // has been read); and the most pressing of the fight, the fright or the sleep that talk keeps it from, if any.
    talkHeldUntil: number,
    heldFrom: PetAction | undefined,
    // In a fight or a fright, or just woken, as it last showed (see PetShownState.upset).
    upset: PetUpset,
    // What an answer of its own has set it about, if anything (see PetTask).
    task: PetTask | undefined,
    // A helper or another pet that has come up to it with a word (see PetBehaviorUtil.answerVisitor): which, where it
    // stood, its word back to them, when it says that, whether it has, and until when it stands turned to them.
    visit: {byId: string, at: Vec3, line: PetLine, due: number, said: boolean, until: number} | undefined,
    // How far off whoever it is turned to may go before it leaves them (see PetBehaviorUtil).
    chatReach: number,
    // Whether what it asks for next, when it has two things to ask for, is a battery.
    asksForBatteryNext: boolean,
};

export default PetBehavior;
