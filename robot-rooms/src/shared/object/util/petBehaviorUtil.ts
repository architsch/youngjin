import Vec3 from "../../math/types/vec3";
import Voxel from "../../voxel/types/voxel";
import { PET_BODY_HEIGHT,
    PET_BODY_WIDTH } from "../../graphics/mesh/composition/types/compositionConstants/petCompositionConstants";
import PhysicsManager from "../../physics/physicsManager";
import { COLLISION_LAYER_HEIGHT, HOUR_IN_MS, PLAYER_MESSAGE_EXPIRATION_MS, SIGNAL_BATCH_SEND_INTERVAL,
    VOXEL_CELL_SIZE } from "../../system/sharedConstants";
import VoxelReach from "../../voxel/types/voxelReach";
import VoxelVertex from "../../voxel/types/voxelVertex";
import VoxelPathUtil from "../../voxel/util/voxelPathUtil";
import VoxelQueryUtil from "../../voxel/util/voxelQueryUtil";
import ObjectTypeConfigMap from "../maps/objectTypeConfigMap";
import PetLineMap from "../maps/petLineMap";
import AddObjectSignal from "../types/addObjectSignal";
import ChatTask from "../types/chatTask";
import { ChatTaskKindEnumMap } from "../types/chatTaskKind";
import { PetAction, PetActionEnumMap } from "../types/petAction";
import PetBehavior from "../types/petBehavior";
import PetCompanion from "../types/petCompanion";
import { PetCryStyle } from "../types/petCryStyle";
import { PetCue } from "../types/petCue";
import { PetEditKind } from "../types/petEditKind";
import PetEditSite from "../types/petEditSite";
import { PetEmotion, PetEmotionEnumMap } from "../types/petEmotion";
import { PetEmotionShift, PetEmotionShiftEnumMap } from "../types/petEmotionShift";
import { FaceExpression, FaceExpressionEnumMap } from "../types/faceExpression";
import PetIdentity from "../types/petIdentity";
import { PetInjection, PetInjectionEnumMap } from "../types/petInjection";
import PetLine from "../types/petLine";
import PetNeeds from "../types/petNeeds";
import PetNotice from "../types/petNotice";
import PetPersonSighting from "../types/petPersonSighting";
import PetShownState from "../types/petShownState";
import PetSighting from "../types/petSighting";
import { PetSpeechToneEnumMap } from "../types/petSpeechTone";
import PetSurroundings from "../types/petSurroundings";
import PetTask from "../types/petTask";
import PetThingFeeling from "../types/petThingFeeling";
import PetTraits from "../types/petTraits";
import { PetUpset, PetUpsetEnumMap } from "../types/petUpset";
import { PATH_SPEED_STEP } from "../types/setObjectPathSignal";
import FacedPlayerUtil from "./facedPlayerUtil";
import MessageLinkUtil from "./messageLinkUtil";
import NpcFacingUtil from "./npcFacingUtil";
import ObjectObstacleUtil from "./objectObstacleUtil";
import PetAffinityUtil from "./petAffinityUtil";
import PetBodyUtil, { PET_WALKER } from "./petBodyUtil";
import PetEmotionUtil, { ANGER_GAIN_BY_AGGRESSIVENESS, ANGRY_AT, FLEE_HORROR, HORROR_GAIN_BY_BRAVERY, SLEEPY_AT }
    from "./petEmotionUtil";
import PetIdentityUtil, { PET_TRAIT_LEVELS } from "./petIdentityUtil";
import PetNeedsUtil from "./petNeedsUtil";
import PetShownStateUtil from "./petShownStateUtil";
import PetTasteUtil from "./petTasteUtil";
import StringUtil from "../../math/util/stringUtil";

// How a pet behaves, wherever it is played: by its owner's browser (see PetDriverUtil), or by the server, for a pet
// the room keeps or an agent's (see PetPlayUtil). Whoever plays it moves its body by physics along the way it sets
// (see steer), gives it a beat a few times a second (see update), tells it what happens to it (a blast, a push, a
// fright, something built near it, a line someone said, someone typing it a line or speaking to it and what it answers,
// what was put into it), and shows the room what it then shows of itself (see getShownState).
//
// It does one thing at a time, and a thing that matters more takes over from one that matters less: panic first, then
// an attack, a flight (or shying away from a lesser fright), a cry once it is sad enough (see startCry), going to
// whoever said its name in a line another answers, a talk with someone who spoke to it (by its name too, which it
// answers where it stands) or is typing it a line, getting out of a fan's wind that holds it up (staying with whoever
// called it gives way to that too), what its own answer to someone set it about for a while (see PetTask), sleep, a
// romp or a game it is at, watching someone build, and only then its idle doings (going up to someone near to follow or
// hug them, the oftener the more it depends on people; a chat with another pet, a word to someone near, a word on
// something placed near it, a game with another pet, a romp, a wander), each a good while after the last, and none
// begun but from standing idle or a stroll. With someone (see isWithSomeone) or
// watching someone build, it begins no fight and has no cry till that is over; and what someone builds near it, it
// leaves anything for but a fright and what it is at with or for someone (see noticeEdit), unless enough pets watch
// them already. It keeps to people (see findCompanion): near one as they play,
// its owner above anyone else, and where one builds while they do. Out of battery it does none of these but wander,
// and that slowly (see PET_POWERLESS_PACE). Put down behind a door, it walks out of it before anything else (see
// enter). Whatever happens to it, it reacts to only after a moment (see PET_REACTION_MS), though what a thing does to
// it, it does at once. Its
// health and its battery run down as it is played, unless its health is kept where it is (see PetIdentity), and its
// anger, horror, sadness and fatigue come and go with what happens to it, what its own answers say a talk did to it (see
// takeToHeart) and what it is like (see PetTraits).

// How long a pet's health lasts from full, and its battery, while it is played.
export const PET_HEALTH_HOURS = 6;
export const PET_ENERGY_HOURS = 1.5;
// Health left for less than this long is failing: it says so.
export const PET_DYING_HOURS = 1;
// How many times as fast its health goes while another pet attacks it, and the hours' worth a cannon ball's blast takes:
// so both take a share of its health that grows as that lasts less.
export const PET_ATTACK_DAMAGE_RATE = 45;
export const PET_BLAST_DAMAGE_HOURS = 0.75;
// The share of its health a wrench mends (see inject); a battery charges it in full.
export const PET_WRENCH_HEALTH = 1 / 3;
// How long it stays awake before it is worn out, and how long it sleeps that off, in seconds; and the fatigue from
// which it lies down once it has nothing else on (its eyes droop from SLEEPY_AT).
const AWAKE_SECONDS = 20 * 60;
const SLEEP_SECONDS = 90;
export const SLEEP_AT = 0.92;
// Anger, horror and sadness die down by this share a second: anger faster the less aggressive it is, anger and sadness
// faster still over something pleasant; horror faster while it panics.
const ANGER_DECAY = 0.08;
const ANGER_DECAY_BY_AGGRESSIVENESS = [1.4, 1, 0.6];
export const PLEASANT_CALM = 3;
const HORROR_DECAY = 0.06;
const PANIC_CALM = 4;
export const SADNESS_DECAY = 0.03;
// Anger a second while it is attacked, and while a pet it hates is near enough to set on (see ATTACK_SIGHT) and it has
// not just fought, which nothing pleasant about it then calms any faster; sadness a second while it is attacked; each
// by what it is like (see PetEmotionUtil). And how near a pet it hates it would rather not stop, given the choice, with
// a margin (see isNearHated).
const ATTACKED_ANGER_RATE = 0.15;
export const ATTACKED_SADNESS_RATE = 0.05;
export const HATED_ANGER_RATE = 0.15;
const HATED_DISTANCE = 3;
const HATED_MARGIN = 0.5;
// What the things about it stir in it (see lookAbout): how near its eyes a thing in its sight reaches it at all, how
// often it looks, and how hard the things of one emotion pull together at most.
export const FEEL_DISTANCE = 4;
export const FEEL_SCAN_MS = 1000;
export const FEEL_PULL_CAP = 1.5;
// What a pull of one does a second: anger, horror and sadness it rouses, each by what the pet is like, the first two
// only up to their caps, short of a fight and of a panic; the share of its waking tiredness it adds; and how many
// times as fast again a glad one has anger and sadness die down.
export const OBJECT_ANGER_RATE = 0.03;
export const OBJECT_HORROR_RATE = 0.012;
export const OBJECT_SADNESS_RATE = 0.012;
export const BORED_FATIGUE_SCALE = 0.5;
export const GLAD_CALM = 2;
export const OBJECT_ANGER_CAP = 0.65;
export const OBJECT_HORROR_CAP = 0.6;
// How long, having let an emotion out (in a cry), it takes none of it from the things about it.
export const EMOTION_SPENT_MS = [180_000, 300_000];
// It panics from this much horror up, and calms down only once it is well below that (from FLEE_HORROR it runs from
// what frightened it for a moment, and from less only shies away from it: see shyAway).
export const PET_PANIC_START = 0.75;
export const PET_PANIC_STOP = 0.25;
// It sets on a pet it hates from this much anger (it scowls from ANGRY_AT).
export const ATTACK_ANGER = 0.7;
// A cry (see startCry), which lets its sadness out: from how much sadness it cries; how long, once it is where it does;
// how long it may take getting there before it cries where it has got to, and how fast it goes; what a cry takes off
// its sadness, and how long before another; how far it looks for a pet or a person to confide in, and for a place to
// cry by itself or out loud; how long it leaves between two things it says in tears; how far from anyone a place to
// cry by itself would rather be; and the moment each way of crying has words for.
export const CRY_SADNESS = 0.7;
export const CRY_MS = [7000, 12_000];
export const CRY_TRAVEL_MS = 6000;
export const CRY_SPEED = 2.4;
export const CRY_RELIEF = 0.5;
export const CRY_COOLDOWN_MS = 60_000;
export const CRY_REACH = 8;
export const CRY_WORDS_GAP_MS = [1500, 3000];
export const CRY_SOLITUDE = 3;
export const CRY_CUES: {[style in PetCryStyle]: PetCue} =
    {cling: "cryCling", confide: "cryConfide", corner: "cryCorner", aloud: "cryAloud"};
// A fright (see expose): how far it carries to a pet, by how brave the pet is, losing little of its force at first and
// the most toward its end; and what an attack beginning, a cannon ball bursting and a body thrown by a fan's wind each
// rouse at its middle, in anger and in horror, with the share of that distance it reaches.
export const PET_FRIGHT_RADIUS_BY_BRAVERY = [13, 10, 7];
export const PET_ATTACK_FRIGHT = {anger: 0.3, horror: 0.5, reach: 1};
export const PET_BLAST_FRIGHT = {anger: 0.1, horror: 0.7, reach: 1};
export const PET_GUST_FRIGHT = {anger: 0.05, horror: 0.35, reach: 1};
// A cannon ball bouncing frightens less than one bursting: by these shares of that one's force and reach.
export const PET_BOUNCE_FRIGHT_SHARE = {force: 0.6, reach: 0.75};
export const PET_BOUNCE_FRIGHT = {anger: PET_BOUNCE_FRIGHT_SHARE.force * PET_BLAST_FRIGHT.anger,
    horror: PET_BOUNCE_FRIGHT_SHARE.force * PET_BLAST_FRIGHT.horror,
    reach: PET_BOUNCE_FRIGHT_SHARE.reach * PET_BLAST_FRIGHT.reach};

// What it notices, it reacts to only after a moment, in milliseconds: something built, its name, someone speaking to
// it, what was put into it, another pet asking it to chat, its owner gone off; and what startles it (a blast, a push,
// a fright, being set on) sooner.
export const PET_REACTION_MS = [600, 1500];
export const PET_START_MS = [300, 700];

// How fast it goes, in world units a second: at a stroll, out of the door it comes into a room by, to see what someone
// has just built, after whoever it keeps to or follows, after one it follows who has got well ahead of it, running
// across the room to watch someone build, to whoever said its name, in a fright, at what it attacks and back from it,
// to someone it hugs and keeping by them, and out of a fan's wind.
const WALK_SPEED = 0.8;
const ENTERING_SPEED = 1.6;
const EDIT_VISIT_SPEED = 2;
export const FOLLOW_SPEED = 2;
export const FOLLOW_RUN_SPEED = 3;
const WATCH_RUN_SPEED = 3.4;
const COME_SPEED = 2.8;
const PANIC_SPEED = 3.5;
const FLEE_SPEED = 3;
const CHARGE_SPEED = 6;
const BACK_OFF_SPEED = 2.6;
export const HUG_SPEED = 1.6;
const PRESS_SPEED = 1.2;
const WIND_ESCAPE_SPEED = 2;
// How fast it turns, in degrees a second, at its ease and in a fight or a fright; and how far off its way it may face
// and still go: farther off, it stands and turns to it first.
export const PET_TURN_RATE = 100;
export const PET_HURRIED_TURN_RATE = 300;
export const PET_MAX_DEGREES_OFF_WAY = 25;
// Out of battery it goes and turns at about this share of its pace (but out of the door it comes into a room by), and
// so gives a way up only that much later.
export const PET_POWERLESS_PACE = 0.2;
// A point of its way is reached this near across the floor, one lower by this much more is a drop (a stair's step is
// not), and a way given up once it has got nowhere for this long; its way into a room, once it has taken this long over
// it.
export const REACHED_DISTANCE = 0.12;
const REACHED_HEIGHT = 1.5 * COLLISION_LAYER_HEIGHT;
const STUCK_MS = 2500;
const PROGRESS_DISTANCE = 0.25;
export const PET_ENTERING_TIMEOUT_MS = 6000;
// A way set again counts as another only if it ends this far from where the last did.
const SAME_WAY_DISTANCE = 0.3;

// A wander: how far it looks for somewhere to go, up and down stairs too, the least it goes, and how long it stands
// between two (and before its first, as it comes into a room, whose doorway it soon leaves).
export const WANDER_REACH = 12;
export const MIN_WANDER_DISTANCE = 1.5;
const IDLE_MS = [8000, 24_000];
const FIRST_IDLE_MS = [500, 2000];
// How far from whoever it keeps to it lets itself be across the floor plan, on whichever floor, by how it depends on
// people (the least dependent goes where it likes, and watches nobody build); and how much farther they may get before
// it goes after them.
export const PET_LEASH_BY_DEPENDENCE = [Infinity, 8, 3.5];
export const PET_LEASH_SLACK = 1.5;
// Dying, any pet keeps this close to its owner, to be given a wrench; while they edit, as close to what they look at as
// it would watch them build from (see PET_EDIT_VIEW_DISTANCE).
export const PET_DYING_LEASH = 2;
// Whom it keeps to (see findCompanion): how long before it thinks again; how likely its owner, where anyone else is
// about too; and how far off someone else counts for half as much as someone right beside it.
const COMPANION_MS = [45_000, 120_000];
export const PET_OWNER_PREFERENCE = 0.75;
const COMPANION_HALF_DISTANCE = 10;
// Where it wanders to (see pickWanderPlace), by how curious it is: how often up or down a stair, where it can; how far
// it likes to go, a place this much farther off counting a share 1/e as much; and how much a place's oddity draws it,
// the least curious away from it, the most toward it. A place is odd for how high it is, a drop beside it, how walled
// in it is, a fan this near it, and how far it lies from the last few places it went to, which are known to it: up to
// one each, for a place a stair's height up, and one this far from the nearest known place.
export const PET_OTHER_FLOOR_CHANCE_BY_CURIOSITY = [0.15, 0.25, 0.4];
export const PET_WANDER_SCALE_BY_CURIOSITY = [1.5, 2.5, 8];
export const PET_CURIOSITY_PULL = [-1, 0.2, 1];
const NUM_PLACES_REMEMBERED = 8;
const UNKNOWN_DISTANCE = 4;
const HIGH_PLACE_HEIGHT = 2;
const DROP_LAYERS = 3;
const FAN_DISTANCE = 2.5;
// Past its leash, it looks for a way after whoever it keeps to this often, out to a walk this long, and says so this
// often. It sets off after them a moment after they have got past it, and later the farther off they are, by up to this
// much more from this far; past that walk it heads for anywhere within so many points of the grid of where they stand,
// stopping within this share of its leash of them (see followFar), and finding no way to them at all, it tries again
// only this long after.
const FOLLOW_RETRY_MS = 2000;
const MAX_FOLLOW_REACH = 24;
const FOLLOW_WORDS_CHANCE = 0.3;
export const PET_FOLLOW_STAGGER_MS = 5000;
const FOLLOW_STAGGER_DISTANCE = 20;
const FAR_GOAL_RADIUS = 2;
const FOLLOW_NEARNESS = 0.6;
const FOLLOW_FAR_RETRY_MS = 6000;
// How many halvings find where a way comes near enough (see stopShort).
const STOP_SHORT_STEPS = 12;
// It keeps this far from people and from other pets where it stops (no nearer a pet than two that chat may be), and
// seeks a pet out this often, by how sociable it is, to stop within this of one.
export const PERSON_SPACE = 1.2;
const PET_SPACE = 1.4;
const COMPANY_CHANCE_BY_SOCIABILITY = [0.1, 0.35, 0.65];
const COMPANY_DISTANCE = 2.5;
// Going up to someone (at their call, in tears, or sent to them by its own answer), it stops this far from them, middle
// to middle, give or take this: far enough that their first-person view, looking level, shows the upper half of its
// screen over the chat bar along the bottom of a desktop window. To hug or follow them it stops farther off (see
// PET_HUG_DISTANCE).
export const PET_APPROACH_DISTANCE = 2.2;
export const PET_APPROACH_SLACK = 0.2;
// Two points are on one floor if no further apart in height.
export const SAME_FLOOR_HEIGHT = 1;

// After any of its idle doings (a chat, a word, a talk with someone), it begins no other of its own accord for this
// long, but going up to someone (see PET_AFFECTION_INTERVAL_MS_BY_DEPENDENCE), which waits on none and holds none up.
const QUIET_MS = [8000, 16_000];
// A chat: how near and how often it begins one, by how sociable it is; how near the other may be, middle to middle,
// before it backs off from it, and how far it then backs, which leaves about a body's width between their faces; how
// long a line stays up to be read; and how long it waits on the other's answer past that.
export const TALK_DISTANCE = 3.2;
export const TALK_BREAK_DISTANCE = 5;
export const PET_TALK_MIN_SPACE = 1.4;
export const PET_TALK_SPACE = 1.7;
const TALK_INTERVAL_MS_BY_SOCIABILITY = [[150_000, 300_000], [80_000, 160_000], [50_000, 100_000]];
const TALK_RETRY_MS = 6000;
const TALK_GRACE_MS = 6000;
const MIN_BUBBLE_MS = 2000;
const BUBBLE_NOTICE_MS = 800;
const BUBBLE_MS_PER_CHAR = 60;
// How likely a happy moment (any glad line it says) is to set it hopping for joy, by how sociable it is: while the line
// is read, and in a chat until its next line.
export const PET_JOY_HOP_CHANCE_BY_SOCIABILITY = [0, 0.09, 0.21];
// What it says stays up a good while after it has been read, as long as a player's message does or this many times
// its reading, whichever is longer, unless it says something else first.
export const BUBBLE_READS = 3;
// Its face keeps the mood of what it said or did this long after that is over (see getExpression).
export const PET_MOOD_LINGER_MS = [6000, 8000];
// A word on something near it: how near, and how often, the less sociable the oftener; and how long after any of its
// idle doings at the latest, so that it is never long at nothing with a thing by it.
export const REMARK_DISTANCE = 5;
const REMARK_INTERVAL_MS_BY_SOCIABILITY = [[45_000, 90_000], [55_000, 110_000], [80_000, 160_000]];
const REMARK_RETRY_MS = 15_000;
export const LULL_MS = [35_000, 50_000];
// Which thing its word is on: one that stirs something in it weighs so much more, at the strongest, and so many times
// more again where that is what it feels already. And how often it then does something about the thing (see
// reactToThing), at the strongest, and how many times oftener where that is what it feels already.
export const STIR_WEIGHT = 2;
export const TUNE_WEIGHT = 2.5;
export const REACTION_CHANCE = 0.25;
export const REACTION_TUNE_SCALE = 2.4;
// Giving way to what a thing near it stirs in it (see findThingToActOn), a word on the thing first and then, for
// certain, what it does about it: how often, and how soon it looks again with no such thing about.
export const EMOTION_ACT_INTERVAL_MS = [120_000, 300_000];
const EMOTION_ACT_RETRY_MS = 10_000;
// Setting on a thing it can't stand: for how long, and what that takes off its anger. Pressed up to one it loves: how
// long it may take getting there, how long it stays, and how often it hops about the thing instead. By one that
// saddens or bores it: for how long; and how often one that saddens it has it cry outright instead (see startCry). It
// gets at a thing no higher above the floor by it than this.
export const STRIKE_MS = [3000, 5000];
export const STRIKE_RELIEF = 0.3;
export const CUDDLE_TRAVEL_MS = 6000;
export const CUDDLE_MS = [2500, 4000];
export const CUDDLE_HOP_SHARE = 0.5;
export const MOPE_MS = [2500, 4000];
export const SAD_THING_CRY_SHARE = 0.7;
export const REACTION_HEIGHT = 2.5;
// What a sad word takes off its sadness, short of a cry.
export const MOAN_RELIEF = 0.1;
// Out of the way of whoever builds (see isOutOfTheWay): no nearer anything they have lately built than this across the
// floor plan, nor within this angle of the way from what they last built to where they watch it from, out to there or
// this far, whichever is farther; staying where it already stands, it lets either come so much nearer. Of what they
// build it keeps the places of so many columns.
export const PET_EDIT_KEEP_OFF = 3;
export const PET_SIGHT_LINE_DEGREES = 45;
const SIGHT_LINE_REACH = 6;
const KEEP_OFF_SLACK = 0.5;
const SIGHT_LINE_SLACK_DEGREES = 15;
const WORK_PLACES = 16;
// What someone builds, takes away or changes near it, it leaves what it is at to watch (see noticeEdit): how near, and
// for how long after the last thing they did that near it. It watches from out of their way: where it stands, if it can,
// and else from a place this far from it across the floor plan (or as far again, where that is crowded), the nearer the
// better to beside it as whoever built it watches it, a little beyond, this far off and at this angle from the way to
// where they watch it from, on its own side of that unless the other is better by this much; with no more than this
// between their heights.
export const EDIT_NOTICE_DISTANCE = 8;
export const PET_EDIT_REACTION_MS = [8000, 12_000];
export const PET_EDIT_VIEW_DISTANCE = [PET_EDIT_KEEP_OFF, 6.5];
const EDIT_VIEW_IDEAL_DISTANCE = 4;
const EDIT_VIEW_DEGREES = 120;
const EDIT_VIEW_OTHER_SIDE_COST = 2;
const EDIT_VIEW_HEIGHT = 3;
// So many pets at most watch the same person build at once (see mayWatch), by what they build or come to it from afar.
export const PET_MAX_EDIT_REACTORS = 2;
// Watching someone build (see continueWatch): how long after they last did anything they are still building; how much
// farther than it would watch from what they last built may get before it goes to see it again, which it looks for this
// often at most, from afar heading first for anywhere within so many points of the grid of it; how long it leaves
// between two reactions to what they do, and between two words; which it has at each, by these shares: a word, a hop
// for joy, a start, a romp about where it stands, and else only turning to it; and how long a hop and a romp last, and
// how far from where it stands that runs.
export const PET_EDIT_SITE_LAPSE_MS = 20_000;
const WATCH_SLACK = 1.5;
const WATCH_MOVE_MS = 2500;
const WATCH_GOAL_RADIUS = 4;
const WATCH_REACTION_MS = [1000, 2500];
const WATCH_WORDS_MS = [8000, 16_000];
export const WATCH_SHARES = {word: 0.35, hop: 0.09, start: 0.1, romp: 0.03};
const WATCH_HOP_MS = [1200, 2200];
const WATCH_ROMP_MS = [2000, 3500];
const WATCH_ROMP_REACH = 2;
// Its affection for people: every so often it looks for someone near who plays (see pickPersonToBeWith), goes up to
// them and keeps by them a while, following them about or in a hug. How long it leaves from one to the next, by how it
// depends on people, a look that found nobody being as long in coming again; how often it is a hug, likewise; how near
// they must be; how long it keeps by them once there; how far they may get before it gives them up; how far off them
// it stops, to hug them and following them, and how much farther off they may then get before it goes after them again
// (see keepNear); how far ahead of it one it follows has it run; and how many pets at most are with the same person at
// once (see mayBeWith).
export const PET_AFFECTION_INTERVAL_MS_BY_DEPENDENCE = [[240_000, 480_000], [60_000, 120_000], [14_000, 28_000]];
export const PET_HUG_SHARE_BY_DEPENDENCE = [0.2, 0.35, 0.5];
export const PET_AFFECTION_SIGHT = 5;
export const PET_AFFECTION_MS = [10_000, 16_000];
export const PET_AFFECTION_BREAK_DISTANCE = 8;
export const PET_HUG_DISTANCE = 3.2;
export const PET_FOLLOW_DISTANCE = 3.2;
export const PET_AFFECTION_SLACK = 3;
export const PET_FOLLOW_RUN_DISTANCE = 5;
export const PET_MAX_WITH_PERSON = 1;
// An attack: how near a pet it hates must be, how often it then sets on it once it is angry enough (and joins a fight
// it would join), holding its peace instead as long as after a fight; how long it lasts, how near a charge strikes, how
// far and how long it backs off between two, how far its victim may get before it gives up, what it takes off its
// anger, and how long before another. Struck from this near, a pet is being attacked. Set on after this long in peace,
// it starts. It fights back this often, by how aggressive it is, and else runs.
export const ATTACK_SIGHT = 6;
export const ATTACK_CHANCE = 0.75;
const ATTACK_MS = [6000, 14_000];
// Bodies only push one another softly, so a charge stops short of the other (run on, it would pass through its victim):
// a hand's width short of two bodies face to face, which keeps two a little askew from overlapping at their corners. It
// strikes from past where two bodies come to rest.
export const PET_CHARGE_STOP_DISTANCE = PET_BODY_WIDTH + 0.2;
export const HIT_DISTANCE = 1.2;
export const BACK_OFF_DISTANCE = 1.4;
export const BACK_OFF_MS = 700;
const ATTACK_BREAK_DISTANCE = 9;
const ATTACK_RELIEF = 0.5;
export const ATTACK_COOLDOWN_MS = [180_000, 420_000];
// A fight it takes no part in, seen begin near it or run from (see takeFright, noticeAttacks), puts off any of its own
// this long.
export const FIGHT_SEEN_PEACE_MS = [120_000, 300_000];
export const PET_ATTACK_REACH = 3;
const PEACE_MS = 20_000;
export const COUNTER_CHANCE_BY_AGGRESSIVENESS = [0.1125, 0.375, 0.675];
// Two beats of whoever plays a pet, by when whoever plays another has seen what it has just come to show: one that
// fights back holds off its first charge that long (see hasTheGo), and one attacked that lately is under attack still.
export const PET_SEEN_MS = 2 * SIGNAL_BATCH_SEND_INTERVAL;
// A flight: for how long, and how far it looks for somewhere to run to; first straight away, so far and turned so far
// either way from right away from what frightened it (see runFrom). Running about, it first tries this many places at
// random it can run straight to (see findStraightRun).
export const FLEE_MS = [3000, 5000];
const FLEE_REACH = 8;
const FLEE_RUN_LENGTHS = [FLEE_REACH, 0.6 * FLEE_REACH];
const FLEE_RUN_TURNS = [0, Math.PI / 6, -Math.PI / 6, Math.PI / 3, -Math.PI / 3];
const STRAIGHT_RUN_TRIES = 6;
// Shying away from a fright too slight to run from, however brave it is: for how long, and how far and how fast it
// backs off from it meanwhile.
export const PET_SHY_MS = [1500, 2500];
export const PET_SHY_DISTANCE = 1.5;
const SHY_SPEED = 2;
// A romp, running about for joy: how long, how fast, how far from where it began, and the least it runs at a go; how
// likely a happy moment (a hug, being charged or mended, a talk that ends gladly) is to set it off, by how sociable it
// is, and how long that keeps; how often it romps of itself while near whoever it keeps to, likewise; and how often it
// says so.
const ROMP_MS = [4000, 8000];
const ROMP_SPEED = 3.2;
const ROMP_REACH = 3.5;
const MIN_ROMP_RUN = 1.2;
export const PET_ROMP_CHANCE_BY_SOCIABILITY = [0.09, 0.15, 0.21];
const GLEE_MS = 15_000;
export const PET_ROMP_INTERVAL_MS_BY_SOCIABILITY = [[500_000, 1_000_000], [300_000, 600_000], [165_000, 365_000]];
const ROMP_WORDS_CHANCE = 0.5;
// A game with another pet, a chase or a dance (see startGame): how often it begins one of its own accord, by how sociable
// it is, and how soon it looks again having found no other pet near to play with; how near that must be (as for a chat,
// in its sight), and how far it may get before the game is over; how long a game lasts at most; how likely one asked is
// to take it up, by how sociable it is; how long one that asked waits for that, and how long either then waits on the
// other's part in it; how often a game begun is a chase rather than a dance; and how often one taking it up says so.
export const PET_PLAY_INTERVAL_MS_BY_SOCIABILITY = [[800_000, 1_600_000], [400_000, 800_000], [235_000, 500_000]];
const PLAY_RETRY_MS = 12_000;
const PLAY_DISTANCE = 5;
const PLAY_BREAK_DISTANCE = 10;
const PLAY_MS = [12_000, 20_000];
export const PET_PLAY_JOIN_CHANCE_BY_SOCIABILITY = [0.5, 0.8, 1];
const PLAY_ASK_MS = 4000;
const PLAY_GRACE_MS = 2500;
const CHASE_SHARE = 0.55;
const PLAY_WORDS_CHANCE = 0.5;
// A game over, it takes up no other the same pet asks it to for this long.
const PLAYED_WITH_MS = 60_000;
// A chase: how fast the one chasing runs, and the one chased, which is slower; how near it must come to catch the other
// (a little past where it heads for, short of it as a charge stops; see PET_CHARGE_STOP_DISTANCE), and how long after it
// gives chase it may; how far the other must have got from where it heads before it heads anew, and how often it looks
// for a way round to it; how long the one caught stands before it gives chase in turn, and how often the one catching it
// says so; and how far the one chased looks for somewhere to run, how near the other may come before it runs anew, and
// how soon after the last.
const CHASE_SPEED = 3.4;
const EVADE_SPEED = 3;
export const PET_TAG_DISTANCE = PET_CHARGE_STOP_DISTANCE + 0.25;
const NO_TAG_BACK_MS = 1500;
const CHASE_REAIM_DISTANCE = 0.5;
const CHASE_REPLAN_MS = 1000;
const TAG_PAUSE_MS = [800, 1400];
const TAG_WORDS_CHANCE = 0.6;
const EVADE_REACH = 5;
const EVADE_ALARM_DISTANCE = 2.5;
const EVADE_REPLAN_MS = 1500;
// A dance: how far apart the two dance (as two that chat stand), and how much farther before it closes up; how fast it
// steps round the other, so many steps of so many degrees at a go (each a turn it takes without stopping; see
// PET_MAX_DEGREES_OFF_WAY); how long each of its moves lasts; how near its spin's next quarter turn it must have turned
// before it begins it; and how often it says something as it moves on to the next.
const DANCE_SPACE = PET_TALK_SPACE;
const DANCE_SLACK = 0.8;
const DANCE_SPEED = 1.2;
const DANCE_STEPS = 6;
const DANCE_STEP_DEGREES = 20;
const DANCE_MOVE_MS = [1800, 3000];
const SPIN_STEP_SLACK = 15;
const DANCE_WORDS_CHANCE = 0.15;
// A dance's moves: stepping round the other, spinning round where it stands, and hopping where it stands, turned to the
// other.
const STEP_ROUND = 0;
const SPIN = 1;
const SWAY = 2;
// A fan's wind that holds it up where it stands: how many times it lets itself bounce in it, or how long at most (held
// against a ceiling, it bounces no more), before it steps out of it; how far it must come down or go up in a beat to
// have done so; how long out of it a spell of bouncing is over; how far it looks for a place no wind lifts it at, and,
// finding none, how long before it looks again. Of its own accord it stops at no place a wind lifts it at, trying so
// many others before it gives up.
export const PET_WIND_BOUNCES = [3, 5];
export const PET_WIND_BOUNCE_MS = 12_000;
const BOUNCE_STEP = 0.02;
const WIND_SPELL_GAP_MS = 1000;
const WIND_ESCAPE_REACH = 6;
const WIND_ESCAPE_RETRY_MS = 2000;
const WINDLESS_TRIES = 8;
// Its name said: how long it still heeds that while something more pressing keeps it, how long it stays with whoever
// said it, and how long it keeps trying to get there.
const CALL_HEED_MS = 4000;
const COME_STAY_MS = [3000, 5000];
const COME_TIMEOUT_MS = 20_000;
// A word to someone near who is doing nothing in particular: how near, how often by how it depends on people, and how
// many times as likely to its owner as to any one other person near it too.
export const PERSON_REMARK_DISTANCE = 6;
const PERSON_REMARK_INTERVAL_MS_BY_DEPENDENCE = [[100_000, 200_000], [90_000, 180_000], [60_000, 120_000]];
const PERSON_REMARK_RETRY_MS = 10_000;
const OWNER_TALK_WEIGHT = 4;
// Someone speaking to it (see attend): how long it still turns to them for while something more pressing keeps it, how
// long it waits turned to them for its answer, how long it stays so once that has been read, how far they may go
// meanwhile (anywhere, for one who spoke to it by its name from farther off still), and how long an answer keeps while
// it can't be said.
const HEARD_HEED_MS = 4000;
export const PET_ANSWER_WAIT_MS = 12_000;
export const CHAT_STAY_MS = 6000;
const CHAT_BREAK_DISTANCE = 10;
export const PET_REPLY_KEEP_MS = 5000;
// Someone typing it a line (see waitFor): how long it stands turned to them at each telling of that, which comes
// oftener than this while they go on.
export const PET_TYPING_WAIT_MS = 3000;
// An answer of its own that changed what it feels (see takeToHeart): for how long a need it roused dies down but
// slowly, and at what share of its pace; and for how long it is cross with whoever annoyed it into anger.
export const REPLY_LINGER_MS = 30_000;
export const REPLY_LINGER_DECAY = 0.25;
export const CROSS_MS = [60_000, 120_000];
// What an answer of its own sets it about (see ChatTask): how long it keeps at each kind at most; how fast it leads
// whoever asked, and how fast it goes anywhere else about it; how near the floor it goes to it is there; how long it
// stays once it has had its word there; how often it looks for a way again having found none, and how many times
// before it takes it that it is as near as it gets; and how long it hops at an answer that has it hop.
export const PET_TASK_MS: {[kind: number]: number} = {
    [ChatTaskKindEnumMap.Go]: 45_000,
    [ChatTaskKindEnumMap.Lead]: 90_000,
    [ChatTaskKindEnumMap.Join]: 40_000,
    [ChatTaskKindEnumMap.Follow]: 60_000,
    [ChatTaskKindEnumMap.Avoid]: 60_000,
    [ChatTaskKindEnumMap.Hug]: 20_000,
};
export const PET_TASK_LEAD_SPEED = 2;
export const PET_TASK_SPEED = 2.8;
export const PET_TASK_ARRIVED_DISTANCE = 0.6;
export const PET_TASK_STAY_MS = 2500;
export const PET_TASK_RETRY_MS = 2000;
export const PET_TASK_MOST_FAILED_WAYS = 4;
export const PET_TASK_HOP_MS = 3000;
// Leading: how far behind whoever it leads may fall before it stands and waits for them, how near they must come
// again, and how often it calls them on meanwhile. Keeping away: how near they may come before it runs off.
export const PET_LEAD_WAIT_DISTANCE = 6;
export const PET_LEAD_RESUME_DISTANCE = 3.5;
export const PET_LEAD_CALL_MS = 7000;
export const PET_AVOID_DISTANCE = 6;
// A start: how long its face shows it. A mood from what it was given: how long that shows.
const STARTLED_MS = 1200;
const CHEER_MS = 3000;
// Its words for its needs: how long they take to read, and how long after that the next come.
const NEED_WORDS_MS = 5000;
const NEED_WORDS_INTERVAL_MS = [9000, 16_000];
// In poor health it looks sad in spells: each this long, the more of them the less health it has left below this.
const SAD_HEALTH = 1 / 3;
const SAD_SPELL_MS = 6000;
const SAD_SHARE = [0.3, 0.9];

