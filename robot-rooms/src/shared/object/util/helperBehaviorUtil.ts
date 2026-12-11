import Vec3 from "../../math/types/vec3";
import Geometry3DUtil from "../../math/util/geometry3DUtil";
import { HELPER_AGENT_NAME, VOXEL_CELL_SIZE } from "../../system/sharedConstants";
import Voxel from "../../voxel/types/voxel";
import VoxelReach from "../../voxel/types/voxelReach";
import VoxelVertex from "../../voxel/types/voxelVertex";
import VoxelPathUtil from "../../voxel/util/voxelPathUtil";
import VoxelQueryUtil from "../../voxel/util/voxelQueryUtil";
import NpcPersonalityMap from "../maps/npcPersonalityMap";
import ObjectTypeConfigMap from "../maps/objectTypeConfigMap";
import AddObjectSignal from "../types/addObjectSignal";
import BehaviorPrefs from "../types/behaviorPrefs";
import ChatTask from "../types/chatTask";
import { ChatTaskKind, ChatTaskKindEnumMap } from "../types/chatTaskKind";
import { FaceExpression, FaceExpressionEnumMap } from "../types/faceExpression";
import HelperBehavior from "../types/helperBehavior";
import HelperRemarkSubject from "../types/helperRemarkSubject";
import HelperSight from "../types/helperSight";
import HelperSmallTalk from "../types/helperSmallTalk";
import HelperSurroundings from "../types/helperSurroundings";
import HelperTask from "../types/helperTask";
import { ObjectMetadataKeyEnumMap } from "../types/objectMetadataKey";
import LampObjectTypeConfig from "../types/objectTypeConfig/lampObjectTypeConfig";
import MirrorObjectTypeConfig from "../types/objectTypeConfig/mirrorObjectTypeConfig";
import { PLAYER_HEIGHT, PLAYER_RADIUS_XZ } from "../types/objectTypeConfig/playerObjectTypeConfig";
import PetListener from "../types/petListener";
import PetListeners from "../types/petListeners";
import BehaviorPrefsUtil from "./behaviorPrefsUtil";
import CannonStateUtil from "./cannonStateUtil";
import LabelTextUtil from "./labelTextUtil";
import MessageLinkUtil from "./messageLinkUtil";
import NpcFacingUtil from "./npcFacingUtil";
import ObjectObstacleUtil from "./objectObstacleUtil";
import ObjectScaleUtil from "./objectScaleUtil";
import PetBodyUtil from "./petBodyUtil";
import PetOwnerUtil from "./petOwnerUtil";
import QuarterTurnsUtil from "./quarterTurnsUtil";

// How an NPC behaves as a helper, wherever it is played: by the server in a multiplayer room (see HelperAgentUtil), and
// by the browser in a single-player room, which is the browser's alone (see SinglePlayerHelperUtil). Left to itself it
// goes only to places within its wander radius of home (its way there may run past it), keeps a little way off from
// people, walks round blocks and past other helpers, faces whom it talks with, says one thing at a time, each up long
// enough to be read, now and then chats with another helper near it, and now and then goes and looks at something
// placed near it, to say what it thinks of it. An answer of its own may set it about something for a while (see
// startTask), which may take it farther. Its screen shows a face for what it does and says (see faceOn). Whoever plays
// it decides whom it greets (and tells the basics), what it answers, with what face, and what that sets it about, whom
// it stands waiting on as they type it a line, what it says to another helper, and which thing it looks at, and what it
// says of it.

const UP: Vec3 = {x: 0, y: 1, z: 0};
// Someone this near on its own floor (feet within this height of its own) is in earshot.
export const HEARING_DISTANCE = 8;
export const SAME_FLOOR_HEIGHT = 1;
// A helper this little farther off the way a speaker faces than the one most in front of them is as good as faced too,
// and the nearest of those hears them (see pickListener): a helper just behind another in view isn't the one faced.
const FACING_TIE_DEGREES = 10;
// Someone's lines are answered together once they have paused this long.
export const ANSWER_PAUSE_MS = 1500;
// How long a bubble stays before the next, so it can be read: a moment to notice it, then its words at an easy pace, as
// many read English as a second language. The last is taken down once it has been quiet this long.
export const MIN_BUBBLE_MS = 3000;
export const BUBBLE_NOTICE_MS = 1000;
export const BUBBLE_MS_PER_CHAR = 80;
export const BUBBLE_CLEARED_AFTER_MS = 20_000;
// A stroll, in world units a second.
export const WALK_SPEED = 2;
// Where it goes, idly or part of the way to meet someone it answers from farther off than APPROACH_FROM (to stop
// MEETING_DISTANCE short of them), is within its wander radius of home (see BehaviorPrefs). It never walks up closer
// than PERSONAL_SPACE to anyone, so that its bubble keeps in their view.
export const APPROACH_FROM = 5;
export const MEETING_DISTANCE = 3.5;
export const PERSONAL_SPACE = 3;
// Another helper it never stops for, since two that did would wait on each other for good: it passes one up to
// PASSING_LOOKAHEAD ahead HELPER_SPACE off to one side, up to MAX_ASIDE_LANES grid steps off its way, as far as the
// floor there allows (see getAside).
export const HELPER_SPACE = 1;
const PASSING_LOOKAHEAD = 3;
export const MAX_ASIDE_LANES = 2;
// The most of its pace it walks at while it lets another helper walking its way go first (see getStride).
const YIELDING_PACE = 0.5;
// Its ways are planned a cell farther off from people than that, since a step between two vertices just clear of
// someone cuts in closer to them.
export const PLANNED_SPACE = PERSONAL_SPACE + VOXEL_CELL_SIZE;
// Where it wanders to is at least this share of its radius from where it stands. Kept from going there (or home) this
// long, it wanders off at once to somewhere at least REPICK_DISTANCE from there instead, or as far as its radius allows.
export const MIN_WANDER_SHARE = 0.4;
export const BLOCKED_GIVE_UP_MS = 2000;
export const REPICK_DISTANCE = 2 * PERSONAL_SPACE;
// Its way anywhere is looked for out to a walk this many times as long as the farthest it may go, and a little more.
const MAX_DETOUR = 3;
const DETOUR_SLACK = 4;
// Idle at home (or, roaming, wherever it is) between wanders as long as its prefs say (see BehaviorPrefs), and away this
// long before it heads back (or, after a talk, this long after it).
export const WANDER_STAY_MS = [1_000, 8_000];
export const STAY_AFTER_TALK_MS = 30_000;
// Still this long after it was moved somewhere new, or let go of.
export const FROZEN_AFTER_MOVE_MS = 10_000;
const FROZEN_AFTER_RELEASE_MS = 3000;
// Speaking to several at once, it looks at each in turn, this long each.
export const GLANCE_MS = 2000;
// A turn smaller than this isn't shown.
const MIN_TURN_DEGREES = 2;
// Two helpers this near on one floor, in sight of each other at about head height, chat now and then: each first a
// while after it is found, then a while after each chat it begins (or one skipped, see skipUnseen).
export const SMALL_TALK_DISTANCE = 4;
export const FIRST_SMALL_TALK_MS = [45_000, 90_000];
export const SMALL_TALK_INTERVAL_MS = [90_000, 180_000];
const SIGHT_HEIGHT = 0.8 * PLAYER_HEIGHT;
const SIGHT_STEP = 0.25;
// Now and then, in place of a wander, it goes and looks a while at one of the things placed near it, as often with one
// near it as with many: first a while after it is found, then a while after each look (or one skipped, see
// skipUnseen), or a shorter while after finding nothing to look at. It stands this far from the thing (but from
// about its size away, for a thing too large to take in from nearer), in front of one on a wall, looking up or down at
// most this steeply, with nothing between it and the thing at about the height of its eyes. It looks a moment before
// it speaks, and goes on a moment after its words have been read.
const FIRST_SIGHT_MS = [90_000, 210_000];
const SIGHT_INTERVAL_MS = [210_000, 390_000];
const SIGHT_RETRY_MS = 30_000;
// Whoever plays it picks which to look at from this many things at most (see findSights).
export const MAX_SIGHTS = 16;
export const VIEW_DISTANCE = [1.5, 3.5];
export const VIEW_DISTANCE_PER_SIZE = [0.5, 1.2];
export const MOST_VIEW_DEGREES_OFF = 50;
const MOST_VIEW_SLOPE = 1.5;
const SIGHT_QUIET_MS = [1500, 3000];
const SIGHT_AFTER_MS = 1500;
// How far in front of the face a thing rests on it is looked at, so that the face's own block never hides it. Of the
// places to look at a thing from, only this many of the best are tried for a clear sight of it, which bounds the cost
// in a large room of things behind walls.
export const FACE_GAP = 0.1;
const MOST_VIEWS_TRIED = 16;
// Two positions this close are the same place.
const SAME_PLACE = 0.05;
const GUEST_NAME_PATTERN = /^guest-/i;
// What an answer of its own sets it about (see ChatTask) may take it this far from where it stands, whatever its wander
// radius; but one that never wanders keeps to its post, and only hops. It gives each kind up after this long, wherever
// it has got to, and heads home a while after.
export const TASK_RANGE = 40;
export const TASK_MS: {[kind: ChatTaskKind]: number} = {
    [ChatTaskKindEnumMap.Go]: 60_000,
    [ChatTaskKindEnumMap.Lead]: 120_000,
    [ChatTaskKindEnumMap.Join]: 45_000,
    [ChatTaskKindEnumMap.Follow]: 60_000,
    [ChatTaskKindEnumMap.Avoid]: 60_000,
    [ChatTaskKindEnumMap.Hop]: 10_000,
    [ChatTaskKindEnumMap.RunAbout]: 12_000,
};
// Its paces about a task, in world units a second: leading someone, keeping to or away from someone, and running about.
export const LEAD_SPEED = 2.6;
export const FOLLOW_SPEED = 4;
export const RUN_SPEED = 5;
// Leading, it stands and waits for whoever it leads once they are this far behind, calling them on this often
// meanwhile, and goes on once they are this near; as it goes it stops to look back at them this often, this long.
export const LEAD_WAIT_DISTANCE = 7;
export const LEAD_RESUME_DISTANCE = 4.5;
export const LEAD_CALL_INTERVAL_MS = 8000;
export const LEAD_GLANCE_INTERVAL_MS = 4000;
export const LEAD_GLANCE_MS = 800;
// It is where it was going once this near the end of its way there, and as near as it gets once its way there has been
// cut short this many times without bringing it nearer.
export const ARRIVED_WITHIN = 1.25;
export const MOST_FAILED_PLANS = 5;
// Keeping to someone, it looks for its way again this often, and only once they have moved this far from where it was
// going; it stands once this near the place a little way short of them: MEETING_DISTANCE short of a person, and this
// short of a pet or another helper, but never nearer than its ways come to the one or the other.
export const TASK_PLAN_INTERVAL_MS = 1000;
export const FOLLOW_SLACK = 1.5;
export const JOIN_DISTANCE = 2;
export const KEPT_FROM_PERSON = Math.max(MEETING_DISTANCE, PLANNED_SPACE);
export const KEPT_FROM_HELPER = Math.max(JOIN_DISTANCE, HELPER_SPACE);
// A place on another floor counts as this many times farther off than its height above or below.
const FLOOR_WEIGHT = 3;
// Keeping away from someone, it moves off once they are this near, to somewhere at least this far from them.
export const AVOID_DISTANCE = 8;
export const AVOID_KEEP = 11;
// Running about, it keeps within this of where it began, each run at least this long.
export const RUN_RADIUS = 7;
const MIN_RUN = 2.5;
// It hops this high over its floor, this long a hop, this many times.
export const HOP_HEIGHT = 0.7;
export const HOP_MS = 800;
export const TASK_HOPS = 4;
// There, it says its remark after a moment, and is done a while after that has been read.
export const TASK_QUIET_MS = 600;
export const TASK_AFTER_MS = 3000;
// What it says about a task where its answer gave it no words for it: calling on whoever it leads, there with them,
// and leaving whoever it followed.
export const LEAD_CALLS = ["This way!", "Come along, it's this way!", "Still with me? Follow me!"];
export const LEAD_ARRIVALS = ["Here we are!", "This is the place!"];
export const FOLLOW_EXCUSES = ["I should get back to my spot now: someone may be looking for me. See you around!",
    "That was a nice walk! I have to head back to my spot now."];