const HEALTH_SECONDS = PET_HEALTH_HOURS * HOUR_IN_MS / 1000;
const ENERGY_SECONDS = PET_ENERGY_HOURS * HOUR_IN_MS / 1000;
// The way each side of a place lies across the floor, as getSurrounds tells them: west, east, north, south.
const SIDE_DIRS = [{x: -1, z: 0}, {x: 1, z: 0}, {x: 0, z: -1}, {x: 0, z: 1}];
// How high above the floor it stands on its eyes are.
export const HEAD_HEIGHT = 0.8 * PET_BODY_HEIGHT;
// A point in a block is seen if this little of the way to it is hidden.
const SEEN_SHORT_OF = 0.3;
export const TOP_LEVEL = PET_TRAIT_LEVELS - 1;
const ZERO: Vec3 = {x: 0, y: 0, z: 0};

const A = PetActionEnumMap;
// The face a line of an emotion is said with (see speak); one of a pet at ease is said with the face of its mood.
const FACE_BY_EMOTION: {[emotion: number]: FaceExpression} = {
    [PetEmotionEnumMap.Sad]: FaceExpressionEnumMap.Sad,
    [PetEmotionEnumMap.Angry]: FaceExpressionEnumMap.Angry,
    [PetEmotionEnumMap.Scared]: FaceExpressionEnumMap.Scared,
    [PetEmotionEnumMap.Sleepy]: FaceExpressionEnumMap.Bored,
};
// The face an answer is said with for how the talk changed what it feels, where it names none (see takeToHeart).
const FACE_BY_SHIFT: {[shift: number]: FaceExpression} = {
    [PetEmotionShiftEnumMap.Annoyed]: FaceExpressionEnumMap.Angry,
    [PetEmotionShiftEnumMap.Soothed]: FaceExpressionEnumMap.Happy,
    [PetEmotionShiftEnumMap.Spooked]: FaceExpressionEnumMap.Scared,
    [PetEmotionShiftEnumMap.Reassured]: FaceExpressionEnumMap.Happy,
    [PetEmotionShiftEnumMap.Bored]: FaceExpressionEnumMap.Bored,
    [PetEmotionShiftEnumMap.Thrilled]: FaceExpressionEnumMap.Excited,
    [PetEmotionShiftEnumMap.Saddened]: FaceExpressionEnumMap.Sad,
    [PetEmotionShiftEnumMap.Cheered]: FaceExpressionEnumMap.Happy,
};

const PetBehaviorUtil =
{
    // A pet as it comes into a room, standing idle, about to look around it.
    create: (objectId: string, ownerUserID: string, identity: PetIdentity, needs: PetNeeds, at: Vec3, facing: number,
        now: number): PetBehavior =>
    {
        const {sociability, dependence} = identity.traits;
        const b: PetBehavior = {
            objectId, ownerUserID, identity, needs: {...needs}, at: {...at}, facing,
            action: A.Idle, actionSince: now, actionUntil: Infinity, targetId: "", dead: false,
            path: [], speed: WALK_SPEED, pathRevision: 0, pathEnd: undefined, backingOff: false, standFacing: undefined,
            turning: false, wayFacing: undefined, dropping: false,
            progressFrom: {...at}, progressAt: now, stuck: false,
            saying: "", tone: PetSpeechToneEnumMap.Normal, sayingUntil: 0, bubbleUntil: 0, addressee: "",
            expression: FaceExpressionEnumMap.Neutral, mood: 0, moodUntil: 0, feeling: undefined, startledUntil: 0,
            excited: false, joyUntil: 0,
            hits: 0,
            nextWanderAt: now + randomBetween(FIRST_IDLE_MS), nextFollowAt: now,
            nextTalkAt: now + 0.5 * randomBetween(TALK_INTERVAL_MS_BY_SOCIABILITY[sociability]),
            nextRemarkAt: now + 0.5 * randomBetween(REMARK_INTERVAL_MS_BY_SOCIABILITY[sociability]),
            // (Anywhere in its wait, as one that has been about a while: a long wait is not begun anew in every room.)
            nextAffectionAt: now + Math.random() * randomBetween(PET_AFFECTION_INTERVAL_MS_BY_DEPENDENCE[dependence]),
            nextAttackAt: now,
            nextPersonRemarkAt: now + 0.3 * randomBetween(PERSON_REMARK_INTERVAL_MS_BY_DEPENDENCE[dependence]),
            nextNeedWordsAt: now + randomBetween([1000, 4000]),
            nextRompAt: now + randomBetween(PET_ROMP_INTERVAL_MS_BY_SOCIABILITY[sociability]),
            nextPlayAt: now + 0.5 * randomBetween(PET_PLAY_INTERVAL_MS_BY_SOCIABILITY[sociability]),
            nextEmotionActAt: now + 0.5 * randomBetween(EMOTION_ACT_INTERVAL_MS),
            quietUntil: 0, enteringUntil: 0, notices: [],
            topic: 0, turn: 0, talkStarter: false, talkNextAt: Infinity, talkDeadline: Infinity,
            talkedWith: "", talkedWithUntil: 0, invitation: undefined, charging: false, backOffUntil: 0, pressUntil: 0,
            cameUp: false,
            reaction: undefined, lookBackAt: undefined, lastActEmotion: undefined,
            cry: undefined, nextCryAt: now, comfort: undefined,
            // (Pets that come at once look about them at different moments.)
            pulls: {}, nextFeelAt: now + Math.abs(StringUtil.getHashCode(objectId)) % FEEL_SCAN_MS, spentUntil: {},
            lastAttackedAt: -Infinity, seenAttacking: {}, setOn: undefined, frightAt: undefined, windSpell: undefined,
            companion: undefined, strayed: false, noWay: false, pursuing: false, editSites: {}, watch: undefined,
            gleeUntil: 0, rompFrom: undefined,
            game: undefined, playInvitation: undefined, playedWith: "", playedWithUntil: 0,
            visited: [{...at}], calledBy: undefined, stayUntil: 0,
            heard: undefined, reply: undefined, rousedUntil: {anger: 0, horror: 0, sadness: 0}, crossUntil: {},
            typist: undefined, talkHeldUntil: 0, heldFrom: undefined,
            upset: PetUpsetEnumMap.None, task: undefined, chatReach: CHAT_BREAK_DISTANCE, asksForBatteryNext: true,
        };
        keepFixedNeeds(b);
        return b;
    },
    // Makes it who it has been changed into, as an admin may a pet a room keeps (see ServerPetObjectTypeConfig): of
    // that nature from its next beat, at the health and the charge that is kept at.
    become: (b: PetBehavior, identity: PetIdentity): void =>
    {
        b.identity = identity;
        keepFixedNeeds(b);
    },
    // Has it come into its room first, along a way across the floor, as one put down behind a door walks out of it
    // (see PetEntranceUtil): until it is at the end of that, or has taken too long over it, it does nothing else,
    // with or without a charge in its battery.
    enter: (b: PetBehavior, way: Vec3[], now: number): void =>
    {
        if (b.dead || way.length == 0)
            return;
        b.enteringUntil = now + PET_ENTERING_TIMEOUT_MS;
        setPath(b, way.map(point => ({...point})), ENTERING_SPEED);
    },
    // A beat of its life, a few times a second: its needs for the seconds since the last, what it makes of the pets
    // about it, then whatever it does next, and the face and the words that go with it.
    update: (b: PetBehavior, s: PetSurroundings, seconds: number): void =>
    {
        if (b.dead)
            return;
        const attackers = s.pets.filter(pet => pet.shown.action == A.Attack && pet.shown.targetId == b.objectId
            && flatDistance(pet.at, b.at) <= PET_ATTACK_REACH && onSameFloor(pet.at, b.at));
        const attacked = attackers.length > 0;
        lookAbout(b, s);
        stepNeeds(b, s, seconds, attacked);
        if (b.needs.health <= 0)
        {
            die(b, s.now);
            return;
        }
        // On its way in, it sees to nothing else; once in, it looks about it as one that has just come.
        if (b.enteringUntil > 0)
        {
            if (b.path.length > 0 && s.now < b.enteringUntil)
            {
                showFeelings(b, s.now, attacked);
                return;
            }
            b.enteringUntil = 0;
            setPath(b, [], WALK_SPEED);
            b.nextWanderAt = s.now + randomBetween(FIRST_IDLE_MS);
        }
        react(b, s);
        noticeAttacks(b, s, attackers);
        if (s.now >= b.bubbleUntil && b.saying.length > 0)
            hush(b);
        trackProgress(b, s.now);
        if (PetBehaviorUtil.isPowerless(b))
            actPowerless(b, s);
        else
            act(b, s);
        b.stuck = false;
        sayNeeds(b, s.now);
        showFeelings(b, s.now, attacked);
    },
    // The velocity it goes at for a step of its way, across the floor, turning it to face where it goes (or the way it
    // stands facing): for whoever plays it to move its body by, through physics. Facing too far off its way, it stands
    // and turns to it first (see PetBehavior.turning).
    steer: (b: PetBehavior, seconds: number): Vec3 =>
    {
        // At a drop it waits over the point to come down, or it would walk on before it fell, over the floor it is leaving
        // (see VoxelPathUtil's drops: right over the point, nothing holds it up).
        while (b.path.length > 0 && flatDistance(b.at, b.path[0]) < REACHED_DISTANCE
            && (!b.dropping || b.at.y - b.path[0].y < REACHED_HEIGHT))
        {
            const reached = b.path.shift()!;
            b.dropping = b.path.length > 0 && reached.y - b.path[0].y >= REACHED_HEIGHT;
        }
        aim(b);
        if (b.dead || b.path.length == 0 || b.backingOff)
        {
            if (b.standFacing != undefined)
                turnToward(b, b.standFacing, seconds);
        }
        else if (b.wayFacing != undefined)
            turnToward(b, b.wayFacing, seconds);
        if (b.dead || b.path.length == 0 || b.turning)
            return ZERO;
        const to = b.path[0];
        const distance = flatDistance(b.at, to);
        if (distance < 1e-6)
            return ZERO;
        const speed = Math.min(PetBehaviorUtil.getSpeed(b), distance / Math.max(seconds, 1e-6));
        return {x: (to.x - b.at.x) / distance * speed, y: 0, z: (to.z - b.at.z) / distance * speed};
    },
    // How fast a pet turns at what it is doing, out of battery or not, in degrees a second: for whoever plays it, and for
    // a browser that only shows it. In a fight, a fright, a romp or a game, it hurries.
    getTurnRate: (action: PetAction, powerless: boolean): number =>
    {
        const rate = isHurried(action) ? PET_HURRIED_TURN_RATE : PET_TURN_RATE;
        return powerless ? PET_POWERLESS_PACE * rate : rate;
    },
    // How far from whoever it keeps to a pet of such a nature lets itself be across the floor plan: Infinity for one that
    // goes where it likes.
    getLeash: (traits: PetTraits): number =>
    {
        return PET_LEASH_BY_DEPENDENCE[traits.dependence];
    },
    // How fast it goes along its way now, in world units a second (see PET_POWERLESS_PACE): out of battery, at a speed a
    // way can be told exactly (see SetObjectPathSignal), which a share of its pace seldom is.
    getSpeed: (b: PetBehavior): number =>
    {
        if (!PetBehaviorUtil.isPowerless(b) || b.enteringUntil > 0)
            return b.speed;
        return Math.max(1, Math.round(PET_POWERLESS_PACE * b.speed / PATH_SPEED_STEP)) * PATH_SPEED_STEP;
    },
    // What it shows the room of itself (see PetShownState).
    getShownState: (b: PetBehavior): PetShownState =>
    {
        return {
            action: b.action,
            expression: b.expression,
            sleepy: !b.dead && b.action != A.Sleep && b.needs.fatigue >= SLEEPY_AT,
            powerless: !b.dead && PetBehaviorUtil.isPowerless(b),
            excited: b.excited,
            tone: b.tone,
            batteryLevel: PetShownStateUtil.getBatteryLevel(b.needs.energy),
            rust: PetShownStateUtil.getRust(b.needs.health),
            hits: b.hits,
            topic: b.topic,
            turn: b.turn,
            facing: b.turning ? b.wayFacing : (b.path.length == 0 || b.backingOff) ? b.standFacing : undefined,
            targetId: b.targetId,
            upset: b.dead ? PetUpsetEnumMap.None : b.upset,
            emotion: b.dead ? PetEmotionEnumMap.Plain : PetEmotionUtil.getEmotion(b.needs),
        };
    },
    isPowerless: (b: PetBehavior): boolean =>
    {
        return b.needs.energy <= 0;
    },
    // Whether its health has not long left (see PET_DYING_HOURS); never so for one whose health is kept where it is.
    isDying: (b: PetBehavior): boolean =>
    {
        return PetIdentityUtil.getFixedHealth(b.identity) == undefined
            && b.needs.health <= PET_DYING_HOURS / PET_HEALTH_HOURS;
    },
    // Something someone has just built, taken away or changed, where, anywhere in the room: it takes in that they are
    // building there (see PetBehavior.editSites), which may draw it to watch them at it from afar (see findCompanion),
    // and which it keeps out of the way of (see isOutOfTheWay). Near enough (see EDIT_NOTICE_DISTANCE), it leaves
    // whatever it is at for it at once (but see leavesForEdits), with a start, and watches them at it (see
    // continueWatch) until they have done nothing more that near it for a while, unless enough pets watch them already
    // (see mayWatch); watching someone already, it turns to
    // this instead only where this is the nearer. byUserID: whose doing it is, "" where whoever plays the pet can't
    // tell; viewFrom: where they watch it from, if whoever plays the pet knows (its user's own camera); else where
    // their player is.
    noticeEdit: (b: PetBehavior, s: PetSurroundings, kind: PetEditKind, at: Vec3, byUserID: string,
        viewFrom?: Vec3): void =>
    {
        if (b.dead)
            return;
        const watcher = viewFrom ?? s.people.find(person => person.userID == byUserID)?.at;
        noteSite(b, s.now, byUserID, kind, at, watcher);
        const span = (place: Vec3) => Math.hypot(place.x - b.at.x, place.y - b.at.y, place.z - b.at.z);
        const near = !PetBehaviorUtil.isPowerless(b) && b.enteringUntil == 0 && span(at) <= EDIT_NOTICE_DISTANCE;
        const watched = (b.watch == undefined) ? undefined : b.editSites[b.watch.userID];
        if (near && b.watch?.userID == byUserID)
            b.watch.until = s.now + randomBetween(PET_EDIT_REACTION_MS);
        else if (near && ((b.watch == undefined) ? leavesForEdits(b, s.now)
            : watched == undefined || span(at) < span(watched.at)) && mayWatch(b, s, byUserID))
        {
            leaveOff(b, s.now);
            if (b.addressee.length > 0)
                hush(b);
            b.gleeUntil = 0;
            // (It looks for where to watch from only once it has started, and so not all the pets about at once.)
            const due = s.now + randomBetween(PET_START_MS);
            startWatch(b, s, byUserID, s.now + randomBetween(PET_EDIT_REACTION_MS), due);
            note(b, {kind: "start", due});
        }
        // (Out of battery, it at least strolls off from right by it.)
        if (isFree(b) && Math.abs(at.y - b.at.y) <= EDIT_VIEW_HEIGHT && flatDistance(at, b.at) < PET_EDIT_KEEP_OFF)
        {
            b.nextWanderAt = Math.min(b.nextWanderAt,
                Math.max(b.editSites[byUserID].noticedAt, s.now + randomBetween(PET_REACTION_MS)));
        }
    },
    // A cannon ball's blast has reached it: it costs it health, and it starts, a moment later.
    takeBlast: (b: PetBehavior, s: PetSurroundings): void =>
    {
        if (b.dead)
            return;
        b.needs.health = Math.max(0, b.needs.health - PET_BLAST_DAMAGE_HOURS / PET_HEALTH_HOURS);
        keepFixedNeeds(b);
        note(b, {kind: "start", due: s.now + randomBetween(PET_START_MS)});
    },
    // Something has thrown it about (a blast, a fan's wind): it starts, a moment later.
    takePush: (b: PetBehavior, s: PetSurroundings): void =>
    {
        if (!b.dead)
            note(b, {kind: "start", due: s.now + randomBetween(PET_START_MS)});
    },
    // A fright near it (see PET_FRIGHT_RADIUS_BY_BRAVERY): a moment later, it rouses its anger and its horror, the less
    // the farther off it was, each by what the pet is like (see takeFright). fighterIds: the pets fighting there, if any.
    expose: (b: PetBehavior, s: PetSurroundings, at: Vec3, fright: {anger: number, horror: number, reach: number},
        fighterIds: string[] = []): void =>
    {
        const {aggressiveness, bravery} = b.identity.traits;
        const share = PetBehaviorUtil.getFrightShare(Math.hypot(at.x - b.at.x, at.y - b.at.y, at.z - b.at.z),
            fright.reach * PET_FRIGHT_RADIUS_BY_BRAVERY[bravery]);
        if (b.dead || share <= 0)
            return;
        note(b, {kind: "fright", due: s.now + randomBetween(PET_START_MS), at: {...at},
            anger: fright.anger * ANGER_GAIN_BY_AGGRESSIVENESS[aggressiveness] * share,
            horror: fright.horror * HORROR_GAIN_BY_BRAVERY[bravery] * share, fighterIds});
    },
    // The share of a fright's force that reaches so far from it, if it carries as far as the radius: nearly all of it
    // for a good way, then less and less, none from there on.
    getFrightShare: (distance: number, radius: number): number =>
    {
        const way = distance / radius;
        return (way < 1) ? 1 - way * way : 0;
    },
    // The server's word that someone has put a battery or a wrench into it (see InjectPetSignal): a battery charges it
    // in full, and a wrench mends a share of its health, unless either is kept where it is; a moment later, it says so.
    inject: (b: PetBehavior, s: PetSurroundings, injection: PetInjection): void =>
    {
        if (b.dead)
            return;
        const charged = injection == PetInjectionEnumMap.Battery;
        if (charged)
            b.needs.energy = 1;
        else
            b.needs.health = Math.min(1, b.needs.health + PET_WRENCH_HEALTH);
        keepFixedNeeds(b);
        note(b, {kind: "injection", due: s.now + randomBetween(PET_REACTION_MS), charged});
    },
    // A line someone has just said in its room: at its own name, it goes to them, once it has taken that in and
    // whatever more pressing it is at lets it, if that is soon; but not when the line is for it, which it answers
    // instead (see attend), whichever of the two it is told first, nor when it is said to another player (see
    // FacedPlayerUtil). Out of battery it hears nothing.
    hear: (b: PetBehavior, s: PetSurroundings, byUserID: string, text: string): void =>
    {
        if (b.dead || PetBehaviorUtil.isPowerless(b) || !PetBehaviorUtil.mentions(text, b.identity.name))
            return;
        const speaker = s.people.find(person => person.userID == byUserID);
        if (speaker != undefined && (isTurningTo(b, speaker.objectId)
            || FacedPlayerUtil.find(s.objectById, speaker.objectId) != undefined))
        {
            return;
        }
        const from = s.now + randomBetween(PET_REACTION_MS);
        b.calledBy = {userID: byUserID, from, until: from + CALL_HEED_MS};
    },
    // Someone has spoken to it, by their player's object, as whoever finds whom a line is for tells whoever plays it
    // (see PetChatUtil): once it has taken that in (at once, in a hurry), it leaves whatever it is at, its sleep, a fight
    // or a fright included, and stands turned to them where it is, for its answer to come (see answer), going to them at
    // their call no longer; nothing else takes it from them till that has been read (see isHeld). Out of battery,
    // nothing reaches it.
    attend: (b: PetBehavior, s: PetSurroundings, personObjectId: string): void =>
    {
        if (b.dead || PetBehaviorUtil.isPowerless(b))
            return;
        const userID = s.people.find(person => person.objectId == personObjectId)?.userID;
        if (userID != undefined && b.calledBy?.userID == userID)
            b.calledBy = undefined;
        b.typist = undefined;
        if (b.action == A.Come && b.targetId == personObjectId)
            endAction(b, s.now);
        if (b.action == A.Chat && b.targetId == personObjectId)
        {
            b.actionUntil = Math.max(b.actionUntil, s.now + PET_ANSWER_WAIT_MS);
            b.talkHeldUntil = Infinity;
        }
        else if (b.heard?.personObjectId != personObjectId)
        {
            // (A pet running or charging would be out of earshot before it stopped.)
            const from = s.now + (isHurried(b.action) ? 0 : randomBetween(PET_REACTION_MS));
            b.heard = {personObjectId, from, until: from + HEARD_HEED_MS, wait: PET_ANSWER_WAIT_MS};
        }
        else
            b.heard.wait = PET_ANSWER_WAIT_MS;
    },
    // Someone is typing a line that would be for it, were it said now, as whoever finds whom a line is for tells whoever
    // plays it, again and again while they go on (see PetChatUtil): it stands turned to them from its next beat, as a
    // helper does, lest it walk on out of earshot, and stands so until they stop, turn away or walk off (see letGo), or
    // it has not been told for a moment. It leaves a fight or a fright for that as for their line, but nobody else it is
    // turned to, nor its way to them at their call, nor its sleep.
    waitFor: (b: PetBehavior, s: PetSurroundings, personObjectId: string): void =>
    {
        if (b.dead || PetBehaviorUtil.isPowerless(b) || b.action == A.Sleep
            || isTurnedElsewhere(b, personObjectId) || (b.action == A.Come && b.targetId == personObjectId))
        {
            return;
        }
        if (b.action == A.Chat)
        {
            // (Its answer already said, it owes them none.)
            if (b.typist == personObjectId || b.talkHeldUntil != Infinity)
                b.typist = personObjectId;
            b.actionUntil = Math.max(b.actionUntil, s.now + PET_TYPING_WAIT_MS);
            b.talkHeldUntil = Infinity;
        }
        else if (b.heard == undefined)
        {
            b.heard = {personObjectId, from: s.now, until: s.now + HEARD_HEED_MS, wait: PET_TYPING_WAIT_MS};
            b.typist = personObjectId;
        }
        else
            b.heard.from = Math.min(b.heard.from, s.now);
    },
    // Whoever it is waiting on as they type it a line, by their player's object, while it owes them no answer: about to
    // turn to them, or turned to them.
    getTypist: (b: PetBehavior): string | undefined =>
    {
        return (b.typist != undefined && isTurningTo(b, b.typist)) ? b.typist : undefined;
    },
    // Whoever it is waiting on as they type it a line has stopped, turned away from it or walked off (see
    // PetListenerUtil.heedTypist): it goes back to whatever it was at.
    letGo: (b: PetBehavior, now: number): void =>
    {
        const typist = PetBehaviorUtil.getTypist(b);
        b.typist = undefined;
        if (b.heard?.personObjectId == typist)
            b.heard = undefined;
        if (b.action == A.Chat && b.targetId == typist)
            b.actionUntil = now;
    },
    // Its answer to someone who spoke to it, as Claude wrote it (see PetChatUtil), with what that sets it about for a
    // while, if anything (see takeTask), and how the talk changed what it feels (see takeToHeart): said once it is
    // turned to them, if that is soon, which it means to be for as long as the answer keeps.
    answer: (b: PetBehavior, s: PetSurroundings, personObjectId: string, line: PetLine, task?: ChatTask,
        feels: PetEmotionShift[] = []): void =>
    {
        if (b.dead || PetBehaviorUtil.isPowerless(b))
            return;
        // A helper come up to it with a word (see HelperAgentUtil) is nobody to turn to and wait on: it has its word
        // back at once, where it is awake, turned to nobody and saying nothing.
        const speaker = s.objectById[personObjectId];
        if (speaker != undefined && ObjectTypeConfigMap.getConfigByIndex(speaker.objectTypeIndex).objectType == "Npc")
        {
            if (b.action != A.Sleep && b.action != A.Chat && b.heard == undefined && b.reply == undefined
                && s.now >= b.sayingUntil)
            {
                speak(b, s.now, line);
            }
            return;
        }
        b.reply = {personObjectId, line, task, feels, until: s.now + PET_REACTION_MS[1] + PET_REPLY_KEEP_MS};
        PetBehaviorUtil.attend(b, s, personObjectId);
        if (b.heard?.personObjectId == personObjectId)
            b.heard.until = Math.max(b.heard.until, b.reply.until);
    },
    // Whether a line names a pet, letter case aside. Where the name begins or ends in a plain letter or digit, the line
    // has none right against it there, so that a short name isn't found inside a longer word; scripts written without
    // spaces are taken as they come.
    mentions: (text: string, name: string): boolean =>
    {
        const line = text.toLocaleLowerCase();
        const word = name.toLocaleLowerCase();
        if (word.length == 0)
            return false;
        const isPlain = (char: string | undefined) => char != undefined && /[a-z0-9]/.test(char);
        for (let at = line.indexOf(word); at >= 0; at = line.indexOf(word, at + 1))
        {
            const runsOnBefore = isPlain(word[0]) && isPlain(line[at - 1]);
            const runsOnAfter = isPlain(word[word.length - 1]) && isPlain(line[at + word.length]);
            if (!runsOnBefore && !runsOnAfter)
                return true;
        }
        return false;
    },
    // How long a line stays up to be read, in milliseconds.
    getReadTime: (text: string): number =>
    {
        return Math.max(MIN_BUBBLE_MS, BUBBLE_NOTICE_MS + BUBBLE_MS_PER_CHAR * MessageLinkUtil.getVisibleLength(text));
    },
}