// What it says back to another helper, or to a pet, that has come up to it with a word (see answerVisitor).
export const VISIT_REPLIES = ["Oh, hello there!", "Hello! Nice of you to come by.", "Good to see you over here!"];
// The face a bubble is said with lasts this long after the bubble has been read.
export const FEELING_LINGER_MS = 4000;

const HelperBehaviorUtil =
{
    // A helper as first found where its NPC stands, some way into its first idle wait already, so that those found
    // together, as a room is loaded or entered, don't idle in step.
    create: (obj: AddObjectSignal, now: number): HelperBehavior =>
    {
        const quarterTurns = QuarterTurnsUtil.getQuarterTurns(obj);
        const prefs = BehaviorPrefsUtil.getObjectPrefs(obj);
        const behavior: HelperBehavior = {objectId: obj.objectId, name: "", prefs,
            home: {...obj.transform.pos}, homeQuarterTurns: quarterTurns, at: {...obj.transform.pos}, lift: 0,
            facing: HelperBehaviorUtil.getFacingPut(quarterTurns), saying: "", path: [], pathFrom: undefined,
            walk: "wander", blockedSince: undefined, task: undefined, talkingWith: [], talkingSince: 0, frozenUntil: 0,
            nextWanderAt: now + randomBetween([0, getIdleTime(prefs)]), returnHomeAt: 0, lastTalkAt: -Infinity,
            answering: undefined, waitingFor: undefined, thinking: false, bubbles: [], nextBubbleAt: 0,
            face: FaceExpressionEnumMap.Neutral, feeling: undefined, smallTalk: undefined, nextSmallTalkAt: now + randomBetween(FIRST_SMALL_TALK_MS), sight: undefined,
            nextSightAt: now + randomBetween(FIRST_SIGHT_MS)};
        HelperBehaviorUtil.takeSettings(behavior, obj, now);
        return behavior;
    },
    // What an admin has set on its NPC (see NpcObjectTypeConfig), taken up as it changes: new idle times at once, in
    // place of the wait it was in.
    takeSettings: (behavior: HelperBehavior, obj: AddObjectSignal, now: number): void =>
    {
        behavior.name = LabelTextUtil.toName(LabelTextUtil.getText(obj));
        const prefs = BehaviorPrefsUtil.getObjectPrefs(obj);
        if (prefs.minIdleTime != behavior.prefs.minIdleTime || prefs.maxIdleTime != behavior.prefs.maxIdleTime)
            behavior.nextWanderAt = now + getIdleTime(prefs);
        behavior.prefs = prefs;
    },
    // Whether an NPC is played as a helper at all, as its personality has it.
    isPlayed: (obj: AddObjectSignal): boolean =>
    {
        return NpcPersonalityMap.isPlayed(BehaviorPrefsUtil.getObjectPrefs(obj).personality);
    },
    // A flush's worth of its life: a step along its way (which waits while it chats, or looks back at whoever it
    // leads), or else a look at whom it talks with; and a step of a hop. Its words in a chat are taken down as soon as
    // the other has answered.
    act: (behavior: HelperBehavior, surroundings: HelperSurroundings, seconds: number, now: number): void =>
    {
        takeDownAnswered(behavior, surroundings);
        hopOn(behavior, surroundings, now);
        const glancing = behavior.task != undefined && now < behavior.task.glanceUntil;
        if (behavior.path.length > 0 && behavior.smallTalk == undefined && !glancing)
            step(behavior, surroundings, seconds, now);
        else if (!surroundings.isHeld())
            look(behavior, surroundings, now);
    },
    // A beat's worth, each second, once whoever plays it has had it greet and answer: its next line in a chat with
    // another helper, or its remark on what it looks at, its next bubble, what an answer set it about, its face, and a
    // wander, unless it waits on something (someone's lines it is to answer, or the words for a remark, see startSight);
    // and a look or a chat come due with nobody to see it is skipped (see skipUnseen).
    beat: (behavior: HelperBehavior, surroundings: HelperSurroundings, now: number, waiting: boolean): void =>
    {
        skipUnseen(behavior, surroundings, now);
        chatOn(behavior, now);
        lookOn(behavior, surroundings, now);
        speakNextBubble(behavior, surroundings, now);
        taskOn(behavior, surroundings, now);
        faceOn(behavior, surroundings, now);
        if (!waiting)
            wander(behavior, surroundings, now);
    },
    // What an answer of its own sets it about, at the line of whoever it answered, in place of anything an answer before
    // did: whether it takes it up. Held, it takes up nothing, and one that never wanders only a hop.
    startTask: (behavior: HelperBehavior, surroundings: HelperSurroundings, task: ChatTask, userID: string,
        now: number): boolean =>
    {
        endTask(behavior, surroundings, now);
        if (task.kind == ChatTaskKindEnumMap.Stop)
            return true;
        const duration = TASK_MS[task.kind];
        if (duration == undefined || surroundings.isHeld()
            || (task.kind != ChatTaskKindEnumMap.Hop && !HelperBehaviorUtil.walksOff(behavior)))
        {
            return false;
        }
        HelperBehaviorUtil.endSmallTalk(behavior);
        dropSight(behavior);
        behavior.path = [];
        behavior.task = {...task, at: (task.at == undefined) ? undefined : {...task.at}, userID, until: undefined,
            point: undefined, saysAt: undefined, said: false, answered: false, goal: undefined, nextPlanAt: now,
            nearest: Infinity, failedPlans: 0, waiting: false, nextCallAt: 0, nextGlanceAt: 0, glanceUntil: 0,
            hopsFrom: undefined,
            from: {...behavior.at}};
        return true;
    },
    // What an answer of its own has set it about, while it is about it: the kind, whose line it came of, and what it
    // goes to or keeps to, by its object's id, if that is a thing of the room.
    getTask: (behavior: HelperBehavior): {kind: ChatTaskKind, userID: string, targetId: string} | undefined =>
    {
        const task = behavior.task;
        return (task == undefined) ? undefined : {kind: task.kind, userID: task.userID, targetId: task.targetId};
    },
    // The one it went up to and is having its word with, by its object's id, for whoever plays it to have that one
    // answer: told once, as that word is up.
    takeAddressed: (behavior: HelperBehavior): string | undefined =>
    {
        const task = behavior.task;
        if (task == undefined || task.kind != ChatTaskKindEnumMap.Join || !task.said || task.answered
            || task.remark.length == 0 || behavior.saying != task.remark)
        {
            return undefined;
        }
        task.answered = true;
        return task.targetId;
    },
    // Its word back, in fixed words, to another helper or a pet that has come up to it with a word, turned to where that
    // one stands; where it is free to say one.
    answerVisitor: (behavior: HelperBehavior, surroundings: HelperSurroundings, visitorAt: Vec3, now: number): void =>
    {
        if (surroundings.isHeld() || HelperBehaviorUtil.isSpeaking(behavior, now))
            return;
        HelperBehaviorUtil.talkWith(behavior, [], now);
        faceToward(behavior, surroundings, visitorAt);
        HelperBehaviorUtil.say(behavior, pickLine(VISIT_REPLIES), [], now, FaceExpressionEnumMap.Happy);
    },
    // Whether an answer may send it walking at all: one that never wanders keeps to its post.
    walksOff: (behavior: HelperBehavior): boolean =>
    {
        return behavior.prefs.wanderRadius > 0;
    },
    // Where it is shown: where it stands, or over that, mid-hop.
    getShownAt: (behavior: HelperBehavior): Vec3 =>
    {
        return {x: behavior.at.x, y: behavior.at.y + behavior.lift, z: behavior.at.z};
    },
    // What a thing placed in a room is, if a helper could go and look at it (see findSights).
    describeThing: (obj: AddObjectSignal): HelperRemarkSubject | undefined =>
    {
        return describeSight(obj);
    },
    // Of the helpers in a room, the one a line is for: one it names, else, of those in earshot of whoever said it (all of
    // them, to one calling for a helper), the one they face, which the way they face decides before nearness does. The
    // room's pets in front of them may hear the line too (see PetListenerUtil), and it is for one of them instead where it
    // names that one and no helper, where that one stood waiting on them as they typed it and still hears them, or where
    // that is the one they face: a line is for one listener, or none.
    pickListener: <T extends HelperBehavior>(helpers: T[], text: string, speaker: Vec3, facing: Vec3,
        pets: PetListeners): {helper: T | undefined, pet: PetListener | undefined} =>
    {
        const named = helpers.find(helper => helper.name.length > 0 && namedIn(text, helper.name));
        if (named != undefined)
            return {helper: named, pet: undefined};
        if (pets.named != undefined)
            return {helper: undefined, pet: pets.named};
        // (One calling for a helper speaks to no pet.)
        const callsForHelper = namedIn(text, HELPER_AGENT_NAME);
        if (pets.waiting != undefined && !callsForHelper)
            return {helper: undefined, pet: pets.waiting};
        const hearing = [
            ...helpers.filter(helper => callsForHelper || HelperBehaviorUtil.isInEarshot(helper, speaker))
                .map(helper => ({helper, pet: undefined, at: helper.at})),
            ...(callsForHelper ? [] : pets.hearing).map(pet => ({helper: undefined, pet, at: pet.at})),
        ].map(listener => ({...listener, off: NpcFacingUtil.getDegreesOff(speaker, facing, listener.at)}));
        const leastOff = Math.min(...hearing.map(({off}) => off));
        const picked = hearing.filter(({off}) => off <= leastOff + FACING_TIE_DEGREES)
            .sort((a, b) => distanceAcross(speaker, a.at) - distanceAcross(speaker, b.at))[0];
        return {helper: picked?.helper, pet: picked?.pet};
    },
    // A line for it, once whoever plays it has kept it to answer: it turns to whoever said it, unless it is still
    // speaking to someone else, and is shown thinking of an answer at once. A chat with another helper ends for it, as
    // does a look at something.
    hear: (behavior: HelperBehavior, surroundings: HelperSurroundings, userID: string, now: number): void =>
    {
        const chatting = behavior.smallTalk != undefined;
        HelperBehaviorUtil.endSmallTalk(behavior);
        dropSight(behavior);
        behavior.lastTalkAt = now;
        if (chatting || !HelperBehaviorUtil.isSpeaking(behavior, now))
            HelperBehaviorUtil.talkWith(behavior, [userID], now);
        showThinking(behavior, surroundings);
        faceOn(behavior, surroundings, now);
    },
    // Someone typing it a line, as whoever plays it finds (the one it would be for, see pickListener), or nobody: it
    // stands where it is, turning to them as it would to a line, until they say it or stop, and stays a while after, as
    // after a talk. A chat with another helper ends for it, as does a look at something.
    waitFor: (behavior: HelperBehavior, userID: string | undefined, now: number): void =>
    {
        const started = userID != undefined && userID != behavior.waitingFor;
        behavior.waitingFor = userID;
        if (userID == undefined)
            return;
        const chatting = behavior.smallTalk != undefined;
        if (started)
        {
            HelperBehaviorUtil.endSmallTalk(behavior);
            dropSight(behavior);
            behavior.path = [];
        }
        behavior.lastTalkAt = now;
        behavior.returnHomeAt = now + STAY_AFTER_TALK_MS;
        if (chatting || !HelperBehaviorUtil.isSpeaking(behavior, now))
            HelperBehaviorUtil.talkWith(behavior, [userID], now);
    },
    // Whether a player (by its position, at its middle) is near enough on its own floor to be heard, and greeted.
    isInEarshot: (behavior: HelperBehavior, playerPos: Vec3): boolean =>
    {
        return distanceAcross(playerPos, behavior.at) <= HEARING_DISTANCE && onFloorOf(behavior, playerPos);
    },
    // Each thing it says is one bubble, a whole greeting or reply (see NPC_MESSAGE_MAX_LENGTH), queued behind whatever it
    // is still saying, which a chat with another helper, or a look at something, isn't. Said with a face, it shows that
    // face from when its bubble is up (see faceOn).
    say: (behavior: HelperBehavior, text: string, to: string[], now: number, face?: FaceExpression): void =>
    {
        HelperBehaviorUtil.endSmallTalk(behavior);
        dropSight(behavior);
        behavior.bubbles.push({text, to, answer: false, face});
        behavior.lastTalkAt = now;
    },
    // Likewise, an answer, which it is shown thinking of until its bubble is up. Said with no face, it shows none.
    sayAnswer: (behavior: HelperBehavior, text: string, to: string[], now: number, face?: FaceExpression): void =>
    {
        behavior.bubbles.push({text, to, answer: true, face});
        behavior.lastTalkAt = now;
    },
    // It stops to think of an answer to someone, and is shown thinking of it, its last words still up.
    startAnswering: (behavior: HelperBehavior, surroundings: HelperSurroundings, userID: string, now: number): void =>
    {
        HelperBehaviorUtil.endSmallTalk(behavior);
        dropSight(behavior);
        behavior.path = [];
        behavior.answering = userID;
        behavior.lastTalkAt = now;
        showThinking(behavior, surroundings);
        faceOn(behavior, surroundings, now);
    },
    // Done thinking: its answer, if it has one, waits its turn among its bubbles.
    stopAnswering: (behavior: HelperBehavior, surroundings: HelperSurroundings): void =>
    {
        behavior.answering = undefined;
        showThinking(behavior, surroundings);
    },
    // Walks toward whoever it answers from farther off, as near as it gets to a little way short of them, as far as it
    // goes from home; but not while someone types it a line, nor while an answer before has it about something.
    meet: (behavior: HelperBehavior, surroundings: HelperSurroundings, userID: string, now: number): void =>
    {
        const them = surroundings.getPerson(userID);
        if (them == undefined)
            return;
        behavior.returnHomeAt = now + STAY_AFTER_TALK_MS;
        const feet = VoxelPathUtil.feetOf(them);
        const away = distanceAcross(feet, behavior.at);
        if (away <= APPROACH_FROM || behavior.prefs.wanderRadius <= 0 || now < behavior.frozenUntil
            || surroundings.isHeld() || behavior.waitingFor != undefined || behavior.task != undefined)
        {
            return;
        }
        // On its own floor, whichever one they stand on.
        const short = MEETING_DISTANCE / away;
        const target = clampToLeash(behavior, {x: feet.x + (behavior.at.x - feet.x) * short, y: behavior.at.y,
            z: feet.z + (behavior.at.z - feet.z) * short});
        const reach = findReach(behavior, surroundings);
        let nearest: VoxelVertex | undefined = undefined;
        let nearestDistance = distanceAcross(behavior.at, target) - VOXEL_CELL_SIZE;
        for (const vertex of reach?.vertices ?? [])
        {
            const place = VoxelPathUtil.toWorld(vertex);
            const distance = distanceAcross(place, target);
            if (distance < nearestDistance && Math.abs(place.y - behavior.at.y) <= SAME_FLOOR_HEIGHT
                && distanceAcross(place, behavior.home) <= behavior.prefs.wanderRadius)
            {
                nearest = vertex;
                nearestDistance = distance;
            }
        }
        if (reach != undefined && nearest != undefined)
            walkAlong(behavior, VoxelPathUtil.getPathWithin(reach, nearest)!, "meet");
    },
    talkWith: (behavior: HelperBehavior, userIDs: string[], now: number): void =>
    {
        behavior.talkingWith = userIDs;
        behavior.talkingSince = now;
    },
    // Saying something, about to, or thinking of what to say.
    isSpeaking: (behavior: HelperBehavior, now: number): boolean =>
    {
        return behavior.answering != undefined || behavior.bubbles.length > 0 || now < behavior.nextBubbleAt;
    },
    // Shown back at home, the way it was put, wherever it had gone.
    standAtHome: (behavior: HelperBehavior, surroundings: HelperSurroundings): void =>
    {
        HelperBehaviorUtil.endSmallTalk(behavior);
        dropSight(behavior);
        const lifted = dropTask(behavior);
        behavior.path = [];
        if (lifted || !HelperBehaviorUtil.isSamePlace(behavior.at, behavior.home))
        {
            behavior.at = {...behavior.home};
            surroundings.showAt();
        }
        face(behavior, surroundings, HelperBehaviorUtil.getFacingPut(behavior.homeQuarterTurns));
    },
    // Taken down, whatever it was saying or thinking of, and whatever it felt as it said it.
    fallSilent: (behavior: HelperBehavior, surroundings: HelperSurroundings): void =>
    {
        HelperBehaviorUtil.endSmallTalk(behavior);
        dropSight(behavior);
        behavior.bubbles = [];
        behavior.feeling = undefined;
        if (behavior.saying.length > 0)
        {
            behavior.saying = "";
            surroundings.showSaying();
        }
        if (behavior.thinking)
        {
            behavior.thinking = false;
            surroundings.showThinking();
        }
        if (behavior.face != FaceExpressionEnumMap.Neutral)
        {
            behavior.face = FaceExpressionEnumMap.Neutral;
            surroundings.showFace();
        }
    },
    // Once nobody holds it, it stands still a moment more before it goes on.
    letGo: (behavior: HelperBehavior, now: number): void =>
    {
        behavior.frozenUntil = Math.max(behavior.frozenUntil, now + FROZEN_AFTER_RELEASE_MS);
    },
    // How it greets those who come near (several at once all together), by their names; returning: whether they have
    // all been here before.
    getGreeting: (behavior: HelperBehavior, names: string[], returning: boolean): string =>
    {
        const name = (names.length == 1 && !GUEST_NAME_PATTERN.test(names[0])) ? ` ${names[0]}` : "";
        const whom = names.length > 1 ? " everyone" : name;
        const welcome = returning ? "welcome back" : "welcome to Robot Rooms";
        // A name alone, which a role after it may only repeat ("Guide, an AI guide"); the print on its torso says it is an
        // AI (see HelperPrint). One with no name says what it is.
        const {personality} = behavior.prefs;
        const me = behavior.name.length > 0 ? `I'm ${behavior.name}.` : `I'm an AI ${NpcPersonalityMap.getRole(personality)}.`;
        return `Hi${whom}, ${welcome}! ${me} ${NpcPersonalityMap.getInvitation(personality)}`;
    },
    // How to walk and build, which it says after its greeting to anyone greeted who has never been told: once for good,
    // by whichever helper (or the tutorial) tells them first, as whoever plays it keeps (see FTUEElementCodeEnumMap.Basics).
    getBasics: (behavior: HelperBehavior): string =>
    {
        return NpcPersonalityMap.getBasics(behavior.prefs.personality);
    },
    // Of a room's helpers free to chat (whoever plays them leaves out any held, or with someone to greet or answer), the
    // two nearest each other, if they are near enough on one floor and in sight of each other.
    findSmallTalkPair: <T extends HelperBehavior>(helpers: T[], voxels: Voxel[], now: number): T[] | undefined =>
    {
        const free = helpers.filter(helper => isFreeToChat(helper, now));
        let pair: T[] | undefined = undefined;
        let pairDistance = SMALL_TALK_DISTANCE;
        for (let i = 0; i < free.length; ++i)
        {
            for (let j = i + 1; j < free.length; ++j)
            {
                const distance = distanceAcross(free[i].at, free[j].at);
                if (distance <= pairDistance && Math.abs(free[i].at.y - free[j].at.y) <= SAME_FLOOR_HEIGHT
                    && canSee(voxels, free[i].at, free[j].at))
                {
                    pair = [free[i], free[j]];
                    pairDistance = distance;
                }
            }
        }
        return pair;
    },
    // Two helpers chat in the words given (each line by its speaker's place among them), if they are still free to:
    // each stands where it is, its way on kept for after, and faces the other. Either way, neither begins another for a
    // while.
    startSmallTalk: (helpers: HelperBehavior[], lines: {by: number, text: string}[], now: number): void =>
    {
        const free = helpers.every(helper => isFreeToChat(helper, now));
        for (const helper of helpers)
            helper.nextSmallTalkAt = now + randomBetween(SMALL_TALK_INTERVAL_MS);
        if (!free || lines.length == 0)
            return;
        const smallTalk: HelperSmallTalk = {helpers, lines: [...lines], saidLast: undefined};
        for (const helper of helpers)
            helper.smallTalk = smallTalk;
    },
    // Its chat with another helper is over for both, whatever was left to say: as someone needs it, or as it stops being
    // played.
    endSmallTalk: (behavior: HelperBehavior): void =>
    {
        const smallTalk = behavior.smallTalk;
        if (smallTalk == undefined)
            return;
        smallTalk.lines = [];
        for (const helper of smallTalk.helpers)
        {
            if (helper.smallTalk === smallTalk)
                helper.smallTalk = undefined;
        }
    },
    // The helper it chats with, while it does.
    getSmallTalkPartner: (behavior: HelperBehavior): HelperBehavior | undefined =>
    {
        return behavior.smallTalk?.helpers.find(helper => helper !== behavior);
    },
    // Whether it is time it went and looked at something, in place of a wander, and it is free to (see isFreeToLook).
    isDueForSight: (behavior: HelperBehavior, surroundings: HelperSurroundings, now: number): boolean =>
    {
        return now >= behavior.nextSightAt && isFreeToLook(behavior, surroundings, now);
    },
    // The things placed in its room it could go and look at now (see describeSight), each from a place it can stand at
    // (see findViewingPlaces) that is a good one to look at it from (see findView): MAX_SIGHTS at most, picked at random.
    findSights: (behavior: HelperBehavior, surroundings: HelperSurroundings): HelperSight[] =>
    {
        const {places} = findViewingPlaces(behavior, surroundings);
        const sights: HelperSight[] = [];
        for (const obj of Object.values(surroundings.objectById))
        {
            const subject = describeSight(obj);
            if (subject != undefined && findView(surroundings, places, obj) != undefined)
                sights.push({objectId: obj.objectId, subject});
        }
        while (sights.length > MAX_SIGHTS)
            sights.splice(Math.floor(Math.random() * sights.length), 1);
        return sights;
    },
    // It goes to look at one of them, whichever whoever plays it picked, from the best place to see it from, to say the
    // remark given once there, with the face given; if it is still free to (whoever plays it holds its wander while it finds the words, see
    // beat), and there is a remark. Either way, it goes to look at nothing else for a while, a shorter while if there was
    // nothing to look at.
    startSight: (behavior: HelperBehavior, surroundings: HelperSurroundings, sight: HelperSight | undefined,
        remark: string, now: number, face?: FaceExpression): void =>
    {
        behavior.nextSightAt = now + ((sight == undefined) ? SIGHT_RETRY_MS : randomBetween(SIGHT_INTERVAL_MS));
        const obj = (sight == undefined) ? undefined : surroundings.objectById[sight.objectId];
        if (obj == undefined || remark.length == 0 || !isFreeToLook(behavior, surroundings, now))
            return;
        const {reach, places} = findViewingPlaces(behavior, surroundings);
        const view = findView(surroundings, places, obj);
        if (view == undefined)
            return;
        behavior.sight = {objectId: obj.objectId, at: {...obj.transform.pos}, point: view.point, remark, face,
            saysAt: undefined, said: false};
        walkAlong(behavior, (reach == undefined || view.vertex == undefined) ? []
            : VoxelPathUtil.getPathWithin(reach, view.vertex)!, "see");
        if (behavior.path.length == 0)
            arrive(behavior, now);
    },
    // The thing it stands looking at, by its id, while it does.
    getLookedAt: (behavior: HelperBehavior): string | undefined =>
    {
        return (behavior.sight?.saysAt == undefined) ? undefined : behavior.sight.objectId;
    },
    // The way an admin put it to face (see QuarterTurnsUtil).
    getFacingPut: (quarterTurns: number): number =>
    {
        return NpcFacingUtil.getDegrees(QuarterTurnsUtil.getContentUp(UP, quarterTurns));
    },
    isSamePlace: (a: Vec3, b: Vec3): boolean =>
    {
        return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < SAME_PLACE;
    },
}