// Its health and its battery run down, the faster for an attack; its fatigue grows awake, the faster among what bores
// it, and goes asleep; its anger, its horror and its sadness die down, anger and sadness the faster among what gladdens
// it, and each but slowly for a while after an answer of its own roused it (a panic calms at its own pace all the
// same); anger grows under attack and, awake and not just out of a fight, with a pet it hates near enough to set on,
// whom nothing gladdens it out of its anger at, and sadness under attack; and what the things about it stir (see
// lookAbout) rouses anger and horror as far as their caps, and sadness.
function stepNeeds(b: PetBehavior, s: PetSurroundings, seconds: number, attacked: boolean): void
{
    const needs = b.needs;
    const {aggressiveness, bravery} = b.identity.traits;
    // (Asleep, it sees none of them.)
    const pull = (emotion: PetEmotion) =>
        (b.action == A.Sleep || s.now < (b.spentUntil[emotion] ?? 0)) ? 0 : (b.pulls[emotion] ?? 0);
    const linger = (need: keyof PetBehavior["rousedUntil"]) => (s.now < b.rousedUntil[need]) ? REPLY_LINGER_DECAY : 1;
    needs.health -= seconds / HEALTH_SECONDS * (attacked ? PET_ATTACK_DAMAGE_RATE : 1);
    needs.energy -= seconds / ENERGY_SECONDS;
    needs.fatigue += (b.action == A.Sleep) ? -seconds / SLEEP_SECONDS
        : (1 + BORED_FATIGUE_SCALE * pull(PetEmotionEnumMap.Sleepy)) * seconds / AWAKE_SECONDS;

    const calm = ((s.now < b.moodUntil && b.mood > 0) ? PLEASANT_CALM : 1)
        * (1 + GLAD_CALM * pull(PetEmotionEnumMap.Glad));
    const provoked = b.action != A.Sleep && s.now >= b.nextAttackAt && s.pets.some(pet => isInReachToSetOn(b, pet));
    needs.anger *= Math.exp(-ANGER_DECAY * ANGER_DECAY_BY_AGGRESSIVENESS[aggressiveness] * (provoked ? 1 : calm)
        * linger("anger") * seconds);
    const gain = ANGER_GAIN_BY_AGGRESSIVENESS[aggressiveness] * seconds;
    if (attacked)
        needs.anger += ATTACKED_ANGER_RATE * gain;
    if (provoked)
        needs.anger += HATED_ANGER_RATE * gain;
    needs.anger += Math.min(Math.max(0, OBJECT_ANGER_CAP - needs.anger),
        OBJECT_ANGER_RATE * gain * pull(PetEmotionEnumMap.Angry));
    needs.horror *= Math.exp(-HORROR_DECAY * ((b.action == A.Panic) ? PANIC_CALM : linger("horror")) * seconds);
    needs.horror += Math.min(Math.max(0, OBJECT_HORROR_CAP - needs.horror),
        OBJECT_HORROR_RATE * HORROR_GAIN_BY_BRAVERY[bravery] * pull(PetEmotionEnumMap.Scared) * seconds);
    needs.sadness *= Math.exp(-SADNESS_DECAY * calm * linger("sadness") * seconds);
    const sadnessGain = PetEmotionUtil.getSadnessGain(b.identity.traits) * seconds;
    if (attacked)
        needs.sadness += ATTACKED_SADNESS_RATE * sadnessGain;
    needs.sadness += OBJECT_SADNESS_RATE * sadnessGain * pull(PetEmotionEnumMap.Sad);
    PetNeedsUtil.clamp(needs);
    keepFixedNeeds(b);
}

// Looks about it now and then for what stirs it (see PetTasteUtil): each thing placed within FEEL_DISTANCE of its eyes,
// in its sight, pulls at the emotion it stirs in a pet of its sign and nature, by how strongly and how near; and a pet
// it loves, that near on its floor, at its gladness.
function lookAbout(b: PetBehavior, s: PetSurroundings): void
{
    if (s.now < b.nextFeelAt)
        return;
    b.nextFeelAt = s.now + FEEL_SCAN_MS;
    b.pulls = {};
    const pullAt = (emotion: PetEmotion, strength: number, distance: number) => {
        b.pulls[emotion] = Math.min(FEEL_PULL_CAP,
            (b.pulls[emotion] ?? 0) + strength * PetTasteUtil.getNearness(distance, FEEL_DISTANCE));
    };
    for (const objectId in s.objectById)
    {
        const obj = s.objectById[objectId];
        const distance = getEyeDistance(b, obj);
        if (distance > FEEL_DISTANCE)
            continue;
        const stirred = PetTasteUtil.getStirred(b.identity.traits, obj);
        if (stirred != undefined && seesThing(b, s, obj))
            pullAt(stirred.emotion, stirred.strength, distance);
    }
    for (const pet of s.pets)
    {
        const distance = flatDistance(pet.at, b.at);
        if (distance <= FEEL_DISTANCE && onSameFloor(pet.at, b.at)
            && PetAffinityUtil.loves(b.objectId, b.identity.traits, pet.objectId, pet.identity.traits))
        {
            pullAt(PetEmotionEnumMap.Glad, 1, distance);
        }
    }
}

// A pet whose health or charge is kept where it is has that, whatever has just happened to it (see PetIdentity).
function keepFixedNeeds(b: PetBehavior): void
{
    const fixedHealth = PetIdentityUtil.getFixedHealth(b.identity);
    if (fixedHealth != undefined)
        b.needs.health = fixedHealth;
    const fixedEnergy = PetIdentityUtil.getFixedEnergy(b.identity);
    if (fixedEnergy != undefined)
        b.needs.energy = fixedEnergy;
}

// Keeps something that has happened to it, to react to once it is due; past this many, the oldest gives way.
const MAX_NOTICES = 16;
function note(b: PetBehavior, notice: PetNotice): void
{
    b.notices.push(notice);
    b.notices.splice(0, Math.max(0, b.notices.length - MAX_NOTICES));
}

// Reacts to whatever has happened to it that is now due: a start, a fright, a word on what was put into it.
function react(b: PetBehavior, s: PetSurroundings): void
{
    const due = b.notices.filter(notice => s.now >= notice.due);
    if (due.length == 0)
        return;
    b.notices = b.notices.filter(notice => s.now < notice.due);
    for (const notice of due)
    {
        if (notice.kind == "start")
            startle(b, s.now);
        else if (notice.kind == "fright")
            takeFright(b, s, notice);
        else
        {
            speak(b, s.now, PetLineMap.pickCueLine(notice.charged ? "charged" : "repaired"));
            b.mood = 1;
            b.moodUntil = Math.max(b.moodUntil, s.now + CHEER_MS);
            gladden(b, s.now);
        }
    }
}

// A fright, taken in: its anger and its horror rise, and it wakes. Roused enough to fight, the most aggressive joins in,
// as often as it sets on a pet of its own accord (see ATTACK_CHANCE),
// against whichever of the pets fighting there it likes least, and a fight any other pet only sees puts off one of
// its own (see FIGHT_SEEN_PEACE_MS); frightened short of panic, it runs from there for a moment, and short of that,
// shies away from it, however brave it is. Held by a talk, it does none of these, nor panics, only shaken the more
// (see holdOff), or by a slight fright startled, as it is in tears; and with someone, or watching someone build (see
// isEngaged), it joins no fight, and a slight fright only startles it.
function takeFright(b: PetBehavior, s: PetSurroundings, fright: Extract<PetNotice, {kind: "fright"}>): void
{
    b.needs.anger = Math.min(1, b.needs.anger + fright.anger);
    b.needs.horror = Math.min(1, b.needs.horror + fright.horror);
    b.frightAt = {...fright.at};
    wake(b, s.now);
    const fighters = s.pets.filter(pet => fright.fighterIds.includes(pet.objectId) && pet.objectId != b.objectId);
    const joins = b.identity.traits.aggressiveness == TOP_LEVEL && b.needs.anger >= ATTACK_ANGER && fighters.length > 0
        && s.now >= b.nextAttackAt && !isEngaged(b) && Math.random() < ATTACK_CHANCE;
    if (fright.fighterIds.length > 0 && !joins)
        b.nextAttackAt = Math.max(b.nextAttackAt, s.now + randomBetween(FIGHT_SEEN_PEACE_MS));
    if (PetBehaviorUtil.isPowerless(b) || b.action == A.Attack || b.action == A.Panic)
        return;
    const held = isHeld(b, s.now);
    if (b.needs.horror >= PET_PANIC_START)
    {
        if (held)
            holdOff(b, A.Panic);
        return;
    }

    if (joins)
    {
        const score = (pet: PetSighting) => PetAffinityUtil.getScore(b.objectId, b.identity.traits, pet.objectId,
            pet.identity.traits);
        if (held)
            holdOff(b, A.Attack);
        else
            startAttack(b, s, fighters.sort((a, c) => score(a) - score(c))[0].objectId);
    }
    else if (b.action == A.Flee)
        return;
    else if (b.needs.horror >= FLEE_HORROR)
    {
        if (held)
            holdOff(b, A.Flee);
        else
            startFlee(b, s, fright.at);
    }
    else if (held || b.action == A.Cry || isEngaged(b))
        startle(b, s.now);
    else
        shyAway(b, s, fright.at);
}

// Set on by another pet after a time in peace, it starts a moment later, or once no talk holds it, and fights back or
// runs, and having run starts no fight of its own for a while; and an attack it sees begin near it is a fright (see
// PetBehaviorUtil.expose), unless it is on a pet it has seen in a fight already, attacking or attacked, which is that
// fight going on.
function noticeAttacks(b: PetBehavior, s: PetSurroundings, attackers: PetSighting[]): void
{
    if (attackers.length > 0)
    {
        if (s.now - b.lastAttackedAt > PEACE_MS && b.setOn == undefined)
            b.setOn = {byId: attackers[0].objectId, due: s.now + randomBetween(PET_START_MS)};
        b.lastAttackedAt = s.now;
    }
    if (b.setOn != undefined && s.now >= b.setOn.due && !isHeld(b, s.now))
    {
        const attacker = s.pets.find(pet => pet.objectId == b.setOn!.byId);
        b.setOn = undefined;
        startle(b, s.now);
        if (attacker != undefined && !PetBehaviorUtil.isPowerless(b) && b.action != A.Attack && b.action != A.Panic)
        {
            if (Math.random() < COUNTER_CHANCE_BY_AGGRESSIVENESS[b.identity.traits.aggressiveness])
                startAttack(b, s, attacker.objectId);
            else
            {
                startFlee(b, s, attacker.at);
                speak(b, s.now, PetLineMap.pickCueLine("attacked"));
                b.nextAttackAt = Math.max(b.nextAttackAt, s.now + randomBetween(FIGHT_SEEN_PEACE_MS));
            }
        }
    }

    const seen: {[objectId: string]: boolean} = {};
    const inFight = new Set(s.pets.filter(pet => pet.shown.action == A.Attack && b.seenAttacking[pet.objectId])
        .flatMap(pet => [pet.objectId, pet.shown.targetId]));
    for (const pet of s.pets)
    {
        const attacking = pet.shown.action == A.Attack;
        seen[pet.objectId] = attacking;
        if (attacking && !b.seenAttacking[pet.objectId] && pet.shown.targetId != b.objectId
            && !inFight.has(pet.shown.targetId))
        {
            PetBehaviorUtil.expose(b, s, pet.at, PET_ATTACK_FRIGHT, [pet.objectId, pet.shown.targetId]);
        }
    }
    b.seenAttacking = seen;
}

// What it does next, with a charge in its battery: the thing that matters most of those it is at, or has cause to
// begin.
function act(b: PetBehavior, s: PetSurroundings): void
{
    const now = s.now;
    const companion = findCompanion(b, s);
    const wasFree = isFree(b);

    // Spoken to, or typed to, it leaves whatever it is at and turns to whoever it was, once it has taken that in; and
    // till its answer has been read, it is at nothing else (see isHeld).
    if (b.heard != undefined && now >= b.heard.until)
        b.heard = undefined;
    if (b.reply != undefined && now >= b.reply.until)
        b.reply = undefined;
    if (b.heard != undefined && now >= b.heard.from)
    {
        const {personObjectId, wait} = b.heard;
        b.heard = undefined;
        if (s.people.some(person => person.objectId == personObjectId))
            startChat(b, s, personObjectId, wait);
    }
    if (b.action == A.Chat && now < b.talkHeldUntil)
    {
        // (A fan's wind that holds it up meanwhile has it bounce still: see rideWind.)
        rideWind(b, s);
        if (continueChat(b, s))
            return;
        endIdleDoing(b, now);
    }
    if (b.heard == undefined && b.action != A.Chat)
        b.heldFrom = undefined;
    const held = isHeld(b, now);
    // With someone, or watching someone build, it begins no fight and has no cry till that is over.
    const engaged = isEngaged(b);

    if (b.action == A.Panic)
    {
        if (b.needs.horror >= PET_PANIC_STOP)
        {
            runAbout(b, s);
            return;
        }
        endAction(b, now);
    }
    else if (b.needs.horror >= PET_PANIC_START && !held)
    {
        startPanic(b, s);
        return;
    }

    if (b.action == A.Attack)
    {
        if (continueAttack(b, s))
            return;
        endAttack(b, now);
    }
    if (b.action == A.Flee)
    {
        if (now < b.actionUntil)
        {
            if (b.path.length == 0 && b.frightAt != undefined)
                runFrom(b, s, b.frightAt);
            return;
        }
        const lookBackAt = b.lookBackAt;
        endAction(b, now);
        if (lookBackAt != undefined)
        {
            lookBack(b, now, lookBackAt);
            return;
        }
    }
    if (b.action == A.Shy)
    {
        if (now < b.actionUntil)
            return;
        endAction(b, now);
    }
    // Angry enough at a pet it hates, it sets on it, or now and then lets it be, at peace as long as after a fight.
    const victim = (held || engaged) ? undefined : findVictim(b, s);
    if (victim != undefined)
    {
        if (Math.random() < ATTACK_CHANCE)
        {
            startAttack(b, s, victim.objectId);
            return;
        }
        b.nextAttackAt = now + randomBetween(ATTACK_COOLDOWN_MS);
    }

    // Sad enough, it has a cry, whatever else it was at but its sleep, unless its name has just been said (see
    // continueCry); a talk that holds it, it only weeps through (see holdOff).
    if (b.action == A.Cry)
    {
        if (continueCry(b, s))
            return;
        endCry(b, now);
    }
    else if (b.needs.sadness >= CRY_SADNESS && now >= b.nextCryAt && b.action != A.Sleep && b.action != A.Come
        && b.calledBy == undefined && !engaged)
    {
        if (held)
            holdOff(b, A.Cry);
        else
        {
            startCry(b, s);
            return;
        }
    }

    // Its name said, it leaves whatever else it was at and goes to whoever said it, once it has taken that in.
    if (b.calledBy != undefined && now >= b.calledBy.until)
        b.calledBy = undefined;
    if (b.calledBy != undefined && now >= b.calledBy.from)
    {
        const caller = s.people.find(person => person.userID == b.calledBy!.userID);
        b.calledBy = undefined;
        if (caller != undefined)
        {
            startCome(b, s, caller);
            return;
        }
    }

    // Held up in a fan's wind, it bounces in it a few times and then steps out of it (see rideWind).
    if (rideWind(b, s))
        return;

    if (b.action == A.Come)
    {
        if (continueCome(b, s))
            return;
        endIdleDoing(b, now);
    }

    // Its answer read, it stays turned to them a while, unless something more pressing takes it.
    if (b.action == A.Chat)
    {
        if (continueChat(b, s))
            return;
        endIdleDoing(b, now);
    }

    // What its own answer set it about, it is at from when that answer has been read until it is done with it.
    if (b.task != undefined && now >= b.task.from)
    {
        if (continueTask(b, s))
            return;
        b.task = undefined;
        if (isBidden(b.action))
            endIdleDoing(b, now);
    }

    if (b.action == A.Sleep)
    {
        if (b.needs.fatigue > 0)
            return;
        endAction(b, now);
    }
    else if (isFree(b) && b.needs.fatigue >= SLEEP_AT)
    {
        setAction(b, now, A.Sleep);
        hush(b);
        return;
    }

    // Whoever it keeps to as they play gone past its leash, it begins nothing more of its own until it has gone after
    // them (see wander), though what it is at it ends first; unless it found no way to them.
    const lagging = trackStray(b, now, getTether(b, s, companion)) && !b.noWay;

    if (b.action == A.ObjectRemark || b.action == A.PersonRemark)
    {
        if (now < b.actionUntil)
        {
            // (Turned from a thing that bores it, it stays so.)
            if (!b.reaction?.begun)
                faceTarget(b, s);
            return;
        }
        // Its word on a thing read, it may do something about the thing.
        if (b.action == A.ObjectRemark && reactToThing(b, s))
            return;
        endIdleDoing(b, now);
    }
    if (b.action == A.Strike)
    {
        if (continueStrike(b, s))
            return;
        endStrike(b, now);
    }
    else if (b.action == A.Cuddle)
    {
        if (continueCuddle(b, s))
            return;
        const pressed = b.pressUntil > 0;
        endIdleDoing(b, now);
        if (pressed)
            gladden(b, now);
    }

    // A romp or a game it is at goes on until it is over; and keeping to someone building, it watches them at it.
    if (b.action == A.Romp)
    {
        if (continueRomp(b, s))
            return;
        endIdleDoing(b, now);
    }
    else if (isGame(b.action))
    {
        if (continueGame(b, s))
            return;
        endGame(b, now);
    }
    else if (b.action == A.Watch)
    {
        if (continueWatch(b, s, companion))
            return;
        endAction(b, now);
    }
    // A happy moment sets it romping about for joy as soon as it is free to, its glad words read; and whoever it keeps to
    // building, it goes to watch them from wherever it is, unless enough pets are watching them already.
    if (isFree(b) && now < b.gleeUntil && now >= b.sayingUntil)
    {
        b.gleeUntil = 0;
        if (startRomp(b, s))
            return;
    }
    if (isFree(b) && companion?.building && mayWatch(b, s, companion.userID))
    {
        startWatch(b, s, companion.userID, now);
        continueWatch(b, s, companion);
        return;
    }

    // A pet come to it in tears, which it bears no grudge, it turns to with a word of comfort, once it has taken that in.
    const mourner = s.pets.find(pet => pet.shown.action == A.Cry && pet.shown.targetId == b.objectId
        && flatDistance(pet.at, b.at) <= TALK_DISTANCE && onSameFloor(pet.at, b.at) && !hates(b, pet));
    if (mourner == undefined)
        b.comfort = undefined;
    else if (b.comfort?.forId != mourner.objectId)
        b.comfort = {forId: mourner.objectId, due: now + randomBetween(PET_REACTION_MS), given: false};
    else if (!b.comfort.given && now >= b.comfort.due && isFree(b))
    {
        b.comfort.given = true;
        comfort(b, s, mourner);
        return;
    }

    // With someone it hugs or follows, it stays to the end of that; and free, it looks for someone near to go up to every
    // so often, waiting on no other doing of its own (with nobody to go up to, it is as long in looking again).
    if (b.action == A.Hug || b.action == A.Follow)
    {
        if (continueAffection(b, s))
            return;
        endAffection(b, now);
    }
    else if (isFree(b) && now >= b.nextAffectionAt)
    {
        const person = pickPersonToBeWith(b, s);
        if (person != undefined)
        {
            startAffection(b, s, person);
            return;
        }
        putOffAffection(b, now);
    }

    // Its other idle doings, each begun only a good while after the last (see QUIET_MS), and none while it is to go
    // after whoever it keeps to.
    const quiet = now < b.quietUntil || lagging;
    const {sociability} = b.identity.traits;
    if (b.action == A.SmallTalk)
    {
        if (continueTalk(b, s))
            return;
        endTalk(b, now);
    }
    else if (isFree(b) && !lagging)
    {
        // Asked to chat by another pet, it takes that up once it has taken it in; and asked to play, likewise, if it
        // likes.
        const inviter = s.pets.find(pet => pet.shown.action == A.SmallTalk && pet.shown.targetId == b.objectId
            && pet.shown.turn == 1 && flatDistance(pet.at, b.at) <= TALK_BREAK_DISTANCE
            && !(pet.objectId == b.talkedWith && now < b.talkedWithUntil));
        if (inviter == undefined)
            b.invitation = undefined;
        else if (b.invitation?.byId != inviter.objectId)
            b.invitation = {byId: inviter.objectId, due: now + randomBetween(PET_REACTION_MS)};
        else if (now >= b.invitation.due)
        {
            b.invitation = undefined;
            joinTalk(b, s, inviter);
            return;
        }
        const asker = s.pets.find(pet => (pet.shown.action == A.Chase || pet.shown.action == A.Dance)
            && pet.shown.targetId == b.objectId && flatDistance(pet.at, b.at) <= PLAY_BREAK_DISTANCE
            && onSameFloor(pet.at, b.at) && !(pet.objectId == b.playedWith && now < b.playedWithUntil));
        if (asker == undefined)
            b.playInvitation = undefined;
        else if (b.playInvitation?.byId != asker.objectId)
        {
            b.playInvitation = {byId: asker.objectId, due: now + randomBetween(PET_REACTION_MS),
                accepted: !hates(b, asker) && Math.random() < PET_PLAY_JOIN_CHANCE_BY_SOCIABILITY[sociability]};
        }
        else if (now >= b.playInvitation.due && b.playInvitation.accepted)
        {
            joinGame(b, s, asker);
            return;
        }
        if (!quiet && inviter == undefined && now >= b.nextTalkAt)
        {
            const partner = findPetToJoin(b, s, TALK_DISTANCE);
            const topic = (partner == undefined) ? undefined : PetLineMap.pickSmallTalk(
                hasOwner(b) && partner.ownerUserID.length > 0, PetEmotionUtil.getEmotion(b.needs));
            if (partner != undefined && topic != undefined)
            {
                startTalk(b, s, partner, topic);
                return;
            }
            b.nextTalkAt = now + TALK_RETRY_MS;
        }
    }

    // Now and then it gives way to what a thing near it stirs in it: a word on the thing, then what it does about it.
    if (!quiet && isFree(b) && now >= b.nextEmotionActAt)
    {
        const found = findThingToActOn(b, s);
        b.nextEmotionActAt = now + ((found == undefined) ? EMOTION_ACT_RETRY_MS : randomBetween(EMOTION_ACT_INTERVAL_MS));
        if (found != undefined && remarkOnThing(b, s, found.thing, found.stirred, true))
        {
            b.lastActEmotion = found.stirred.emotion;
            return;
        }
    }

    if (!quiet && isFree(b) && now >= b.nextPersonRemarkAt)
    {
        const person = pickPersonToTalkTo(b, s);
        b.nextPersonRemarkAt = now + ((person == undefined) ? PERSON_REMARK_RETRY_MS
            : randomBetween(PERSON_REMARK_INTERVAL_MS_BY_DEPENDENCE[b.identity.traits.dependence]));
        if (person != undefined)
        {
            remarkOnPerson(b, s, person);
            return;
        }
    }

    if (!quiet && isFree(b) && now >= b.nextRemarkAt)
    {
        const found = findThingToRemarkOn(b, s);
        b.nextRemarkAt = now + ((found == undefined) ? REMARK_RETRY_MS
            : randomBetween(REMARK_INTERVAL_MS_BY_SOCIABILITY[sociability]));
        if (found != undefined)
        {
            remarkOnThing(b, s, found.thing, found.stirred);
            return;
        }
    }

    if (!quiet && isFree(b) && now >= b.nextPlayAt)
    {
        const playmate = findPetToJoin(b, s, PLAY_DISTANCE);
        b.nextPlayAt = now + ((playmate == undefined) ? PLAY_RETRY_MS
            : randomBetween(PET_PLAY_INTERVAL_MS_BY_SOCIABILITY[sociability]));
        if (playmate != undefined)
        {
            startGame(b, s, playmate);
            return;
        }
    }

    // Near whoever it keeps to as they play, it romps about for joy now and then.
    if (!quiet && isFree(b) && now >= b.nextRompAt)
    {
        b.nextRompAt = now + randomBetween(PET_ROMP_INTERVAL_MS_BY_SOCIABILITY[sociability]);
        if (companion?.building == false
            && flatDistance(companion.at, b.at) <= PetBehaviorUtil.getLeash(b.identity.traits) + PET_LEASH_SLACK
            && startRomp(b, s))
        {
            return;
        }
    }

    wander(b, s, companion, !wasFree);
    faceAddressee(b, s);
}

// Out of battery it does nothing of all that but wander, slowly (see PET_POWERLESS_PACE): its strolls, after whoever it
// keeps to as they play, and out of a fan's wind; until someone puts a battery into it.
function actPowerless(b: PetBehavior, s: PetSurroundings): void
{
    if (b.action != A.Idle && b.action != A.Wander)
        endAction(b, s.now);
    if (b.action == A.Idle)
        b.standFacing = undefined;
    b.calledBy = undefined;
    b.heard = undefined;
    b.reply = undefined;
    b.task = undefined;
    b.invitation = undefined;
    b.playInvitation = undefined;
    b.joyUntil = 0;
    b.gleeUntil = 0;
    const companion = findCompanion(b, s);
    if (rideWind(b, s))
        return;
    wander(b, s, companion?.building ? undefined : companion);
}

// Whom it keeps to now (see PetCompanion): whom it chose last, until it is time to think again, or they are about no
// longer, or someone else has come to be about; and else whoever it chooses of those about (see pickCompanion), if any.
function findCompanion(b: PetBehavior, s: PetSurroundings): PetCompanion | undefined
{
    const companions = getCompanions(b, s);
    const kept = b.companion;
    if (kept != undefined && s.now < kept.until && companions.every(companion => kept.among.includes(companion.userID)))
    {
        const current = companions.find(companion => companion.userID == kept.userID);
        if (current != undefined)
            return current;
    }
    const picked = pickCompanion(b, companions);
    b.companion = (picked == undefined) ? undefined : {userID: picked.userID, until: s.now + randomBetween(COMPANION_MS),
        among: companions.map(companion => companion.userID)};
    return picked;
}

// Those it may keep to: each person in the room but a ghost, where they are building (see getLiveSite), and else where
// they stand as they play, unless it is cross with them (see isCrossWith); not one in edit mode who builds nothing, nor
// one with a page open over the game, nor one away; and someone it doesn't know building somewhere. A pet that goes
// where it likes keeps to nobody building.
function getCompanions(b: PetBehavior, s: PetSurroundings): PetCompanion[]
{
    const watches = PetBehaviorUtil.getLeash(b.identity.traits) < Infinity;
    const companions: PetCompanion[] = [];
    for (const person of s.people)
    {
        const site = watches ? getLiveSite(b, s.now, person.userID) : undefined;
        if (site != undefined || (person.playing && !isCrossWith(b, s.now, person.userID)))
        {
            companions.push({userID: person.userID, objectId: person.objectId, at: site?.at ?? person.at,
                building: site != undefined});
        }
    }
    const unknown = watches ? getLiveSite(b, s.now, "") : undefined;
    if (unknown != undefined)
        companions.push({userID: "", objectId: "", at: unknown.at, building: true});
    return companions;
}

// Whom of those about it keeps to: its owner most often (see PET_OWNER_PREFERENCE), and else anyone else, the nearer the
// likelier. A pet a room keeps has no owner to put first.
function pickCompanion(b: PetBehavior, companions: PetCompanion[]): PetCompanion | undefined
{
    const owner = companions.find(companion => isOwner(b, companion.userID));
    const others = companions.filter(companion => companion != owner);
    if (owner != undefined && (others.length == 0 || Math.random() < PET_OWNER_PREFERENCE))
        return owner;
    const weights = others.map(companion => 1 / (1 + getSpan(companion.at, b.at) / COMPANION_HALF_DISTANCE));
    let draw = Math.random() * weights.reduce((total, weight) => total + weight, 0);
    return others.find((_, i) => (draw -= weights[i]) < 0) ?? others[others.length - 1];
}

// Where someone is building, once it has taken in that they are, and until they have done nothing there for a while.
function getLiveSite(b: PetBehavior, now: number, userID: string): PetEditSite | undefined
{
    const site = b.editSites[userID];
    return (site != undefined && now >= site.noticedAt && now - site.lastAt <= PET_EDIT_SITE_LAPSE_MS) ? site : undefined;
}

// Keeps where someone builds (see PetBehavior.editSites): someone at it anew it takes in only a moment later; and those
// who have built nothing for a while it forgets.
function noteSite(b: PetBehavior, now: number, userID: string, kind: PetEditKind, at: Vec3, viewFrom: Vec3 | undefined):
    void
{
    for (const key of Object.keys(b.editSites))
    {
        if (now - b.editSites[key].lastAt > PET_EDIT_SITE_LAPSE_MS)
            delete b.editSites[key];
    }
    const seenFrom = (viewFrom == undefined) ? undefined : {...viewFrom};
    const site = b.editSites[userID];
    if (site == undefined)
    {
        b.editSites[userID] = {at: {...at}, kind, work: [{...at}], viewFrom: seenFrom,
            noticedAt: now + randomBetween(PET_REACTION_MS), lastAt: now};
        return;
    }
    Object.assign(site, {at: {...at}, kind, viewFrom: seenFrom ?? site.viewFrom, lastAt: now});
    // (Built in a column it keeps a place of, that place is the latest again.)
    const same = site.work.findIndex(place => flatDistance(place, at) < 0.5 * VOXEL_CELL_SIZE);
    site.work.push((same < 0) ? {...at} : site.work.splice(same, 1)[0]);
    site.work.splice(0, Math.max(0, site.work.length - WORK_PLACES));
}

// Whether a place is out of the way of anyone it has seen building (see PetBehavior.editSites): no nearer anything they
// have lately built than PET_EDIT_KEEP_OFF across the floor plan, nor in the line they watch it along (see
// isInSightLine), a floor or more above or below it aside; staying where it stands already, they may come a little
// nearer (see KEEP_OFF_SLACK).
function isOutOfTheWay(b: PetBehavior, now: number, place: Vec3, staying: boolean = false): boolean
{
    const keepOff = PET_EDIT_KEEP_OFF - (staying ? KEEP_OFF_SLACK : 0);
    for (const userID in b.editSites)
    {
        const site = getLiveSite(b, now, userID);
        if (site != undefined && (isInSightLine(site, place, staying) || [site.at, ...site.work].some(built =>
            Math.abs(built.y - place.y) <= EDIT_VIEW_HEIGHT && flatDistance(built, place) < keepOff)))
        {
            return false;
        }
    }
    return true;
}

// Whether a place is in the line someone watches what they last built along: nearer it than where they watch it from
// (or than SIGHT_LINE_REACH), and within PET_SIGHT_LINE_DEGREES of the way there across the floor plan.
function isInSightLine(edit: {at: Vec3, viewFrom: Vec3 | undefined}, place: Vec3, staying: boolean = false): boolean
{
    const {at, viewFrom} = edit;
    if (viewFrom == undefined || Math.abs(at.y - place.y) > EDIT_VIEW_HEIGHT)
        return false;
    const toViewer = {x: viewFrom.x - at.x, z: viewFrom.z - at.z};
    const toPlace = {x: place.x - at.x, z: place.z - at.z};
    const viewerSpan = Math.hypot(toViewer.x, toViewer.z);
    const placeSpan = Math.hypot(toPlace.x, toPlace.z);
    if (viewerSpan < 1e-6 || placeSpan < 1e-6 || placeSpan > Math.max(viewerSpan, SIGHT_LINE_REACH))
        return false;
    const degrees = PET_SIGHT_LINE_DEGREES - (staying ? SIGHT_LINE_SLACK_DEGREES : 0);
    return (toViewer.x * toPlace.x + toViewer.z * toPlace.z) / (viewerSpan * placeSpan) > Math.cos(degrees * Math.PI / 180);
}

// Idle, it strolls off now and then to somewhere it can get to, up or down a stair as readily (see stroll), though not
// while its words to someone are still up. Farther from whoever it keeps to as they play (see findCompanion) than its
// leash lets it, it goes after them, to somewhere on their floor within its leash of them, however far off they are, a
// moment after it has taken that in, the longer the farther (see trackStray), leaving a stroll for it; and once there,
// it goes after them again only if they have got past its leash of it again. Left outside its leash of them, though no
// farther, by whatever it has just been at (stoodNow), it strolls back within it a moment later. Dying, it keeps
// close to its owner whatever they are at, or to what they look at while they edit (see getTether).
function wander(b: PetBehavior, s: PetSurroundings, companion: PetCompanion | undefined, stoodNow: boolean = false):
    void
{
    const now = s.now;
    const tether = getTether(b, s, companion);
    const {anchor, leash, dyingBy} = tether;
    const distance = (anchor == undefined) ? 0 : flatDistance(anchor, b.at);
    const strolling = b.action == A.Wander;
    const strayed = trackStray(b, now, tether);
    if (stoodNow && !strolling && anchor != undefined && distance > leash)
        b.nextWanderAt = Math.min(b.nextWanderAt, now + randomBetween(PET_REACTION_MS));
    if (strolling)
    {
        if (b.path.length == 0 || b.stuck)
        {
            endAction(b, now);
            return;
        }
        // It goes on with a stroll, unless they have got too far off meanwhile and it finds a way after them; and after
        // them, all the way.
        if (b.speed != WALK_SPEED)
            return;
    }
    // Standing by a pet it hates, it strolls off a moment later.
    if (!strolling && isNearHated(b, s, b.at))
        b.nextWanderAt = Math.min(b.nextWanderAt, now + randomBetween(PET_REACTION_MS));
    const due = !strolling && now >= b.nextWanderAt && getAddressee(b, s) == undefined;
    if (!due && !(strayed && now >= b.nextFollowAt))
        return;
    b.nextFollowAt = now + FOLLOW_RETRY_MS;
    if (due)
        b.nextWanderAt = now + randomBetween(IDLE_MS);

    // After them: straight where it can walk straight to its place by them; else round what is in the way, from within a
    // walk of it; else (from farther, or with too much in the way) by a way round the blocks to them. With no way to them
    // at all, it tries again a while later, strolling about meanwhile in its own time.
    if (strayed)
    {
        b.noWay = !(followStraight(b, s, anchor!, leash, distance) || followNear(b, s, anchor!, leash, distance)
            || followFar(b, s, anchor!, leash));
        if (!b.noWay)
        {
            sayFollowing(b, now, dyingBy?.objectId ?? companion?.objectId ?? "");
            return;
        }
        b.nextFollowAt = now + FOLLOW_FAR_RETRY_MS;
        if (!due)
            return;
    }
    stroll(b, s, anchor, leash);
}

// Where it keeps by, and how far from there it lets itself be across the floor plan: whoever it keeps to, as they
// play, by its leash; and dying, its owner instead (or what they look at while they edit), closer.
function getTether(b: PetBehavior, s: PetSurroundings, companion: PetCompanion | undefined):
    {anchor: Vec3 | undefined, leash: number, dyingBy: PetPersonSighting | undefined}
{
    const owner = s.people.find(person => isOwner(b, person.userID));
    const dyingBy = PetBehaviorUtil.isDying(b) ? owner : undefined;
    if (dyingBy != undefined)
    {
        return {anchor: s.ownerFocus ?? dyingBy.at, dyingBy,
            leash: (s.ownerFocus != undefined) ? PET_EDIT_VIEW_DISTANCE[1] : PET_DYING_LEASH};
    }
    return {anchor: (companion?.building == false) ? companion.at : undefined,
        leash: PetBehaviorUtil.getLeash(b.identity.traits), dyingBy};
}

// Whether what it keeps by (see getTether) has got farther off than it lets it. As it first has, the pet takes that in
// a moment later, the later the farther off it is, before it goes after it; and back within that, it has a way to it
// again for all it knows.
function trackStray(b: PetBehavior, now: number, tether: {anchor: Vec3 | undefined, leash: number}): boolean
{
    const distance = (tether.anchor == undefined) ? 0 : flatDistance(tether.anchor, b.at);
    const strayed = tether.anchor != undefined && distance > tether.leash + PET_LEASH_SLACK;
    if (strayed && !b.strayed)
    {
        b.nextFollowAt = Math.max(b.nextFollowAt, now + randomBetween(PET_REACTION_MS)
            + Math.random() * PET_FOLLOW_STAGGER_MS * Math.min(1, distance / FOLLOW_STAGGER_DISTANCE));
        b.nextWanderAt = Math.max(b.nextWanderAt, b.nextFollowAt);
    }
    if (!strayed)
        b.noWay = false;
    b.strayed = strayed;
    return strayed;
}

// A stroll of its own: within its leash of whoever it keeps to, if anyone; the most sociable often up to another pet;
// not by a pet it hates, nor in the way of anyone building (see isOutOfTheWay), where it has anywhere else; and else
// where is as curious as it is (see pickWanderPlace), but where no wind lifts it. With nowhere such to go (them out of
// its reach, say), anywhere it can get to will do.
function stroll(b: PetBehavior, s: PetSurroundings, anchor: Vec3 | undefined, leash: number): void
{
    const reach = findReach(b, s, WANDER_REACH);
    if (reach == undefined)
        return;
    const roomy = reach.vertices.filter(vertex => isRoomy(s, VoxelPathUtil.toWorld(vertex)));
    const isFarEnough = (vertex: VoxelVertex) => getSpan(VoxelPathUtil.toWorld(vertex), b.at) >= MIN_WANDER_DISTANCE;
    const seeksCompany = Math.random() < COMPANY_CHANCE_BY_SOCIABILITY[b.identity.traits.sociability];
    const company = seeksCompany ? s.pets.filter(pet => !hates(b, pet)).map(pet => pet.at) : [];
    const kept = roomy.filter(vertex => {
        const place = VoxelPathUtil.toWorld(vertex);
        return (anchor == undefined || flatDistance(place, anchor) <= leash) && isFarEnough(vertex) && (company.length == 0
            || company.some(at => onSameFloor(at, place) && flatDistance(at, place) <= COMPANY_DISTANCE));
    });
    const welcome = kept.filter(vertex => !isNearHated(b, s, VoxelPathUtil.toWorld(vertex)));
    const places = (welcome.length > 0) ? welcome : (kept.length > 0) ? kept : roomy.filter(isFarEnough);
    if (places.length == 0)
        return;
    const clear = places.filter(vertex => isOutOfTheWay(b, s.now, VoxelPathUtil.toWorld(vertex)));
    const goal = pickOutOfWind(s, (clear.length > 0) ? clear : places, pool => pickWanderPlace(b, s, pool));
    if (goal == undefined)
        return;
    setAction(b, s.now, A.Wander);
    walkAlong(b, s, reach, goal, WALK_SPEED);
    rememberPlace(b, VoxelPathUtil.toWorld(goal));
}

// After whoever it keeps to, round what is in the way: to anywhere on their floor within its leash of them that it can
// get to within a walk of about as far as they are (or MAX_FOLLOW_REACH), at random, not by a pet it hates where it
// has anywhere else, nor where a wind lifts it. Whether it found one.
function followNear(b: PetBehavior, s: PetSurroundings, anchor: Vec3, leash: number, distance: number): boolean
{
    const reach = findReach(b, s, Math.min(MAX_FOLLOW_REACH, distance + PET_LEASH_SLACK));
    const places = (reach?.vertices ?? []).filter(vertex => {
        const place = VoxelPathUtil.toWorld(vertex);
        return onSameFloor(anchor, place) && flatDistance(place, anchor) <= leash && isRoomy(s, place);
    });
    if (reach == undefined || places.length == 0)
        return false;
    const welcome = places.filter(vertex => !isNearHated(b, s, VoxelPathUtil.toWorld(vertex)));
    const goal = pickOutOfWind(s, (welcome.length > 0) ? welcome : places,
        pool => pool[Math.floor(Math.random() * pool.length)]);
    if (goal == undefined)
        return false;
    setAction(b, s.now, A.Wander);
    b.pursuing = true;
    walkAlong(b, s, reach, goal, FOLLOW_SPEED);
    rememberPlace(b, VoxelPathUtil.toWorld(goal));
    return b.path.length > 0;
}

// After whoever it keeps to from anywhere, round the blocks: by a way to where they stand, cut short where it first
// comes within a little way off them (see FOLLOW_NEARNESS), on their level. Whether it has one.
function followFar(b: PetBehavior, s: PetSurroundings, anchor: Vec3, leash: number): boolean
{
    const way = findWayTo(b, s, anchor, FAR_GOAL_RADIUS);
    const near = Math.max(PERSON_SPACE + PET_APPROACH_SLACK, FOLLOW_NEARNESS * leash);
    const cut = (way == undefined) ? [] : stopShort(b.at, way, anchor, near);
    if (cut.length == 0)
        return false;
    setAction(b, s.now, A.Wander);
    b.pursuing = true;
    setPath(b, cut, FOLLOW_SPEED);
    rememberPlace(b, cut[cut.length - 1]);
    return true;
}

// A way from a place, as far as where it first comes within so far of a point across the floor plan, on the point's own
// level (not a step of a stair up to it): none if it is that near already. A stretch up or down is kept whole, so that
// no way ends partway down a drop.
function stopShort(from: Vec3, way: Vec3[], at: Vec3, near: number): Vec3[]
{
    const isNear = (point: Vec3) => Math.abs(point.y - at.y) <= 0.5 * COLLISION_LAYER_HEIGHT
        && flatDistance(point, at) <= near;
    const cut: Vec3[] = [];
    let last = from;
    for (const point of way)
    {
        if (!isNear(point) || Math.abs(point.y - last.y) > 0.5 * COLLISION_LAYER_HEIGHT)
        {
            cut.push(point);
            if (isNear(point))
                return cut;
            last = point;
            continue;
        }
        // (Where along the last stretch it comes that near, found by halving it.)
        let off = 0, on = 1;
        const along = (share: number) => ({x: last.x + (point.x - last.x) * share, y: last.y + (point.y - last.y) * share,
            z: last.z + (point.z - last.z) * share});
        for (let i = 0; i < STOP_SHORT_STEPS; ++i)
        {
            const share = 0.5 * (off + on);
            if (isNear(along(share)))
                on = share;
            else
                off = share;
        }
        const stop = along(on);
        if (flatDistance(stop, last) > REACHED_DISTANCE)
            cut.push(stop);
        return cut;
    }
    return cut;
}

// After whoever it keeps to, straight for anywhere within its leash of them on their floor, at random, as followNear
// would go round what is in the way: of a few places tried there, the first it can walk straight to, as over open floor,
// with no search of the room needed. Whether it found one.
function followStraight(b: PetBehavior, s: PetSurroundings, anchor: Vec3, leash: number, distance: number): boolean
{
    if (!onSameFloor(anchor, b.at))
        return false;
    const isOpen = ObjectObstacleUtil.getClearance(s.objectById);
    for (let i = 0; i < STRAIGHT_RUN_TRIES; ++i)
    {
        const angle = 2 * Math.PI * Math.random();
        const off = leash * Math.sqrt(Math.random());
        const vertex = VoxelPathUtil.findStandingVertexNear(s.voxels, {x: anchor.x + off * Math.cos(angle), y: b.at.y,
            z: anchor.z + off * Math.sin(angle)}, 1, isOpen, PET_WALKER);
        const place = (vertex == undefined) ? undefined : VoxelPathUtil.toWorld(vertex);
        if (place != undefined && flatDistance(place, anchor) <= leash
            && flatDistance(place, b.at) <= distance + PET_LEASH_SLACK && isRoomy(s, place) && !isNearHated(b, s, place)
            && !isLifted(s, place) && canWalkStraightTo(b, s, place))
        {
            setAction(b, s.now, A.Wander);
            b.pursuing = true;
            setPath(b, [place], FOLLOW_SPEED);
            rememberPlace(b, place);
            return true;
        }
    }
    return false;
}

// Setting off after someone, it says so now and then, to them.
function sayFollowing(b: PetBehavior, now: number, addressee: string): void
{
    if (now >= b.sayingUntil && !PetBehaviorUtil.isPowerless(b) && Math.random() < FOLLOW_WORDS_CHANCE)
        speak(b, now, PetLineMap.pickCueLine("follow"), addressee);
}

// Whom its words are for, while they are still up, if they are in the room.
function getAddressee(b: PetBehavior, s: PetSurroundings): PetPersonSighting | undefined
{
    return (b.addressee.length == 0) ? undefined : s.people.find(person => person.objectId == b.addressee);
}

// Standing idle, it stays turned to whoever its words are for while they are up, wherever they go.
function faceAddressee(b: PetBehavior, s: PetSurroundings): void
{
    const addressee = (b.action == A.Idle && b.path.length == 0) ? getAddressee(b, s) : undefined;
    if (addressee != undefined)
        b.standFacing = getFacingToward(b.at, addressee.at) ?? b.standFacing;
}

// Which of the places it could wander to it goes to, at random: now and then one up or down a stair, the more often the
// more curious it is (any pet does, where it can); and of those on the floor it goes to, a nearer one the likelier, and
// an odder one the likelier the more curious it is, and the less likely the less.
function pickWanderPlace(b: PetBehavior, s: PetSurroundings, vertices: VoxelVertex[]): VoxelVertex
{
    const {curiosity} = b.identity.traits;
    const here = vertices.filter(vertex => onSameFloor(VoxelPathUtil.toWorld(vertex), b.at));
    const elsewhere = vertices.filter(vertex => !onSameFloor(VoxelPathUtil.toWorld(vertex), b.at));
    const goesElsewhere = elsewhere.length > 0
        && (here.length == 0 || Math.random() < PET_OTHER_FLOOR_CHANCE_BY_CURIOSITY[curiosity]);
    const pool = goesElsewhere ? elsewhere : here;

    const fanTypeIndex = ObjectTypeConfigMap.getIndexByType("Fan");
    const fans = Object.values(s.objectById).filter(obj => obj.objectTypeIndex == fanTypeIndex).map(fan => fan.transform.pos);
    const weights = pool.map(vertex => {
        const place = VoxelPathUtil.toWorld(vertex);
        return Math.exp(-getSpan(place, b.at) / PET_WANDER_SCALE_BY_CURIOSITY[curiosity]
            + PET_CURIOSITY_PULL[curiosity] * getOddity(b, s.voxels, vertex, place, fans));
    });
    let draw = Math.random() * weights.reduce((total, weight) => total + weight, 0);
    const picked = pool.findIndex((_, i) => (draw -= weights[i]) < 0);
    return pool[(picked < 0) ? pool.length - 1 : picked];
}

// How odd a place is for a pet to go to: from none, for one no higher than it is, in the open, by no fan and where it
// has lately been, up by as much as each of these is the other way.
function getOddity(b: PetBehavior, voxels: Voxel[], vertex: VoxelVertex, place: Vec3, fans: Vec3[]): number
{
    const high = Math.min(1, Math.max(0, (place.y - b.at.y) / HIGH_PLACE_HEIGHT));
    const {walls, drop} = getSurrounds(voxels, vertex);
    const nearFan = fans.some(fan => getSpan(fan, place) <= FAN_DISTANCE) ? 1 : 0;
    const unknown = Math.min(1, b.visited.reduce((least, seen) => Math.min(least, getSpan(seen, place)), Infinity)
        / UNKNOWN_DISTANCE);
    return high + walls / 4 + (drop ? 1 : 0) + nearFan + unknown;
}

// What is right beside a place a body stands on, on each of its four sides (see SIDE_DIRS): how many are walled at the
// body's feet, and which; and whether any falls away by a drop deeper than a step.
function getSurrounds(voxels: Voxel[], vertex: VoxelVertex): {walls: number, drop: boolean, walled: boolean[]}
{
    const {row, col, layer} = vertex;
    // The two cells beyond the four the body stands among, on each side.
    const sides = [[[row - 1, col - 2], [row, col - 2]], [[row - 1, col + 1], [row, col + 1]],
        [[row - 2, col - 1], [row - 2, col]], [[row + 1, col - 1], [row + 1, col]]];
    let drop = false;
    const walled = sides.map(cells => {
        const blocked = (dLayer: number) => cells.some(([r, c]) => VoxelQueryUtil.isVoxelBlockPresentAt(voxels, r, c,
            layer + dLayer));
        if (blocked(0) || blocked(1))
            return true;
        if (!Array.from({length: DROP_LAYERS}, (_, i) => blocked(-1 - i)).some(Boolean))
            drop = true;
        return false;
    });
    return {walls: walled.filter(Boolean).length, drop, walled};
}

// Keeps where it last went, what it knows best of a room.
function rememberPlace(b: PetBehavior, place: Vec3): void
{
    b.visited.push({...place});
    b.visited.splice(0, Math.max(0, b.visited.length - NUM_PLACES_REMEMBERED));
}

// Whether a place has room for a pet to stop at: nobody stands near it on its floor.
function isRoomy(s: PetSurroundings, place: Vec3): boolean
{
    return !s.pets.some(pet => onSameFloor(pet.at, place) && flatDistance(pet.at, place) < PET_SPACE)
        && !s.people.some(person => onSameFloor(person.at, place) && flatDistance(person.at, place) < PERSON_SPACE);
}

// Whether a place is near enough a pet it hates, on its floor, to make it cross (see HATED_DISTANCE), or nearly.
function isNearHated(b: PetBehavior, s: PetSurroundings, place: Vec3): boolean
{
    return s.pets.some(pet => onSameFloor(pet.at, place) && flatDistance(pet.at, place) < HATED_DISTANCE + HATED_MARGIN
        && hates(b, pet));
}

// In a panic it runs from place to place, wherever it can get to.
function startPanic(b: PetBehavior, s: PetSurroundings): void
{
    setAction(b, s.now, A.Panic);
    speak(b, s.now, PetLineMap.pickCueLine("panic"));
    runAbout(b, s);
}

function runAbout(b: PetBehavior, s: PetSurroundings): void
{
    if (b.path.length > 0 && !b.stuck)
        return;
    const isFarEnough = (place: Vec3) => flatDistance(place, b.at) >= MIN_WANDER_DISTANCE;
    const dash = findStraightRun(b, s, b.at, FLEE_REACH, isFarEnough);
    if (dash != undefined)
    {
        setPath(b, [dash], PANIC_SPEED);
        return;
    }
    const reach = findReach(b, s, FLEE_REACH);
    const places = (reach?.vertices ?? []).filter(vertex => isFarEnough(VoxelPathUtil.toWorld(vertex)));
    if (reach != undefined && places.length > 0)
        walkAlong(b, s, reach, places[Math.floor(Math.random() * places.length)], PANIC_SPEED);
}

// Somewhere on its floor, within so far of a place, that it can run straight to from where it stands and that passes a
// test, found by trying a few places there at random: as over open floor, with no search of the room. Undefined where
// none of those tried would do.
function findStraightRun(b: PetBehavior, s: PetSurroundings, around: Vec3, radius: number,
    passes: (place: Vec3) => boolean): Vec3 | undefined
{
    const start = findStart(b, s);
    if (start == undefined)
        return undefined;
    const isOpen = ObjectObstacleUtil.getClearance(s.objectById);
    for (let i = 0; i < STRAIGHT_RUN_TRIES; ++i)
    {
        const angle = 2 * Math.PI * Math.random();
        const off = radius * Math.sqrt(Math.random());
        const place = VoxelPathUtil.toWorld({row: Math.round((around.z + off * Math.sin(angle)) / VOXEL_CELL_SIZE),
            col: Math.round((around.x + off * Math.cos(angle)) / VOXEL_CELL_SIZE), layer: start.layer});
        if (passes(place) && VoxelPathUtil.canWalkStraight(s.voxels, b.at, place, start.layer, isOpen, PET_WALKER))
            return place;
    }
    return undefined;
}

function startFlee(b: PetBehavior, s: PetSurroundings, from: Vec3): void
{
    setAction(b, s.now, A.Flee);
    b.actionUntil = s.now + randomBetween(FLEE_MS);
    b.frightAt = {...from};
    runFrom(b, s, from);
}

// A fright too slight to run from: it starts, turns to look at where it came from, and backs off a little from there
// for a moment: straight away from it, or else turned a little either way, to where it can walk straight and no wind
// lifts it at; with nowhere such, it only looks.
function shyAway(b: PetBehavior, s: PetSurroundings, from: Vec3): void
{
    startle(b, s.now);
    setAction(b, s.now, A.Shy);
    b.actionUntil = s.now + randomBetween(PET_SHY_MS);
    b.standFacing = getFacingToward(b.at, from) ?? b.facing;
    const start = findStart(b, s);
    if (start == undefined)
        return;
    const apart = flatDistance(b.at, from);
    const ahead = NpcFacingUtil.getDir(b.facing);
    const away = (apart > 1e-6) ? Math.atan2(b.at.z - from.z, b.at.x - from.x) : Math.atan2(-ahead.z, -ahead.x);
    const isOpen = ObjectObstacleUtil.getClearance(s.objectById);
    for (const turn of FLEE_RUN_TURNS)
    {
        const place = VoxelPathUtil.toWorld({layer: start.layer,
            row: Math.round((b.at.z + PET_SHY_DISTANCE * Math.sin(away + turn)) / VOXEL_CELL_SIZE),
            col: Math.round((b.at.x + PET_SHY_DISTANCE * Math.cos(away + turn)) / VOXEL_CELL_SIZE)});
        if (flatDistance(place, from) > apart && !isLifted(s, place)
            && VoxelPathUtil.canWalkStraight(s.voxels, b.at, place, start.layer, isOpen, PET_WALKER))
        {
            b.backingOff = true;
            setPath(b, [place], SHY_SPEED);
            return;
        }
    }
}