// It looks at whom each bubble is for as it shows.
function speakNextBubble(behavior: HelperBehavior, surroundings: HelperSurroundings, now: number): void
{
    if (behavior.bubbles.length == 0)
    {
        if (behavior.saying.length > 0 && now >= behavior.nextBubbleAt + BUBBLE_CLEARED_AFTER_MS)
        {
            behavior.saying = "";
            surroundings.showSaying();
        }
        return;
    }
    if (now < behavior.nextBubbleAt)
        return;
    const {text, to, answer, face} = behavior.bubbles.shift()!;
    behavior.saying = text;
    surroundings.showSaying();
    showThinking(behavior, surroundings);
    behavior.nextBubbleAt = now + Math.max(MIN_BUBBLE_MS,
        BUBBLE_NOTICE_MS + BUBBLE_MS_PER_CHAR * MessageLinkUtil.getVisibleLength(text));
    // An answer begins what it sets it about as its bubble is up (see taskOn), so that its face may last as long.
    if (face != undefined)
        behavior.feeling = {expression: face, until: behavior.nextBubbleAt + FEELING_LINGER_MS, task: behavior.task};
    else if (answer)
        behavior.feeling = undefined;
    faceOn(behavior, surroundings, now);
    HelperBehaviorUtil.talkWith(behavior, to, now);
}