// Where a fan's wind blowing upward holds it (or would, once it comes down), surprised at it, it lets itself bounce in it a
// few times, beginning nothing else of its own accord unless someone speaks to it, or going on its way if it has one;
// and then it steps out of it (see escapeWind), whatever it is at but a talk in which it owes someone an answer, and
// nothing of its own accord stops it on its way out. Whether it is at either.
function rideWind(b: PetBehavior, s: PetSurroundings): boolean
{
    if (b.path.length > 0 && isFree(b) && b.speed == WIND_ESCAPE_SPEED)
        return true;
    const start = findStart(b, s);
    // Its body where it is, not the point it would stand on: a stream's edge can hold it up while that point is clear.
    if (start == undefined || !isInWind(s, {...b.at, y: VoxelPathUtil.toWorld(start).y}, 0))
        return false;
    if (b.windSpell == undefined || s.now - b.windSpell.seenAt > WIND_SPELL_GAP_MS)
    {
        const [least, most] = PET_WIND_BOUNCES;
        b.windSpell = {bounces: 0, wanted: least + Math.floor(Math.random() * (most - least + 1)), falling: false,
            y: b.at.y, seenAt: s.now, until: s.now + PET_WIND_BOUNCE_MS, triedAt: -Infinity};
    }
    const spell = b.windSpell;
    const rise = b.at.y - spell.y;
    if (rise < -BOUNCE_STEP)
        spell.falling = true;
    else if (rise > BOUNCE_STEP && spell.falling)
    {
        spell.falling = false;
        ++spell.bounces;
    }
    spell.y = b.at.y;
    spell.seenAt = s.now;
    b.startledUntil = Math.max(b.startledUntil, s.now + STARTLED_MS);
    if (b.action == A.Chat)
        return false;
    if (spell.bounces < spell.wanted && s.now < spell.until)
        return b.path.length == 0 && b.heard == undefined && b.reply == undefined;
    if (s.now < spell.triedAt + WIND_ESCAPE_RETRY_MS)
        return false;
    spell.triedAt = s.now;
    return escapeWind(b, s, start);
}

// Out of a fan's wind, as it faces: to the nearest place it can get to that no wind lifts it at, where nobody stands if
// it can. Whether it found one.
function escapeWind(b: PetBehavior, s: PetSurroundings, start: VoxelVertex): boolean
{
    const reach = findReach(b, s, WIND_ESCAPE_REACH, start);
    const places = (reach?.vertices ?? []).map(vertex => ({vertex, place: VoxelPathUtil.toWorld(vertex)}))
        .sort((a, c) => flatDistance(b.at, a.place) - flatDistance(b.at, c.place));
    const out = places.find(({place}) => isRoomy(s, place) && !isLifted(s, place))
        ?? places.find(({place}) => !isLifted(s, place));
    if (reach == undefined || out == undefined)
        return false;
    setAction(b, s.now, A.Wander);
    walkAlong(b, s, reach, out.vertex, WIND_ESCAPE_SPEED);
    b.backingOff = true;
    b.standFacing = b.facing;
    return true;
}

// Of places it might stop at, one picked as it picks, but none a fan's wind would lift it at: undefined, should a few
// picked one after another all be.
function pickOutOfWind(s: PetSurroundings, vertices: VoxelVertex[], pick: (vertices: VoxelVertex[]) => VoxelVertex):
    VoxelVertex | undefined
{
    let left = vertices;
    for (let i = 0; i < WINDLESS_TRIES && left.length > 0; ++i)
    {
        const vertex = pick(left);
        if (!isLifted(s, VoxelPathUtil.toWorld(vertex)))
            return vertex;
        left = left.filter(other => other != vertex);
    }
    return undefined;
}

// Whether a wind blowing upward would have hold of it stopped at a point of a floor: anywhere near enough to count as
// there, which is where a way to it ends (see REACHED_DISTANCE).
function isLifted(s: PetSurroundings, feet: Vec3): boolean
{
    return isInWind(s, feet, REACHED_DISTANCE);
}

// Whether a wind blowing upward has hold of its body with its feet there (see PhysicsForceUtil), or of one that much
// wider all round.
function isInWind(s: PetSurroundings, feet: Vec3, slack: number): boolean
{
    if (!PhysicsManager.hasRoom(s.roomID))
        return false;
    const {center, halfSize} = PetBodyUtil.getBox(PetBodyUtil.getStandingPos(feet));
    return PhysicsManager.getPush(s.roomID,
        {center, halfSize: {x: halfSize.x + slack, y: halfSize.y, z: halfSize.z + slack}}).y > 0;
}

// Off to the place it can get to that is farthest from there: straight away from it, or nearly, where it can run straight
// there, as over open floor; and else the farthest of all it can get to.
function runFrom(b: PetBehavior, s: PetSurroundings, from: Vec3): void
{
    const start = findStart(b, s);
    const apart = flatDistance(b.at, from);
    if (start != undefined)
    {
        const isOpen = ObjectObstacleUtil.getClearance(s.objectById);
        const away = (apart > 1e-6) ? Math.atan2(b.at.z - from.z, b.at.x - from.x) : 2 * Math.PI * Math.random();
        let best: Vec3 | undefined = undefined;
        let bestDistance = apart;
        for (const length of FLEE_RUN_LENGTHS)
        {
            for (const turn of FLEE_RUN_TURNS)
            {
                const place = VoxelPathUtil.toWorld({layer: start.layer,
                    row: Math.round((b.at.z + length * Math.sin(away + turn)) / VOXEL_CELL_SIZE),
                    col: Math.round((b.at.x + length * Math.cos(away + turn)) / VOXEL_CELL_SIZE)});
                const distance = flatDistance(place, from);
                if (distance > bestDistance
                    && VoxelPathUtil.canWalkStraight(s.voxels, b.at, place, start.layer, isOpen, PET_WALKER))
                {
                    best = place;
                    bestDistance = distance;
                }
            }
        }
        if (best != undefined)
        {
            setPath(b, [best], FLEE_SPEED);
            return;
        }
    }
    const reach = findReach(b, s, FLEE_REACH, start);
    let farthest: VoxelVertex | undefined = undefined;
    let farthestDistance = flatDistance(b.at, from);
    for (const vertex of reach?.vertices ?? [])
    {
        const distance = flatDistance(VoxelPathUtil.toWorld(vertex), from);
        if (distance > farthestDistance)
        {
            farthest = vertex;
            farthestDistance = distance;
        }
    }
    if (reach != undefined && farthest != undefined)
        walkAlong(b, s, reach, farthest, FLEE_SPEED);
}

// A pet it hates, near it on its floor, once it is angry enough and has not just fought: the nearest. None while it
// sleeps.
function findVictim(b: PetBehavior, s: PetSurroundings): PetSighting | undefined
{
    if (b.needs.anger < ATTACK_ANGER || s.now < b.nextAttackAt || b.action == A.Sleep)
        return undefined;
    return s.pets.filter(pet => isInReachToSetOn(b, pet))
        .sort((a, c) => flatDistance(a.at, b.at) - flatDistance(c.at, b.at))[0];
}

// Whether another pet is one it hates, alive, near enough on its floor for it to set on (see ATTACK_SIGHT).
function isInReachToSetOn(b: PetBehavior, pet: PetSighting): boolean
{
    return pet.shown.action != A.Dead && flatDistance(pet.at, b.at) <= ATTACK_SIGHT && onSameFloor(pet.at, b.at)
        && hates(b, pet);
}

// Against one that is at it already, it holds its first go until that one has seen it fights back (see hasTheGo).
function startAttack(b: PetBehavior, s: PetSurroundings, victimId: string): void
{
    setAction(b, s.now, A.Attack, victimId);
    b.actionUntil = s.now + randomBetween(ATTACK_MS);
    const victim = s.pets.find(pet => pet.objectId == victimId);
    b.charging = victim == undefined || !isFoughtBy(b, victim);
    b.backOffUntil = s.now + PET_SEEN_MS;
    b.mood = -1;
    b.moodUntil = b.actionUntil;
    speak(b, s.now, PetLineMap.pickCueLine("attack"));
    continueAttack(b, s);
}

// Goes at its victim again and again (see charge), by turns with one that fights it back (see hasTheGo); until its time
// is up, or its victim is gone, out of reach, or too far off. Whether it goes on.
function continueAttack(b: PetBehavior, s: PetSurroundings): boolean
{
    const victim = s.pets.find(pet => pet.objectId == b.targetId);
    if (victim == undefined || victim.shown.action == A.Dead || s.now >= b.actionUntil || b.stuck
        || flatDistance(victim.at, b.at) > ATTACK_BREAK_DISTANCE || !onSameFloor(victim.at, b.at))
    {
        return false;
    }
    if (isFoughtBy(b, victim) && !hasTheGo(b, victim))
        standOff(b, s.now, victim.at);
    else
        charge(b, s.now, victim.at);
    return true;
}

// Whether another pet is at this one, as it shows.
function isFoughtBy(b: PetBehavior, pet: PetSighting): boolean
{
    return pet.shown.action == A.Attack && pet.shown.targetId == b.objectId;
}

// Whose go it is, of two pets at each other, so that they never both close in: each strike of either passes it to the
// other. Both tell it alike by the strikes they show (whose count wraps at an even number, see
// PetShownStateUtil.countHit), and between a strike and the other's seeing it, neither has it.
function hasTheGo(b: PetBehavior, other: PetSighting): boolean
{
    return ((b.hits + other.shown.hits) % 2 == 0) == (b.objectId < other.objectId);
}

// Waiting for its go at one that fights it back: it stands turned to it, a go it was on broken off, backing off only from
// an overlap. Its go then waits until the other has backed off (see charge), so that it charges too.
function standOff(b: PetBehavior, now: number, at: Vec3): void
{
    b.standFacing = getFacingToward(b.at, at) ?? b.facing;
    if (b.charging)
    {
        b.charging = false;
        setPath(b, [], b.speed);
    }
    b.backOffUntil = now + BACK_OFF_MS;
    if (b.path.length == 0 && flatDistance(at, b.at) < PET_BODY_WIDTH)
        backOff(b, at);
}

// A go at whoever or whatever it sets on, there: it charges straight at it, up to a little short of it, and having
// struck it backs off a little, facing it, for another go.
function charge(b: PetBehavior, now: number, at: Vec3): void
{
    b.standFacing = getFacingToward(b.at, at) ?? b.facing;
    if (b.charging)
    {
        b.backingOff = false;
        setPath(b, [getChargePoint(b, at)], CHARGE_SPEED);
        if (flatDistance(at, b.at) <= HIT_DISTANCE)
        {
            b.hits = PetShownStateUtil.countHit(b.hits);
            b.charging = false;
            b.backOffUntil = now + BACK_OFF_MS;
            backOff(b, at);
        }
    }
    else if (now >= b.backOffUntil)
        b.charging = true;
}

// Backs a little way off from a place, facing it still.
function backOff(b: PetBehavior, at: Vec3): void
{
    const distance = flatDistance(at, b.at);
    const away = (distance > 1e-6) ? {x: (b.at.x - at.x) / distance, z: (b.at.z - at.z) / distance} : {x: 1, z: 0};
    b.backingOff = true;
    setPath(b, [{x: b.at.x + away.x * BACK_OFF_DISTANCE, y: b.at.y, z: b.at.z + away.z * BACK_OFF_DISTANCE}],
        BACK_OFF_SPEED);
}

// Where a charge at a place stops: a little short of it (see PET_CHARGE_STOP_DISTANCE).
function getChargePoint(b: PetBehavior, at: Vec3): Vec3
{
    const distance = flatDistance(at, b.at);
    const part = Math.max(0, distance - PET_CHARGE_STOP_DISTANCE) / Math.max(distance, 1e-6);
    return {x: b.at.x + (at.x - b.at.x) * part, y: at.y, z: b.at.z + (at.z - b.at.z) * part};
}

// Its anger spent in part, it leaves off for a while.
function endAttack(b: PetBehavior, now: number): void
{
    b.needs.anger = Math.max(0, b.needs.anger - ATTACK_RELIEF);
    b.nextAttackAt = now + randomBetween(ATTACK_COOLDOWN_MS);
    endAction(b, now);
}

// Has a cry, in tears from the first, in one of the ways it can now (the order of PetCryStyle), the likelier the more
// its nature leans to that way (see PetEmotionUtil.getCryStyleWeights): clinging to its owner, where they play here,
// and else to whoever plays nearest, never to one it is cross with (see isCrossWith); confiding in someone near (see
// findConfidant); by itself; or out loud (see findCryPlace for both). It goes first to whom or where that takes it.
function startCry(b: PetBehavior, s: PetSurroundings): void
{
    const players = s.people.filter(person => person.playing && !isCrossWith(b, s.now, person.userID));
    const clungTo = players.find(person => isOwner(b, person.userID)) ?? getNearest(b, players);
    // (Undefined for a way it has nobody for.)
    const targetIds: {[style in PetCryStyle]: string | undefined} = {cling: clungTo?.objectId,
        confide: findConfidant(b, s)?.objectId, corner: "", aloud: ""};
    const styles = (Object.keys(targetIds) as PetCryStyle[]).filter(style => targetIds[style] != undefined);
    const weights = PetEmotionUtil.getCryStyleWeights(b.identity.traits);
    let draw = Math.random() * styles.reduce((total, style) => total + weights[style], 0);
    const style = styles.find(each => (draw -= weights[each]) < 0) ?? styles[styles.length - 1];
    setAction(b, s.now, A.Cry, targetIds[style]);
    b.cry = {style, arrived: false, nextWordsAt: s.now};
    b.actionUntil = s.now + CRY_TRAVEL_MS;
    const goal = (style == "corner" || style == "aloud") ? findCryPlace(b, s, style) : undefined;
    if (goal != undefined && flatDistance(VoxelPathUtil.toWorld(goal.vertex), b.at) > REACHED_DISTANCE)
        walkAlong(b, s, goal.reach, goal.vertex, CRY_SPEED);
    continueCry(b, s);
}

// Whom it would confide in, of those near it on its floor (see CRY_REACH): a pet it loves; and else whoever is nearest
// of the pets it bears no grudge and the people playing it is not cross with (see isCrossWith). Only a pet at its ease,
// with a charge.
function findConfidant(b: PetBehavior, s: PetSurroundings): PetSighting | PetPersonSighting | undefined
{
    const isNearby = (them: {at: Vec3}) => onSameFloor(them.at, b.at) && flatDistance(them.at, b.at) <= CRY_REACH;
    const pets = s.pets.filter(pet => (pet.shown.action == A.Idle || pet.shown.action == A.Wander)
        && !pet.shown.powerless && isNearby(pet) && !hates(b, pet));
    const loved = pets.filter(pet => PetAffinityUtil.loves(b.objectId, b.identity.traits, pet.objectId,
        pet.identity.traits));
    const people = s.people.filter(person => person.playing && isNearby(person)
        && !isCrossWith(b, s.now, person.userID));
    return getNearest(b, loved) ?? getNearest(b, [...pets, ...people]);
}

// Where it goes to cry by itself, or out loud, of the places it can get to on its floor (see CRY_REACH) that have room
// for it, out of the way of anyone building and of any wind that would lift it. By itself: the one most walled in, with
// nobody near before one with company, and the nearest of such; none where no place is walled, nor apart from the
// others. Out loud: the one in the open nearest the middle of the others there, or nearest itself with nobody there.
function findCryPlace(b: PetBehavior, s: PetSurroundings, style: "corner" | "aloud"):
    {reach: VoxelReach, vertex: VoxelVertex} | undefined
{
    const reach = findReach(b, s, CRY_REACH);
    if (reach == undefined)
        return undefined;
    const company = getCompany(b, s);
    const middle = getMiddle(company) ?? b.at;
    const places = reach.vertices.map(vertex => {
        const place = VoxelPathUtil.toWorld(vertex);
        const {walls} = getSurrounds(s.voxels, vertex);
        const apart = !company.some(at => flatDistance(at, place) < CRY_SOLITUDE);
        return {vertex, place, walls, seclusion: 2 * walls + (apart ? 1 : 0), fromMiddle: flatDistance(place, middle)};
    }).filter(({place}) => onSameFloor(place, b.at) && isRoomy(s, place) && isOutOfTheWay(b, s.now, place));
    // (A sort leaves the nearer of two alike first, a reach giving the nearest first.)
    const best = (style == "corner")
        ? places.filter(({seclusion}) => seclusion > 0).sort((a, c) => c.seclusion - a.seclusion)
        : places.filter(({walls}) => walls == 0).sort((a, c) => a.fromMiddle - c.fromMiddle);
    const found = best.find(({place}) => !isLifted(s, place));
    return (found == undefined) ? undefined : {reach, vertex: found.vertex};
}

// Whom it cries to, clinging or confiding, while they are still there to cry to: someone playing, or a living pet; with
// their name, and their player's object if a person.
function getCryListener(b: PetBehavior, s: PetSurroundings): {at: Vec3, name: string, personObjectId: string} | undefined
{
    const person = s.people.find(them => them.objectId == b.targetId && them.playing);
    if (person != undefined)
        return {at: person.at, name: person.name, personObjectId: person.objectId};
    const pet = s.pets.find(them => them.objectId == b.targetId && them.shown.action != A.Dead);
    return (pet == undefined) ? undefined : {at: pet.at, name: pet.identity.name, personObjectId: ""};
}

// Its cry: off to whom or where it cries, for so long at most, then crying there (or where it has got to) a while, in
// words now and then: by whoever it clings to or confides in, kept by as they move, and said to them; or to nobody,
// turned to the walls of its corner (by none, away from the others), or, out loud, to the others. Whether it goes on:
// not once it has cried its time, nor without whoever it cries to, playing still or alive, nor at its name, said by
// someone it then goes to.
function continueCry(b: PetBehavior, s: PetSurroundings): boolean
{
    const now = s.now;
    const cry = b.cry;
    if (cry == undefined || (cry.arrived && now >= b.actionUntil) || (b.calledBy != undefined && now >= b.calledBy.from))
        return false;
    const toSomeone = cry.style == "cling" || cry.style == "confide";
    const listener = toSomeone ? getCryListener(b, s) : undefined;
    if (toSomeone && listener == undefined)
        return false;
    if (!cry.arrived)
    {
        const onItsWay = (listener == undefined) ? b.path.length > 0 && !b.stuck
            : !isNear(b, listener.at) && approach(b, s, listener.at, CRY_SPEED);
        if (onItsWay && now < b.actionUntil)
            return true;
        cry.arrived = true;
        b.actionUntil = now + randomBetween(CRY_MS);
        if (listener == undefined)
        {
            if (b.path.length > 0)
                setPath(b, [], b.speed);
            b.standFacing = getCryFacing(b, s, cry.style == "aloud") ?? b.facing;
        }
    }
    if (listener != undefined)
        keepNear(b, s, listener.at, PRESS_SPEED);
    if (now >= cry.nextWordsAt && now >= b.sayingUntil)
    {
        speak(b, now, PetLineMap.pickCueLine(CRY_CUES[cry.style], listener?.name), listener?.personObjectId ?? "");
        cry.nextWordsAt = b.sayingUntil + randomBetween(CRY_WORDS_GAP_MS);
    }
    return true;
}

// Its sadness let out in part, it is a while before it cries again, and longer before the things about it sadden it.
function endCry(b: PetBehavior, now: number): void
{
    b.needs.sadness = Math.max(0, b.needs.sadness - CRY_RELIEF);
    b.nextCryAt = now + CRY_COOLDOWN_MS;
    b.spentUntil[PetEmotionEnumMap.Sad] = now + randomBetween(EMOTION_SPENT_MS);
    endAction(b, now);
}

// The way it turns to cry where it stands: out loud, to the middle of the others on its floor; by itself, into the
// walls right beside it (see getSurrounds), and by none, away from the others. None with no such way to turn.
function getCryFacing(b: PetBehavior, s: PetSurroundings, aloud: boolean): number | undefined
{
    const middle = getMiddle(getCompany(b, s));
    const start = aloud ? undefined : findStart(b, s);
    const walls = (start == undefined) ? [] : SIDE_DIRS.filter((_, side) => getSurrounds(s.voxels, start).walled[side]);
    const into = walls.reduce((sum, dir) => ({x: sum.x + dir.x, z: sum.z + dir.z}), {x: 0, z: 0});
    if (Math.hypot(into.x, into.z) > 1e-6)
        return NpcFacingUtil.getDegrees({x: into.x, y: 0, z: into.z});
    if (middle == undefined)
        return undefined;
    return aloud ? getFacingToward(b.at, middle) : getFacingToward(middle, b.at);
}

// Where the others on its floor are, people and pets.
function getCompany(b: PetBehavior, s: PetSurroundings): Vec3[]
{
    return [...s.people, ...s.pets].map(them => them.at).filter(at => onSameFloor(at, b.at));
}

// The middle of some places across the floor, at the height of the first; none of none.
function getMiddle(places: Vec3[]): Vec3 | undefined
{
    if (places.length == 0)
        return undefined;
    return {x: places.reduce((sum, place) => sum + place.x, 0) / places.length, y: places[0].y,
        z: places.reduce((sum, place) => sum + place.z, 0) / places.length};
}

// The nearest of them for a walker (see getSpan); none of none.
function getNearest<T extends {at: Vec3}>(b: PetBehavior, them: T[]): T | undefined
{
    let nearest: T | undefined = undefined;
    for (const each of them)
    {
        if (nearest == undefined || getSpan(each.at, b.at) < getSpan(nearest.at, b.at))
            nearest = each;
    }
    return nearest;
}

// A word of comfort to a pet come to it in tears, by its name, turned to it while that is read.
function comfort(b: PetBehavior, s: PetSurroundings, mourner: PetSighting): void
{
    setAction(b, s.now, A.PersonRemark, mourner.objectId);
    b.standFacing = getFacingToward(b.at, mourner.at);
    speak(b, s.now, PetLineMap.pickCueLine("comfort", mourner.identity.name));
    b.actionUntil = b.sayingUntil;
}

// Sets off for whoever has said its name, with a word to say so.
function startCome(b: PetBehavior, s: PetSurroundings, caller: PetPersonSighting): void
{
    setAction(b, s.now, A.Come, caller.objectId);
    b.actionUntil = s.now + COME_TIMEOUT_MS;
    b.stayUntil = 0;
    speak(b, s.now, PetLineMap.pickCueLine("called"), caller.objectId);
    continueCome(b, s);
}

// Goes up to them, wherever they go, and once there stays by them a while (see keepNear). Whether it goes on: not past
// its time, nor without them, nor without a way to them.
function continueCome(b: PetBehavior, s: PetSurroundings): boolean
{
    const now = s.now;
    const person = s.people.find(them => them.objectId == b.targetId);
    if (person == undefined || now >= b.actionUntil || (b.stayUntil > 0 && now >= b.stayUntil))
        return false;
    if (b.stayUntil == 0 && isNear(b, person.at))
    {
        b.stayUntil = Math.max(now + randomBetween(COME_STAY_MS), b.sayingUntil);
        b.actionUntil = b.stayUntil;
    }
    return (b.stayUntil > 0) ? keepNear(b, s, person.at, PRESS_SPEED) : approach(b, s, person.at, COME_SPEED);
}

// Whether it has come up to someone (see PET_APPROACH_DISTANCE), or to so far off them: no farther off than a walk up to
// them may stop.
function isNear(b: PetBehavior, at: Vec3, distance: number = PET_APPROACH_DISTANCE): boolean
{
    return onSameFloor(at, b.at) && flatDistance(at, b.at) <= distance + Math.max(PET_APPROACH_SLACK, REACHED_DISTANCE);
}

// On its way up to someone: straight for a little way off them (so far: PET_APPROACH_DISTANCE, but for whoever it hugs
// or follows and a dancing partner) wherever it can walk straight there, and else by a way round the blocks. Whether it
// has a way.
function approach(b: PetBehavior, s: PetSurroundings, at: Vec3, speed: number,
    distance: number = PET_APPROACH_DISTANCE): boolean
{
    const to = getApproachPoint(b, at, distance);
    if (canWalkStraightTo(b, s, to))
        setPath(b, [to], speed);
    else if (b.path.length == 0 || b.stuck || b.speed != speed
        || flatDistance(b.path[b.path.length - 1], at) > distance)
    {
        const way = findWayTo(b, s, at);
        if (way == undefined)
            return false;
        setPath(b, way, speed);
    }
    return true;
}

// Keeps by someone it has come up to, a little way off them (see approach), turned to them: after them where they get
// farther, by more than so much once it has stood by them (see PetBehavior.cameUp), all the way up to them again; and
// where it stands however near they come, making no room for them. Whether it can.
function keepNear(b: PetBehavior, s: PetSurroundings, at: Vec3, speed: number,
    distance: number = PET_APPROACH_DISTANCE, slack: number = PET_APPROACH_SLACK): boolean
{
    b.standFacing = getFacingToward(b.at, at) ?? b.standFacing;
    const going = b.path.length > 0;
    const leeway = going ? 0 : b.cameUp ? slack : PET_APPROACH_SLACK;
    if (flatDistance(at, b.at) > distance + leeway)
        return approach(b, s, at, speed, distance);
    b.cameUp = true;
    if (going)
        setPath(b, [], b.speed);
    return true;
}

// The point a little way off someone or something (see PET_APPROACH_DISTANCE), or so far, on the line from them to it.
function getApproachPoint(b: PetBehavior, at: Vec3, off: number = PET_APPROACH_DISTANCE): Vec3
{
    const distance = flatDistance(at, b.at);
    // (Right over or under them, it stands off to one side.)
    const away = (distance > 1e-6) ? {x: (b.at.x - at.x) / distance, z: (b.at.z - at.z) / distance} : {x: 1, z: 0};
    return {x: at.x + away.x * off, y: at.y, z: at.z + away.z * off};
}

// Leaves whatever it is at, a fight, a fright, a cry or its sleep included (see holdOff), and stands turned to someone
// who spoke to it, or is typing it a line, for so long: for its answer to come, or their line; already turned to them,
// it waits on.
function startChat(b: PetBehavior, s: PetSurroundings, personObjectId: string, wait: number): void
{
    if (b.action == A.Chat && b.targetId == personObjectId)
    {
        b.actionUntil = Math.max(b.actionUntil, s.now + wait);
        b.talkHeldUntil = Infinity;
        return;
    }
    holdOff(b, b.action);
    if (b.action == A.SmallTalk)
        endTalk(b, s.now);
    else if (b.action == A.Hug || b.action == A.Follow)
        putOffAffection(b, s.now);
    setAction(b, s.now, A.Chat, personObjectId);
    b.actionUntil = s.now + wait;
    b.talkHeldUntil = Infinity;
    const person = s.people.find(them => them.objectId == personObjectId);
    b.chatReach = (person != undefined && flatDistance(person.at, b.at) > CHAT_BREAK_DISTANCE) ? Infinity
        : CHAT_BREAK_DISTANCE;
}

// Whether a talk holds it: spoken to or typed to, and about to turn to them, or turned to them, till its answer has been
// read or they stop typing (see PetBehavior.talkHeldUntil). Of its own accord it begins nothing meanwhile, nor fights,
// panics or runs.
function isHeld(b: PetBehavior, now: number): boolean
{
    return (b.heard != undefined && now < b.heard.until) || (b.action == A.Chat && now < b.talkHeldUntil);
}

// Notes what a talk keeps it from, or has taken it from, of a panic, a fight, a flight, a cry and its sleep: the most
// pressing (see PetBehavior.heldFrom), which it is shaken by for as long as it talks (see getUpset).
const HELD_FROM = [A.Sleep, A.Cry, A.Flee, A.Attack, A.Panic];
function holdOff(b: PetBehavior, action: PetAction): void
{
    if (HELD_FROM.indexOf(action) > ((b.heldFrom == undefined) ? -1 : HELD_FROM.indexOf(b.heldFrom)))
        b.heldFrom = action;
}

// Whether it is turned to someone who spoke to it, or about to turn to them (see attend).
function isTurningTo(b: PetBehavior, personObjectId: string): boolean
{
    return b.heard?.personObjectId == personObjectId || (b.action == A.Chat && b.targetId == personObjectId);
}

// Whether it is turned to someone other than them, about to turn to one, or has an answer for one still to say.
function isTurnedElsewhere(b: PetBehavior, personObjectId: string): boolean
{
    return (b.action == A.Chat && b.targetId != personObjectId)
        || (b.heard != undefined && b.heard.personObjectId != personObjectId)
        || (b.reply != undefined && b.reply.personObjectId != personObjectId);
}

// Turned to them wherever they go, it says its answer once it has one, and stays so a while after that has been read.
// Whether it goes on: not past its time, nor without them, nor once they have gone far off.
function continueChat(b: PetBehavior, s: PetSurroundings): boolean
{
    const person = s.people.find(them => them.objectId == b.targetId);
    if (person == undefined || s.now >= b.actionUntil || flatDistance(person.at, b.at) > b.chatReach)
        return false;
    b.standFacing = getFacingToward(b.at, person.at) ?? b.standFacing;
    if (b.reply != undefined && b.reply.personObjectId == b.targetId)
    {
        const {line, task, feels} = b.reply;
        // (A face of the answer's own comes before the one that shows how the talk changed what it feels.)
        const felt = takeToHeart(b, s.now, feels, person.userID);
        const face = line.face ?? felt;
        speak(b, s.now, {...line, face}, b.targetId);
        b.tone = PetSpeechToneEnumMap.Answer;
        b.reply = undefined;
        b.actionUntil = b.sayingUntil + CHAT_STAY_MS;
        b.talkHeldUntil = b.sayingUntil;
        if (line.mood > 0)
            gladden(b, b.actionUntil);
        if (task != undefined)
            takeTask(b, s.now, task, b.targetId);
        // The face it answers with, if any, lasts as long as what the answer set it about: a hop, a romp, or something
        // it keeps at.
        b.feeling = (face == undefined) ? undefined
            : {expression: face, until: Math.max(b.moodUntil, b.joyUntil, b.gleeUntil), task: b.task};
    }
    return true;
}