// The face it shows: thinking of an answer; else the one its last bubble said with a face was said with, while that
// lasts; else glad, as it hops or runs about; else none in particular.
function faceOn(behavior: HelperBehavior, surroundings: HelperSurroundings, now: number): void
{
    const feeling = behavior.feeling;
    if (feeling != undefined && now >= feeling.until && (feeling.task == undefined || feeling.task !== behavior.task))
        behavior.feeling = undefined;
    const E = FaceExpressionEnumMap;
    const kind = behavior.task?.kind;
    const glad = kind == ChatTaskKindEnumMap.Hop || kind == ChatTaskKindEnumMap.RunAbout;
    const face = behavior.thinking ? E.Thinking : (behavior.feeling?.expression ?? (glad ? E.Happy : E.Neutral));
    if (face == behavior.face)
        return;
    behavior.face = face;
    surroundings.showFace();
}

// Its next line in a chat with another helper, once it is its turn and what was said last has been read. The chat is
// over once all of it has been.
function chatOn(behavior: HelperBehavior, now: number): void
{
    const smallTalk = behavior.smallTalk;
    if (smallTalk == undefined
        || !smallTalk.helpers.every(helper => helper.bubbles.length == 0 && now >= helper.nextBubbleAt))
    {
        return;
    }
    const next = smallTalk.lines[0];
    if (next == undefined)
        HelperBehaviorUtil.endSmallTalk(behavior);
    else if (smallTalk.helpers[next.by] === behavior)
    {
        smallTalk.lines.shift();
        smallTalk.saidLast = behavior;
        behavior.bubbles.push({text: next.text, to: [], answer: false});
    }
}

// Once it has looked a moment at what it went to see, it says its remark on it; once that has been read, and a moment
// more, it is done, and stays there a while as after a wander. It stops looking once the thing is taken away or moved,
// and gives up on it if its way there was cut short.
function lookOn(behavior: HelperBehavior, surroundings: HelperSurroundings, now: number): void
{
    const sight = behavior.sight;
    if (sight == undefined)
        return;
    const obj = surroundings.objectById[sight.objectId];
    if (obj == undefined || !HelperBehaviorUtil.isSamePlace(obj.transform.pos, sight.at)
        || (sight.saysAt == undefined && behavior.path.length == 0))
    {
        dropSight(behavior);
        return;
    }
    if (sight.saysAt == undefined || now < sight.saysAt)
        return;
    if (!sight.said)
    {
        sight.said = true;
        behavior.bubbles.push({text: sight.remark, to: [], answer: false, face: sight.face});
    }
    else if (behavior.bubbles.length == 0 && now >= behavior.nextBubbleAt + SIGHT_AFTER_MS)
    {
        behavior.sight = undefined;
        if (behavior.prefs.anchoredToHome && !HelperBehaviorUtil.isSamePlace(behavior.at, behavior.home))
            behavior.returnHomeAt = now + randomBetween(WANDER_STAY_MS);
        else
            behavior.nextWanderAt = now + getIdleTime(behavior.prefs);
    }
}

// A look, or a chat with another helper, that comes due with nobody in its room to see it is skipped, not saved up for
// whoever comes next, so that helpers left alone don't all start at once as someone comes.
function skipUnseen(behavior: HelperBehavior, surroundings: HelperSurroundings, now: number): void
{
    if (surroundings.getPeople().length > 0)
        return;
    if (now >= behavior.nextSightAt)
        behavior.nextSightAt = now + randomBetween(SIGHT_INTERVAL_MS);
    if (now >= behavior.nextSmallTalkAt)
        behavior.nextSmallTalkAt = now + randomBetween(SMALL_TALK_INTERVAL_MS);
}

// It stops looking at what it went to see, walking on to where it was going to see it from (if it still was) as to
// anywhere else.
function dropSight(behavior: HelperBehavior): void
{
    behavior.sight = undefined;
    if (behavior.walk == "see")
        behavior.walk = "wander";
}

// Free to go and look at something, which it does in place of wandering off somewhere (see wander), so only when it
// would: one that never wanders never does, keeping to its post. Besides, someone is in its room to see it, and nobody's
// lines wait for an answer.
function isFreeToLook(behavior: HelperBehavior, surroundings: HelperSurroundings, now: number): boolean
{
    return isDueToWanderOff(behavior, surroundings, now) && !HelperBehaviorUtil.isSpeaking(behavior, now)
        && !surroundings.hasLinesWaiting() && surroundings.getPeople().length > 0;
}

// What a thing placed in its room is, as whoever finds the words for a remark on it asks (see HelperRemarkSubject), if
// it is worth a look: a canvas or prop showing a picture, a lamp, a fan, a cannon (none that is scrap), a sign or a door
// (with the words on it), or a mirror that shows a reflection (none, wholly covered over).
function describeSight(obj: AddObjectSignal): HelperRemarkSubject | undefined
{
    const objectType = ObjectTypeConfigMap.getConfigByIndex(obj.objectTypeIndex).objectType;
    const picture = obj.metadata[ObjectMetadataKeyEnumMap.ImagePath]?.str ?? "";
    if (objectType == "Canvas" || objectType == "Prop")
        return (picture.length > 0) ? {objectType, picture} : undefined;
    if (objectType == "Lamp")
        return {objectType, color: LampObjectTypeConfig.util.getColorIndex(obj)};
    if (objectType == "Label" || objectType == "Door")
        return {objectType, text: LabelTextUtil.getText(obj)};
    if (objectType == "Mirror")
        return (MirrorObjectTypeConfig.util.getOpacity(obj) < 1) ? {objectType} : undefined;
    return (objectType == "Fan" || (objectType == "Cannon" && !CannonStateUtil.isScrap(obj))) ? {objectType} : undefined;
}

// Where it could stand to look at something: where it stands, and the places it can walk to within its wander radius of
// home (on home's floor, unless it may climb), but where another helper stands or is going; each ranked by how far it
// walks there, from none to one. About a task, the places it can walk to on its way toward the thing instead, however
// far from home.
function findViewingPlaces(behavior: HelperBehavior, surroundings: HelperSurroundings, toward?: Vec3):
    {reach: VoxelReach | undefined, places: {place: Vec3, vertex?: VoxelVertex, walk: number}[]}
{
    const {wanderRadius, canClimb} = behavior.prefs;
    const reach = findReach(behavior, surroundings, (toward == undefined) ? undefined
        : getTaskWalk(behavior, toward) + VIEW_DISTANCE[1]);
    const vertices = reach?.vertices ?? [];
    const taken = surroundings.getOtherHelpers().map(other => other.path[other.path.length - 1] ?? other.at);
    const places = vertices
        .map((vertex, i) => ({place: VoxelPathUtil.toWorld(vertex), vertex, walk: (i + 1) / vertices.length}))
        .filter(({place}) => (toward != undefined || distanceAcross(place, behavior.home) <= wanderRadius)
            && (canClimb || onFloorOfHome(behavior, place))
            && !taken.some(spot => Math.abs(spot.y - place.y) <= SAME_FLOOR_HEIGHT
                && distanceAcross(spot, place) < HELPER_SPACE));
    return {reach, places: [{place: {...behavior.at}, walk: 0}, ...places]};
}

// Of those places, the one to look at a thing from: as far from the face it rests on as suits the thing's size, in front
// of one on a wall (any way round one on a floor or ceiling), looking no more steeply than a person would, and with
// nothing between its eyes and the thing; the best of these nearest the middle of those distances, most square on to
// it, and the shortest walk away. With the point it faces there.
function findView(surroundings: HelperSurroundings, places: {place: Vec3, vertex?: VoxelVertex, walk: number}[],
    obj: AddObjectSignal): {place: Vec3, vertex?: VoxelVertex, point: Vec3} | undefined
{
    const {normal} = Geometry3DUtil.getAxisFacingBasis(obj.transform.dir);
    const {pos} = obj.transform;
    const point = {x: pos.x + FACE_GAP * normal.x, y: pos.y + FACE_GAP * normal.y, z: pos.z + FACE_GAP * normal.z};
    const size = ObjectScaleUtil.getObjectSize(obj.objectTypeIndex, obj.transform.scale);
    const extent = Math.max(size.x, size.y);
    const [nearest, farthest] = VIEW_DISTANCE.map((distance, i) =>
        Math.max(distance, VIEW_DISTANCE_PER_SIZE[i] * extent));
    const middle = (nearest + farthest) / 2;
    const onWall = Math.abs(normal.y) < 0.5;
    const views: {place: Vec3, vertex?: VoxelVertex, eyes: Vec3, score: number}[] = [];
    for (const {place, vertex, walk} of places)
    {
        const away = distanceAcross(place, point);
        const eyes = {x: place.x, y: place.y + SIGHT_HEIGHT, z: place.z};
        const squareness = onWall ? ((place.x - point.x) * normal.x + (place.z - point.z) * normal.z) / away : 1;
        if (away >= nearest && away <= farthest && Math.abs(point.y - eyes.y) <= MOST_VIEW_SLOPE * away
            && squareness >= Math.cos(MOST_VIEW_DEGREES_OFF * Math.PI / 180))
        {
            views.push({place, vertex, eyes, score: Math.abs(away - middle) / middle + (1 - squareness) + walk});
        }
    }
    const view = views.sort((a, b) => a.score - b.score).slice(0, MOST_VIEWS_TRIED)
        .find(({eyes}) => isInSight(surroundings.voxels, eyes, point));
    return (view == undefined) ? undefined : {place: view.place, vertex: view.vertex, point};
}