// What an answer of its own did to what it feels, as the answer says (see PetEmotionShift): each need moved as its
// nature has it (see PetEmotionUtil.getShift), one roused dying down but slowly for a while, one settled as ever.
// Annoyed into anger, it is cross with whoever it answers for a while (see isCrossWith); soothed by them, no longer.
// The face that shows the first of the changes, if there is any: in tears, where sadness has brought it to them.
function takeToHeart(b: PetBehavior, now: number, feels: PetEmotionShift[], userID: string): FaceExpression | undefined
{
    for (const feel of feels)
    {
        const shift = PetEmotionUtil.getShift(feel, b.identity.traits);
        if (shift == undefined)
            continue;
        b.needs[shift.need] += shift.by;
        // (Fatigue never dies down awake.)
        if (shift.need != "fatigue")
            b.rousedUntil[shift.need] = (shift.by > 0) ? now + REPLY_LINGER_MS : 0;
    }
    PetNeedsUtil.clamp(b.needs);
    for (const id of Object.keys(b.crossUntil))
    {
        if (now >= b.crossUntil[id])
            delete b.crossUntil[id];
    }
    if (feels.includes(PetEmotionShiftEnumMap.Soothed))
        delete b.crossUntil[userID];
    else if (feels.includes(PetEmotionShiftEnumMap.Annoyed) && b.needs.anger >= ANGRY_AT)
        b.crossUntil[userID] = now + randomBetween(CROSS_MS);
    const first = feels[0];
    return (first == PetEmotionShiftEnumMap.Saddened && b.needs.sadness >= CRY_SADNESS) ? FaceExpressionEnumMap.Crying
        : FACE_BY_SHIFT[first];
}

// Whether it is cross with someone still, having been annoyed into anger by them (see takeToHeart). Meanwhile it
// neither keeps to them as they play, nor hugs them, nor goes to them in tears, and its word for them is a cross one;
// what they build it watches and speaks of as ever, and it comes at its name.
function isCrossWith(b: PetBehavior, now: number, userID: string): boolean
{
    return now < (b.crossUntil[userID] ?? 0);
}

// What the answer it has just said sets it about, in place of whatever an answer before did: a hop where it stands as
// it says it; or, for which it leaves whoever it answered as soon as they have read it, a romp about, or something it
// keeps at for a while (see PetTask). At a kind it doesn't know, or told to stop, it is about nothing.
function takeTask(b: PetBehavior, now: number, task: ChatTask, personObjectId: string): void
{
    const K = ChatTaskKindEnumMap;
    b.task = undefined;
    if (task.kind == K.Hop)
    {
        b.joyUntil = Math.max(b.sayingUntil, now + PET_TASK_HOP_MS);
        // (Turned to them for as long as it hops: its next doing would end the hop.)
        b.actionUntil = Math.max(b.actionUntil, b.joyUntil);
    }
    if (task.kind == K.RunAbout)
        b.gleeUntil = b.sayingUntil + GLEE_MS;
    const duration = PET_TASK_MS[task.kind];
    if (duration != undefined)
    {
        b.task = {...task, at: (task.at == undefined) ? undefined : {...task.at}, personObjectId, from: b.sayingUntil,
            until: b.sayingUntil + duration, goal: undefined, arrived: false, said: false, nextMoveAt: 0, failedWays: 0,
            waiting: false, nextCallAt: 0};
    }
    if (duration != undefined || task.kind == K.RunAbout)
        b.actionUntil = b.sayingUntil;
}

function isBidden(action: PetAction): boolean
{
    return action == A.Follow || action == A.Avoid || action == A.Visit || action == A.Lead || action == A.Seek;
}

// On with what its answer set it about. Whether it goes on: not past its time, nor without whoever it leads, follows
// or keeps away from, nor once it is done.
function continueTask(b: PetBehavior, s: PetSurroundings): boolean
{
    const task = b.task!;
    const K = ChatTaskKindEnumMap;
    const asker = s.people.find(person => person.objectId == task.personObjectId);
    if (task.kind == K.Go || task.kind == K.Lead)
        return (task.kind == K.Go || asker != undefined) && continueGoing(b, s, task, asker);
    if (task.kind == K.Join)
        return continueSeeking(b, s, task);
    if (asker == undefined)
        return false;
    if (task.kind == K.Hug)
        return continueHugging(b, s, task, asker);
    return (task.kind == K.Follow) ? continueFollowing(b, s, task, asker) : continueAvoiding(b, s, task, asker);
}

// Hugging whoever asked, as it hugs of its own accord (see continueAffection), its word there the one its answer gave
// it; its time up before it got to them, it gives the hug up.
function continueHugging(b: PetBehavior, s: PetSurroundings, task: PetTask, asker: PetPersonSighting): boolean
{
    const now = s.now;
    if (b.action != A.Hug || b.targetId != asker.objectId)
    {
        setAction(b, now, A.Hug, asker.objectId);
        b.pressUntil = 0;
    }
    if (now < task.until)
        return continueAffection(b, s, task);
    if (b.pressUntil == 0)
        endIdleDoing(b, now);
    return false;
}

// Going somewhere, or leading whoever asked there: to the floor at the place or under it, round the blocks; leading, it
// stands turned to whoever it leads while they are too far behind, calling them on. There, or as near as it gets, it
// turns to what it came to (leading someone to no thing, to them), says its remark, and stays a moment.
function continueGoing(b: PetBehavior, s: PetSurroundings, task: PetTask, asker: PetPersonSighting | undefined): boolean
{
    const now = s.now;
    const leads = task.kind == ChatTaskKindEnumMap.Lead;
    if (b.action != (leads ? A.Lead : A.Visit))
        setAction(b, now, leads ? A.Lead : A.Visit, leads ? task.personObjectId : task.targetId);
    const place = s.objectById[task.targetId]?.transform.pos ?? task.at;
    if (place == undefined)
        return false;
    if (task.arrived)
    {
        const faced = (task.targetId.length > 0) ? place : asker?.at;
        b.standFacing = ((faced == undefined) ? undefined : getFacingToward(b.at, faced)) ?? b.standFacing;
        if (task.said)
            return now < task.until;
        task.said = true;
        const line = (task.remark.length > 0) ? {text: task.remark, mood: 0}
            : leads ? PetLineMap.pickCueLine("arrived") : undefined;
        if (line != undefined)
            speak(b, now, line, leads ? task.personObjectId : "");
        task.until = Math.max(now, b.sayingUntil) + PET_TASK_STAY_MS;
        return true;
    }
    if (now >= task.until)
        return false;
    if (leads && asker != undefined)
    {
        const behind = flatDistance(asker.at, b.at);
        if (!task.waiting && behind > PET_LEAD_WAIT_DISTANCE)
        {
            task.waiting = true;
            task.nextCallAt = now + PET_LEAD_CALL_MS;
            setPath(b, [], b.speed);
        }
        // Never from farther off than it stops at, or it would stop and go by turns.
        else if (task.waiting && behind <= Math.min(PET_LEAD_RESUME_DISTANCE, PET_LEAD_WAIT_DISTANCE))
            task.waiting = false;
        if (task.waiting)
        {
            b.standFacing = getFacingToward(b.at, asker.at) ?? b.standFacing;
            if (now >= task.nextCallAt && now >= b.sayingUntil)
            {
                task.nextCallAt = now + PET_LEAD_CALL_MS;
                speak(b, now, PetLineMap.pickCueLine("lead"), asker.objectId);
            }
            return true;
        }
    }
    if (task.goal == undefined)
    {
        const floor = findFloorNear(s, place);
        task.goal = (floor == undefined) ? {...b.at} : VoxelPathUtil.toWorld(floor);
    }
    if (onSameFloor(b.at, task.goal) && flatDistance(b.at, task.goal) <= PET_TASK_ARRIVED_DISTANCE)
    {
        task.arrived = true;
        setPath(b, [], b.speed);
    }
    else if ((b.path.length == 0 || b.stuck) && now >= task.nextMoveAt)
    {
        task.nextMoveAt = now + PET_TASK_RETRY_MS;
        const way = findWayTo(b, s, task.goal);
        if (way != undefined)
            setPath(b, way, leads ? PET_TASK_LEAD_SPEED : PET_TASK_SPEED);
        else if (++task.failedWays > PET_TASK_MOST_FAILED_WAYS)
            task.arrived = true;
    }
    return true;
}

// Going up to someone else (a person, another pet, a helper where it stood) and keeping by them: once near, it says its
// remark; and with another pet, once that has been read, it begins a chat, for the other to answer as it likes.
function continueSeeking(b: PetBehavior, s: PetSurroundings, task: PetTask): boolean
{
    const now = s.now;
    const person = s.people.find(them => them.objectId == task.targetId);
    const pet = s.pets.find(other => other.objectId == task.targetId);
    const at = person?.at ?? pet?.at ?? ((s.objectById[task.targetId] == undefined) ? undefined : task.at);
    if (at == undefined || now >= task.until)
        return false;
    if (b.action != A.Seek)
        setAction(b, now, A.Seek, task.targetId);
    task.arrived = task.arrived || isNear(b, at);
    if (task.arrived && !task.said)
    {
        task.said = true;
        if (task.remark.length > 0)
            speak(b, now, {text: task.remark, mood: 0}, person?.objectId ?? "");
    }
    else if (task.said && pet != undefined && now >= b.sayingUntil && isNear(b, pet.at))
    {
        const topic = PetLineMap.pickSmallTalk(hasOwner(b) && pet.ownerUserID.length > 0,
            PetEmotionUtil.getEmotion(b.needs));
        if (topic != undefined)
        {
            b.task = undefined;
            startTalk(b, s, pet, topic);
            return true;
        }
    }
    return keepBy(b, s, task, at);
}

// Keeping to whoever asked, wherever they go; its time up, it stands, excuses itself, and is done once that has been
// read.
function continueFollowing(b: PetBehavior, s: PetSurroundings, task: PetTask, asker: PetPersonSighting): boolean
{
    const now = s.now;
    if (b.action != A.Follow || b.targetId != asker.objectId)
        setAction(b, now, A.Follow, asker.objectId);
    if (now < task.until)
        return keepBy(b, s, task, asker.at, PET_FOLLOW_DISTANCE, PET_AFFECTION_SLACK);
    b.standFacing = getFacingToward(b.at, asker.at) ?? b.standFacing;
    if (task.said)
        return now < b.sayingUntil;
    task.said = true;
    setPath(b, [], b.speed);
    speak(b, now, (task.remark.length > 0) ? {text: task.remark, mood: 0} : PetLineMap.pickCueLine("leave"),
        asker.objectId);
    return true;
}

// Keeping away from whoever asked: it runs off whenever they come near on its floor, and else stands turned to them.
function continueAvoiding(b: PetBehavior, s: PetSurroundings, task: PetTask, asker: PetPersonSighting): boolean
{
    const now = s.now;
    if (now >= task.until)
        return false;
    if (b.action != A.Avoid)
        setAction(b, now, A.Avoid, asker.objectId);
    if (b.path.length > 0 && !b.stuck)
        return true;
    if (onSameFloor(asker.at, b.at) && flatDistance(asker.at, b.at) < PET_AVOID_DISTANCE && now >= task.nextMoveAt)
    {
        task.nextMoveAt = now + PET_TASK_RETRY_MS;
        runFrom(b, s, asker.at);
    }
    else
        b.standFacing = getFacingToward(b.at, asker.at) ?? b.standFacing;
    return true;
}

// Keeps by someone about a task (see keepNear); with no way to them, it stands and looks for one again in a while.
function keepBy(b: PetBehavior, s: PetSurroundings, task: PetTask, at: Vec3,
    distance: number = PET_APPROACH_DISTANCE, slack: number = PET_APPROACH_SLACK): boolean
{
    if (s.now < task.nextMoveAt)
        b.standFacing = getFacingToward(b.at, at) ?? b.standFacing;
    else if (!keepNear(b, s, at, PET_TASK_SPEED, distance, slack))
        task.nextMoveAt = s.now + PET_TASK_RETRY_MS;
    return true;
}

// The floor at a place, or under it (as under a thing hung on a wall): the point nearest it that a pet can stand on.
function findFloorNear(s: PetSurroundings, place: Vec3): VoxelVertex | undefined
{
    const isOpen = ObjectObstacleUtil.getClearance(s.objectById);
    for (let y = place.y; y > -COLLISION_LAYER_HEIGHT; y -= COLLISION_LAYER_HEIGHT)
    {
        const floor = VoxelPathUtil.findStandingVertexNear(s.voxels, {x: place.x, y, z: place.z}, 1, isOpen, PET_WALKER);
        if (floor != undefined)
            return floor;
    }
    return undefined;
}

// The way to a place round the blocks and what is as solid as one, or to where it can stand nearest it, within so many
// points of the grid and layers; undefined if it has none.
function findWayTo(b: PetBehavior, s: PetSurroundings, place: Vec3, radius: number = 1): Vec3[] | undefined
{
    const isOpen = ObjectObstacleUtil.getClearance(s.objectById);
    const start = findStart(b, s);
    const goal = VoxelPathUtil.findStandingVertexNear(s.voxels, place, radius, isOpen, PET_WALKER);
    if (start == undefined || goal == undefined)
        return undefined;
    const way = VoxelPathUtil.findPath(s.voxels, start, goal, isOpen, PET_WALKER);
    return (way == undefined) ? undefined : startFromHere(b, s, way.map(VoxelPathUtil.toWorld), start.layer);
}

// Whether it can walk straight from where it stands to a place, with no step up or down on the way.
function canWalkStraightTo(b: PetBehavior, s: PetSurroundings, place: Vec3): boolean
{
    const start = findStart(b, s);
    return start != undefined && isOnLayer(place, start.layer) && VoxelPathUtil.canWalkStraight(s.voxels, b.at, place,
        start.layer, ObjectObstacleUtil.getClearance(s.objectById), PET_WALKER);
}

// A way planned over the grid, set off on from where it stands on a layer: straight for its farthest point on that layer
// it can walk straight to, never first back to the grid's point nearest it, which may be behind it.
function startFromHere(b: PetBehavior, s: PetSurroundings, way: Vec3[], layer: number): Vec3[]
{
    const isOpen = ObjectObstacleUtil.getClearance(s.objectById);
    for (let i = way.length - 1; i > 0; --i)
    {
        if (isOnLayer(way[i], layer) && VoxelPathUtil.canWalkStraight(s.voxels, b.at, way[i], layer, isOpen, PET_WALKER))
            return way.slice(i);
    }
    return way;
}

// Whether a place is on a layer's floor, or near enough (a straight walk only looks along the layer it starts on, so a
// place a stair up or down from there is no place to walk straight to).
function isOnLayer(place: Vec3, layer: number): boolean
{
    return Math.abs(place.y - layer * COLLISION_LAYER_HEIGHT) <= 0.5 * COLLISION_LAYER_HEIGHT;
}

// Someone near it on its floor, in its sight, playing, to say a word to: its owner far likelier than any one other, and
// with its owner not by it, anyone as readily. A pet a room keeps puts nobody first.
function pickPersonToTalkTo(b: PetBehavior, s: PetSurroundings): PetPersonSighting | undefined
{
    const eyes = {x: b.at.x, y: b.at.y + HEAD_HEIGHT, z: b.at.z};
    const near = s.people.filter(person => person.playing && flatDistance(person.at, b.at) <= PERSON_REMARK_DISTANCE
        && onSameFloor(person.at, b.at)
        && VoxelQueryUtil.isLineClear(s.voxels, eyes, {x: person.at.x, y: person.at.y + HEAD_HEIGHT, z: person.at.z}));
    const weightOf = (person: PetPersonSighting) => isOwner(b, person.userID) ? OWNER_TALK_WEIGHT : 1;
    let draw = Math.random() * near.reduce((total, person) => total + weightOf(person), 0);
    return near.find(person => (draw -= weightOf(person)) < 0);
}

// Stays turned to whatever its word is about, wherever that has got to: someone, another pet, or a thing.
function faceTarget(b: PetBehavior, s: PetSurroundings): void
{
    const at = s.people.find(person => person.objectId == b.targetId)?.at
        ?? s.pets.find(pet => pet.objectId == b.targetId)?.at
        ?? s.objectById[b.targetId]?.transform.pos;
    if (at != undefined)
        b.standFacing = getFacingToward(b.at, at) ?? b.standFacing;
}

// Its word for someone, by the emotion it is in; for someone it is cross with (see isCrossWith), a cross one.
function remarkOnPerson(b: PetBehavior, s: PetSurroundings, person: PetPersonSighting): void
{
    const line = isCrossWith(b, s.now, person.userID) ? PetLineMap.pickCueLine("cross", person.name)
        : PetLineMap.pickPersonRemark(isOwner(b, person.userID), person.name, hasOwner(b),
            PetEmotionUtil.getEmotion(b.needs));
    if (line == undefined)
        return;
    setAction(b, s.now, A.PersonRemark, person.objectId);
    b.standFacing = getFacingToward(b.at, person.at);
    speak(b, s.now, line, person.objectId);
    b.actionUntil = b.sayingUntil;
}

// Where to stand to see what was built: a place it can get to, with room for it, out of the way (see isOutOfTheWay,
// and of the line whoever built it watches it along, though it may not have taken in yet that they build there), from
// which it sees the thing, within PET_EDIT_VIEW_DISTANCE of it, or as far again where that is crowded; the nearest to
// where it would best watch from (see getEditViewPoints). Undefined where there is none.
function findEditView(b: PetBehavior, s: PetSurroundings, edit: {at: Vec3, viewFrom: Vec3 | undefined}):
    {reach: VoxelReach, vertex: VoxelVertex} | undefined
{
    const reach = findReach(b, s, EDIT_NOTICE_DISTANCE + PET_EDIT_VIEW_DISTANCE[1]);
    if (reach == undefined)
        return undefined;
    const {at} = edit;
    const [ownSide, otherSide] = getEditViewPoints(b, edit);
    const [nearest, farthest] = PET_EDIT_VIEW_DISTANCE;
    let best: VoxelVertex | undefined = undefined;
    let bestScore = Infinity;
    for (const vertex of reach.vertices)
    {
        const place = VoxelPathUtil.toWorld(vertex);
        const across = flatDistance(place, at);
        // (Any place of the nearer ring before any of the farther.)
        const score = Math.min(flatDistance(place, ownSide), flatDistance(place, otherSide) + EDIT_VIEW_OTHER_SIDE_COST)
            + ((across > farthest) ? 2 * farthest + across : 0);
        if (across < nearest || across > 2 * farthest || Math.abs(at.y - place.y) > EDIT_VIEW_HEIGHT || score >= bestScore
            || isInSightLine(edit, place) || !isRoomy(s, place) || !isOutOfTheWay(b, s.now, place) || isLifted(s, place)
            || !canSee(s, place, at))
        {
            continue;
        }
        best = vertex;
        bestScore = score;
    }
    return (best == undefined) ? undefined : {reach, vertex: best};
}

// Where it would best watch what was built from: beside it as whoever built it watches it, a little beyond (see
// EDIT_VIEW_DEGREES), on its own side of the way from it to them, then on the other; where that is not known, straight
// toward where the pet is.
function getEditViewPoints(b: PetBehavior, edit: {at: Vec3, viewFrom: Vec3 | undefined}): Vec3[]
{
    const {at, viewFrom} = edit;
    const toPet = {x: b.at.x - at.x, z: b.at.z - at.z};
    const toViewer = (viewFrom == undefined) ? undefined : {x: viewFrom.x - at.x, z: viewFrom.z - at.z};
    const pointAt = (dir: {x: number, z: number}): Vec3 => {
        const length = Math.hypot(dir.x, dir.z);
        return (length < 1e-6) ? {...at} : {x: at.x + dir.x / length * EDIT_VIEW_IDEAL_DISTANCE, y: at.y,
            z: at.z + dir.z / length * EDIT_VIEW_IDEAL_DISTANCE};
    };
    if (toViewer == undefined || Math.hypot(toViewer.x, toViewer.z) < 1e-6)
        return [pointAt(toPet), pointAt(toPet)];
    const turned = (degrees: number) => {
        const radians = degrees * Math.PI / 180;
        return {x: toViewer.x * Math.cos(radians) - toViewer.z * Math.sin(radians),
            z: toViewer.x * Math.sin(radians) + toViewer.z * Math.cos(radians)};
    };
    const sides = [pointAt(turned(EDIT_VIEW_DEGREES)), pointAt(turned(-EDIT_VIEW_DEGREES))];
    // (A positive turn goes to the side where the cross product with the way to them is positive.)
    return (toViewer.x * toPet.z - toViewer.z * toPet.x >= 0) ? sides : sides.reverse();
}

// Whether it may take to watching someone build, or go on watching them (see PET_MAX_EDIT_REACTORS): with fewer other
// pets watching them, as they show; or, of more that took to it at once, being one of the first so many by their ids.
function mayWatch(b: PetBehavior, s: PetSurroundings, userID: string): boolean
{
    const builderId = getPlayerId(s, userID);
    const others = s.pets.filter(pet => pet.shown.action == A.Watch && pet.shown.targetId == builderId)
        .map(pet => pet.objectId);
    return others.length < PET_MAX_EDIT_REACTORS
        || (b.watch?.userID == userID && others.filter(id => id < b.objectId).length < PET_MAX_EDIT_REACTORS);
}

// Someone's player, by its object's id: "" for someone not to be seen in the room.
function getPlayerId(s: PetSurroundings, userID: string): string
{
    return s.people.find(person => person.userID == userID)?.objectId ?? "";
}

// Whether it leaves what it is at for what someone builds near it: anything but a fright it runs from, being set on
// (whether it runs or fights back), whoever it is with (see isWithSomeone), and what it does for someone: a talk with
// them, coming at their call, what its answer set it about.
function leavesForEdits(b: PetBehavior, now: number): boolean
{
    const pressed = b.action == A.Panic || b.action == A.Flee || b.setOn != undefined
        || now - b.lastAttackedAt < PET_SEEN_MS;
    const bidden = b.action == A.Chat || b.action == A.Come || isHeld(b, now) || b.calledBy != undefined
        || b.task != undefined;
    return !pressed && !bidden && !isWithSomeone(b);
}

// Leaves whatever it is at, as that would have ended.
function leaveOff(b: PetBehavior, now: number): void
{
    if (b.action == A.Sleep)
        wake(b, now);
    else if (b.action == A.Attack)
        endAttack(b, now);
    else if (b.action == A.Cry)
        endCry(b, now);
    else if (b.action == A.Strike)
        endStrike(b, now);
    else if (isOwnDoing(b.action))
        breakOff(b, now);
    else if (b.action != A.Idle)
        endAction(b, now);
}

// Whether what someone did took something away, which a pet is a little sad to see.
function isTakenAway(kind: PetEditKind): boolean
{
    return kind == "blockRemoved" || kind == "objectRemoved";
}

// Takes to watching someone build (see continueWatch), turned to what they last built, which it has taken in by now:
// until then, or for as long as it keeps to them and they build; and from when it may look for where to watch from.
function startWatch(b: PetBehavior, s: PetSurroundings, userID: string, until: number, moveAt: number = s.now): void
{
    setAction(b, s.now, A.Watch, getPlayerId(s, userID));
    b.watch = {userID, until, arrived: false, approaching: false, placed: false, seenAt: s.now,
        nextMoveAt: moveAt, nextReactionAt: s.now, nextWordAt: s.now, rompUntil: 0, rompFrom: {...b.at}};
    const site = b.editSites[userID];
    if (site != undefined)
    {
        site.noticedAt = Math.min(site.noticedAt, s.now);
        b.standFacing = getFacingToward(b.at, site.at);
    }
}

// Watching someone build: where it sees what they last built, out of their way (see findEditView), it stands turned to
// it, has a word for it or a hop as it first sees it, and reacts to each thing they do after (see reactToEdit); and as
// they build out of its sight, or come to build too near it, or turn to watch it along a line through where it stands,
// it goes to watch from elsewhere. One that keeps to them comes to a place to watch from, from wherever it is, and goes
// on for as long as they build; any other watches from where it stands if it can, moves only
// while what they build is near it, and goes on until its time is up (see PET_EDIT_REACTION_MS). Whether it goes on:
// neither does with too many watching them (see mayWatch).
function continueWatch(b: PetBehavior, s: PetSurroundings, companion: PetCompanion | undefined): boolean
{
    const now = s.now;
    const watch = b.watch;
    const site = (watch == undefined) ? undefined : getLiveSite(b, now, watch.userID);
    if (watch == undefined || site == undefined || !mayWatch(b, s, watch.userID))
        return false;
    const keeps = companion?.building == true && companion.userID == watch.userID;
    if (!keeps && now >= watch.until)
        return false;
    if (now < watch.rompUntil)
    {
        if (b.path.length == 0 || b.stuck)
            runAboutForJoy(b, s, watch.rompFrom, WATCH_ROMP_REACH);
        return true;
    }
    // On its way: from afar, only until it is near enough to see where to watch from.
    if (b.path.length > 0 && !b.stuck)
    {
        if (!watch.approaching || flatDistance(b.at, site.at) > EDIT_NOTICE_DISTANCE)
            return true;
        setPath(b, [], b.speed);
        watch.approaching = false;
        watch.nextMoveAt = now;
    }
    const near = Math.hypot(site.at.x - b.at.x, site.at.y - b.at.y, site.at.z - b.at.z) <= EDIT_NOTICE_DISTANCE;
    const misplaced = keeps ? !watch.placed || !canWatchFrom(b, s, b.at, site) : near && !canWatchFrom(b, s, b.at, site);
    if (misplaced && now >= watch.nextMoveAt)
    {
        watch.nextMoveAt = now + WATCH_MOVE_MS;
        if (goToWatch(b, s, site))
            return true;
        watch.placed = true;
    }
    b.standFacing = getFacingToward(b.at, site.at) ?? b.standFacing;
    if (b.standFacing != undefined && Math.abs(NpcFacingUtil.getTurn(b.facing, b.standFacing)) > PET_MAX_DEGREES_OFF_WAY)
        return true;
    // (Standing in their way, it has looked for where to watch from before its first word or hop.)
    if (misplaced && !watch.placed)
        return true;
    if (!watch.arrived)
    {
        // (A word, if it is free to say one: always from one that keeps to them, as it comes.)
        watch.arrived = true;
        watch.seenAt = site.lastAt;
        if (now >= b.sayingUntil && (keeps || Math.random() < WATCH_SHARES.word))
            cheerOn(b, s, site);
        else if (isTakenAway(site.kind))
            feelSad(b, now);
        else
            hopForJoy(b, now);
    }
    else if (site.lastAt > watch.seenAt && now >= watch.nextReactionAt && now >= site.lastAt + PET_REACTION_MS[0])
    {
        watch.seenAt = site.lastAt;
        watch.nextReactionAt = now + randomBetween(WATCH_REACTION_MS);
        reactToEdit(b, s, site);
    }
    return true;
}

// Whether a pet standing on a place watches well what is built at a site: near enough, not too far above or below it,
// still out of the way, out of any wind, and in its sight.
function canWatchFrom(b: PetBehavior, s: PetSurroundings, place: Vec3, site: PetEditSite): boolean
{
    const {at} = site;
    return flatDistance(place, at) <= PET_EDIT_VIEW_DISTANCE[1] + WATCH_SLACK && Math.abs(at.y - place.y) <= EDIT_VIEW_HEIGHT
        && isOutOfTheWay(b, s.now, place, true) && !isLifted(s, place) && canSee(s, place, at);
}

// Off to see what someone last built: from near, to where it watches it from (see findEditView); from afar, first
// toward it. Whether it has a way.
function goToWatch(b: PetBehavior, s: PetSurroundings, site: PetEditSite): boolean
{
    const watch = b.watch!;
    if (flatDistance(b.at, site.at) <= EDIT_NOTICE_DISTANCE)
    {
        const view = findEditView(b, s, site);
        if (view == undefined)
            return false;
        walkAlong(b, s, view.reach, view.vertex, EDIT_VISIT_SPEED);
        watch.approaching = false;
        watch.placed = true;
        return b.path.length > 0;
    }
    const way = findWayTo(b, s, site.at, WATCH_GOAL_RADIUS);
    if (way == undefined)
        return false;
    setPath(b, way, WATCH_RUN_SPEED);
    watch.approaching = true;
    return true;
}