// What an answer of its own has set it about (see startTask), a beat at a time, from when that answer is up until it is
// done, or its time is up: it gives it up when held, left alone, or left by whoever it leads, follows or keeps from, and
// stands by while it answers someone or waits on someone typing.
function taskOn(behavior: HelperBehavior, surroundings: HelperSurroundings, now: number): void
{
    const task = behavior.task;
    if (task == undefined)
        return;
    const K = ChatTaskKindEnumMap;
    const asker = surroundings.getPerson(task.userID);
    const keepsToAsker = task.kind == K.Lead || task.kind == K.Follow || task.kind == K.Avoid;
    if (surroundings.isHeld() || surroundings.getPeople().length == 0 || (keepsToAsker && asker == undefined))
    {
        endTask(behavior, surroundings, now);
        return;
    }
    if (behavior.answering != undefined || behavior.waitingFor != undefined || now < behavior.frozenUntil)
    {
        task.goal = undefined;
        return;
    }
    if (task.until == undefined)
    {
        if (behavior.bubbles.some(bubble => bubble.answer))
            return;
        task.until = now + TASK_MS[task.kind];
        task.nextCallAt = now + LEAD_CALL_INTERVAL_MS;
        task.nextGlanceAt = now + LEAD_GLANCE_INTERVAL_MS;
    }
    const over = now >= task.until;
    if (task.kind == K.Go || task.kind == K.Lead)
        goOn(behavior, surroundings, task, asker, over, now);
    else if (task.kind == K.Join || task.kind == K.Follow)
        keepOn(behavior, surroundings, task, asker, over, now);
    else if (task.kind == K.Avoid)
        avoidOn(behavior, surroundings, task, asker!, over, now);
    else if (task.kind == K.RunAbout)
        runOn(behavior, surroundings, task, over, now);
    else if (over)
        endTask(behavior, surroundings, now);
}

// Going somewhere, or leading whoever asked there: along the way it finds, looking for another where that one is cut
// short; there (or as near as it gets), it says its remark, and is done. Leading, it waits for whoever it leads when
// they fall behind, calling them on, and looks back at them now and then as it goes.
function goOn(behavior: HelperBehavior, surroundings: HelperSurroundings, task: HelperTask, asker: Vec3 | undefined,
    over: boolean, now: number): void
{
    const leads = task.kind == ChatTaskKindEnumMap.Lead;
    if (task.saysAt != undefined)
    {
        if (remarkOn(behavior, task, (task.remark.length > 0 || !leads) ? task.remark : pickLine(LEAD_ARRIVALS), now))
            endTask(behavior, surroundings, now);
        return;
    }
    if (over)
    {
        endTask(behavior, surroundings, now);
        return;
    }
    if (leads && asker != undefined)
    {
        const behind = distanceAcross(VoxelPathUtil.feetOf(asker), behavior.at);
        if (!task.waiting && behind > LEAD_WAIT_DISTANCE)
        {
            task.waiting = true;
            task.goal = undefined;
            task.nextCallAt = now + LEAD_CALL_INTERVAL_MS;
            behavior.path = [];
        }
        // Never from farther off than it stops at, or it would stop and go by turns.
        else if (task.waiting && behind <= Math.min(LEAD_RESUME_DISTANCE, LEAD_WAIT_DISTANCE))
            task.waiting = false;
        if (task.waiting)
        {
            if (now >= task.nextCallAt && !HelperBehaviorUtil.isSpeaking(behavior, now))
            {
                task.nextCallAt = now + LEAD_CALL_INTERVAL_MS;
                sayOfTask(behavior, task, pickLine(LEAD_CALLS), now);
            }
            return;
        }
        if (behavior.path.length > 0 && now >= task.nextGlanceAt)
        {
            task.nextGlanceAt = now + LEAD_GLANCE_INTERVAL_MS;
            task.glanceUntil = now + LEAD_GLANCE_MS;
        }
    }
    if (behavior.path.length > 0)
        return;
    const there = task.goal != undefined && isAt(behavior, task.goal);
    if (!there && now < task.nextPlanAt)
        return;
    const obj = (task.targetId.length > 0) ? surroundings.objectById[task.targetId] : undefined;
    const thing = (obj != undefined && describeSight(obj) != undefined) ? obj : undefined;
    const toward = thing?.transform.pos ?? task.at;
    const noNearer = toward != undefined && isNoNearer(behavior, task, toward);
    if (there || (task.goal != undefined && noNearer && ++task.failedPlans > MOST_FAILED_PLANS))
    {
        task.saysAt = now + TASK_QUIET_MS;
        return;
    }
    task.nextPlanAt = now + TASK_PLAN_INTERVAL_MS;
    if (toward == undefined)
    {
        endTask(behavior, surroundings, now);
        return;
    }
    task.point = (thing == undefined) ? undefined : {...thing.transform.pos};
    if (thing != undefined)
    {
        const {reach, places} = findViewingPlaces(behavior, surroundings, thing.transform.pos);
        const view = findView(surroundings, places, thing);
        if (view != undefined)
        {
            task.point = view.point;
            task.goal = {...view.place};
            walkAlong(behavior, (reach == undefined || view.vertex == undefined) ? []
                : VoxelPathUtil.getPathWithin(reach, view.vertex)!, "task");
            return;
        }
    }
    const way = findWayToward(behavior, surroundings, toward);
    task.goal = (way == undefined) ? {...behavior.at} : VoxelPathUtil.toWorld(way[way.length - 1]);
    if (way != undefined)
        walkAlong(behavior, way, "task");
}

// As it looks for a way: whether it stands no nearer what it goes to, by a grid step at least, than wherever it looked
// for one before. A way cut short that brought it nearer is not held against it (see MOST_FAILED_PLANS), and clears
// those that were.
function isNoNearer(behavior: HelperBehavior, task: HelperTask, toward: Vec3): boolean
{
    const left = distanceAcross(behavior.at, toward);
    const noNearer = left > task.nearest - VOXEL_CELL_SIZE;
    if (!noNearer)
        task.failedPlans = 0;
    task.nearest = Math.min(task.nearest, left);
    return noNearer;
}

// Keeping to someone: whoever asked it to follow them, until its time is up, when it excuses itself; or someone else it
// went up to (a person, a pet, another helper), with whom it has its word once it is near, and stays until then. It
// stands a little way short of them, and looks for its way again as they move off.
function keepOn(behavior: HelperBehavior, surroundings: HelperSurroundings, task: HelperTask, asker: Vec3 | undefined,
    over: boolean, now: number): void
{
    const follows = task.kind == ChatTaskKindEnumMap.Follow;
    const target = follows ? {at: VoxelPathUtil.feetOf(asker!), keep: KEPT_FROM_PERSON}
        : findTarget(surroundings, task.targetId);
    if (target == undefined)
    {
        endTask(behavior, surroundings, now);
        return;
    }
    if (over)
    {
        if (follows && task.saysAt == undefined)
        {
            task.saysAt = now;
            behavior.path = [];
        }
        const excuse = (task.remark.length > 0) ? task.remark : pickLine(FOLLOW_EXCUSES);
        if (!follows || remarkOn(behavior, task, excuse, now))
            endTask(behavior, surroundings, now);
        return;
    }
    const away = distanceAcross(target.at, behavior.at);
    const near = away <= target.keep + FOLLOW_SLACK && Math.abs(target.at.y - behavior.at.y) <= SAME_FLOOR_HEIGHT;
    if (!follows)
    {
        if (near && task.saysAt == undefined)
            task.saysAt = now + TASK_QUIET_MS;
        remarkOn(behavior, task, task.remark, now);
    }
    if (near || now < task.nextPlanAt
        || (behavior.path.length > 0 && task.at != undefined && distanceAcross(task.at, target.at) < FOLLOW_SLACK))
    {
        return;
    }
    task.nextPlanAt = now + TASK_PLAN_INTERVAL_MS;
    task.at = {...target.at};
    const short = target.keep / Math.max(away, SAME_PLACE);
    const way = findWayToward(behavior, surroundings, {x: target.at.x + (behavior.at.x - target.at.x) * short,
        y: target.at.y, z: target.at.z + (behavior.at.z - target.at.z) * short});
    if (way != undefined)
        walkAlong(behavior, way, "task");
}

// Keeping away from whoever asked, until its time is up: once they come near on its floor, it goes off to the nearest
// place far enough from them, or else the farthest from them it can get to.
function avoidOn(behavior: HelperBehavior, surroundings: HelperSurroundings, task: HelperTask, asker: Vec3,
    over: boolean, now: number): void
{
    if (over)
    {
        endTask(behavior, surroundings, now);
        return;
    }
    const feet = VoxelPathUtil.feetOf(asker);
    if (behavior.path.length > 0 || now < task.nextPlanAt || !onFloorOf(behavior, asker)
        || distanceAcross(feet, behavior.at) >= AVOID_DISTANCE)
    {
        return;
    }
    task.nextPlanAt = now + TASK_PLAN_INTERVAL_MS;
    const reach = findReach(behavior, surroundings, MAX_DETOUR * AVOID_KEEP + DETOUR_SLACK);
    const isTaken = getTakenCheck(surroundings);
    let best: VoxelVertex | undefined = undefined;
    let farthest = distanceAcross(feet, behavior.at) + VOXEL_CELL_SIZE;
    for (const vertex of reach?.vertices ?? [])
    {
        const place = VoxelPathUtil.toWorld(vertex);
        const from = distanceAcross(place, feet);
        if (from < farthest || isTaken(place))
            continue;
        best = vertex;
        farthest = from;
        if (from >= AVOID_KEEP)
            break;
    }
    if (reach != undefined && best != undefined)
        walkAlong(behavior, VoxelPathUtil.getPathWithin(reach, best)!, "task");
}

// Running about: from one place to another near where it began, on its floor, each a run away from the last, until its
// time is up and the run it is on is done.
function runOn(behavior: HelperBehavior, surroundings: HelperSurroundings, task: HelperTask, over: boolean,
    now: number): void
{
    if (behavior.path.length > 0)
        return;
    const reach = over ? undefined : findReach(behavior, surroundings, 2 * RUN_RADIUS + DETOUR_SLACK);
    const isTaken = getTakenCheck(surroundings);
    const places = (reach?.vertices ?? []).filter(vertex => {
        const place = VoxelPathUtil.toWorld(vertex);
        return distanceAcross(place, task.from) <= RUN_RADIUS && distanceAcross(place, behavior.at) >= MIN_RUN
            && Math.abs(place.y - task.from.y) <= SAME_FLOOR_HEIGHT && !isTaken(place);
    });
    if (reach == undefined || places.length == 0)
        endTask(behavior, surroundings, now);
    else
    {
        walkAlong(behavior, VoxelPathUtil.getPathWithin(reach, places[Math.floor(Math.random() * places.length)])!,
            "task");
    }
}

// A flush's worth of its hops, while an answer has it hop where it stands: up and down again TASK_HOPS times, and done.
function hopOn(behavior: HelperBehavior, surroundings: HelperSurroundings, now: number): void
{
    const task = behavior.task;
    if (task == undefined || task.kind != ChatTaskKindEnumMap.Hop || task.until == undefined)
        return;
    task.hopsFrom = task.hopsFrom ?? now;
    const elapsed = now - task.hopsFrom;
    if (elapsed >= TASK_HOPS * HOP_MS)
    {
        endTask(behavior, surroundings, now);
        return;
    }
    const phase = (elapsed % HOP_MS) / HOP_MS;
    behavior.lift = 4 * HOP_HEIGHT * phase * (1 - phase);
    surroundings.showAt();
}

// Its word about a task, once it is time for it; and whether it has been said and read, and a moment more.
function remarkOn(behavior: HelperBehavior, task: HelperTask, text: string, now: number): boolean
{
    if (task.saysAt == undefined || now < task.saysAt)
        return false;
    if (!task.said)
    {
        task.said = true;
        if (text.length > 0)
            sayOfTask(behavior, task, text, now);
        return false;
    }
    return behavior.bubbles.length == 0 && now >= Math.max(behavior.nextBubbleAt, task.saysAt) + TASK_AFTER_MS;
}

// Said to whoever's line set it about the task, as a talk with them.
function sayOfTask(behavior: HelperBehavior, task: HelperTask, text: string, now: number): void
{
    behavior.bubbles.push({text, to: [task.userID], answer: false});
    behavior.lastTalkAt = now;
}

// What a task has it face as it stands: whoever it leads, as it waits for them or looks back at them; what it came to
// (or else whoever it led there), once there; whom it keeps to; and, hopping, whoever asked.
function getTaskGaze(behavior: HelperBehavior, surroundings: HelperSurroundings, now: number): Vec3 | undefined
{
    const task = behavior.task;
    if (task == undefined)
        return undefined;
    const K = ChatTaskKindEnumMap;
    const asker = surroundings.getPerson(task.userID);
    if (task.kind == K.Go)
        return (task.saysAt == undefined) ? undefined : task.point;
    if (task.kind == K.Lead && task.saysAt != undefined)
        return task.point ?? asker;
    if (task.kind == K.Lead)
        return (task.waiting || now < task.glanceUntil) ? asker : undefined;
    if (task.kind == K.Join)
        return findTarget(surroundings, task.targetId)?.at;
    return (task.kind == K.Follow || task.kind == K.Hop) ? asker : undefined;
}

// Whom it goes up to or keeps to, where they are now, and how far short of them it stands: a person or an AI agent (by
// their player), a pet, or another helper (by its NPC); none once they are gone.
function findTarget(surroundings: HelperSurroundings, targetId: string): {at: Vec3, keep: number} | undefined
{
    const helper = surroundings.getOtherHelpers().find(other => other.objectId == targetId);
    if (helper != undefined)
        return {at: helper.at, keep: KEPT_FROM_HELPER};
    const obj = surroundings.objectById[targetId];
    if (obj == undefined)
        return undefined;
    if (PetOwnerUtil.isPet(obj))
        return {at: PetBodyUtil.getFeet(obj.transform.pos), keep: JOIN_DISTANCE};
    return (ObjectTypeConfigMap.getConfigByIndex(obj.objectTypeIndex).objectType == "Player")
        ? {at: VoxelPathUtil.feetOf(obj.transform.pos), keep: KEPT_FROM_PERSON} : undefined;
}

// Its way to the place nearest a point that it can walk to (see findReach), which no other helper stands at or is going
// to; none where no such place is a step nearer the point than where it stands.
function findWayToward(behavior: HelperBehavior, surroundings: HelperSurroundings,
    point: Vec3): VoxelVertex[] | undefined
{
    const reach = findReach(behavior, surroundings, getTaskWalk(behavior, point));
    const isTaken = getTakenCheck(surroundings);
    const farFrom = (place: Vec3) => distanceAcross(place, point) + FLOOR_WEIGHT * Math.abs(place.y - point.y);
    let nearest: VoxelVertex | undefined = undefined;
    let nearestDistance = farFrom(behavior.at) - VOXEL_CELL_SIZE;
    for (const vertex of reach?.vertices ?? [])
    {
        const place = VoxelPathUtil.toWorld(vertex);
        if (farFrom(place) < nearestDistance && !isTaken(place))
        {
            nearest = vertex;
            nearestDistance = farFrom(place);
        }
    }
    return (reach == undefined || nearest == undefined) ? undefined : VoxelPathUtil.getPathWithin(reach, nearest);
}

// How long a walk its way toward a point about a task is looked for over: as to anywhere, but however far from home.
function getTaskWalk(behavior: HelperBehavior, toward: Vec3): number
{
    return MAX_DETOUR * Math.min(distanceAcross(behavior.at, toward), TASK_RANGE) + DETOUR_SLACK;
}

// Whether a place is one another helper stands at, or is going to.
function getTakenCheck(surroundings: HelperSurroundings): (place: Vec3) => boolean
{
    const taken = surroundings.getOtherHelpers().map(other => other.path[other.path.length - 1] ?? other.at);
    return place => taken.some(spot => Math.abs(spot.y - place.y) <= SAME_FLOOR_HEIGHT
        && distanceAcross(spot, place) < HELPER_SPACE);
}

function isAt(behavior: HelperBehavior, place: Vec3): boolean
{
    return distanceAcross(behavior.at, place) <= ARRIVED_WITHIN
        && Math.abs(behavior.at.y - place.y) <= SAME_FLOOR_HEIGHT;
}

function pickLine(lines: string[]): string
{
    return lines[Math.floor(Math.random() * lines.length)];
}

// Done with what an answer set it about, or giving it up: it stands where it is a while, as after a wander, before it
// heads home (or, roaming, wanders on).
function endTask(behavior: HelperBehavior, surroundings: HelperSurroundings, now: number): void
{
    if (behavior.task == undefined)
        return;
    if (behavior.walk == "task")
        behavior.path = [];
    if (dropTask(behavior))
        surroundings.showAt();
    behavior.returnHomeAt = now + randomBetween(WANDER_STAY_MS);
    behavior.nextWanderAt = now + getIdleTime(behavior.prefs);
}

// No longer about it, and down on its floor again; returns whether it was up over it, mid-hop.
function dropTask(behavior: HelperBehavior): boolean
{
    const lifted = behavior.lift != 0;
    behavior.task = undefined;
    behavior.lift = 0;
    if (behavior.walk == "task")
        behavior.walk = "wander";
    return lifted;
}

// In a chat with another helper, its words come down once the other has answered, so that a chat reads one bubble at a
// time, which two side by side on a narrow screen wouldn't.
function takeDownAnswered(behavior: HelperBehavior, surroundings: HelperSurroundings): void
{
    const saidLast = behavior.smallTalk?.saidLast;
    if (saidLast != undefined && saidLast !== behavior && saidLast.saying.length > 0 && behavior.bubbles.length == 0
        && behavior.saying.length > 0)
    {
        behavior.saying = "";
        surroundings.showSaying();
    }
}

// Shown thinking from when it hears a line until its answer is up, or it has none to say.
function showThinking(behavior: HelperBehavior, surroundings: HelperSurroundings): void
{
    const thinking = surroundings.hasLinesWaiting() || behavior.answering != undefined
        || behavior.bubbles.some(bubble => bubble.answer);
    if (thinking == behavior.thinking)
        return;
    behavior.thinking = thinking;
    surroundings.showThinking();
}

// Idle, it wanders off now and then, though not up to anyone, and heads home a while after; or, roaming, wanders on from
// there a while after.
function wander(behavior: HelperBehavior, surroundings: HelperSurroundings, now: number): void
{
    if (!isIdle(behavior, surroundings, now))
        return;
    if (!roamsFrom(behavior) && !HelperBehaviorUtil.isSamePlace(behavior.at, behavior.home))
    {
        if (now >= behavior.returnHomeAt)
            goHome(behavior, surroundings, now);
        return;
    }
    if (!isDueToWanderOff(behavior, surroundings, now))
        return;
    behavior.nextWanderAt = now + getIdleTime(behavior.prefs);
    wanderOff(behavior, surroundings, now);
}

// Standing with nothing to do: not on its way anywhere, answering, waiting on someone typing, saying anything, chatting,
// looking at something or about what an answer set it on, nor still after a move, nor held.
function isIdle(behavior: HelperBehavior, surroundings: HelperSurroundings, now: number): boolean
{
    return behavior.path.length == 0 && behavior.answering == undefined && behavior.waitingFor == undefined
        && behavior.bubbles.length == 0 && behavior.smallTalk == undefined && behavior.sight == undefined
        && behavior.task == undefined && now >= behavior.frozenUntil && !surroundings.isHeld();
}

// Whether it is time it wandered off from where it stands, idle: home, or anywhere within its radius for one that
// roams; once it has idled there long enough, and not lately talked with anyone. Never, for one that never wanders.
function isDueToWanderOff(behavior: HelperBehavior, surroundings: HelperSurroundings, now: number): boolean
{
    return isIdle(behavior, surroundings, now) && behavior.prefs.wanderRadius > 0
        && (roamsFrom(behavior) || HelperBehaviorUtil.isSamePlace(behavior.at, behavior.home))
        && now >= behavior.nextWanderAt && now - behavior.lastTalkAt >= STAY_AFTER_TALK_MS;
}

// Whether it roams from where it stands: one not anchored to home is at home wherever it is within its radius.
function roamsFrom(behavior: HelperBehavior): boolean
{
    return !behavior.prefs.anchoredToHome
        && distanceAcross(behavior.at, behavior.home) <= behavior.prefs.wanderRadius + SAME_PLACE;
}

// Off to somewhere within its wander radius of home, a little way at least from where it stands (and, kept from going
// somewhere, far from there), on another floor only if it may climb, and not where another helper stands or is going:
// one of the places it can reach (see findReach), picked at random, so never one in mid-air or out of its reach. With
// nowhere such, it gives up and stays still a while.
function wanderOff(behavior: HelperBehavior, surroundings: HelperSurroundings, now: number, keptFrom?: Vec3): void
{
    const {wanderRadius, canClimb} = behavior.prefs;
    const reach = findReach(behavior, surroundings);
    const taken = surroundings.getOtherHelpers().map(other => other.path[other.path.length - 1] ?? other.at);
    const places = (reach?.vertices ?? []).filter(vertex => {
        const place = VoxelPathUtil.toWorld(vertex);
        return distanceAcross(place, behavior.home) <= wanderRadius
            && distanceAcross(place, behavior.at) >= MIN_WANDER_SHARE * wanderRadius
            && (canClimb || onFloorOfHome(behavior, place))
            && (keptFrom == undefined || distanceAcross(place, keptFrom) >= Math.min(REPICK_DISTANCE, wanderRadius))
            && !taken.some(spot => Math.abs(spot.y - place.y) <= SAME_FLOOR_HEIGHT
                && distanceAcross(spot, place) < HELPER_SPACE);
    });
    if (reach == undefined || places.length == 0)
    {
        behavior.nextWanderAt = now + getIdleTime(behavior.prefs);
        behavior.returnHomeAt = now + randomBetween(WANDER_STAY_MS);
        return;
    }
    walkAlong(behavior, VoxelPathUtil.getPathWithin(reach, places[Math.floor(Math.random() * places.length)])!,
        "wander");
}

// Back home, unless its way there is blocked a while: then it wanders off far from home instead, to try again later.
// One that stands where no body could (built in since) is shown back at home at once.
function goHome(behavior: HelperBehavior, surroundings: HelperSurroundings, now: number): void
{
    const reach = findReach(behavior, surroundings);
    if (reach == undefined)
    {
        HelperBehaviorUtil.standAtHome(behavior, surroundings);
        return;
    }
    const end = VoxelPathUtil.findStandingVertexNear(surroundings.voxels, behavior.home, 1,
        ObjectObstacleUtil.getClearance(surroundings.objectById));
    const way = (end == undefined) ? undefined : VoxelPathUtil.getPathWithin(reach, end);
    if (way != undefined)
        walkAlong(behavior, way, "home", behavior.home);
    else if (behavior.blockedSince == undefined)
        behavior.blockedSince = now;
    else if (now - behavior.blockedSince >= BLOCKED_GIVE_UP_MS)
        wanderOff(behavior, surroundings, now, behavior.home);
}