// Something more someone it watches has built: a word now and then, a hop for joy, a start, or a little romp about where
// it stands, by their shares (see WATCH_SHARES); else it only turns to it. What they take away it sees a little sadly:
// a word now and then, as often, else a sad look.
function reactToEdit(b: PetBehavior, s: PetSurroundings, site: PetEditSite): void
{
    const now = s.now;
    const watch = b.watch!;
    let draw = Math.random();
    if (isTakenAway(site.kind))
    {
        if (draw < WATCH_SHARES.word && now >= watch.nextWordAt && now >= b.sayingUntil)
            cheerOn(b, s, site);
        else
            feelSad(b, now);
    }
    else if ((draw -= WATCH_SHARES.word) < 0)
    {
        if (now >= watch.nextWordAt && now >= b.sayingUntil)
            cheerOn(b, s, site);
        else
            hopForJoy(b, now);
    }
    else if ((draw -= WATCH_SHARES.hop) < 0)
        hopForJoy(b, now);
    else if ((draw -= WATCH_SHARES.start) < 0)
        b.startledUntil = now + STARTLED_MS;
    else if ((draw -= WATCH_SHARES.romp) < 0)
    {
        watch.rompUntil = now + randomBetween(WATCH_ROMP_MS);
        watch.rompFrom = {...b.at};
        b.joyUntil = watch.rompUntil;
        feelGlad(b, watch.rompUntil);
    }
}

// A word to someone it watches build: with a smile, on what they just did, or on whatever they do; or a little sadly,
// on what they have just taken away.
function cheerOn(b: PetBehavior, s: PetSurroundings, site: PetEditSite): void
{
    b.watch!.nextWordAt = s.now + randomBetween(WATCH_WORDS_MS);
    const sad = isTakenAway(site.kind);
    const line = sad ? PetLineMap.pickEditRemark(site.kind, hasOwner(b)) : PetLineMap.pickCheer(site.kind, hasOwner(b));
    if (line != undefined)
        speak(b, s.now, {text: line.text, mood: sad ? -1 : 1});
}

// A hop or two for joy where it stands, glad.
function hopForJoy(b: PetBehavior, now: number): void
{
    b.joyUntil = Math.max(b.joyUntil, now + randomBetween(WATCH_HOP_MS));
    feelGlad(b, b.joyUntil);
}

// Its face glad until then, and a while after.
function feelGlad(b: PetBehavior, until: number): void
{
    b.mood = 1;
    b.moodUntil = Math.max(b.moodUntil, until + randomBetween(PET_MOOD_LINGER_MS));
}

// Its face sad for a while from now, its hopping for joy over.
function feelSad(b: PetBehavior, now: number): void
{
    b.mood = -1;
    b.moodUntil = Math.max(b.moodUntil, now + randomBetween(PET_MOOD_LINGER_MS));
    b.joyUntil = 0;
}

// Whether a pet standing on a place sees a point, which may be in a block just built: a little this side of it counts.
function canSee(s: PetSurroundings, place: Vec3, point: Vec3): boolean
{
    const eyes = {x: place.x, y: place.y + HEAD_HEIGHT, z: place.z};
    const span = Math.hypot(point.x - eyes.x, point.y - eyes.y, point.z - eyes.z);
    if (span < 1e-6)
        return true;
    const near = Math.max(0, span - SEEN_SHORT_OF) / span;
    return VoxelQueryUtil.isLineClear(s.voxels, eyes, {x: eyes.x + (point.x - eyes.x) * near,
        y: eyes.y + (point.y - eyes.y) * near, z: eyes.z + (point.z - eyes.z) * near});
}

// How far from its eyes a thing placed in the room is.
function getEyeDistance(b: PetBehavior, thing: AddObjectSignal): number
{
    const {pos} = thing.transform;
    return Math.hypot(pos.x - b.at.x, pos.y - (b.at.y + HEAD_HEIGHT), pos.z - b.at.z);
}

// Whether it sees a thing placed in the room: looked at a little way off the face the thing rests on, which would
// otherwise hide it.
function seesThing(b: PetBehavior, s: PetSurroundings, thing: AddObjectSignal): boolean
{
    const {pos, dir} = thing.transform;
    return VoxelQueryUtil.isLineClear(s.voxels, {x: b.at.x, y: b.at.y + HEAD_HEIGHT, z: b.at.z},
        {x: pos.x + 0.1 * dir.x, y: pos.y + 0.1 * dir.y, z: pos.z + 0.1 * dir.z});
}

// Something placed near it, in its sight, that pets have a word for, with what it stirs in it (see PetTasteUtil): any
// of them, one that stirs something the likelier the more strongly it does, and likelier again where that is what the
// pet feels already.
function findThingToRemarkOn(b: PetBehavior, s: PetSurroundings):
    {thing: AddObjectSignal, stirred: PetThingFeeling | undefined} | undefined
{
    const own = PetEmotionUtil.getEmotion(b.needs);
    const found: {thing: AddObjectSignal, stirred: PetThingFeeling | undefined, weight: number}[] = [];
    for (const objectId in s.objectById)
    {
        const thing = s.objectById[objectId];
        if (getEyeDistance(b, thing) > REMARK_DISTANCE)
            continue;
        const stirred = PetTasteUtil.getStirred(b.identity.traits, thing);
        if (PetLineMap.hasObjectRemark(ObjectTypeConfigMap.getConfigByIndex(thing.objectTypeIndex).objectType, own, stirred)
            && seesThing(b, s, thing))
        {
            found.push({thing, stirred, weight: (stirred == undefined) ? 1
                : (1 + STIR_WEIGHT * stirred.strength) * ((stirred.emotion == own) ? TUNE_WEIGHT : 1)});
        }
    }
    let draw = Math.random() * found.reduce((total, each) => total + each.weight, 0);
    return found.find(each => (draw -= each.weight) < 0) ?? found[found.length - 1];
}

// Something placed near it, in its sight, to give way to what it stirs in it, which pets have a word for: of the
// emotions the things there stir, any, but not the one it last gave way to where they stir another; and of the things
// that stir that one, one the likelier the more strongly it does. One it can't stand only where it can get at it.
function findThingToActOn(b: PetBehavior, s: PetSurroundings):
    {thing: AddObjectSignal, stirred: PetThingFeeling} | undefined
{
    const own = PetEmotionUtil.getEmotion(b.needs);
    const found: {thing: AddObjectSignal, stirred: PetThingFeeling}[] = [];
    for (const objectId in s.objectById)
    {
        const thing = s.objectById[objectId];
        if (getEyeDistance(b, thing) > REMARK_DISTANCE)
            continue;
        const stirred = PetTasteUtil.getStirred(b.identity.traits, thing);
        if (stirred != undefined && seesThing(b, s, thing)
            && PetLineMap.hasObjectRemark(ObjectTypeConfigMap.getConfigByIndex(thing.objectTypeIndex).objectType, own, stirred)
            && (stirred.emotion != PetEmotionEnumMap.Angry || findStrikeFloor(b, s, thing) != undefined))
        {
            found.push({thing, stirred});
        }
    }
    if (found.length == 0)
        return undefined;
    const emotions = [...new Set(found.map(each => each.stirred.emotion))];
    const others = emotions.filter(emotion => emotion != b.lastActEmotion);
    const pool = (others.length > 0) ? others : emotions;
    const emotion = pool[Math.floor(Math.random() * pool.length)];
    const things = found.filter(each => each.stirred.emotion == emotion);
    let draw = Math.random() * things.reduce((total, each) => total + each.stirred.strength, 0);
    return things.find(each => (draw -= each.stirred.strength) < 0) ?? things[things.length - 1];
}

// A word on a thing, turned to it: of what the thing stirs in it, if anything. And now and then, the oftener the more
// strongly the thing stirs that, and oftener again where that is what it feels already, or for certain where it is to
// (reacts), it then does something about the thing (see reactToThing). Whether it had a word for it.
function remarkOnThing(b: PetBehavior, s: PetSurroundings, thing: AddObjectSignal,
    stirred: PetThingFeeling | undefined, reacts: boolean = false): boolean
{
    const own = PetEmotionUtil.getEmotion(b.needs);
    const line = PetLineMap.pickObjectRemark(ObjectTypeConfigMap.getConfigByIndex(thing.objectTypeIndex).objectType,
        hasOwner(b), own, stirred);
    if (line == undefined)
        return false;
    setAction(b, s.now, A.ObjectRemark, thing.objectId);
    b.standFacing = getFacingToward(b.at, thing.transform.pos);
    speak(b, s.now, line);
    b.actionUntil = b.sayingUntil;
    if (stirred != undefined && (reacts || Math.random() < getReactionChance(stirred, own)))
        b.reaction = {emotion: stirred.emotion, begun: false};
    return true;
}

function getReactionChance(stirred: PetThingFeeling, own: PetEmotion): number
{
    return Math.min(1, REACTION_CHANCE * stirred.strength * ((stirred.emotion == own) ? REACTION_TUNE_SCALE : 1));
}

// What it does about the thing its word was on, that read, where it is to do anything: by what the thing stirs in it,
// it sets on one it can't stand; runs from one that frightens it, crying out; presses up to one it loves, or romps
// about it; and stays a moment by one that saddens it, in tears, or turned from one that bores it. One that saddens it
// has it cry outright instead (see startCry) for a share of those times (see SAD_THING_CRY_SHARE), as sad as that
// takes, unless it has just cried or its name was said. Whether it is at any of these.
function reactToThing(b: PetBehavior, s: PetSurroundings): boolean
{
    const E = PetEmotionEnumMap;
    const reaction = b.reaction;
    const thing = s.objectById[b.targetId];
    if (reaction == undefined || reaction.begun || thing == undefined)
        return false;
    const at = thing.transform.pos;
    if (reaction.emotion == E.Angry)
        return startStrike(b, s, thing);
    if (reaction.emotion == E.Scared)
    {
        startFlee(b, s, at);
        b.lookBackAt = {...at};
        speak(b, s.now, PetLineMap.pickCueLine("shun"));
        b.feeling = {expression: FaceExpressionEnumMap.Scared, until: Math.max(b.moodUntil, b.actionUntil),
            task: undefined};
        return true;
    }
    if (reaction.emotion == E.Glad)
        return (Math.random() >= CUDDLE_HOP_SHARE && startCuddle(b, s, thing)) || rompAbout(b, s, at);
    const sad = reaction.emotion == E.Sad;
    if (sad && s.now >= b.nextCryAt && b.calledBy == undefined && Math.random() < SAD_THING_CRY_SHARE)
    {
        b.needs.sadness = Math.max(b.needs.sadness, CRY_SADNESS);
        startCry(b, s);
        return true;
    }
    reaction.begun = true;
    b.actionUntil = s.now + randomBetween(MOPE_MS);
    b.feeling = {expression: sad ? FaceExpressionEnumMap.Crying : FaceExpressionEnumMap.Bored, until: b.actionUntil,
        task: undefined};
    if (sad)
        b.needs.sadness = Math.max(0, b.needs.sadness - MOAN_RELIEF);
    else
        b.standFacing = getFacingToward(at, b.at) ?? b.standFacing;
    return true;
}

// The floor by a thing, from where a pet gets at it: the point nearest it, or under it, that a pet can stand on, if that
// is on the pet's own floor, and the thing no higher above it than a pet reaches.
function findThingFloor(b: PetBehavior, s: PetSurroundings, thing: AddObjectSignal): Vec3 | undefined
{
    const floor = findFloorNear(s, thing.transform.pos);
    const at = (floor == undefined) ? undefined : VoxelPathUtil.toWorld(floor);
    return (at != undefined && onSameFloor(at, b.at) && thing.transform.pos.y - at.y <= REACTION_HEIGHT) ? at : undefined;
}

// The floor by a thing that it can get at it from at a straight run (see findThingFloor), to set on it; none where it
// can't.
function findStrikeFloor(b: PetBehavior, s: PetSurroundings, thing: AddObjectSignal): Vec3 | undefined
{
    const at = findThingFloor(b, s, thing);
    return (at != undefined && canWalkStraightTo(b, s, getChargePoint(b, at))) ? at : undefined;
}

// Sets on a thing it can't stand, saying so, where it can get at it (see findStrikeFloor). Whether it does. No pet
// takes a fright at it, as at an attack (see noticeAttacks).
function startStrike(b: PetBehavior, s: PetSurroundings, thing: AddObjectSignal): boolean
{
    if (findStrikeFloor(b, s, thing) == undefined)
        return false;
    setAction(b, s.now, A.Strike, thing.objectId);
    b.actionUntil = s.now + randomBetween(STRIKE_MS);
    b.charging = true;
    speak(b, s.now, PetLineMap.pickCueLine("strike"));
    continueStrike(b, s);
    return true;
}

// Goes at the thing again and again (see charge), until its time is up, or the thing is gone or out of its reach.
// Whether it goes on.
function continueStrike(b: PetBehavior, s: PetSurroundings): boolean
{
    const thing = s.objectById[b.targetId];
    const at = (thing == undefined) ? undefined : findThingFloor(b, s, thing);
    if (at == undefined || s.now >= b.actionUntil || b.stuck)
        return false;
    charge(b, s.now, at);
    return true;
}

// Its anger spent in part, the things about it anger it no more for a while.
function endStrike(b: PetBehavior, now: number): void
{
    b.needs.anger = Math.max(0, b.needs.anger - STRIKE_RELIEF);
    b.spentUntil[PetEmotionEnumMap.Angry] = now + randomBetween(EMOTION_SPENT_MS);
    endIdleDoing(b, now);
}

// Sets off to press up to a thing it loves, glad, where it has a way to the floor by it (see findThingFloor). Whether
// it has.
function startCuddle(b: PetBehavior, s: PetSurroundings, thing: AddObjectSignal): boolean
{
    const at = findThingFloor(b, s, thing);
    const way = (at == undefined) ? undefined : canWalkStraightTo(b, s, at) ? [at] : findWayTo(b, s, at);
    if (way == undefined)
        return false;
    setAction(b, s.now, A.Cuddle, thing.objectId);
    b.actionUntil = s.now + CUDDLE_TRAVEL_MS;
    b.pressUntil = 0;
    setPath(b, way, HUG_SPEED);
    feelGlad(b, b.actionUntil);
    return true;
}

// On its way to the thing, and once by it pressed up to it a while, turned to it, saying so; not once the thing is
// gone, or it can't get on. Whether it goes on.
function continueCuddle(b: PetBehavior, s: PetSurroundings): boolean
{
    const thing = s.objectById[b.targetId];
    if (thing == undefined || s.now >= b.actionUntil || (b.pressUntil == 0 && b.stuck))
        return false;
    if (b.pressUntil == 0 && b.path.length == 0)
    {
        b.pressUntil = s.now + randomBetween(CUDDLE_MS);
        b.actionUntil = b.pressUntil;
        b.standFacing = getFacingToward(b.at, thing.transform.pos) ?? b.facing;
        speak(b, s.now, PetLineMap.pickCueLine("cuddle"));
        b.moodUntil = Math.max(b.moodUntil, b.pressUntil + randomBetween(PET_MOOD_LINGER_MS));
    }
    return true;
}

// A romp about a thing it loves, its face saying so. Whether it found anywhere to run to.
function rompAbout(b: PetBehavior, s: PetSurroundings, at: Vec3): boolean
{
    if (!startRomp(b, s, at))
        return false;
    b.feeling = {expression: FaceExpressionEnumMap.Loving, until: b.actionUntil, task: undefined};
    return true;
}

// Run far enough from a thing, it stops and looks back at it for a moment, wary still; and the things about it
// frighten it no more for a while.
function lookBack(b: PetBehavior, now: number, at: Vec3): void
{
    setAction(b, now, A.Shy);
    b.actionUntil = now + randomBetween(PET_SHY_MS);
    b.standFacing = getFacingToward(b.at, at) ?? b.facing;
    b.spentUntil[PetEmotionEnumMap.Scared] = now + randomBetween(EMOTION_SPENT_MS);
}

// A pet so near it on its floor, in its sight, with nothing on, that it doesn't hate, to chat or to play with: the
// nearest, one it likes first.
function findPetToJoin(b: PetBehavior, s: PetSurroundings, maxDistance: number): PetSighting | undefined
{
    const eyes = {x: b.at.x, y: b.at.y + HEAD_HEIGHT, z: b.at.z};
    const likes = (pet: PetSighting) => PetAffinityUtil.loves(b.objectId, b.identity.traits, pet.objectId, pet.identity.traits);
    return s.pets.filter(pet => (pet.shown.action == A.Idle || pet.shown.action == A.Wander) && !pet.shown.powerless
        && flatDistance(pet.at, b.at) <= maxDistance && onSameFloor(pet.at, b.at) && !hates(b, pet)
        && VoxelQueryUtil.isLineClear(s.voxels, eyes, {x: pet.at.x, y: pet.at.y + HEAD_HEIGHT, z: pet.at.z}))
        .sort((a, c) => (Number(likes(c)) - Number(likes(a))) || (flatDistance(a.at, b.at) - flatDistance(c.at, b.at)))[0];
}

// Begins a chat with another pet: its first line, said to it, which the other answers if whoever plays it has it do so.
function startTalk(b: PetBehavior, s: PetSurroundings, partner: PetSighting, topic: number): void
{
    setAction(b, s.now, A.SmallTalk, partner.objectId);
    b.topic = topic;
    b.turn = 0;
    b.talkStarter = true;
    sayTalkLine(b, s.now);
}

// Takes up a chat another pet began with it: its answer follows once their line has been read.
function joinTalk(b: PetBehavior, s: PetSurroundings, inviter: PetSighting): void
{
    setAction(b, s.now, A.SmallTalk, inviter.objectId);
    b.topic = inviter.shown.topic;
    b.turn = inviter.shown.turn;
    b.talkStarter = false;
    b.talkNextAt = s.now + PetBehaviorUtil.getReadTime(PetLineMap.getSmallTalk(b.topic)[b.turn - 1]?.text ?? "");
    b.talkDeadline = Infinity;
}

// Its part in a chat: turned to the other, and no nearer it than two keep, it says its next line once theirs has been
// read, and waits on theirs in turn; until the lines are out, or the other has left off, gone too far, or kept it
// waiting too long. Whether it goes on.
function continueTalk(b: PetBehavior, s: PetSurroundings): boolean
{
    const now = s.now;
    const partner = s.pets.find(pet => pet.objectId == b.targetId);
    if (partner == undefined || flatDistance(partner.at, b.at) > TALK_BREAK_DISTANCE)
        return false;
    b.standFacing = getFacingToward(b.at, partner.at);
    keepTalkSpace(b, s, partner);
    const lines = PetLineMap.getSmallTalk(b.topic);
    const chatting = partner.shown.action == A.SmallTalk && partner.shown.targetId == b.objectId
        && partner.shown.topic == b.topic;
    if (!chatting)
    {
        // Two that asked each other at once: the one whose id comes first takes up the other's chat.
        const askedToo = partner.shown.action == A.SmallTalk && partner.shown.targetId == b.objectId
            && partner.shown.turn == 1;
        if (b.talkStarter && b.turn == 1 && askedToo && b.objectId < partner.objectId)
        {
            joinTalk(b, s, partner);
            return true;
        }
        // Not yet in it, having been asked; or out of it, which ends it once its own last words have been read.
        const stillAsking = b.talkStarter && b.turn == 1 && now < b.talkDeadline;
        return stillAsking || (b.turn > 1 && now < b.sayingUntil);
    }
    if (partner.shown.turn > b.turn)
    {
        b.turn = partner.shown.turn;
        b.talkNextAt = now + PetBehaviorUtil.getReadTime(lines[b.turn - 1]?.text ?? "");
        b.talkDeadline = Infinity;
    }
    const isMyTurn = (b.turn % 2 == 0) == b.talkStarter;
    if (!isMyTurn)
        return now < b.talkDeadline;
    if (now < b.talkNextAt)
        return true;
    if (b.turn >= lines.length)
        return false;
    sayTalkLine(b, now);
    return true;
}

// Too near the pet it chats with (see PET_TALK_MIN_SPACE), it backs off from it, facing it still, to where two keep, if
// it has a floor to back onto there; once there, or that far from it, it stands again.
function keepTalkSpace(b: PetBehavior, s: PetSurroundings, partner: PetSighting): void
{
    const distance = flatDistance(partner.at, b.at);
    // (Two on one spot part by their ids.)
    const away = (distance > 1e-6) ? {x: (b.at.x - partner.at.x) / distance, z: (b.at.z - partner.at.z) / distance}
        : {x: (b.objectId < partner.objectId) ? 1 : -1, z: 0};
    const to = {x: partner.at.x + away.x * PET_TALK_SPACE, y: b.at.y, z: partner.at.z + away.z * PET_TALK_SPACE};
    const tooNear = onSameFloor(partner.at, b.at) && distance < (b.backingOff ? PET_TALK_SPACE : PET_TALK_MIN_SPACE)
        && flatDistance(b.at, to) > REACHED_DISTANCE;
    if (tooNear && VoxelPathUtil.findStandingVertexNear(s.voxels, to, 0, ObjectObstacleUtil.getClearance(s.objectById),
        PET_WALKER) != undefined)
    {
        b.backingOff = true;
        setPath(b, [to], WALK_SPEED);
    }
    else if (b.backingOff)
    {
        b.backingOff = false;
        setPath(b, [], b.speed);
    }
}

// Says the chat's next line, which is its own to say, and waits on an answer for as long as the line takes to read, and
// a while more.
function sayTalkLine(b: PetBehavior, now: number): void
{
    const line = PetLineMap.getSmallTalk(b.topic)[b.turn];
    if (line == undefined)
        return;
    speak(b, now, PetLineMap.vary(line, PetEmotionUtil.getEmotion(b.needs)));
    if (b.joyUntil > now)
        b.joyUntil = Infinity;
    b.turn += 1;
    b.talkNextAt = Infinity;
    b.talkDeadline = b.sayingUntil + TALK_GRACE_MS;
}

// A chat over, it is a while before it begins another; and one that ended gladly may set it romping for joy.
function endTalk(b: PetBehavior, now: number): void
{
    b.nextTalkAt = now + randomBetween(TALK_INTERVAL_MS_BY_SOCIABILITY[b.identity.traits.sociability]);
    b.talkedWith = b.targetId;
    b.talkedWithUntil = now + TALK_INTERVAL_MS_BY_SOCIABILITY[TOP_LEVEL][0];
    const glad = b.mood > 0 && now < b.moodUntil;
    endIdleDoing(b, now);
    if (glad)
        gladden(b, now);
}

// Whom it goes up to, of those playing near it on its floor that it is not cross with (see isCrossWith) and that not
// too many pets are with already (see mayBeWith): its owner, if they are among them, and else the nearest.
function pickPersonToBeWith(b: PetBehavior, s: PetSurroundings): PetPersonSighting | undefined
{
    const near = s.people.filter(person => person.playing && flatDistance(person.at, b.at) <= PET_AFFECTION_SIGHT
        && onSameFloor(person.at, b.at) && !isCrossWith(b, s.now, person.userID) && mayBeWith(b, s, person.objectId));
    return near.find(person => isOwner(b, person.userID)) ?? getNearest(b, near);
}

// Whether it may go up to someone, or stay with them (see PET_MAX_WITH_PERSON): with fewer other pets hugging or
// following them, as they show; or, of more that went up to them at once, being one of the first so many by their ids.
function mayBeWith(b: PetBehavior, s: PetSurroundings, personObjectId: string): boolean
{
    const others = s.pets.filter(pet => (pet.shown.action == A.Hug || pet.shown.action == A.Follow)
        && pet.shown.targetId == personObjectId).map(pet => pet.objectId);
    return others.length < PET_MAX_WITH_PERSON || ((b.action == A.Hug || b.action == A.Follow)
        && b.targetId == personObjectId && others.filter(id => id < b.objectId).length < PET_MAX_WITH_PERSON);
}

// Goes up to someone, to follow them about for a while or, the oftener the more it depends on people, to hug them.
function startAffection(b: PetBehavior, s: PetSurroundings, person: PetPersonSighting): void
{
    const now = s.now;
    const hugs = Math.random() < PET_HUG_SHARE_BY_DEPENDENCE[b.identity.traits.dependence];
    setAction(b, now, hugs ? A.Hug : A.Follow, person.objectId);
    putOffAffection(b, now);
    b.pressUntil = hugs ? 0 : now + randomBetween(PET_AFFECTION_MS);
    if (!hugs)
        sayFollowing(b, now, person.objectId);
    continueAffection(b, s);
}

// With someone it hugs, or follows of its own accord: it goes up to them, wherever they go, and keeps by them (see
// keepNear), a follower faster where they have got well ahead of it, and up and down the floors after them. Whether it
// goes on: not once they are out of play or too far off, nor with too many pets with them (see mayBeWith), nor past
// its time (see PetBehavior.pressUntil), which a hug has from when it comes up to them, with a word. Asked for by them
// (see continueHugging), a hug comes from however far, whoever else is with them, and its word there is said once,
// however often something takes it from them and it comes up to them again.
function continueAffection(b: PetBehavior, s: PetSurroundings, task?: PetTask): boolean
{
    const now = s.now;
    const hugs = b.action == A.Hug;
    const person = s.people.find(them => them.objectId == b.targetId);
    if (person == undefined || !person.playing || (b.pressUntil > 0 && now >= b.pressUntil)
        || (task == undefined && (getSpan(person.at, b.at) > PET_AFFECTION_BREAK_DISTANCE
            || !mayBeWith(b, s, person.objectId)))
        || (hugs && !onSameFloor(person.at, b.at)))
    {
        return false;
    }
    if (!hugs)
    {
        const speed = (flatDistance(person.at, b.at) > PET_FOLLOW_RUN_DISTANCE) ? FOLLOW_RUN_SPEED : FOLLOW_SPEED;
        // (Standing by them, it leaves them as much room up and down as across the floor.)
        const stays = b.cameUp && b.path.length == 0
            && getSpan(person.at, b.at) <= PET_FOLLOW_DISTANCE + PET_AFFECTION_SLACK;
        return (stays || onSameFloor(person.at, b.at))
            ? keepNear(b, s, person.at, speed, PET_FOLLOW_DISTANCE, PET_AFFECTION_SLACK)
            : approach(b, s, person.at, speed, PET_FOLLOW_DISTANCE);
    }
    if (b.pressUntil == 0 && isNear(b, person.at, PET_HUG_DISTANCE))
    {
        b.pressUntil = now + randomBetween(PET_AFFECTION_MS);
        if (task?.said != true)
        {
            speak(b, now, (task != undefined && task.remark.length > 0) ? {text: task.remark, mood: 1}
                : PetLineMap.pickCueLine("hug"), person.objectId);
        }
        if (task != undefined)
            task.said = true;
        b.moodUntil = Math.max(b.moodUntil, b.pressUntil + randomBetween(PET_MOOD_LINGER_MS));
    }
    return (b.pressUntil > 0) ? keepNear(b, s, person.at, PRESS_SPEED, PET_HUG_DISTANCE, PET_AFFECTION_SLACK)
        : approach(b, s, person.at, HUG_SPEED, PET_HUG_DISTANCE);
}

// Done being with someone, a while before it goes up to anyone again; glad of a hug it came to give.
function endAffection(b: PetBehavior, now: number): void
{
    const hugged = b.action == A.Hug && b.pressUntil > 0;
    endAction(b, now);
    putOffAffection(b, now);
    if (hugged)
        gladden(b, now);
}

// Its next going up to someone, as long from now as its nature leaves between two.
function putOffAffection(b: PetBehavior, now: number): void
{
    b.nextAffectionAt = now + randomBetween(PET_AFFECTION_INTERVAL_MS_BY_DEPENDENCE[b.identity.traits.dependence]);
}

// A happy moment, whatever it is at until then: now and then, the oftener the more sociable it is, it sets it romping
// about for joy as soon as it is free to after that (see PET_ROMP_CHANCE_BY_SOCIABILITY).
function gladden(b: PetBehavior, until: number): void
{
    if (Math.random() < PET_ROMP_CHANCE_BY_SOCIABILITY[b.identity.traits.sociability])
        b.gleeUntil = until + GLEE_MS;
}

// Off on a romp, running about for joy a while near where it is (or about a place), hopping, glad, its words to anyone
// put away as it turns from them. Whether it found anywhere to run to.
function startRomp(b: PetBehavior, s: PetSurroundings, about: Vec3 = b.at): boolean
{
    setAction(b, s.now, A.Romp);
    b.actionUntil = s.now + randomBetween(ROMP_MS);
    b.rompFrom = {...about};
    if (!runAboutForJoy(b, s, b.rompFrom, ROMP_REACH))
    {
        endAction(b, s.now);
        return false;
    }
    if (b.addressee.length > 0)
        hush(b);
    if (Math.random() < ROMP_WORDS_CHANCE && s.now >= b.sayingUntil)
        speak(b, s.now, PetLineMap.pickCueLine("romp"));
    feelGlad(b, b.actionUntil);
    return true;
}

// Whether it goes on romping: until its time is up, from one place to the next, while it finds another.
function continueRomp(b: PetBehavior, s: PetSurroundings): boolean
{
    if (s.now >= b.actionUntil)
        return false;
    return (b.path.length > 0 && !b.stuck) || runAboutForJoy(b, s, b.rompFrom ?? b.at, ROMP_REACH);
}