// Where it can walk from where it stands, and how: round what is as solid as a block (see ObjectObstacleUtil), never up
// closer than PLANNED_SPACE to anyone (but on away from someone already that close), and on the floor of home unless it
// may climb, or has strayed off it and must find its way back; out to a walk long enough to reach anywhere it may go,
// or as long as given (see getTaskWalk). None where it stands on nothing a body could.
function findReach(behavior: HelperBehavior, surroundings: HelperSurroundings, walk?: number): VoxelReach | undefined
{
    const start = VoxelPathUtil.findStandingVertexNear(surroundings.voxels, behavior.at, 1);
    if (start == undefined)
        return undefined;
    const from = VoxelPathUtil.toWorld(start);
    const people = surroundings.getPeople().map(pos => VoxelPathUtil.feetOf(pos));
    const keepsToFloor = !behavior.prefs.canClimb && onFloorOfHome(behavior, from);
    const maxDistance = walk ?? (MAX_DETOUR * (distanceAcross(behavior.at, behavior.home) + behavior.prefs.wanderRadius)
        + DETOUR_SLACK);
    return VoxelPathUtil.findReach(surroundings.voxels, start, maxDistance, vertex => {
        const point = VoxelPathUtil.toWorld(vertex);
        return (!keepsToFloor || onFloorOfHome(behavior, point)) && !people.some(feet =>
            Math.abs(feet.y - point.y) <= SAME_FLOOR_HEIGHT && distanceAcross(feet, point) < PLANNED_SPACE
            && distanceAcross(feet, point) <= distanceAcross(feet, from));
    }, ObjectObstacleUtil.getClearance(surroundings.objectById));
}

// Sets off along a way it found, from where it stands, to its end, and on to a place off the grid's vertices beyond it
// (home), if given. Off anywhere but to see something, it is done with what it went to see.
function walkAlong(behavior: HelperBehavior, way: VoxelVertex[], walk: HelperBehavior["walk"], end?: Vec3): void
{
    const path = way.map(vertex => VoxelPathUtil.toWorld(vertex));
    if (path.length > 0 && HelperBehaviorUtil.isSamePlace(path[0], behavior.at))
        path.shift();
    if (end != undefined && !HelperBehaviorUtil.isSamePlace(path[path.length - 1] ?? behavior.at, end))
        path.push({...end});
    if (walk != "see")
        behavior.sight = undefined;
    behavior.path = path;
    behavior.pathFrom = (way.length > 0) ? VoxelPathUtil.toWorld(way[0]) : undefined;
    behavior.walk = walk;
    behavior.blockedSince = undefined;
}

// Along its way, or to one side of it to pass another helper (see getAside), facing where it goes next. It stops short
// instead of stepping up closer than PERSONAL_SPACE to anyone (see isBlocked), or where a block has come to be since it
// set off: on its way to meet someone, for good; about a task, to look for another way; anywhere else for a moment,
// before it gives up going there and wanders off somewhere else instead. Coming up to another helper where it is going,
// it is there, and tries for home again a while after.
function step(behavior: HelperBehavior, surroundings: HelperSurroundings, seconds: number, now: number): void
{
    const aside = getAside(behavior, surroundings);
    let at = behavior.at;
    let reached = 0;
    let left = getStride(behavior, surroundings, getPace(behavior) * seconds);
    while (left > 0 && reached < behavior.path.length)
    {
        const {index, point: next} = getNextAim(behavior, surroundings, at, aside, reached);
        reached = index;
        const gap = Math.hypot(next.x - at.x, next.y - at.y, next.z - at.z);
        if (gap <= left)
        {
            at = {...next};
            ++reached;
            left -= gap;
        }
        else
        {
            at = {x: at.x + (next.x - at.x) * left / gap, y: at.y + (next.y - at.y) * left / gap,
                z: at.z + (next.z - at.z) * left / gap};
            left = 0;
        }
    }
    if (isBlocked(behavior, surroundings, at, reached))
    {
        // About a task, it looks for another way (see taskOn).
        if (behavior.walk == "meet" || behavior.walk == "task")
            behavior.path = [];
        else if (behavior.blockedSince == undefined)
            behavior.blockedSince = now;
        else if (now - behavior.blockedSince >= BLOCKED_GIVE_UP_MS)
        {
            const goal = behavior.path[behavior.path.length - 1];
            behavior.path = [];
            wanderOff(behavior, surroundings, now, goal);
        }
        return;
    }
    behavior.blockedSince = undefined;
    if (isHelperAtEnd(behavior, surroundings, at))
    {
        behavior.path = [];
        behavior.returnHomeAt = now + randomBetween(WANDER_STAY_MS);
        arrive(behavior, now);
        return;
    }
    behavior.at = at;
    behavior.path.splice(0, reached);
    if (behavior.path.length > 0)
        faceToward(behavior, surroundings, getNextAim(behavior, surroundings, at, aside, 0).point);
    else
    {
        arrive(behavior, now);
        // About a task, it carries on with it at once (a run about goes straight on to the next).
        if (behavior.walk == "task")
            taskOn(behavior, surroundings, now);
        if (behavior.path.length == 0)
            look(behavior, surroundings, now, true);
    }
    surroundings.showAt();
}

// How fast it walks, in world units a second: at a stroll, but about a task that hurries it.
function getPace(behavior: HelperBehavior): number
{
    const K = ChatTaskKindEnumMap;
    const kind = (behavior.walk == "task") ? behavior.task?.kind : undefined;
    return (kind == K.RunAbout) ? RUN_SPEED : (kind == K.Lead) ? LEAD_SPEED
        : (kind == K.Follow || kind == K.Join || kind == K.Avoid) ? FOLLOW_SPEED : WALK_SPEED;
}

// Of the points of its way from one on, the first it heads for from where it is, and where (see aim). One to the side
// of its way beside a turn may be no farther on than it is already, either way it walks there, and is passed by.
function getNextAim(behavior: HelperBehavior, surroundings: HelperSurroundings, at: Vec3, aside: number,
    from: number): {index: number, point: Vec3}
{
    let index = from;
    while (index < behavior.path.length - 1)
    {
        const point = behavior.path[index];
        const aimed = aim(behavior, surroundings, index, aside);
        const on = behavior.path[index + 1];
        const isAhead = (x: number, z: number) => (aimed.x - at.x) * x + (aimed.z - at.z) * z > 0;
        if (aimed === point || (isAhead(on.x - point.x, on.z - point.z) && isAhead(point.x - at.x, point.z - at.z)))
        {
            return {index, point: aimed};
        }
        ++index;
    }
    return {index, point: behavior.path[index]};
}

// How many grid steps across its way (to its right, if positive) it walks for now to pass the other helpers ahead on
// its floor (but any walking across it): the lane (see countLanes) nearest its way that keeps HELPER_SPACE from each,
// else the one keeping farthest. One coming toward it is passed on the side it is on already, else away from that one,
// else on its right, as that one does likewise, and is reckoned where its own way runs so that the two reckon alike.
// One beside or behind only keeps it aside. None on its way's last step, which ends where it ends.
function getAside(behavior: HelperBehavior, surroundings: HelperSurroundings): number
{
    const [point, next] = behavior.path;
    const width = (next == undefined) ? 0 : distanceAcross(point, next);
    if (width < SAME_PLACE)
        return 0;
    const ahead = {x: (next.x - point.x) / width, z: (next.z - point.z) / width};
    const acrossOf = (place: Vec3) => (place.z - point.z) * ahead.x - (place.x - point.x) * ahead.z;
    const lanesNow = acrossOf(behavior.at) / width;
    const sideNow = (Math.abs(lanesNow) >= 0.5) ? Math.sign(lanesNow) : undefined;
    // Each by how far across its way, and how far behind it (none, for one ahead, which it passes that far across).
    const passing: {across: number, behind: number, coming: boolean}[] = [];
    for (const other of surroundings.getOtherHelpers())
    {
        const heading = getHeading(other);
        const along = (heading == undefined) ? 0 : heading.x * ahead.x + heading.z * ahead.z;
        const coming = along < 0;
        const forward = (other.at.x - behavior.at.x) * ahead.x + (other.at.z - behavior.at.z) * ahead.z;
        if ((heading == undefined || Math.abs(heading.z * ahead.x - heading.x * ahead.z) <= Math.abs(along))
            && Math.abs(other.at.y - behavior.at.y) <= SAME_FLOOR_HEIGHT && forward < PASSING_LOOKAHEAD
            && (forward >= 0 || (forward > -HELPER_SPACE && sideNow != undefined)))
        {
            passing.push({across: acrossOf((coming && forward >= 0) ? other.path[0] : other.at),
                behind: Math.min(forward, 0), coming: coming && forward >= 0});
        }
    }
    const clearance = (lanes: number) => Math.min(...passing.map(({across, behind}) =>
        Math.hypot(behind, across - lanes * width)));
    const clears = (lanes: number) => clearance(lanes) >= HELPER_SPACE;
    if (clears(0))
        return 0;
    // Clearing them all, then nearer its way; else keeping farther from them; of two alike, nearer where it walks now.
    const isBetter = (lanes: number, than: number) => (clears(lanes) != clears(than)) ? clears(lanes)
        : (clears(lanes) && Math.abs(lanes) != Math.abs(than)) ? Math.abs(lanes) < Math.abs(than)
        : (!clears(lanes) && Math.abs(clearance(lanes) - clearance(than)) > SAME_PLACE)
            ? clearance(lanes) > clearance(than)
        : Math.abs(lanes - lanesNow) < Math.abs(than - lanesNow) - SAME_PLACE;
    let best = 0;
    for (const side of [1, -1])
    {
        if (passing.some(({across, coming}) => coming && Math.abs(across) < HELPER_SPACE
            && side != (sideNow ?? ((across > SAME_PLACE) ? -1 : 1))))
        {
            continue;
        }
        const room = countLanes(behavior, surroundings, 0, side, MAX_ASIDE_LANES);
        for (let lanes = side; Math.abs(lanes) <= room; lanes += side)
        {
            if (isBetter(lanes, best))
                best = lanes;
        }
    }
    return best;
}

// How far it walks in a step of a stride: less while another helper walking its way within HELPER_SPACE beyond the
// stride goes first, so that two in a way too narrow to walk abreast fall in line: YIELDING_PACE of it at most, and
// never up level with that one. Of two, reckoned alike along the way between theirs, the one ahead goes first, else the
// one on the right, else the one put farther west (or north), so that only one gives way, and one ahead never stops it.
function getStride(behavior: HelperBehavior, surroundings: HelperSurroundings, stride: number): number
{
    const mine = getHeading(behavior);
    let most = stride;
    for (const other of surroundings.getOtherHelpers())
    {
        const theirs = getHeading(other);
        if (mine == undefined || theirs == undefined || Math.abs(other.at.y - behavior.at.y) > SAME_FLOOR_HEIGHT
            || distanceAcross(other.at, behavior.at) >= HELPER_SPACE + stride
            || Math.abs(mine.z * theirs.x - mine.x * theirs.z) > mine.x * theirs.x + mine.z * theirs.z)
        {
            continue;
        }
        const length = Math.hypot(mine.x + theirs.x, mine.z + theirs.z);
        const way = {x: (mine.x + theirs.x) / length, z: (mine.z + theirs.z) / length};
        const forward = (other.at.x - behavior.at.x) * way.x + (other.at.z - behavior.at.z) * way.z;
        const right = (other.at.z - behavior.at.z) * way.x - (other.at.x - behavior.at.x) * way.z;
        const putFirst = other.home.x < behavior.home.x
            || (other.home.x == behavior.home.x && other.home.z < behavior.home.z);
        if (forward > SAME_PLACE || (forward > -SAME_PLACE
            && (right > SAME_PLACE || (right > -SAME_PLACE && putFirst))))
        {
            most = Math.min(most, YIELDING_PACE * stride, Math.max(0, forward - SAME_PLACE));
        }
    }
    return most;
}

// Which way across the floor it walks, as its way runs on from the point it heads for (so that walking to one side of
// it skews nothing): a unit vector, or none while it stands.
function getHeading(behavior: HelperBehavior): {x: number, z: number} | undefined
{
    if (behavior.path.length == 0 || behavior.smallTalk != undefined)
        return undefined;
    const [from, to] = (behavior.path.length > 1) ? behavior.path : [behavior.at, behavior.path[0]];
    const length = distanceAcross(from, to);
    return (length < SAME_PLACE) ? undefined : {x: (to.x - from.x) / length, z: (to.z - from.z) / length};
}

// How many lanes beside its way at a point of it there are to one side (1, its right; -1, its left), up to a most: grid
// steps across its way on from there a body can stand on one after another, beside the points before and after it
// too, so that it cuts no corner coming to the lane or leaving it.
function countLanes(behavior: HelperBehavior, surroundings: HelperSurroundings, index: number, side: number,
    most: number): number
{
    const point = behavior.path[index];
    const next = behavior.path[index + 1];
    if (next == undefined || VoxelPathUtil.toVertex(next) == undefined)
        return 0;
    const along = {x: next.x - point.x, z: next.z - point.z};
    const isOpen = ObjectObstacleUtil.getClearance(surroundings.objectById);
    let lanes = 0;
    while (lanes < most && [-1, 0, 1].every(i => {
        const vertex = VoxelPathUtil.toVertex({x: point.x + i * along.x - side * (lanes + 1) * along.z, y: point.y,
            z: point.z + i * along.z + side * (lanes + 1) * along.x});
        return vertex != undefined && VoxelPathUtil.isStandable(surroundings.voxels, vertex) && isOpen(vertex);
    }))
    {
        ++lanes;
    }
    return lanes;
}

// Where it heads for a point of its way: there, or a number of grid steps across its way (see getAside), as many of
// them as there are lanes.
function aim(behavior: HelperBehavior, surroundings: HelperSurroundings, index: number, aside: number): Vec3
{
    const point = behavior.path[index];
    const side = Math.sign(aside);
    const lanes = (aside == 0) ? 0 : side * countLanes(behavior, surroundings, index, side, Math.abs(aside));
    if (lanes == 0)
        return point;
    const next = behavior.path[index + 1];
    return {x: point.x - lanes * (next.z - point.z), y: point.y, z: point.z + lanes * (next.x - point.x)};
}

// Whether a step to there, past the first `reached` points of its way, is kept from it: by a block, or something as
// solid, on a vertex it would step on (home, where it was put, aside), or by coming up closer to someone than it may.
// Stepping away from someone already that close is fine, and so is a step no nearer them than its way was found to keep
// (see getNearestOnWay), or it could not get round someone it stands beside.
function isBlocked(behavior: HelperBehavior, surroundings: HelperSurroundings, to: Vec3, reached: number): boolean
{
    const steppedOn = behavior.path.slice(0, reached + 1)
        .filter(point => !HelperBehaviorUtil.isSamePlace(point, behavior.home))
        .map(point => VoxelPathUtil.toVertex(point))
        .filter((vertex): vertex is VoxelVertex => vertex != undefined);
    const isOpen = ObjectObstacleUtil.getClearance(surroundings.objectById);
    if (steppedOn.some(vertex => !VoxelPathUtil.isStandable(surroundings.voxels, vertex) || !isOpen(vertex)))
        return true;
    return getPeopleOnFloor(behavior, surroundings).some(them => closesIn(behavior, them, to, PERSONAL_SPACE)
        && distanceAcross(them, to) < getNearestOnWay(behavior, them));
}

// How near someone its way may bring it at the least, as it was found (see findReach): every vertex of it is as far from
// them as the one it was found from, and a straight step between two such vertices cuts this much nearer.
function getNearestOnWay(behavior: HelperBehavior, them: Vec3): number
{
    if (behavior.pathFrom == undefined)
        return Infinity;
    const kept = distanceAcross(them, behavior.pathFrom);
    return Math.sqrt(Math.max(0, kept * kept - 0.5 * VOXEL_CELL_SIZE * VOXEL_CELL_SIZE));
}

// Whether a step to there brings it up closer than HELPER_SPACE to another helper that near the end of its way, where
// it stands clear of every one, so that it stops short there rather than inside one.
function isHelperAtEnd(behavior: HelperBehavior, surroundings: HelperSurroundings, to: Vec3): boolean
{
    const end = behavior.path[behavior.path.length - 1];
    const others = surroundings.getOtherHelpers().map(({at}) => at)
        .filter(at => Math.abs(at.y - behavior.at.y) <= SAME_FLOOR_HEIGHT);
    return others.some(at => distanceAcross(at, end) < HELPER_SPACE && closesIn(behavior, at, to, HELPER_SPACE))
        && others.every(at => distanceAcross(at, behavior.at) >= 2 * PLAYER_RADIUS_XZ);
}

function closesIn(behavior: HelperBehavior, them: Vec3, to: Vec3, space: number): boolean
{
    return distanceAcross(them, to) < space && distanceAcross(them, to) < distanceAcross(them, behavior.at);
}

// Where it was going: there a while before it heads home (or, roaming, on), and home a while before it wanders off. Come
// to see something, it looks a moment before it says its remark.
function arrive(behavior: HelperBehavior, now: number): void
{
    if (behavior.walk == "see" && behavior.sight != undefined)
        behavior.sight.saysAt = now + randomBetween(SIGHT_QUIET_MS);
    else if (behavior.walk == "wander" && behavior.prefs.anchoredToHome)
        behavior.returnHomeAt = now + randomBetween(WANDER_STAY_MS);
    else if (behavior.walk != "meet")
        behavior.nextWanderAt = now + getIdleTime(behavior.prefs);
}

// How long it idles before it next wanders, in milliseconds.
function getIdleTime(prefs: BehaviorPrefs): number
{
    return 1000 * randomBetween([prefs.minIdleTime, prefs.maxIdleTime]);
}

// Standing, it looks at what a task has it face (see getTaskGaze), else at whom it talks with, else at what it came to
// see, and else, at home, the way it was put: once a talk is over, or as soon as it walks in, which leaves it facing
// the way it came. Thinking of an answer, it turns to whom it is for as soon as it has nothing else left to say.
function look(behavior: HelperBehavior, surroundings: HelperSurroundings, now: number, arrived: boolean = false): void
{
    if (behavior.answering != undefined && behavior.bubbles.length == 0 && now >= behavior.nextBubbleAt)
        HelperBehaviorUtil.talkWith(behavior, [behavior.answering], now);
    const taskGaze = (behavior.answering == undefined) ? getTaskGaze(behavior, surroundings, now) : undefined;
    const them = getGazeTarget(behavior, surroundings, now);
    if (taskGaze != undefined)
        faceToward(behavior, surroundings, taskGaze);
    else if (them != undefined)
        faceToward(behavior, surroundings, them);
    else if (behavior.sight?.saysAt != undefined)
        faceToward(behavior, surroundings, behavior.sight.point);
    else if (HelperBehaviorUtil.isSamePlace(behavior.at, behavior.home)
        && (arrived || now - behavior.lastTalkAt >= STAY_AFTER_TALK_MS))
    {
        face(behavior, surroundings, HelperBehaviorUtil.getFacingPut(behavior.homeQuarterTurns));
    }
}

// Where whom it talks with stand: the helper it chats with; those it speaks to, or is about to answer, wherever they are
// in its room, each in turn for a moment when they are several; once it is done speaking, the nearest of them still in
// earshot, until it has been quiet a while.
function getGazeTarget(behavior: HelperBehavior, surroundings: HelperSurroundings, now: number): Vec3 | undefined
{
    const partner = HelperBehaviorUtil.getSmallTalkPartner(behavior);
    if (partner != undefined)
        return partner.at;
    const present = behavior.talkingWith.map(userID => surroundings.getPerson(userID))
        .filter((pos): pos is Vec3 => pos != undefined);
    if (present.length == 0)
        return undefined;
    if (HelperBehaviorUtil.isSpeaking(behavior, now))
        return present[Math.floor((now - behavior.talkingSince) / GLANCE_MS) % present.length];
    if (now - behavior.lastTalkAt >= STAY_AFTER_TALK_MS)
        return undefined;
    return present.filter(pos => HelperBehaviorUtil.isInEarshot(behavior, pos))
        .sort((a, b) => distanceAcross(a, behavior.at) - distanceAcross(b, behavior.at))[0];
}

function faceToward(behavior: HelperBehavior, surroundings: HelperSurroundings, point: Vec3): void
{
    if (distanceAcross(point, behavior.at) >= SAME_PLACE)
        face(behavior, surroundings,
            NpcFacingUtil.getDegrees({x: point.x - behavior.at.x, y: 0, z: point.z - behavior.at.z}));
}

// Browsers turn it there over a moment (see NpcGameObject).
function face(behavior: HelperBehavior, surroundings: HelperSurroundings, degrees: number): void
{
    if (Math.abs(NpcFacingUtil.getTurn(behavior.facing, degrees)) < MIN_TURN_DEGREES)
        return;
    behavior.facing = degrees;
    surroundings.showFacing();
}

// Free to chat with another helper: not chatting already, nor looking at something, nor about what an answer set it on,
// nor waiting on someone typing, nor saying anything or thinking of it, nor still after a move, nor lately talking with
// someone, and not waiting to chat again.
function isFreeToChat(behavior: HelperBehavior, now: number): boolean
{
    return behavior.smallTalk == undefined && behavior.sight == undefined && behavior.task == undefined
        && behavior.waitingFor == undefined && now >= behavior.nextSmallTalkAt && now >= behavior.frozenUntil
        && !HelperBehaviorUtil.isSpeaking(behavior, now) && now - behavior.lastTalkAt >= STAY_AFTER_TALK_MS;
}

// Whether nothing stands between two helpers (by their feet) at about the height of their heads.
function canSee(voxels: Voxel[], a: Vec3, b: Vec3): boolean
{
    return isInSight(voxels, {x: a.x, y: a.y + SIGHT_HEIGHT, z: a.z}, {x: b.x, y: b.y + SIGHT_HEIGHT, z: b.z});
}

// Whether no block stands between two points.
function isInSight(voxels: Voxel[], from: Vec3, to: Vec3): boolean
{
    const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / SIGHT_STEP);
    for (let i = 1; i < steps; ++i)
    {
        const t = i / steps;
        if (VoxelQueryUtil.isPointInVoxelBlock(voxels, {x: from.x + (to.x - from.x) * t,
            y: from.y + (to.y - from.y) * t, z: from.z + (to.z - from.z) * t}))
        {
            return false;
        }
    }
    return true;
}

// Within its wander radius of home.
function clampToLeash(behavior: HelperBehavior, point: Vec3): Vec3
{
    const radius = behavior.prefs.wanderRadius;
    const away = distanceAcross(point, behavior.home);
    if (away <= radius)
        return point;
    return {x: behavior.home.x + (point.x - behavior.home.x) * radius / away, y: point.y,
        z: behavior.home.z + (point.z - behavior.home.z) * radius / away};
}

function getPeopleOnFloor(behavior: HelperBehavior, surroundings: HelperSurroundings): Vec3[]
{
    return surroundings.getPeople().filter(pos => onFloorOf(behavior, pos));
}

// Whether a player (by its position, at its middle) stands on the helper's own floor.
function onFloorOf(behavior: HelperBehavior, playerPos: Vec3): boolean
{
    return Math.abs(VoxelPathUtil.feetOf(playerPos).y - behavior.at.y) <= SAME_FLOOR_HEIGHT;
}

// Whether a point stands at about the height of home.
function onFloorOfHome(behavior: HelperBehavior, point: Vec3): boolean
{
    return Math.abs(point.y - behavior.home.y) <= SAME_FLOOR_HEIGHT;
}

function namedIn(text: string, name: string): boolean
{
    return new RegExp(`(^|[^\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "iu")
        .test(text);
}

function distanceAcross(a: Vec3, b: Vec3): number
{
    return Math.hypot(a.x - b.x, a.z - b.z);
}

function randomBetween([min, max]: number[]): number
{
    return min + Math.random() * (max - min);
}

export default HelperBehaviorUtil;