// Off at a run to somewhere it can get to on its floor, within so far of a place, and neither right by where it is, nor
// by a pet it hates, nor in the way of anyone building (see isOutOfTheWay), nor where a wind lifts it. Whether it found
// one.
function runAboutForJoy(b: PetBehavior, s: PetSurroundings, from: Vec3, reach: number): boolean
{
    const passes = (place: Vec3) => onSameFloor(place, b.at) && flatDistance(place, from) <= reach
        && flatDistance(place, b.at) >= MIN_ROMP_RUN && isRoomy(s, place) && !isNearHated(b, s, place)
        && isOutOfTheWay(b, s.now, place);
    const dash = findStraightRun(b, s, from, reach, place => passes(place) && !isLifted(s, place));
    if (dash != undefined)
    {
        setPath(b, [dash], ROMP_SPEED);
        return true;
    }
    const found = findReach(b, s, reach + flatDistance(b.at, from));
    const places = (found?.vertices ?? []).filter(vertex => passes(VoxelPathUtil.toWorld(vertex)));
    const goal = pickOutOfWind(s, places, pool => pool[Math.floor(Math.random() * pool.length)]);
    if (found == undefined || goal == undefined)
        return false;
    walkAlong(b, s, found, goal, ROMP_SPEED);
    return b.path.length > 0;
}

function isGame(action: PetAction): boolean
{
    return action == A.Chase || action == A.Evade || action == A.Dance;
}

// A game over, it passes over its playmate's asking for a while.
function endGame(b: PetBehavior, now: number): void
{
    b.playedWith = b.targetId;
    b.playedWithUntil = now + PLAYED_WITH_MS;
    endIdleDoing(b, now);
}

// Whether another pet has a part, as it shows, in the game a pet plays with it: either part of a chase, or a dance.
function isPlayingWith(pet: PetSighting, objectId: string, game: PetAction): boolean
{
    return pet.shown.targetId == objectId && ((game == A.Dance) ? pet.shown.action == A.Dance
        : (pet.shown.action == A.Chase || pet.shown.action == A.Evade));
}

// Begins a game with another pet, saying so: a chase, chasing it, or a dance; which the other takes up if it likes.
function startGame(b: PetBehavior, s: PetSurroundings, playmate: PetSighting): void
{
    const chase = Math.random() < CHASE_SHARE;
    beginGame(b, s.now, chase ? A.Chase : A.Dance, playmate.objectId, true);
    sayPlayfully(b, s.now, chase ? "chase" : "dance");
}

// Takes up a game another pet asks it to: running from it as it gives chase, or dancing with it.
function joinGame(b: PetBehavior, s: PetSurroundings, asker: PetSighting): void
{
    const chased = asker.shown.action == A.Chase;
    beginGame(b, s.now, chased ? A.Evade : A.Dance, asker.objectId, false);
    b.game!.partnerChased = chased;
    if (Math.random() < PLAY_WORDS_CHANCE)
        sayPlayfully(b, s.now, chased ? "evade" : "dance");
}

function beginGame(b: PetBehavior, now: number, action: PetAction, targetId: string, began: boolean): void
{
    setAction(b, now, action, targetId);
    b.game = {until: now + randomBetween(PLAY_MS), began, joined: !began, missedSince: undefined, partnerChased: false,
        caughtUntil: 0, nextMoveAt: now, noTagUntil: 0, move: SWAY, spins: 0};
    b.actionUntil = b.game.until;
    b.playInvitation = undefined;
    feelGlad(b, b.game.until);
}

// A word at play, its face glad still until the game is over.
function sayPlayfully(b: PetBehavior, now: number, cue: PetCue): void
{
    speak(b, now, PetLineMap.pickCueLine(cue));
    feelGlad(b, b.game?.until ?? now);
}

// The other part of the same chase: having caught the other, or been caught.
function switchGame(b: PetBehavior, now: number, action: PetAction): void
{
    const game = b.game!;
    setAction(b, now, action, b.targetId);
    b.game = game;
    b.actionUntil = game.until;
    game.nextMoveAt = now;
    game.caughtUntil = 0;
}

// A game it is at: until its time is up, or the other is gone, out of battery, too far, or has shown no part in it for
// a while (or never took it up). Whether it goes on.
function continueGame(b: PetBehavior, s: PetSurroundings): boolean
{
    const game = b.game;
    const other = s.pets.find(pet => pet.objectId == b.targetId);
    if (game == undefined || other == undefined || other.shown.action == A.Dead || other.shown.powerless
        || s.now >= game.until || flatDistance(other.at, b.at) > PLAY_BREAK_DISTANCE || !onSameFloor(other.at, b.at))
    {
        return false;
    }
    if (isPlayingWith(other, b.objectId, b.action))
    {
        game.joined = true;
        game.missedSince = undefined;
    }
    else if (s.now - (game.missedSince ??= s.now) > (game.joined ? PLAY_GRACE_MS : PLAY_ASK_MS))
        return false;
    return (b.action == A.Chase) ? chase(b, s, other) : (b.action == A.Evade) ? evade(b, s, other) : dance(b, s, other);
}

// Chasing the other: straight at it where it can, and else round the blocks, to a little short of it, as a charge
// stops; and near enough as it runs, it has caught it, and runs from it in turn. Of two that each give chase to the
// other, the one whose id comes first runs instead.
function chase(b: PetBehavior, s: PetSurroundings, other: PetSighting): boolean
{
    const now = s.now;
    const game = b.game!;
    const chasedBack = other.shown.action == A.Chase && other.shown.targetId == b.objectId;
    const caught = other.shown.action == A.Evade && other.shown.targetId == b.objectId && now >= game.noTagUntil
        && flatDistance(other.at, b.at) <= PET_TAG_DISTANCE;
    if (caught || (chasedBack && b.objectId < other.objectId))
    {
        switchGame(b, now, A.Evade);
        game.partnerChased = chasedBack;
        if (caught && Math.random() < TAG_WORDS_CHANCE)
            sayPlayfully(b, now, "tag");
        return evade(b, s, other);
    }
    const to = getApproachPoint(b, other.at, PET_CHARGE_STOP_DISTANCE);
    if (canWalkStraightTo(b, s, to))
    {
        const end = b.path[b.path.length - 1];
        if (end == undefined || b.stuck || b.speed != CHASE_SPEED || flatDistance(end, to) > CHASE_REAIM_DISTANCE)
            setPath(b, [to], CHASE_SPEED);
    }
    else if (b.path.length == 0 || b.stuck || now >= game.nextMoveAt)
    {
        game.nextMoveAt = now + CHASE_REPLAN_MS;
        const way = findWayTo(b, s, other.at);
        if (way != undefined)
            setPath(b, way, CHASE_SPEED);
    }
    return true;
}

// Running from the other as it gives chase: off somewhere away from it, and again whenever it comes near. Caught (the
// other, having chased it, now running from it), it stands a moment turned to it, and then gives chase in turn.
function evade(b: PetBehavior, s: PetSurroundings, other: PetSighting): boolean
{
    const now = s.now;
    const game = b.game!;
    const chases = other.shown.action == A.Chase && other.shown.targetId == b.objectId;
    const runs = other.shown.action == A.Evade && other.shown.targetId == b.objectId;
    if (game.caughtUntil == 0 && runs && game.partnerChased)
    {
        game.caughtUntil = now + randomBetween(TAG_PAUSE_MS);
        setPath(b, [], b.speed);
    }
    if (chases || runs)
        game.partnerChased = chases;
    if (game.caughtUntil > 0)
    {
        b.standFacing = getFacingToward(b.at, other.at) ?? b.standFacing;
        if (now < game.caughtUntil)
            return true;
        switchGame(b, now, A.Chase);
        game.noTagUntil = now + NO_TAG_BACK_MS;
        return chase(b, s, other);
    }
    if (b.path.length == 0 || b.stuck || (flatDistance(other.at, b.at) < EVADE_ALARM_DISTANCE && now >= game.nextMoveAt))
    {
        game.nextMoveAt = now + EVADE_REPLAN_MS;
        runFromInPlay(b, s, other.at);
    }
    return true;
}

// Off at a run from a pet that chases it in play: to one, at random, of the third of the places it can get to on its
// floor that lie farthest from the other, but where no wind lifts it.
function runFromInPlay(b: PetBehavior, s: PetSurroundings, from: Vec3): void
{
    const reach = findReach(b, s, EVADE_REACH);
    const places = (reach?.vertices ?? []).map(vertex => ({vertex, place: VoxelPathUtil.toWorld(vertex)}))
        .filter(({place}) => onSameFloor(place, b.at) && flatDistance(place, b.at) >= MIN_ROMP_RUN && isRoomy(s, place))
        .sort((a, c) => flatDistance(c.place, from) - flatDistance(a.place, from)).map(({vertex}) => vertex);
    const goal = pickOutOfWind(s, places.slice(0, Math.ceil(places.length / 3)),
        pool => pool[Math.floor(Math.random() * pool.length)]);
    if (reach != undefined && goal != undefined)
        walkAlong(b, s, reach, goal, EVADE_SPEED);
}

// Dancing with the other, turned to it, backing off from it where it is too near (as two that chat do): the one that
// began it comes up to a little way off the other, which waits for it; and once both are at it there, each has one
// move after another (see DANCE_MOVE_MS): the other spinning round where it stands and hopping there, turned to it, by
// turns; and the one that began it stepping round the other, which keeps its own place, every other move, and spinning
// or hopping between.
function dance(b: PetBehavior, s: PetSurroundings, other: PetSighting): boolean
{
    const now = s.now;
    const game = b.game!;
    if (flatDistance(other.at, b.at) > DANCE_SPACE + DANCE_SLACK)
    {
        game.spins = 0;
        if (game.began)
        {
            b.backingOff = false;
            approach(b, s, other.at, COME_SPEED, DANCE_SPACE);
        }
        else
            b.standFacing = getFacingToward(b.at, other.at) ?? b.standFacing;
        return true;
    }
    if (b.path.length == 0 || b.backingOff)
    {
        keepTalkSpace(b, s, other);
        if (b.backingOff)
            return true;
    }
    if (b.path.length > 0 && !b.stuck)
        return true;
    if (game.spins > 0)
    {
        if (b.standFacing == undefined || Math.abs(NpcFacingUtil.getTurn(b.facing, b.standFacing)) < SPIN_STEP_SLACK)
        {
            b.standFacing = (b.facing + 90) % 360;
            --game.spins;
        }
        return true;
    }
    b.standFacing = getFacingToward(b.at, other.at) ?? b.standFacing;
    if (!game.joined || now < game.nextMoveAt)
        return true;
    game.nextMoveAt = now + randomBetween(DANCE_MOVE_MS);
    const moves = (game.began && game.move != STEP_ROUND) ? [STEP_ROUND]
        : [SPIN, SWAY].filter(move => move != game.move);
    game.move = moves[Math.floor(Math.random() * moves.length)];
    if (Math.random() < DANCE_WORDS_CHANCE && now >= b.sayingUntil)
        sayPlayfully(b, now, "dance");
    if (game.move == STEP_ROUND)
        stepRound(b, s, other);
    else if (game.move == SPIN)
        game.spins = 4;
    return true;
}

// A few steps round the other, as far off it as it is: as far as it can walk straight from each step to the next.
function stepRound(b: PetBehavior, s: PetSurroundings, other: PetSighting): void
{
    const start = findStart(b, s);
    if (start == undefined)
        return;
    const radius = flatDistance(b.at, other.at);
    const angle = Math.atan2(b.at.z - other.at.z, b.at.x - other.at.x);
    const isOpen = ObjectObstacleUtil.getClearance(s.objectById);
    const way: Vec3[] = [];
    let from = b.at;
    for (let step = 1; step <= DANCE_STEPS; ++step)
    {
        const turned = angle + step * DANCE_STEP_DEGREES * Math.PI / 180;
        const to = {x: other.at.x + radius * Math.cos(turned), y: b.at.y, z: other.at.z + radius * Math.sin(turned)};
        if (!VoxelPathUtil.canWalkStraight(s.voxels, from, to, start.layer, isOpen, PET_WALKER))
            break;
        way.push(to);
        from = to;
    }
    if (way.length > 0)
        setPath(b, way, DANCE_SPEED);
}

// Says what it needs, now and then, for as long as it needs it: a wrench as its health fails, a battery once its own is
// empty; one after the other, if both. Never while its other words are still being read.
function sayNeeds(b: PetBehavior, now: number): void
{
    const dying = PetBehaviorUtil.isDying(b);
    const powerless = PetBehaviorUtil.isPowerless(b);
    const sayingNeeds = b.tone == PetSpeechToneEnumMap.Dying || b.tone == PetSpeechToneEnumMap.Powerless;
    if (!(dying || powerless) || now < b.nextNeedWordsAt || b.action == A.Sleep
        || (now < b.sayingUntil && !sayingNeeds && !powerless))
    {
        return;
    }
    const forBattery = powerless && (!dying || b.asksForBatteryNext);
    b.asksForBatteryNext = !forBattery;
    const line = forBattery ? PetLineMap.getPowerlessLine() : PetLineMap.getDyingLine();
    b.saying = line.text;
    b.addressee = "";
    b.tone = forBattery ? PetSpeechToneEnumMap.Powerless : PetSpeechToneEnumMap.Dying;
    b.sayingUntil = now + NEED_WORDS_MS;
    b.bubbleUntil = now + Math.max(BUBBLE_READS * NEED_WORDS_MS, PLAYER_MESSAGE_EXPIRATION_MS);
    b.nextNeedWordsAt = b.sayingUntil + randomBetween(NEED_WORDS_INTERVAL_MS);
}

// How shaken it is, and its face; and it hops all through a panic, a romp and a game, and for joy now and then.
function showFeelings(b: PetBehavior, now: number, attacked: boolean): void
{
    b.upset = getUpset(b, attacked);
    b.expression = getExpression(b, now);
    b.excited = b.action == A.Panic || b.action == A.Romp || isGame(b.action) || now < b.joyUntil;
}

// In a fright or a fight by what it is at, or what a talk keeps it from (see holdOff), or by being set on; else in
// tears, likewise; else just woken to talk, or none of these.
function getUpset(b: PetBehavior, attacked: boolean): PetUpset
{
    const U = PetUpsetEnumMap;
    const heldFrom = (b.action == A.Chat) ? b.heldFrom : undefined;
    if (b.action == A.Panic || b.action == A.Flee || heldFrom == A.Panic || heldFrom == A.Flee)
        return U.Fright;
    if (b.action == A.Attack || heldFrom == A.Attack || attacked)
        return U.Fight;
    if (b.action == A.Cry || heldFrom == A.Cry)
        return U.Grief;
    return (heldFrom == A.Sleep) ? U.Woken : U.None;
}

// The face it shows: a start first; then its panic, its sleep (its eyes shut, whatever else it feels), an attack or a go
// at a thing, a cry, shying away from a fright and pressing up to a thing; then the face its last line was said with,
// or what it does about a thing shows, while that lasts; then, turned to someone amid a fright, a fight or tears, that;
// then its fear, anger or sadness, whichever it feels (see PetEmotionUtil.getEmotion), and the mood of what it says or
// does; and with nothing of the kind, sadness in spells once its health is poor.
function getExpression(b: PetBehavior, now: number): number
{
    const E = FaceExpressionEnumMap;
    if (now < b.startledUntil)
        return E.Surprised;
    if (b.action == A.Panic)
        return E.Panicked;
    if (b.action == A.Sleep)
        return E.Asleep;
    if (b.action == A.Attack || b.action == A.Strike)
        return E.Angry;
    if (b.action == A.Cry)
        return E.Crying;
    if (b.action == A.Shy)
        return E.Scared;
    if (b.action == A.Cuddle)
        return E.Loving;
    const feeling = b.feeling;
    if (feeling != undefined && (now < feeling.until || (feeling.task != undefined && feeling.task === b.task)))
        return feeling.expression;
    const upset = (b.action == A.Chat) ? b.upset : PetUpsetEnumMap.None;
    const emotion = PetEmotionUtil.getEmotion(b.needs);
    if (upset == PetUpsetEnumMap.Fright)
        return E.Scared;
    if (upset == PetUpsetEnumMap.Fight)
        return E.Angry;
    if (upset == PetUpsetEnumMap.Grief)
        return E.Crying;
    if (emotion == PetEmotionEnumMap.Scared)
        return E.Scared;
    if (emotion == PetEmotionEnumMap.Angry)
        return E.Angry;
    if (emotion == PetEmotionEnumMap.Sad)
        return E.Sad;
    if (now < b.moodUntil)
        return (b.mood > 0) ? E.Happy : (b.mood < 0) ? E.Sad : E.Neutral;
    if (b.needs.health <= SAD_HEALTH)
    {
        const share = SAD_SHARE[0] + (SAD_SHARE[1] - SAD_SHARE[0]) * (1 - b.needs.health / SAD_HEALTH);
        const spell = Math.floor(now / SAD_SPELL_MS);
        const draw = (((StringUtil.getHashCode(`${b.objectId}/${spell}`) % 1000) + 1000) % 1000) / 1000;
        if (draw < share)
            return E.Sad;
    }
    return E.Neutral;
}

// Whether it has nothing on that a new thing to do would cut short: standing idle, or on a stroll, but not on its way
// after whoever it keeps to.
function isFree(b: PetBehavior): boolean
{
    return b.action == A.Idle || (b.action == A.Wander && !b.pursuing);
}

// Whether it is with someone: in a hug, following them, or on its way after whoever it keeps to.
function isWithSomeone(b: PetBehavior): boolean
{
    return b.action == A.Hug || b.action == A.Follow || (b.action == A.Wander && b.pursuing);
}

// Whether it is with someone or watching someone build, which only a fright, being set on and what someone asks of it
// take it from.
function isEngaged(b: PetBehavior): boolean
{
    return isWithSomeone(b) || b.action == A.Watch;
}

// Whether it is at a doing of its own that gives way at once to someone building by it: a chat or a game with another
// pet, a word on a thing or to someone with what it does about the thing, short of setting on it, and a romp.
function isOwnDoing(action: PetAction): boolean
{
    return action == A.SmallTalk || action == A.ObjectRemark || action == A.PersonRemark || action == A.Cuddle
        || action == A.Romp || isGame(action);
}

// Leaves a doing of its own at once, as that would have ended, but with no joy over it to romp for.
function breakOff(b: PetBehavior, now: number): void
{
    if (b.action == A.SmallTalk)
        endTalk(b, now);
    else if (isGame(b.action))
        endGame(b, now);
    else
        endIdleDoing(b, now);
    b.gleeUntil = 0;
}

// Whether it is in a hurry at what it does: in a fight, at a thing, in a fright, a romp or a game, or keeping away from
// someone.
function isHurried(action: PetAction): boolean
{
    return action == A.Attack || action == A.Strike || action == A.Panic || action == A.Flee || action == A.Shy
        || action == A.Romp || isGame(action) || action == A.Avoid;
}

function setAction(b: PetBehavior, now: number, action: number, targetId: string = ""): void
{
    if (action != A.Chat)
    {
        b.talkHeldUntil = 0;
        if (b.action == A.Chat)
            b.heldFrom = undefined;
    }
    b.action = action;
    b.actionSince = now;
    b.actionUntil = Infinity;
    b.targetId = targetId;
    b.excited = false;
    b.joyUntil = 0;
    b.backingOff = false;
    b.pursuing = false;
    b.cameUp = false;
    b.standFacing = undefined;
    b.reaction = undefined;
    b.lookBackAt = undefined;
    if (action != A.Watch)
        b.watch = undefined;
    if (action != A.Cry)
        b.cry = undefined;
    if (action != A.Romp)
        b.rompFrom = undefined;
    if (!isGame(action))
        b.game = undefined;
    if (b.path.length > 0)
        setPath(b, [], b.speed);
    else
        b.pathEnd = undefined;
}

// Back to standing idle, a while before it wanders again.
function endAction(b: PetBehavior, now: number): void
{
    setAction(b, now, A.Idle);
    b.speed = WALK_SPEED;
    b.nextWanderAt = Math.max(b.nextWanderAt, now + randomBetween(IDLE_MS));
}

// Likewise after one of its idle doings, none of which it then begins of its own accord for a while, and its next word
// on a thing by it no later than a lull after (see LULL_MS). Its face keeps the mood that went with it a while longer.
function endIdleDoing(b: PetBehavior, now: number): void
{
    endAction(b, now);
    b.quietUntil = now + randomBetween(QUIET_MS);
    b.nextRemarkAt = Math.min(b.nextRemarkAt, now + randomBetween(LULL_MS));
    if (now < b.moodUntil)
        b.moodUntil = Math.max(b.moodUntil, now + randomBetween(PET_MOOD_LINGER_MS));
}

function die(b: PetBehavior, now: number): void
{
    setAction(b, now, A.Dead);
    b.dead = true;
    b.needs.health = 0;
    b.expression = FaceExpressionEnumMap.Off;
    hush(b);
}

// A face of surprise for a moment; asleep, it wakes.
function startle(b: PetBehavior, now: number): void
{
    b.startledUntil = now + STARTLED_MS;
    wake(b, now);
}

function wake(b: PetBehavior, now: number): void
{
    if (b.action != A.Sleep)
        return;
    endAction(b, now);
    speak(b, now, PetLineMap.pickCueLine("woken"));
}

// Says a line, to someone (their player's object) or to nobody in particular: taking as long as it does to read, and
// leaving it up a good while after (see BUBBLE_READS), its face in the line's mood (or the face it is said with, or
// that of the emotion it is of) meanwhile, and a while after it has been read; at a glad one, now and then hopping for
// joy (see PET_JOY_HOP_CHANCE_BY_SOCIABILITY). A sad word lets a little of its sadness out.
function speak(b: PetBehavior, now: number, line: PetLine, addressee: string = ""): void
{
    const readTime = PetBehaviorUtil.getReadTime(line.text);
    const face = line.face ?? ((line.emotion == undefined) ? undefined : FACE_BY_EMOTION[line.emotion]);
    b.saying = line.text;
    b.addressee = addressee;
    b.tone = PetSpeechToneEnumMap.Normal;
    b.sayingUntil = now + readTime;
    b.bubbleUntil = now + Math.max(BUBBLE_READS * readTime, PLAYER_MESSAGE_EXPIRATION_MS);
    b.mood = line.mood;
    b.moodUntil = b.sayingUntil + randomBetween(PET_MOOD_LINGER_MS);
    // What it says about what an answer set it about keeps the face that answer was said with.
    if (face != undefined)
        b.feeling = {expression: face, until: b.moodUntil, task: undefined};
    else if (b.feeling?.task == undefined || b.feeling.task !== b.task)
        b.feeling = undefined;
    if (line.emotion == PetEmotionEnumMap.Sad)
        b.needs.sadness = Math.max(0, b.needs.sadness - MOAN_RELIEF);
    const joyful = line.mood > 0 && Math.random() < PET_JOY_HOP_CHANCE_BY_SOCIABILITY[b.identity.traits.sociability];
    b.joyUntil = joyful ? b.sayingUntil : 0;
}

function hush(b: PetBehavior): void
{
    b.saying = "";
    b.addressee = "";
    b.tone = PetSpeechToneEnumMap.Normal;
}

// Where it can get to from where it stands, out to a walk of about so far, round what is as solid as a block (see
// ObjectObstacleUtil). None where it stands on nothing a body could.
function findReach(b: PetBehavior, s: PetSurroundings, maxDistance: number,
    start: VoxelVertex | undefined = findStart(b, s)): VoxelReach | undefined
{
    const isOpen = ObjectObstacleUtil.getClearance(s.objectById);
    return (start == undefined) ? undefined
        : VoxelPathUtil.findReach(s.voxels, start, maxDistance, undefined, isOpen, PET_WALKER);
}

// Where its ways start: the point of a floor it stands on, or, held up off its feet (by a fan's wind), the one it would
// come down on.
function findStart(b: PetBehavior, s: PetSurroundings): VoxelVertex | undefined
{
    for (let y = b.at.y; y > -COLLISION_LAYER_HEIGHT; y -= COLLISION_LAYER_HEIGHT)
    {
        const start = VoxelPathUtil.findStandingVertexNear(s.voxels, {x: b.at.x, y, z: b.at.z}, 1, undefined, PET_WALKER);
        if (start != undefined)
            return start;
    }
    return undefined;
}

// Sets off along the way a reach found to one of its places.
function walkAlong(b: PetBehavior, s: PetSurroundings, reach: VoxelReach, goal: VoxelVertex, speed: number): void
{
    const way = VoxelPathUtil.getPathWithin(reach, goal);
    if (way != undefined)
        setPath(b, startFromHere(b, s, straighten(way).map(VoxelPathUtil.toWorld), reach.start.layer), speed);
}

// The ends of each straight run of a way on one layer, which is all it needs to steer between.
function straighten(way: VoxelVertex[]): VoxelVertex[]
{
    return way.filter((here, i) => {
        const prev = way[i - 1], next = way[i + 1];
        return prev == undefined || next == undefined || prev.layer != here.layer || next.layer != here.layer
            || here.row - prev.row != next.row - here.row || here.col - prev.col != next.col - here.col;
    });
}

// Its way from here on. Counted as another way only if it is: a straight one set again and again after something that
// moves (a victim, someone to hug) is the same way until its end has moved some way from where it was counted.
function setPath(b: PetBehavior, path: Vec3[], speed: number): void
{
    const end = path[path.length - 1];
    const counted = b.pathEnd;
    const sameEnd = (end == undefined) ? counted == undefined
        : counted != undefined && Math.hypot(end.x - counted.x, end.y - counted.y, end.z - counted.z) < SAME_WAY_DISTANCE;
    b.path = path;
    b.dropping = false;
    aim(b);
    if (speed == b.speed && path.length <= 1 && sameEnd)
        return;
    b.speed = speed;
    b.pathEnd = (end == undefined) ? undefined : {...end};
    ++b.pathRevision;
}

// Where the next point of its way lies, and whether it faces too far off that to go on (see PetBehavior.turning). Backing
// off, it turns to nothing.
function aim(b: PetBehavior): void
{
    const to = b.path[0];
    if (b.dead || to == undefined || b.backingOff || flatDistance(b.at, to) < 1e-6)
    {
        b.turning = false;
        b.wayFacing = undefined;
        return;
    }
    b.wayFacing = NpcFacingUtil.getDegrees({x: to.x - b.at.x, y: 0, z: to.z - b.at.z});
    b.turning = Math.abs(NpcFacingUtil.getTurn(b.facing, b.wayFacing)) > PET_MAX_DEGREES_OFF_WAY;
}

// A way it has got nowhere along for a while is given up, and whatever it was on told so (see PetBehavior.stuck).
function trackProgress(b: PetBehavior, now: number): void
{
    if (b.path.length == 0 || flatDistance(b.at, b.progressFrom) >= PROGRESS_DISTANCE
        || Math.abs(b.at.y - b.progressFrom.y) >= PROGRESS_DISTANCE)
    {
        b.progressFrom = {...b.at};
        b.progressAt = now;
        return;
    }
    if (now - b.progressAt < STUCK_MS / (PetBehaviorUtil.isPowerless(b) ? PET_POWERLESS_PACE : 1))
        return;
    setPath(b, [], b.speed);
    b.stuck = true;
    b.progressAt = now;
}

// Turns as far toward a facing as a step allows, at the rate of what it is doing.
function turnToward(b: PetBehavior, facing: number, seconds: number): void
{
    const most = PetBehaviorUtil.getTurnRate(b.action, PetBehaviorUtil.isPowerless(b)) * seconds;
    const turn = Math.max(-most, Math.min(most, NpcFacingUtil.getTurn(b.facing, facing)));
    b.facing = (((b.facing + turn) % 360) + 360) % 360;
}

// The way across the floor from one point to another, or none for a point right over or under the other.
function getFacingToward(from: Vec3, to: Vec3): number | undefined
{
    return (flatDistance(from, to) < 1e-6) ? undefined
        : NpcFacingUtil.getDegrees({x: to.x - from.x, y: 0, z: to.z - from.z});
}

function hates(b: PetBehavior, pet: PetSighting): boolean
{
    return PetAffinityUtil.hates(b.objectId, b.identity.traits, pet.objectId, pet.identity.traits);
}

// A pet the room keeps has no owner, nor any fixed words that presume one (see PetLine).
function hasOwner(b: PetBehavior): boolean
{
    return b.ownerUserID.length > 0;
}

function isOwner(b: PetBehavior, userID: string): boolean
{
    return hasOwner(b) && userID == b.ownerUserID;
}

function onSameFloor(a: Vec3, b: Vec3): boolean
{
    return Math.abs(a.y - b.y) <= SAME_FLOOR_HEIGHT;
}

function flatDistance(a: Vec3, b: Vec3): number
{
    return Math.hypot(a.x - b.x, a.z - b.z);
}

// How far apart two points are for a walker: across the floor, and up or down.
function getSpan(a: Vec3, b: Vec3): number
{
    return flatDistance(a, b) + Math.abs(a.y - b.y);
}

function randomBetween([min, max]: number[]): number
{
    return min + Math.random() * (max - min);
}

export default PetBehaviorUtil;
