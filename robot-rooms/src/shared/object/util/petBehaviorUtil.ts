import Vec3 from "../../math/types/vec3";
import Voxel from "../../voxel/types/voxel";
import { PET_BODY_HEIGHT,
    PET_BODY_WIDTH } from "../../graphics/mesh/composition/types/compositionConstants/petCompositionConstants";
import PhysicsManager from "../../physics/physicsManager";
import { PrecipitationTypeEnumMap } from "../../room/types/precipitationType";
import RoomWeatherUtil from "../../room/util/roomWeatherUtil";
import { COLLISION_LAYER_HEIGHT, HOUR_IN_MS, MAX_ROOM_X, MAX_ROOM_Z, PLAYER_MESSAGE_EXPIRATION_MS,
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
import { ChatTellWay } from "../types/chatTellWay";
import { PetAction, PetActionEnumMap } from "../types/petAction";
import PetBehavior from "../types/petBehavior";
import PetCompanion from "../types/petCompanion";
import { PetCue } from "../types/petCue";
import { PetEditKind } from "../types/petEditKind";
import PetEditSite from "../types/petEditSite";
import { FaceExpressionEnumMap } from "../types/faceExpression";
import { PetFrightCause, PetFrightCauseEnumMap } from "../types/petFrightCause";
import { ObjectMetadataKeyEnumMap } from "../types/objectMetadataKey";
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
import PetTraits from "../types/petTraits";
import { PetUpset, PetUpsetEnumMap } from "../types/petUpset";
import { PATH_SPEED_STEP } from "../types/setObjectPathSignal";
import ChatTellUtil from "./chatTellUtil";
import MessageLinkUtil from "./messageLinkUtil";
import NpcFacingUtil from "./npcFacingUtil";
import ObjectObstacleUtil from "./objectObstacleUtil";
import PetAffinityUtil from "./petAffinityUtil";
import PetBodyUtil, { PET_WALKER } from "./petBodyUtil";
import PetIdentityUtil, { PET_TRAIT_LEVELS } from "./petIdentityUtil";
import PetNeedsUtil from "./petNeedsUtil";
import PetShownStateUtil from "./petShownStateUtil";
import StringUtil from "../../math/util/stringUtil";

// How a pet behaves, wherever it is played: by its owner's browser (see PetDriverUtil), or by the server, for a pet
// the room keeps or an agent's (see PetPlayUtil). Whoever plays it moves its body by physics along the way it sets
// (see steer), gives it a beat a few times a second (see update), tells it what happens to it (a blast, a push, a
// fright, something built near it, a line someone said, someone typing it a line or speaking to it and what it answers,
// what was put into it), and shows the room what it then shows of itself (see getShownState).
//
// It does one thing at a time, and a thing that matters more takes over from one that matters less: panic first, then
// an attack, a flight (or shying away from a lesser fright), hearing out a helper or another pet come up to it with a
// word (see answerVisitor), going to whoever said its name in a line another answers,
// a talk with someone who spoke to it (by its name too, which it answers where it stands) or is typing it a line,
// getting out of a fan's wind that holds it up (staying with whoever called it gives way to that too), what its own
// answer to someone set it about for a while (see PetTask), sleep, a word on what someone built, a romp or a game it is
// at, watching someone build, getting out from under rain or snow it dislikes, and only then its idle doings (a chat
// with another pet, a hug, a word to someone near, a word on something placed near it, a romp in the rain or snow it
// likes or a word on it, a game with another pet, a romp, a wander), each a good while after the last. It
// keeps to people (see findCompanion): near one as they play, its owner above anyone else, and where one builds while
// they do. Out of battery it does none of these but wander, and that slowly (see PET_POWERLESS_PACE). Put down behind a
// door, it walks out of it before anything else (see enter). Whatever happens to
// it, it reacts to only after a moment (see PET_REACTION_MS), though what a thing does to it, it does at once. Its
// health and its battery run down as it is played, unless its health is kept where it is (see PetIdentity), and its
// anger, horror and fatigue come and go with what happens to it and what it is like (see PetTraits).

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
// How long it stays awake before it is worn out, and how long it sleeps that off, in seconds; the fatigue from which
// its eyes droop, and from which it lies down once it has nothing else on.
const AWAKE_SECONDS = 20 * 60;
const SLEEP_SECONDS = 90;
const SLEEPY_AT = 0.7;
export const SLEEP_AT = 0.92;
// Anger and horror die down by this share a second: anger faster the less aggressive it is, and faster still over
// something pleasant; horror faster while it panics.
const ANGER_DECAY = 0.08;
const ANGER_DECAY_BY_AGGRESSIVENESS = [1.4, 1, 0.6];
const PLEASANT_CALM = 3;
const HORROR_DECAY = 0.06;
const PANIC_CALM = 4;
// What rouses it, by how aggressive it is (anger) and how brave (horror).
const ANGER_GAIN_BY_AGGRESSIVENESS = [0.6, 1, 1.5];
const HORROR_GAIN_BY_BRAVERY = [2.25, 1.5, 0.75];
// Anger a second while it is attacked, and while a pet it hates is this near; and how much farther from one it would
// rather stop, given the choice (see isNearHated).
const ATTACKED_ANGER_RATE = 0.15;
const HATED_ANGER_RATE = 0.03;
const HATED_DISTANCE = 3;
const HATED_MARGIN = 0.5;
// It panics from this much horror up, and calms down only once it is well below that; from this much it runs from
// what frightened it for a moment, and from less only shies away from it (see shyAway).
export const PET_PANIC_START = 0.75;
export const PET_PANIC_STOP = 0.25;
export const FLEE_HORROR = 0.4;
// It scowls from this much anger, and sets on a pet it hates from this much.
export const ANGRY_AT = 0.5;
export const ATTACK_ANGER = 0.7;
// A fright (see expose): how far it carries to a pet, by how brave the pet is, losing little of its force at first and
// the most toward its end; and what an attack beginning, a cannon ball bursting and a body thrown by a fan's wind each
// rouse at its middle, in anger and in horror, with the share of that distance it reaches, and what it is remembered as.
export const PET_FRIGHT_RADIUS_BY_BRAVERY = [13, 10, 7];
export const PET_ATTACK_FRIGHT = {anger: 0.3, horror: 0.5, reach: 1, cause: PetFrightCauseEnumMap.Fight};
export const PET_BLAST_FRIGHT = {anger: 0.1, horror: 0.7, reach: 1, cause: PetFrightCauseEnumMap.Burst};
export const PET_GUST_FRIGHT = {anger: 0.05, horror: 0.35, reach: 1, cause: PetFrightCauseEnumMap.Gust};
// A cannon ball bouncing frightens less than one bursting: by these shares of that one's force and reach.
export const PET_BOUNCE_FRIGHT_SHARE = {force: 0.6, reach: 0.75};
export const PET_BOUNCE_FRIGHT = {anger: PET_BOUNCE_FRIGHT_SHARE.force * PET_BLAST_FRIGHT.anger,
    horror: PET_BOUNCE_FRIGHT_SHARE.force * PET_BLAST_FRIGHT.horror,
    reach: PET_BOUNCE_FRIGHT_SHARE.reach * PET_BLAST_FRIGHT.reach, cause: PetFrightCauseEnumMap.Bounce};

// What it notices, it reacts to only after a moment, in milliseconds: something built, its name, someone speaking to
// it, what was put into it, another pet asking it to chat, its owner gone off; and what startles it (a blast, a push,
// a fright, being set on) sooner.
export const PET_REACTION_MS = [600, 1500];
export const PET_START_MS = [300, 700];

// How fast it goes, in world units a second: at a stroll, out of the door it comes into a room by, to see what someone
// has just built, after whoever it keeps to, running across the room to watch someone build, to whoever said its name,
// in a fright, at what it attacks and back from it, to someone it hugs and keeping by them, and out of a fan's wind.
const WALK_SPEED = 0.8;
const ENTERING_SPEED = 1.6;
const EDIT_VISIT_SPEED = 2;
const FOLLOW_SPEED = 2.4;
const WATCH_RUN_SPEED = 3.4;
const COME_SPEED = 2.8;
const PANIC_SPEED = 4.5;
const FLEE_SPEED = 4;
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
const WANDER_REACH = 12;
const MIN_WANDER_DISTANCE = 1.5;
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
const PERSON_SPACE = 1.2;
const PET_SPACE = 1.4;
const COMPANY_CHANCE_BY_SOCIABILITY = [0.1, 0.35, 0.65];
const COMPANY_DISTANCE = 2.5;
// Going up to someone (to hug them, or at their call), it stops this far from them, middle to middle, give or take this:
// even at its nearest, far enough that their first-person view, looking level, shows the upper half of its screen over
// the chat bar along the bottom of a desktop window.
export const PET_APPROACH_DISTANCE = 2.2;
export const PET_APPROACH_SLACK = 0.2;
// Two points are on one floor if no further apart in height.
const SAME_FLOOR_HEIGHT = 1;

// After any of its idle doings (a chat, a word, a hug, a talk with someone), it begins no other of its own accord
// for this long.
const QUIET_MS = [12_000, 25_000];
// A chat: how near and how often it begins one, by how sociable it is; how near the other may be, middle to middle,
// before it backs off from it, and how far it then backs, which leaves about a body's width between their faces; how
// long a line stays up to be read; and how long it waits on the other's answer past that.
const TALK_DISTANCE = 3.2;
export const TALK_BREAK_DISTANCE = 5;
export const PET_TALK_MIN_SPACE = 1.4;
export const PET_TALK_SPACE = 1.7;
const TALK_INTERVAL_MS_BY_SOCIABILITY = [[240_000, 480_000], [100_000, 200_000], [50_000, 100_000]];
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
// A word on something near it: how near, and how often, the less sociable the oftener.
const REMARK_DISTANCE = 5;
const REMARK_INTERVAL_MS_BY_SOCIABILITY = [[70_000, 140_000], [120_000, 240_000], [180_000, 360_000]];
const REMARK_RETRY_MS = 15_000;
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
// A word on what someone it doesn't keep to has built (whom it keeps to, it watches build instead): how near it notices,
// how likely by how it depends on people, how long it keeps the thought, and how long it leaves between two. It says it,
// and watches whoever it keeps to build, from out of their way: from a place this far from it across the floor plan (or
// as far again, where that is crowded), the nearer the better to beside it as whoever built it watches it, a little
// beyond, this far off and at this angle from the way to where they watch it from, on its own side of that unless the
// other is better by this much; with no more than this between their heights; and it gives up getting there to say a
// word after this long.
const EDIT_NOTICE_DISTANCE = 8;
const EDIT_REMARK_CHANCE_BY_DEPENDENCE = [0.1, 0.25, 0.45];
const EDIT_THOUGHT_MS = 3000;
const EDIT_REMARK_INTERVAL_MS = 30_000;
export const PET_EDIT_VIEW_DISTANCE = [PET_EDIT_KEEP_OFF, 5.5];
const EDIT_VIEW_IDEAL_DISTANCE = 4;
const EDIT_VIEW_DEGREES = 120;
const EDIT_VIEW_OTHER_SIDE_COST = 2;
const EDIT_VIEW_HEIGHT = 3;
const EDIT_VISIT_MS = 8000;
// So many pets at most react to what anyone builds at once, watching them at it or off to say a word on it.
export const PET_MAX_EDIT_REACTORS = 3;
// How many times one pet reacts to what the same person builds (a word, a hop, a start, a romp or a sad look) before it
// leaves them to it, counted anew once they have built nothing for longer than this.
export const PET_EDIT_REACTION_LIMIT = 5;
export const PET_EDIT_REACTION_RESET_MS = 60_000;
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
const WATCH_SHARES = {word: 0.35, hop: 0.09, start: 0.1, romp: 0.03};
const WATCH_HOP_MS = [1200, 2200];
const WATCH_ROMP_MS = [2000, 3500];
const WATCH_ROMP_REACH = 2;
// A hug, which only the most dependent gives unasked: how often, how long it keeps by them once there, how far it looks
// for someone to hug, and how far they may get before it gives up.
export const PET_HUG_INTERVAL_MS = [90_000, 200_000];
const PRESS_MS = [4000, 7000];
const HUG_SIGHT = 10;
export const HUG_BREAK_DISTANCE = 12;
// An attack: how near a pet it hates must be, how long it lasts, how near a charge strikes, how far and how long it
// backs off between two, how far its victim may get before it gives up, what it takes off its anger, and how long
// before another. Struck from this near, a pet is being attacked. Set on after this long in peace, it starts. It
// fights back this often, by how aggressive it is, and else runs.
export const ATTACK_SIGHT = 5;
const ATTACK_MS = [6000, 14_000];
// Bodies only push one another softly, so a charge stops short of the other (run on, it would pass through its victim):
// a hand's width short of two bodies face to face, which keeps two a little askew from overlapping at their corners. It
// strikes from past where two bodies come to rest.
export const PET_CHARGE_STOP_DISTANCE = PET_BODY_WIDTH + 0.2;
export const HIT_DISTANCE = 1.2;
export const BACK_OFF_DISTANCE = 1.4;
const BACK_OFF_MS = 700;
const ATTACK_BREAK_DISTANCE = 9;
const ATTACK_RELIEF = 0.5;
const ATTACK_COOLDOWN_MS = 20_000;
export const PET_ATTACK_REACH = 3;
const PEACE_MS = 20_000;
const COUNTER_CHANCE_BY_AGGRESSIVENESS = [0.15, 0.5, 0.9];
// A flight: for how long, and how far it looks for somewhere to run to; first straight away, so far and turned so far
// either way from right away from what frightened it (see runFrom). Running about, it first tries this many places at
// random it can run straight to (see findStraightRun).
const FLEE_MS = [3000, 5000];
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
// The rain or snow of a room (see RoomWeather), which a pet likes or doesn't (see getWeatherLiking): how far along its
// floor it notices where that comes down, how soon it looks again having found none, and how long it leaves between
// two moments over it, each a romp in it as often as it likes it, and else a word on it. Under it against its liking,
// it looks this often whether to get out, which it does as often as it dislikes it: as far as this, to a place clear
// of it by this much all round, at this pace, or as often again in a fright; and with nowhere to go, it looks again
// only this long after. One that likes it strolls only where it comes down this share of as often as it likes it; one
// that doesn't strolls only where it doesn't as often as it dislikes it.
const WEATHER_SIGHT = 6;
const WEATHER_RETRY_MS = 4000;
const WEATHER_MOMENT_MS = [60_000, 150_000];
const SHELTER_LOOK_MS = 3000;
const SHELTER_REACH = 8;
const SHELTER_MARGIN = 1;
const SHELTER_SPEED = 2.2;
const SHELTER_RETRY_MS = 20_000;
const WEATHER_STROLL_SHARE = 0.5;
// A place and what lies SHELTER_MARGIN from it each way, by how far along x and z.
const SHELTER_SIDES = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
// Its name said: how long it still heeds that while something more pressing keeps it, how long it stays with whoever
// said it, and how long it keeps trying to get there.
const CALL_HEED_MS = 4000;
const COME_STAY_MS = [3000, 5000];
const COME_TIMEOUT_MS = 20_000;
// A word to someone near who is doing nothing in particular: how near, how often by how it depends on people, and how
// many times as likely to its owner as to any one other person near it too.
const PERSON_REMARK_DISTANCE = 6;
const PERSON_REMARK_INTERVAL_MS_BY_DEPENDENCE = [[240_000, 480_000], [120_000, 240_000], [60_000, 120_000]];
const PERSON_REMARK_RETRY_MS = 10_000;
const OWNER_TALK_WEIGHT = 4;
// Someone speaking to it (see attend): how long it waits turned to them for its answer, how far they may go meanwhile, and
// for as long as that is up (anywhere, for one who spoke to it by its name from farther off still), and how long after it
// has answered one it turns to another who speaks to it, or types it a line, at the soonest.
export const PET_ANSWER_WAIT_MS = 12_000;
const CHAT_BREAK_DISTANCE = 10;
export const PET_NEXT_SPEAKER_MS = 3000;
// Someone typing it a line (see waitFor): how long it stands turned to them at each telling of that, which comes
// oftener than this while they go on.
export const PET_TYPING_WAIT_MS = 3000;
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
    [ChatTaskKindEnumMap.Tell]: 60_000,
    // (To get to the pet it is to attack: the attack itself lasts as any other.)
    [ChatTaskKindEnumMap.Attack]: 40_000,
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
// Sent to tell someone it can't tell the whereabouts of (see ChatTellUtil): how often it goes looking for them, rather
// than say so, by its curiosity; for how long at most; how far off each place it looks from next is, by its way there;
// and how long it looks about at each.
export const PET_SEARCH_CHANCE_BY_CURIOSITY = [0, 0.5, 1];
export const PET_SEARCH_MS = 20_000;
const SEARCH_REACH = 8;
const SEARCH_LOOK_MS = 800;
// A helper or another pet come up to it with a word (see answerVisitor): how long past when it may say its word back
// it still does, kept from it till then.
const VISIT_ANSWER_MS = 4000;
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

export const PET_HEALTH_SECONDS = PET_HEALTH_HOURS * HOUR_IN_MS / 1000;
const ENERGY_SECONDS = PET_ENERGY_HOURS * HOUR_IN_MS / 1000;
export const HEAD_HEIGHT = 0.8 * PET_BODY_HEIGHT;
// A point in a block is seen if this little of the way to it is hidden.
const SEEN_SHORT_OF = 0.3;
const TOP_LEVEL = PET_TRAIT_LEVELS - 1;
const ZERO: Vec3 = {x: 0, y: 0, z: 0};

const A = PetActionEnumMap;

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
            path: [], speed: WALK_SPEED, pathRevision: 0, facedPace: 1, pathEnd: undefined, backingOff: false,
            standFacing: undefined, turning: false, wayFacing: undefined, dropping: false,
            progressFrom: {...at}, progressAt: now, stuck: false,
            saying: "", tone: PetSpeechToneEnumMap.Normal, sayingUntil: 0, bubbleUntil: 0, addressee: "",
            expression: FaceExpressionEnumMap.Neutral, mood: 0, moodUntil: 0, feeling: undefined, startledUntil: 0,
            excited: false, joyUntil: 0,
            hits: 0,
            nextWanderAt: now + randomBetween(FIRST_IDLE_MS), nextFollowAt: now,
            nextTalkAt: now + 0.5 * randomBetween(TALK_INTERVAL_MS_BY_SOCIABILITY[sociability]),
            nextRemarkAt: now + 0.5 * randomBetween(REMARK_INTERVAL_MS_BY_SOCIABILITY[sociability]),
            nextEditRemarkAt: now, nextHugAt: now + randomBetween(PET_HUG_INTERVAL_MS),
            nextAttackAt: now,
            nextPersonRemarkAt: now + 0.3 * randomBetween(PERSON_REMARK_INTERVAL_MS_BY_DEPENDENCE[dependence]),
            nextNeedWordsAt: now + randomBetween([1000, 4000]),
            nextRompAt: now + randomBetween(PET_ROMP_INTERVAL_MS_BY_SOCIABILITY[sociability]),
            nextPlayAt: now + 0.5 * randomBetween(PET_PLAY_INTERVAL_MS_BY_SOCIABILITY[sociability]),
            nextWeatherAt: now + Math.random() * WEATHER_RETRY_MS, nextShelterAt: now + Math.random() * SHELTER_LOOK_MS,
            quietUntil: 0, enteringUntil: 0, notices: [],
            topic: 0, turn: 0, talkStarter: false, talkNextAt: Infinity, talkDeadline: Infinity,
            talkedWith: "", talkedWithUntil: 0, invitation: undefined, charging: false, backOffUntil: 0, pressUntil: 0,
            lastAttackedAt: -Infinity, seenAttacking: {}, setOn: undefined, frightAt: undefined,
            frightCause: PetFrightCauseEnumMap.None, windSpell: undefined, companion: undefined, strayed: false,
            editSites: {}, watch: undefined, gleeUntil: 0, rompFrom: undefined, rompInWeather: false, game: undefined,
            playInvitation: undefined, playedWith: "", playedWithUntil: 0, visited: [{...at}], pendingEdit: undefined,
            editVisit: undefined, calledBy: undefined, stayUntil: 0,
            heard: [], reply: undefined, answeredAt: -Infinity, typist: undefined, talkHeldUntil: 0, heldFrom: undefined,
            upset: PetUpsetEnumMap.None, task: undefined, visit: undefined, chatReach: CHAT_BREAK_DISTANCE,
            asksForBatteryNext: true,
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
    // Just back from the scrap it was (see PetScrapUtil), it thanks its owner before anything else, turned to them if it
    // sees them, and hops for joy until that has been read.
    giveThanks: (b: PetBehavior, s: PetSurroundings): void =>
    {
        const owner = s.people.find(person => isOwner(b, person.userID));
        setAction(b, s.now, A.Revived, owner?.objectId);
        if (owner != undefined)
            b.standFacing = getFacingToward(b.at, owner.at);
        speak(b, s.now, PetLineMap.pickCueLine("revived"), owner?.objectId);
        b.actionUntil = b.sayingUntil;
        b.joyUntil = b.sayingUntil;
        gladden(b, b.sayingUntil);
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
        trackProgress(b, s);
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
    // How a pet of such a nature takes rain or snow, by how curious and how brave it is: from -1, for one as little of
    // both as a pet can be, which keeps out of it, to 1, for one as much of both, which loves it, and evenly between.
    getWeatherLiking: (traits: PetTraits): number =>
    {
        return (traits.curiosity + traits.bravery) / TOP_LEVEL - 1;
    },
    // How fast it goes along its way now, in world units a second: slowed (see getPace), at a speed a way can be told
    // exactly (see SetObjectPathSignal), which a share of its pace seldom is.
    getSpeed: (b: PetBehavior): number =>
    {
        const pace = getPace(b);
        if (pace == 1 || b.enteringUntil > 0)
            return b.speed;
        return Math.max(1, Math.round(pace * b.speed / PATH_SPEED_STEP)) * PATH_SPEED_STEP;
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
            frightCause: (!b.dead && b.upset == PetUpsetEnumMap.Fright) ? b.frightCause : PetFrightCauseEnumMap.None,
            task: (b.task != undefined && isStillAt(b.task)) ? b.task.kind : 0,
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
    // Something someone has just built or changed, where, anywhere in the room: it takes in that they are building there
    // (see PetBehavior.editSites), which may draw it to watch them at it (see findCompanion), and which it keeps out of
    // the way of (see isOutOfTheWay), strolling off a moment later from where it idles if that is right by it. Near
    // enough, with nothing else on, it may mean to say a word on it once it has taken it in, the likelier the more it
    // depends on people; but not on what whoever it keeps to builds, which it watches instead, nor once it has reacted to
    // them enough (see hasReactedEnough). byUserID: whose doing it is, "" where whoever plays the pet can't tell;
    // viewFrom: where they watch it from, if whoever plays the pet knows (its user's own camera); else where their player
    // is.
    noticeEdit: (b: PetBehavior, s: PetSurroundings, kind: PetEditKind, at: Vec3, byUserID: string,
        viewFrom?: Vec3): void =>
    {
        if (b.dead)
            return;
        const watcher = viewFrom ?? s.people.find(person => person.userID == byUserID)?.at;
        noteSite(b, s.now, byUserID, kind, at, watcher);
        if (isFree(b) && Math.abs(at.y - b.at.y) <= EDIT_VIEW_HEIGHT && flatDistance(at, b.at) < PET_EDIT_KEEP_OFF)
        {
            b.nextWanderAt = Math.min(b.nextWanderAt,
                Math.max(b.editSites[byUserID].noticedAt, s.now + randomBetween(PET_REACTION_MS)));
        }
        if (!isFree(b) || PetBehaviorUtil.isPowerless(b) || b.pendingEdit != undefined || b.companion?.userID == byUserID
            || s.now < Math.max(b.nextEditRemarkAt, b.quietUntil) || hasReactedEnough(b, s.now, byUserID)
            || Math.hypot(at.x - b.at.x, at.y - b.at.y, at.z - b.at.z) > EDIT_NOTICE_DISTANCE)
        {
            return;
        }
        if (Math.random() < EDIT_REMARK_CHANCE_BY_DEPENDENCE[b.identity.traits.dependence])
        {
            const from = s.now + randomBetween(PET_REACTION_MS);
            b.pendingEdit = {kind, at: {...at}, byUserID, viewFrom: (watcher == undefined) ? undefined : {...watcher},
                from, until: from + EDIT_THOUGHT_MS};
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
    expose: (b: PetBehavior, s: PetSurroundings, at: Vec3,
        fright: {anger: number, horror: number, reach: number, cause: PetFrightCause}, fighterIds: string[] = []): void =>
    {
        const {aggressiveness, bravery} = b.identity.traits;
        const share = PetBehaviorUtil.getFrightShare(Math.hypot(at.x - b.at.x, at.y - b.at.y, at.z - b.at.z),
            fright.reach * PET_FRIGHT_RADIUS_BY_BRAVERY[bravery]);
        if (b.dead || share <= 0)
            return;
        note(b, {kind: "fright", due: s.now + randomBetween(PET_START_MS), at: {...at}, cause: fright.cause,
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
    // instead (see attend), whichever of the two it is told first. Out of battery it hears nothing.
    hear: (b: PetBehavior, s: PetSurroundings, byUserID: string, text: string): void =>
    {
        if (b.dead || PetBehaviorUtil.isPowerless(b) || !PetBehaviorUtil.mentions(text, b.identity.name))
            return;
        const speaker = s.people.find(person => person.userID == byUserID);
        if (speaker != undefined && isTurningTo(b, speaker.objectId))
            return;
        const from = s.now + randomBetween(PET_REACTION_MS);
        b.calledBy = {userID: byUserID, from, until: from + CALL_HEED_MS};
    },
    // Someone has spoken to it, by their player's object, as whoever finds whom a line is for tells whoever plays it
    // (see PetChatUtil): once it has taken that in (at once, in a hurry), it leaves whatever it is at, its sleep, a fight
    // or a fright included, and stands turned to them where it is, for its answer to come (see answer), going to them at
    // their call no longer; nothing else takes it from them till that has been read (see isHeld). Of several, it turns to
    // each in turn, by when they spoke, a while after it has answered the one before (see mayTurnToNext). Out of battery,
    // nothing reaches it.
    attend: (b: PetBehavior, s: PetSurroundings, personObjectId: string): void =>
    {
        if (b.dead || PetBehaviorUtil.isPowerless(b))
            return;
        yieldErrandTo(b, personObjectId);
        const userID = s.people.find(person => person.objectId == personObjectId)?.userID;
        if (userID != undefined && b.calledBy?.userID == userID)
            b.calledBy = undefined;
        if (b.typist == personObjectId)
            b.typist = undefined;
        if (b.action == A.Come && b.targetId == personObjectId)
            endAction(b, s.now);
        const heard = b.heard.find(each => each.personObjectId == personObjectId);
        if (heard != undefined)
        {
            heard.until = Infinity;
            heard.wait = PET_ANSWER_WAIT_MS;
        }
        // (Answered already, they come after the others waiting on it.)
        else if (b.action == A.Chat && b.targetId == personObjectId
            && (b.heard.length == 0 || b.talkHeldUntil == Infinity))
        {
            b.actionUntil = Math.max(b.actionUntil, s.now + PET_ANSWER_WAIT_MS);
            b.talkHeldUntil = Infinity;
        }
        else
        {
            // (A pet running or charging would be out of earshot before it stopped.)
            b.heard.push({personObjectId, from: s.now + (isHurried(b.action) ? 0 : randomBetween(PET_REACTION_MS)),
                until: Infinity, wait: PET_ANSWER_WAIT_MS, reply: undefined});
        }
    },
    // Someone is typing a line that would be for it, were it said now, as whoever finds whom a line is for tells whoever
    // plays it, again and again while they go on (see PetChatUtil): it stands turned to them from its next beat, as a
    // helper does, lest it walk on out of earshot, and stands so until they stop, turn away or walk off (see letGo), or
    // it has not been told for a moment. It leaves whatever it is at for that as for their line, but its way to them at
    // their call, its sleep, and someone else it is still taken up with (see isTurnedElsewhere).
    waitFor: (b: PetBehavior, s: PetSurroundings, personObjectId: string): void =>
    {
        if (b.dead || PetBehaviorUtil.isPowerless(b) || b.action == A.Sleep
            || isTurnedElsewhere(b, s.now, personObjectId) || (b.action == A.Come && b.targetId == personObjectId))
        {
            return;
        }
        yieldErrandTo(b, personObjectId);
        const heard = b.heard.find(each => each.personObjectId == personObjectId);
        if (heard != undefined)
        {
            heard.from = Math.min(heard.from, s.now);
            heard.until = Math.max(heard.until, s.now + PET_TYPING_WAIT_MS);
        }
        else if (b.action == A.Chat && b.targetId == personObjectId)
        {
            // (Its answer already said, it owes them none.)
            if (b.talkHeldUntil != Infinity)
                b.typist = personObjectId;
            b.actionUntil = Math.max(b.actionUntil, s.now + PET_TYPING_WAIT_MS);
        }
        else
        {
            b.heard.push({personObjectId, from: s.now, until: s.now + PET_TYPING_WAIT_MS, wait: PET_TYPING_WAIT_MS,
                reply: undefined});
            b.typist = personObjectId;
        }
    },
    // Whoever it is waiting on as they type it a line, by their player's object, while it owes them no answer: about to
    // turn to them, or turned to them.
    getTypist: (b: PetBehavior): string | undefined =>
    {
        return (b.typist != undefined && isTurningTo(b, b.typist)) ? b.typist : undefined;
    },
    // Whoever it is waiting on as they type it a line has stopped, turned away from it or walked off (see
    // PetListenerUtil.heedTypist): it goes back to whatever it was at, once an answer to them still up goes down.
    letGo: (b: PetBehavior, now: number): void =>
    {
        const typist = PetBehaviorUtil.getTypist(b);
        b.typist = undefined;
        b.heard = b.heard.filter(heard => heard.personObjectId != typist);
        if (b.action == A.Chat && b.targetId == typist)
        {
            b.actionUntil = (b.tone == PetSpeechToneEnumMap.Answer && b.task == undefined) ? b.bubbleUntil
                : Math.max(now, b.talkHeldUntil);
        }
    },
    // Its answer to someone who spoke to it, as Claude wrote it (see PetChatUtil), with what that sets it about for a
    // while, if anything (see takeTask): said once it is turned to them.
    answer: (b: PetBehavior, s: PetSurroundings, personObjectId: string, line: PetLine, task?: ChatTask): void =>
    {
        if (b.dead || PetBehaviorUtil.isPowerless(b))
            return;
        PetBehaviorUtil.attend(b, s, personObjectId);
        const heard = b.heard.find(each => each.personObjectId == personObjectId);
        (heard ?? b).reply = {line, task};
    },
    // A helper or another pet has come up to it with a word (see PetChatUtil), and stands there: awake, in no hurry and
    // held by no talk (see isHeld), it leaves what it is at and turns to them at once, and says its word back once theirs
    // has been read, so long from now. That goes for its way to whoever said its name, as the line that sent them to it
    // mostly has; and what an answer of its own set it about, it goes on with after.
    answerVisitor: (b: PetBehavior, s: PetSurroundings, visitorObjectId: string, visitorAt: Vec3, line: PetLine,
        wait: number): void =>
    {
        if (b.dead || PetBehaviorUtil.isPowerless(b) || b.action == A.Sleep || isHurried(b.action) || isHeld(b, s.now)
            || b.visit != undefined)
        {
            return;
        }
        setAction(b, s.now, A.Idle);
        lowerWords(b, s.now);
        const due = s.now + Math.max(0, wait);
        b.visit = {byId: visitorObjectId, at: {...visitorAt}, line, due, said: false, until: due + VISIT_ANSWER_MS};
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

// Its health and its battery run down, the faster for an attack; its fatigue grows awake and goes asleep; its anger
// and its horror die down, and anger grows under attack and beside a pet it hates.
function stepNeeds(b: PetBehavior, s: PetSurroundings, seconds: number, attacked: boolean): void
{
    const needs = b.needs;
    const {aggressiveness} = b.identity.traits;
    needs.health -= seconds / PET_HEALTH_SECONDS * (attacked ? PET_ATTACK_DAMAGE_RATE : 1);
    needs.energy -= seconds / ENERGY_SECONDS;
    needs.fatigue += (b.action == A.Sleep) ? -seconds / SLEEP_SECONDS : seconds / AWAKE_SECONDS;

    const pleasant = s.now < b.moodUntil && b.mood > 0;
    needs.anger *= Math.exp(-ANGER_DECAY * ANGER_DECAY_BY_AGGRESSIVENESS[aggressiveness] * (pleasant ? PLEASANT_CALM : 1)
        * seconds);
    const gain = ANGER_GAIN_BY_AGGRESSIVENESS[aggressiveness] * seconds;
    if (attacked)
        needs.anger += ATTACKED_ANGER_RATE * gain;
    if (s.pets.some(pet => flatDistance(pet.at, b.at) <= HATED_DISTANCE && onSameFloor(pet.at, b.at) && hates(b, pet)))
        needs.anger += HATED_ANGER_RATE * gain;
    needs.horror *= Math.exp(-HORROR_DECAY * ((b.action == A.Panic) ? PANIC_CALM : 1) * seconds);
    PetNeedsUtil.clamp(needs);
    keepFixedNeeds(b);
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

// A fright, taken in: its anger and its horror rise, and it wakes. Roused enough to fight, the most aggressive joins in
// against whichever of the pets fighting there it likes least; frightened short of panic, it runs from there for a
// moment, and short of that, shies away from it, however brave it is. Held by a talk, it does none of these, nor
// panics, only shaken the more (see holdOff), or by a slight fright startled.
function takeFright(b: PetBehavior, s: PetSurroundings, fright: Extract<PetNotice, {kind: "fright"}>): void
{
    b.needs.anger = Math.min(1, b.needs.anger + fright.anger);
    b.needs.horror = Math.min(1, b.needs.horror + fright.horror);
    b.frightAt = {...fright.at};
    b.frightCause = fright.cause;
    wake(b, s.now);
    if (PetBehaviorUtil.isPowerless(b) || b.action == A.Attack || b.action == A.Panic)
        return;
    const held = isHeld(b, s.now);
    if (b.needs.horror >= PET_PANIC_START)
    {
        if (held)
            holdOff(b, A.Panic);
        return;
    }

    const fighters = s.pets.filter(pet => fright.fighterIds.includes(pet.objectId) && pet.objectId != b.objectId
        && canChargeAt(b, s, pet.at));
    if (b.identity.traits.aggressiveness == TOP_LEVEL && b.needs.anger >= ATTACK_ANGER && fighters.length > 0
        && s.now >= b.nextAttackAt)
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
    else if (held)
        startle(b, s.now);
    else
        shyAway(b, s, fright.at);
}

// Set on by another pet after a time in peace, it starts a moment later, or once no talk holds it, and fights back or
// runs; and an attack it sees begin near it is a fright (see PetBehaviorUtil.expose).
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
                b.frightCause = PetFrightCauseEnumMap.Attack;
                startFlee(b, s, attacker.at);
                speak(b, s.now, PetLineMap.pickCueLine("attacked"));
            }
        }
    }

    const seen: {[objectId: string]: boolean} = {};
    for (const pet of s.pets)
    {
        const attacking = pet.shown.action == A.Attack;
        seen[pet.objectId] = attacking;
        if (attacking && !b.seenAttacking[pet.objectId] && pet.shown.targetId != b.objectId)
            PetBehaviorUtil.expose(b, s, pet.at, PET_ATTACK_FRIGHT, [pet.objectId, pet.shown.targetId]);
    }
    b.seenAttacking = seen;
}

// What it does next, with a charge in its battery: the thing that matters most of those it is at, or has cause to
// begin.
function act(b: PetBehavior, s: PetSurroundings): void
{
    const now = s.now;
    const companion = findCompanion(b, s);

    // Spoken to, or typed to, it leaves whatever it is at and turns to whoever it was, once it has taken that in, and to
    // the next only a while after it has answered them (see mayTurnToNext); and till its answer has been read, it is at
    // nothing else (see isHeld).
    b.heard = b.heard.filter(heard => now < heard.until
        && s.people.some(person => person.objectId == heard.personObjectId));
    if (b.heard.length > 0 && now >= b.heard[0].from && mayTurnToNext(b, now))
        startChat(b, s, b.heard.shift()!);
    if (isInTalk(b, now))
    {
        // (A fan's wind that holds it up meanwhile has it bounce still: see rideWind.)
        rideWind(b, s);
        if (continueChat(b, s))
            return;
        endIdleDoing(b, now);
    }
    if (b.heard.length == 0 && b.action != A.Chat)
        b.heldFrom = undefined;
    const held = isHeld(b, now);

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
        endAction(b, now);
    }
    if (b.action == A.Shy)
    {
        if (now < b.actionUntil)
            return;
        endAction(b, now);
    }
    // (While an answer of its own is still up, it stays with whoever that is for.)
    const victim = (held || b.action == A.Chat) ? undefined : findVictim(b, s);
    if (victim != undefined)
    {
        startAttack(b, s, victim.objectId);
        return;
    }

    // Its name said, it leaves whatever else it was at and goes to whoever said it, once it has taken that in, though
    // no sooner after an answer than it would turn to them (see mayTurnToNext), nor before it has answered a helper or
    // another pet come up to it with a word (see answerVisitor).
    if (b.calledBy != undefined && now >= b.calledBy.until)
        b.calledBy = undefined;
    if (b.calledBy != undefined && now >= b.calledBy.from && b.visit == undefined && mayTurnToNext(b, now))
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

    // Its answer read, it stays turned to them for as long as that is up, unless something more pressing takes it.
    if (b.action == A.Chat)
    {
        if (continueChat(b, s))
            return;
        endIdleDoing(b, now);
    }

    // A helper or another pet come up to it with a word, it hears out and answers.
    if (b.visit != undefined)
    {
        if (continueVisit(b, s, b.visit))
            return;
        b.visit = undefined;
        endIdleDoing(b, now);
    }

    // What its own answer set it about, it is at from when that answer has been read until it is done with it.
    if (b.task != undefined && now >= b.task.from)
    {
        if (continueTask(b, s))
            return;
        b.task = undefined;
    }
    if (isBidden(b.action))
        endIdleDoing(b, now);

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

    if (b.action == A.EditRemark && b.editVisit != undefined)
    {
        if (mayReactToEdits(b, s))
        {
            continueEditVisit(b, s);
            return;
        }
        b.editVisit = undefined;
        b.actionUntil = now;
    }
    if (b.action == A.EditRemark || b.action == A.ObjectRemark || b.action == A.PersonRemark || b.action == A.Revived)
    {
        if (now < b.actionUntil)
        {
            faceTarget(b, s);
            return;
        }
        endIdleDoing(b, now);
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
        b.playedWith = b.targetId;
        b.playedWithUntil = now + PLAYED_WITH_MS;
        endIdleDoing(b, now);
    }
    else if (b.action == A.Watch)
    {
        if (mayReactToEdits(b, s) && continueWatch(b, s, companion))
            return;
        endAction(b, now);
    }
    // A happy moment sets it romping about for joy as soon as it is free to, its glad words read; and whoever it keeps to
    // building, it goes to watch them, whatever word it meant to say on that, unless enough pets are at it already.
    if (isFree(b) && now < b.gleeUntil && now >= b.sayingUntil)
    {
        b.gleeUntil = 0;
        if (startRomp(b, s))
            return;
    }
    if (isFree(b) && companion?.building && mayReactToEdits(b, s))
    {
        startWatch(b, s, companion);
        return;
    }

    if (b.pendingEdit != undefined && now >= b.pendingEdit.until)
        b.pendingEdit = undefined;
    if (b.pendingEdit != undefined && now >= b.pendingEdit.from && isFree(b))
    {
        if (mayReactToEdits(b, s))
        {
            remarkOnEdit(b, s, b.pendingEdit);
            return;
        }
        b.pendingEdit = undefined;
    }

    if (isFree(b) && now >= b.nextShelterAt)
    {
        b.nextShelterAt = now + SHELTER_LOOK_MS;
        if (takeShelter(b, s, companion))
            return;
    }

    // Its idle doings, each begun only a good while after the last (see QUIET_MS).
    const quiet = now < b.quietUntil;
    const {dependence, sociability} = b.identity.traits;
    if (b.action == A.SmallTalk)
    {
        if (continueTalk(b, s))
            return;
        endTalk(b, now);
    }
    else if (isFree(b))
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
            const topic = (partner == undefined) ? undefined
                : PetLineMap.pickSmallTalk(hasOwner(b) && partner.ownerUserID.length > 0);
            if (partner != undefined && topic != undefined)
            {
                startTalk(b, s, partner, topic);
                return;
            }
            b.nextTalkAt = now + TALK_RETRY_MS;
        }
    }

    if (b.action == A.Hug)
    {
        if (continueHug(b, s))
            return;
        const hugged = b.pressUntil > 0;
        endIdleDoing(b, now);
        b.nextHugAt = now + randomBetween(PET_HUG_INTERVAL_MS);
        if (hugged)
            gladden(b, now);
    }
    else if (!quiet && isFree(b) && now >= b.nextHugAt && dependence == TOP_LEVEL)
    {
        b.nextHugAt = now + randomBetween(PET_HUG_INTERVAL_MS);
        const person = pickPersonToHug(b, s, companion);
        if (person != undefined)
        {
            setAction(b, now, A.Hug, person.objectId);
            b.pressUntil = 0;
            continueHug(b, s);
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
        const thing = findThingToRemarkOn(b, s);
        b.nextRemarkAt = now + ((thing == undefined) ? REMARK_RETRY_MS
            : randomBetween(REMARK_INTERVAL_MS_BY_SOCIABILITY[sociability]));
        if (thing != undefined)
        {
            remarkOnThing(b, s, thing);
            return;
        }
    }

    if (!quiet && isFree(b) && now >= b.nextWeatherAt)
    {
        const where = findWeather(b, s);
        b.nextWeatherAt = now + ((where == undefined) ? WEATHER_RETRY_MS : randomBetween(WEATHER_MOMENT_MS));
        if (where != undefined && reactToWeather(b, s, where))
            return;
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

    wander(b, s, companion);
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
    b.pendingEdit = undefined;
    b.calledBy = undefined;
    b.heard = [];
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
// they stand as they play; not one in edit mode who builds nothing, or whose building it has reacted to enough (see
// hasReactedEnough), nor one with a page open over the game, nor one away; and someone it doesn't know building
// somewhere. A pet that goes where it likes keeps to nobody building.
function getCompanions(b: PetBehavior, s: PetSurroundings): PetCompanion[]
{
    const watches = PetBehaviorUtil.getLeash(b.identity.traits) < Infinity;
    const findSite = (userID: string) => (watches && !hasReactedEnough(b, s.now, userID))
        ? getLiveSite(b, s.now, userID) : undefined;
    const companions: PetCompanion[] = [];
    for (const person of s.people)
    {
        const site = findSite(person.userID);
        if (site != undefined || person.playing)
        {
            companions.push({userID: person.userID, objectId: person.objectId, at: site?.at ?? person.at,
                building: site != undefined});
        }
    }
    const unknown = findSite("");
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

// How many times it has reacted to what someone builds, since they last built nothing for a while (see
// PET_EDIT_REACTION_RESET_MS).
function countReactions(b: PetBehavior, now: number, userID: string): number
{
    const site = b.editSites[userID];
    return (site == undefined || now - site.lastAt > PET_EDIT_REACTION_RESET_MS) ? 0 : site.reactions;
}

// Whether it leaves someone to what they build, having reacted to it as many times as it does (see
// PET_EDIT_REACTION_LIMIT), the last of them seen out: its word read, its hop or its romp over.
function hasReactedEnough(b: PetBehavior, now: number, userID: string): boolean
{
    return countReactions(b, now, userID) >= PET_EDIT_REACTION_LIMIT
        && !(b.watch?.userID == userID && now < Math.max(b.sayingUntil, b.joyUntil));
}

// Keeps where someone builds (see PetBehavior.editSites): someone at it anew it takes in only a moment later; and those
// who have built nothing for a while it forgets, though not before it would count its reactions to them anew.
function noteSite(b: PetBehavior, now: number, userID: string, kind: PetEditKind, at: Vec3, viewFrom: Vec3 | undefined):
    void
{
    for (const key of Object.keys(b.editSites))
    {
        if (now - b.editSites[key].lastAt > Math.max(PET_EDIT_SITE_LAPSE_MS, PET_EDIT_REACTION_RESET_MS))
            delete b.editSites[key];
    }
    const seenFrom = (viewFrom == undefined) ? undefined : {...viewFrom};
    const reactions = countReactions(b, now, userID);
    const site = b.editSites[userID];
    if (site == undefined || now - site.lastAt > PET_EDIT_SITE_LAPSE_MS)
    {
        b.editSites[userID] = {at: {...at}, kind, work: [{...at}], viewFrom: seenFrom,
            noticedAt: now + randomBetween(PET_REACTION_MS), lastAt: now, reactions};
        return;
    }
    Object.assign(site, {at: {...at}, kind, viewFrom: seenFrom ?? site.viewFrom, lastAt: now, reactions});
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
// moment after it has taken that in, the longer the farther, leaving a stroll for it; and once there, it goes after them
// again only if they have got past its leash of it again. Dying, it keeps close to its owner whatever they are at, or to
// what they look at while they edit (see PET_DYING_LEASH).
function wander(b: PetBehavior, s: PetSurroundings, companion: PetCompanion | undefined): void
{
    const now = s.now;
    const owner = s.people.find(person => isOwner(b, person.userID));
    const dying = owner != undefined && PetBehaviorUtil.isDying(b);
    const anchor = dying ? (s.ownerFocus ?? owner.at) : (companion?.building == false) ? companion.at : undefined;
    const leash = !dying ? PetBehaviorUtil.getLeash(b.identity.traits)
        : (s.ownerFocus != undefined) ? PET_EDIT_VIEW_DISTANCE[1] : PET_DYING_LEASH;
    const distance = (anchor == undefined) ? 0 : flatDistance(anchor, b.at);
    const strolling = b.action == A.Wander;
    const strayed = anchor != undefined && distance > leash + PET_LEASH_SLACK;
    if (strayed && !b.strayed)
    {
        b.nextFollowAt = Math.max(b.nextFollowAt, now + randomBetween(PET_REACTION_MS)
            + Math.random() * PET_FOLLOW_STAGGER_MS * Math.min(1, distance / FOLLOW_STAGGER_DISTANCE));
        b.nextWanderAt = Math.max(b.nextWanderAt, b.nextFollowAt);
    }
    b.strayed = strayed;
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
        if (followStraight(b, s, anchor!, leash, distance) || followNear(b, s, anchor!, leash, distance)
            || followFar(b, s, anchor!, leash))
        {
            sayFollowing(b, now, dying ? owner.objectId : companion?.objectId ?? "");
            return;
        }
        b.nextFollowAt = now + FOLLOW_FAR_RETRY_MS;
        if (!due)
            return;
    }
    stroll(b, s, anchor, leash);
}

// A stroll of its own: within its leash of whoever it keeps to, if anyone; the most sociable often up to another pet;
// not by a pet it hates, nor in the way of anyone building (see isOutOfTheWay), where it has anywhere else; where the
// rain or snow suits it (see keepToItsWeather); and else where is as curious as it is (see pickWanderPlace), but where
// no wind lifts it. With nowhere such to go (them out of its reach, say), anywhere it can get to will do.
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
    const goal = pickOutOfWind(s, keepToItsWeather(b, s, (clear.length > 0) ? clear : places),
        pool => pickWanderPlace(b, s, pool));
    if (goal == undefined)
        return;
    setAction(b, s.now, A.Wander);
    walkAlong(b, s, reach, goal, WALK_SPEED);
    rememberPlace(b, VoxelPathUtil.toWorld(goal));
}

// Of the places a stroll might take it to, those where the rain or snow suits it, as often as it minds (see
// WEATHER_STROLL_SHARE): where that comes down, for a pet that likes it, and where it doesn't, for one that doesn't.
// All of them where none would do.
function keepToItsWeather(b: PetBehavior, s: PetSurroundings, vertices: VoxelVertex[]): VoxelVertex[]
{
    const liking = PetBehaviorUtil.getWeatherLiking(b.identity.traits);
    const minding = (liking > 0) ? WEATHER_STROLL_SHARE * liking : -liking;
    if (s.weather == undefined || Math.random() >= minding)
        return vertices;
    const suited = vertices.filter(vertex => isUnderWeather(s, VoxelPathUtil.toWorld(vertex)) == (liking > 0));
    return (suited.length > 0) ? suited : vertices;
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

// What is right beside a place a body stands on, on each of its four sides: how many are walled at the body's feet, and
// whether any falls away by a drop deeper than a step.
function getSurrounds(voxels: Voxel[], vertex: VoxelVertex): {walls: number, drop: boolean}
{
    const {row, col, layer} = vertex;
    // The two cells beyond the four the body stands among, on each side.
    const sides = [[[row - 1, col - 2], [row, col - 2]], [[row - 1, col + 1], [row, col + 1]],
        [[row - 2, col - 1], [row - 2, col]], [[row + 1, col - 1], [row + 1, col]]];
    let walls = 0;
    let drop = false;
    for (const cells of sides)
    {
        const blocked = (dLayer: number) => cells.some(([r, c]) => VoxelQueryUtil.isVoxelBlockPresentAt(voxels, r, c,
            layer + dLayer));
        if (blocked(0) || blocked(1))
            ++walls;
        else if (!Array.from({length: DROP_LAYERS}, (_, i) => blocked(-1 - i)).some(Boolean))
            drop = true;
    }
    return {walls, drop};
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
        return b.path.length == 0 && b.heard.length == 0;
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

// Whether the room's rain or snow comes down on a pet with its feet at a point: on its head, that is.
function isUnderWeather(s: PetSurroundings, feet: Vec3): boolean
{
    return s.weather != undefined && RoomWeatherUtil.reaches(s.voxels, {x: feet.x, y: feet.y + HEAD_HEIGHT, z: feet.z},
        s.weather.slantX, s.weather.slantZ);
}

// Whether none comes down at a place, nor SHELTER_MARGIN from it any way within the room's sides.
function isSheltered(s: PetSurroundings, place: Vec3): boolean
{
    return !SHELTER_SIDES.some(([alongX, alongZ]) => {
        const side = {x: place.x + SHELTER_MARGIN * alongX, y: place.y, z: place.z + SHELTER_MARGIN * alongZ};
        return side.x > 0 && side.x < MAX_ROOM_X && side.z > 0 && side.z < MAX_ROOM_Z && isUnderWeather(s, side);
    });
}

// Where the rain or snow comes down for it to make something of: where it stands, or else one of a few places near it
// on its floor that it could walk straight to. Undefined with none found, or nothing falling.
function findWeather(b: PetBehavior, s: PetSurroundings): Vec3 | undefined
{
    if (s.weather == undefined)
        return undefined;
    return isUnderWeather(s, b.at) ? b.at
        : findStraightRun(b, s, b.at, WEATHER_SIGHT, place => isUnderWeather(s, place));
}

// What it makes of the rain or snow coming down at a place: off to romp in it, as often as it likes it, and else a word
// on it where it stands, turned to it. Whether it did either.
function reactToWeather(b: PetBehavior, s: PetSurroundings, where: Vec3): boolean
{
    if (Math.random() < PetBehaviorUtil.getWeatherLiking(b.identity.traits) && startRomp(b, s, where))
        return true;
    const line = pickWeatherLine(b, s);
    if (line == undefined)
        return false;
    setAction(b, s.now, A.ObjectRemark);
    b.standFacing = getFacingToward(b.at, where);
    speak(b, s.now, line);
    b.actionUntil = b.sayingUntil;
    return true;
}

// Its word on what falls in the room: glad, wary or neither, as it likes it.
function pickWeatherLine(b: PetBehavior, s: PetSurroundings): PetLine | undefined
{
    const liking = PetBehaviorUtil.getWeatherLiking(b.identity.traits);
    const falling = (s.weather?.type == PrecipitationTypeEnumMap.Snow) ? "snow" : "rain";
    const taken = (liking > 0) ? "Liked" : (liking < 0) ? "Disliked" : "Noted";
    return PetLineMap.pickWeatherRemark(`${falling}${taken}`, hasOwner(b));
}

// Out from under the rain or snow coming down on it against its liking, as often as it dislikes it: to the nearest place
// it can get to that is clear of it all round (see isSheltered), or else that none comes down on, where nobody stands
// and no wind lifts it, within its leash of whoever it keeps to as they play; at a brisk walk, or as often again in a
// fright; with a wary word, if it is saying nothing. Whether it set off.
function takeShelter(b: PetBehavior, s: PetSurroundings, companion: PetCompanion | undefined): boolean
{
    const liking = PetBehaviorUtil.getWeatherLiking(b.identity.traits);
    const onItsWay = b.action == A.Wander && b.speed == SHELTER_SPEED && b.path.length > 0;
    if (liking >= 0 || onItsWay || !isUnderWeather(s, b.at) || Math.random() >= -liking)
        return false;
    const reach = findReach(b, s, SHELTER_REACH);
    const anchor = (companion?.building == false) ? companion.at : undefined;
    const leash = PetBehaviorUtil.getLeash(b.identity.traits);
    const places = (reach?.vertices ?? []).map(vertex => ({vertex, place: VoxelPathUtil.toWorld(vertex)}))
        .filter(({place}) => anchor == undefined || flatDistance(place, anchor) <= leash)
        .sort((a, c) => getSpan(b.at, a.place) - getSpan(b.at, c.place));
    const fits = (place: Vec3) => isRoomy(s, place) && !isLifted(s, place);
    const out = places.find(({place}) => isSheltered(s, place) && fits(place))
        ?? places.find(({place}) => !isUnderWeather(s, place) && fits(place));
    if (reach == undefined || out == undefined)
    {
        b.nextShelterAt = s.now + SHELTER_RETRY_MS;
        return false;
    }
    const frightened = Math.random() < -liking;
    setAction(b, s.now, frightened ? A.Flee : A.Wander);
    if (frightened)
    {
        b.actionUntil = s.now + randomBetween(FLEE_MS);
        b.frightAt = undefined;
        b.frightCause = (s.weather?.type == PrecipitationTypeEnumMap.Snow) ? PetFrightCauseEnumMap.Snow
            : PetFrightCauseEnumMap.Rain;
    }
    walkAlong(b, s, reach, out.vertex, frightened ? FLEE_SPEED : SHELTER_SPEED);
    const line = (s.now >= b.sayingUntil) ? pickWeatherLine(b, s) : undefined;
    if (line != undefined)
        speak(b, s.now, line);
    return true;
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

// A pet it hates, near it on its floor, once it is angry enough and has not just fought: the nearest it can charge at.
// None while it sleeps.
function findVictim(b: PetBehavior, s: PetSurroundings): PetSighting | undefined
{
    if (b.needs.anger < ATTACK_ANGER || s.now < b.nextAttackAt || b.action == A.Sleep)
        return undefined;
    return s.pets.filter(pet => pet.shown.action != A.Dead && flatDistance(pet.at, b.at) <= ATTACK_SIGHT
        && onSameFloor(pet.at, b.at) && hates(b, pet) && canChargeAt(b, s, pet.at))
        .sort((a, c) => flatDistance(a.at, b.at) - flatDistance(c.at, b.at))[0];
}

function startAttack(b: PetBehavior, s: PetSurroundings, victimId: string): void
{
    setAction(b, s.now, A.Attack, victimId);
    b.actionUntil = s.now + randomBetween(ATTACK_MS);
    b.charging = true;
    b.mood = -1;
    b.moodUntil = b.actionUntil;
    speak(b, s.now, PetLineMap.pickCueLine("attack"));
    continueAttack(b, s);
}

// Charges straight at its victim, up to a little short of it, and having struck it backs off a little, facing it, for
// another go; until its time is up, or its victim is gone, out of reach, too far off, or over an edge from it. Whether it
// goes on.
function continueAttack(b: PetBehavior, s: PetSurroundings): boolean
{
    const victim = s.pets.find(pet => pet.objectId == b.targetId);
    if (victim == undefined || victim.shown.action == A.Dead || s.now >= b.actionUntil || b.stuck
        || flatDistance(victim.at, b.at) > ATTACK_BREAK_DISTANCE || !onSameFloor(victim.at, b.at)
        || !canChargeAt(b, s, victim.at))
    {
        return false;
    }
    const distance = flatDistance(victim.at, b.at);
    b.standFacing = getFacingToward(b.at, victim.at) ?? b.facing;
    if (b.charging)
    {
        b.backingOff = false;
        // (Of one that charges it back, half the way there: the other comes the rest.)
        const chargedBack = victim.shown.action == A.Attack && victim.shown.targetId == b.objectId;
        const share = (chargedBack ? 0.5 : 1) * Math.max(0, distance - PET_CHARGE_STOP_DISTANCE) / Math.max(distance, 1e-6);
        setPath(b, [{x: b.at.x + (victim.at.x - b.at.x) * share, y: victim.at.y, z: b.at.z + (victim.at.z - b.at.z) * share}],
            CHARGE_SPEED);
        if (distance <= HIT_DISTANCE)
        {
            b.hits = PetShownStateUtil.countHit(b.hits);
            b.charging = false;
            b.backOffUntil = s.now + BACK_OFF_MS;
            const away = (distance > 1e-6) ? {x: (b.at.x - victim.at.x) / distance, z: (b.at.z - victim.at.z) / distance}
                : {x: 1, z: 0};
            const way = [{x: b.at.x + away.x * BACK_OFF_DISTANCE, y: b.at.y, z: b.at.z + away.z * BACK_OFF_DISTANCE}];
            b.backingOff = true;
            // (With an edge behind it, it stays where it is.)
            setPath(b, PetBodyUtil.leadsOverEdge(s.voxels, b.at, way) ? [] : way, BACK_OFF_SPEED);
        }
    }
    else if (s.now >= b.backOffUntil)
        b.charging = true;
    return true;
}

// Whether no edge lies before it on its way straight to a place (see PetBodyUtil.leadsOverEdge).
function canChargeAt(b: PetBehavior, s: PetSurroundings, at: Vec3): boolean
{
    return !PetBodyUtil.leadsOverEdge(s.voxels, b.at, [at]);
}

// Its anger spent in part, it leaves off for a while.
function endAttack(b: PetBehavior, now: number): void
{
    b.needs.anger = Math.max(0, b.needs.anger - ATTACK_RELIEF);
    b.nextAttackAt = now + ATTACK_COOLDOWN_MS;
    endAction(b, now);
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

// Whether it has come up to someone (see PET_APPROACH_DISTANCE): no farther off than a walk up to them may stop.
function isNear(b: PetBehavior, at: Vec3): boolean
{
    return onSameFloor(at, b.at)
        && flatDistance(at, b.at) <= PET_APPROACH_DISTANCE + Math.max(PET_APPROACH_SLACK, REACHED_DISTANCE);
}

// On its way up to someone: straight for a little way off them (so far, a dancing partner aside, as
// PET_APPROACH_DISTANCE) wherever it can walk straight there, and else by a way round the blocks. Whether it has a way.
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

// Keeps by someone it has come up to, a little way off them, turned to them: after them where they get farther, and
// back from them, facing them still, where they come nearer, if it has the floor to back over. Whether it can.
function keepNear(b: PetBehavior, s: PetSurroundings, at: Vec3, speed: number): boolean
{
    b.standFacing = getFacingToward(b.at, at) ?? b.standFacing;
    const distance = flatDistance(at, b.at);
    const going = b.path.length > 0 && !b.backingOff;
    const backing = b.path.length > 0 && b.backingOff;
    if (distance > PET_APPROACH_DISTANCE + (going ? 0 : PET_APPROACH_SLACK))
    {
        if (backing)
            setPath(b, [], b.speed);
        b.backingOff = false;
        return approach(b, s, at, speed);
    }
    const to = {...getApproachPoint(b, at), y: b.at.y};
    if (distance < PET_APPROACH_DISTANCE - (backing ? 0 : PET_APPROACH_SLACK) && flatDistance(b.at, to) > REACHED_DISTANCE
        && canWalkStraightTo(b, s, to))
    {
        b.backingOff = true;
        setPath(b, [to], speed);
    }
    else if (b.path.length > 0)
    {
        b.backingOff = false;
        setPath(b, [], b.speed);
    }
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

// Leaves whatever it is at, a fight, a fright or its sleep included (see holdOff), and stands turned to someone who spoke
// to it, or is typing it a line, for so long: for its answer to come, if it has none for them yet, or their line; already
// turned to them, it waits on.
function startChat(b: PetBehavior, s: PetSurroundings, {personObjectId, wait, reply}: PetBehavior["heard"][number]): void
{
    if (b.action != A.Chat || b.targetId != personObjectId)
    {
        holdOff(b, b.action);
        if (b.action == A.SmallTalk)
            endTalk(b, s.now);
        else if (b.action == A.Hug)
            b.nextHugAt = s.now + randomBetween(PET_HUG_INTERVAL_MS);
        setAction(b, s.now, A.Chat, personObjectId);
        b.actionUntil = s.now;
        const person = s.people.find(them => them.objectId == personObjectId);
        b.chatReach = (person != undefined && flatDistance(person.at, b.at) > CHAT_BREAK_DISTANCE) ? Infinity
            : CHAT_BREAK_DISTANCE;
        lowerWords(b, s.now);
    }
    b.actionUntil = Math.max(b.actionUntil, s.now + wait);
    b.talkHeldUntil = (b.typist == personObjectId) ? s.now : Infinity;
    b.reply = reply;
}

// What it said before goes down as it turns to someone, once read, lest it look meant for them; not its asking for a
// wrench.
function lowerWords(b: PetBehavior, now: number): void
{
    if (b.tone == PetSpeechToneEnumMap.Dying)
        return;
    b.bubbleUntil = Math.min(b.bubbleUntil, b.sayingUntil);
    if (now >= b.bubbleUntil)
        hush(b);
}

// Whether it may turn to the next of those who speak to it: with nobody it still owes an answer, or whose answer is
// still being read, and a while after it last answered anyone (see PET_NEXT_SPEAKER_MS). One only typing it a line gives
// way to one who has said theirs.
function mayTurnToNext(b: PetBehavior, now: number): boolean
{
    return now >= b.answeredAt + PET_NEXT_SPEAKER_MS && !(b.action == A.Chat && now < b.talkHeldUntil);
}

// Whether it is turned to someone whom nothing else takes it from: till its answer has been read (see
// PetBehavior.talkHeldUntil), or for as long as they type it a line.
function isInTalk(b: PetBehavior, now: number): boolean
{
    return b.action == A.Chat && (now < b.talkHeldUntil || b.typist == b.targetId);
}

// Whether a talk holds it: spoken to or typed to, and about to turn to them, or turned to them (see isInTalk). Of its own
// accord it begins nothing meanwhile, nor fights, panics or runs.
function isHeld(b: PetBehavior, now: number): boolean
{
    return b.heard.length > 0 || isInTalk(b, now);
}

// Notes what a talk keeps it from, or has taken it from, of a panic, a fight, a flight and its sleep: the most pressing
// (see PetBehavior.heldFrom), which it is shaken by for as long as it talks (see getUpset).
const HELD_FROM = [A.Sleep, A.Flee, A.Attack, A.Panic];
function holdOff(b: PetBehavior, action: PetAction): void
{
    if (HELD_FROM.indexOf(action) > ((b.heldFrom == undefined) ? -1 : HELD_FROM.indexOf(b.heldFrom)))
        b.heldFrom = action;
}

// Whether it is turned to someone who spoke to it, or about to turn to them (see attend).
function isTurningTo(b: PetBehavior, personObjectId: string): boolean
{
    return b.heard.some(heard => heard.personObjectId == personObjectId)
        || (b.action == A.Chat && b.targetId == personObjectId);
}

// Whether it is taken up with someone other than them: turned to one it may not leave yet, or who types it a line, or
// about to turn to one.
function isTurnedElsewhere(b: PetBehavior, now: number, personObjectId: string): boolean
{
    return b.heard.some(heard => heard.personObjectId != personObjectId)
        || (b.targetId != personObjectId && isInTalk(b, now));
}

// Turned to them wherever they go, it says its answer once it has one, and stays so for as long as that is up. Whether
// it goes on: not past its time, nor without them, nor once they have gone far off.
function continueChat(b: PetBehavior, s: PetSurroundings): boolean
{
    const person = s.people.find(them => them.objectId == b.targetId);
    if (person == undefined || s.now >= b.actionUntil || flatDistance(person.at, b.at) > b.chatReach)
        return false;
    b.standFacing = getFacingToward(b.at, person.at) ?? b.standFacing;
    if (b.reply != undefined)
    {
        const {line, task} = b.reply;
        speak(b, s.now, line, b.targetId);
        b.tone = PetSpeechToneEnumMap.Answer;
        b.reply = undefined;
        b.answeredAt = s.now;
        b.talkHeldUntil = b.sayingUntil;
        // (About what an answer before set it on, it goes on with that once this one has been read.)
        b.actionUntil = (b.task == undefined) ? b.bubbleUntil : Math.max(b.sayingUntil, s.now + PET_NEXT_SPEAKER_MS);
        if (line.mood > 0)
            gladden(b, b.actionUntil);
        if (task != undefined)
            takeTask(b, s.now, task, b.targetId);
        // The face it answers with, if any, lasts as long as what the answer set it about: a hop, a romp, or something
        // it keeps at.
        b.feeling = (line.face == undefined) ? undefined
            : {expression: line.face, until: Math.max(b.moodUntil, b.joyUntil, b.gleeUntil), task: b.task};
    }
    return true;
}

// What the answer it has just said sets it about, in place of whatever an answer before did: a hop where it stands as
// it says it; or, for which it leaves whoever it answered as soon as they have read it, a romp about, or something it
// keeps at for a while (see PetTask). At a kind it doesn't know, or told to stop, it is about nothing.
function takeTask(b: PetBehavior, now: number, task: ChatTask, personObjectId: string): void
{
    const K = ChatTaskKindEnumMap;
    b.task = undefined;
    b.actionUntil = b.bubbleUntil;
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
            waiting: false, nextCallAt: 0, way: undefined, searchUntil: 0};
    }
    if (duration != undefined || task.kind == K.RunAbout)
        b.actionUntil = b.sayingUntil;
}

function isBidden(action: PetAction): boolean
{
    return action == A.Follow || action == A.Avoid || action == A.Visit || action == A.Lead || action == A.Seek;
}

// Whether its part in what its answer set it about is still to do, as it shows (see PetShownState.task): no longer once
// it has had its word on an errand or got where it was going, though it stays by a moment, or a talk keeps the task on.
function isStillAt(task: PetTask): boolean
{
    const K = ChatTaskKindEnumMap;
    return (task.kind == K.Tell) ? !task.said : !((task.kind == K.Go || task.kind == K.Lead) && task.arrived);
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
    if (task.kind == K.Tell)
        return continueTelling(b, s, task);
    if (task.kind == K.Attack)
        return continueAttacking(b, s, task);
    if (task.kind == K.Hug && task.targetId.length > 0)
        return continueHugging(b, s, task, task.targetId);
    if (asker == undefined)
        return false;
    if (task.kind == K.Hug)
        return continueHugging(b, s, task, asker.objectId);
    return (task.kind == K.Follow) ? continueFollowing(b, s, task, asker) : continueAvoiding(b, s, task, asker);
}

// Hugging whoever asked, or whoever else their line named, as it hugs of its own accord (see continueHug); its time up
// before it got to them, it gives the hug up.
function continueHugging(b: PetBehavior, s: PetSurroundings, task: PetTask, huggedId: string): boolean
{
    const now = s.now;
    if (b.action != A.Hug || b.targetId != huggedId)
    {
        setAction(b, now, A.Hug, huggedId);
        b.pressUntil = 0;
    }
    if (now < task.until)
        return continueHug(b, s, task);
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
        const topic = PetLineMap.pickSmallTalk(hasOwner(b) && pet.ownerUserID.length > 0);
        if (topic != undefined)
        {
            b.task = undefined;
            startTalk(b, s, pet, topic);
            return true;
        }
    }
    return keepBy(b, s, task, at);
}

// Sent to attack another pet: it goes up to it as to one it joins, and sets on it as on one it attacks of its own accord
// (see startAttack) as soon as it is near it, or sees it with a straight run at it. That attack over, it is done.
function continueAttacking(b: PetBehavior, s: PetSurroundings, task: PetTask): boolean
{
    const victim = s.pets.find(pet => pet.objectId == task.targetId);
    if (task.arrived || victim == undefined || victim.shown.action == A.Dead || s.now >= task.until)
        return false;
    const inSight = flatDistance(victim.at, b.at) <= ATTACK_SIGHT && onSameFloor(victim.at, b.at)
        && canWalkStraightTo(b, s, victim.at);
    if ((inSight || isNear(b, victim.at)) && canChargeAt(b, s, victim.at))
    {
        task.arrived = true;
        startAttack(b, s, victim.objectId);
        return true;
    }
    if (b.action != A.Seek)
        setAction(b, s.now, A.Seek, task.targetId);
    return keepBy(b, s, task, victim.at);
}

// Sent to tell someone else something: it first finds out whether it can go to them (see ChatTellUtil). Where it can, it
// goes up to them as to one it joins and says its word, to them: a pet or a helper answers it, as whoever plays that
// one has it (see PetChatUtil), and it keeps by them until that has been read, while a person it keeps by for as long
// as its word is up, unless they speak to it first (see yieldErrandTo). With no way to them though they are near, it
// says so to whoever sent it. And with no idea where they are, it says that, or, the likelier the more curious it is,
// looks about for them a while first (see continueSearching).
function continueTelling(b: PetBehavior, s: PetSurroundings, task: PetTask): boolean
{
    const now = s.now;
    const person = s.people.find(them => them.objectId == task.targetId);
    const pet = s.pets.find(other => other.objectId == task.targetId);
    const at = person?.at ?? pet?.at ?? ((s.objectById[task.targetId] == undefined) ? undefined : task.at);
    const name = task.told?.name ?? "";
    if (b.action != A.Seek)
        setAction(b, now, A.Seek, task.targetId);
    if (task.way == undefined)
    {
        task.way = judgeTellWay(b, s, at);
        if (task.way == "lost" && Math.random() < PET_SEARCH_CHANCE_BY_CURIOSITY[b.identity.traits.curiosity])
        {
            task.way = "searching";
            task.searchUntil = now + PET_SEARCH_MS;
            speak(b, now, PetLineMap.pickCueLine("tellSearch", name), task.personObjectId);
        }
    }
    if (task.way == "searching" && continueSearching(b, s, task, at))
        return true;
    // (Gone since, or not come up to in all its time.)
    if (task.way == "open" && !task.said && (at == undefined || now >= task.until))
        task.way = (at == undefined) ? "lost" : "closed";
    if (task.way == "open")
    {
        if (at == undefined || now >= task.until)
            return false;
        task.arrived = task.arrived || isNear(b, at);
        if (task.arrived && !task.said)
        {
            task.said = true;
            speak(b, now, {text: task.remark, mood: 0}, person?.objectId ?? "");
            task.until = (person != undefined) ? b.bubbleUntil
                : b.sayingUntil + Math.max(PET_TASK_STAY_MS, PetBehaviorUtil.getReadTime(task.told?.answer ?? ""));
        }
        return keepBy(b, s, task, at);
    }
    if (!task.said)
    {
        task.said = true;
        setPath(b, [], b.speed);
        const cue = (task.way == "closed") ? "tellClosed" : (task.searchUntil > 0) ? "tellNotFound" : "tellLost";
        speak(b, now, PetLineMap.pickCueLine(cue, name), task.personObjectId);
    }
    const asker = s.people.find(them => them.objectId == task.personObjectId);
    b.standFacing = ((asker == undefined) ? undefined : getFacingToward(b.at, asker.at)) ?? b.standFacing;
    return now < b.sayingUntil;
}

// Looking about for whoever it is to tell something: off to somewhere near, at random, and from there another look at
// whether it can go to them, again and again until it can, or finds that no way leads to them, or its time for looking
// is up. Whether it looks on.
function continueSearching(b: PetBehavior, s: PetSurroundings, task: PetTask, at: Vec3 | undefined): boolean
{
    const now = s.now;
    if (now >= task.searchUntil)
    {
        task.way = "lost";
        return false;
    }
    if (b.path.length > 0 && !b.stuck)
        return true;
    if (task.goal != undefined)
    {
        task.goal = undefined;
        task.nextMoveAt = now + SEARCH_LOOK_MS;
        task.way = judgeTellWay(b, s, at);
        if (task.way != "lost")
            return false;
        task.way = "searching";
    }
    if (now < task.nextMoveAt)
        return true;
    task.nextMoveAt = now + PET_TASK_RETRY_MS;
    const reach = findReach(b, s, SEARCH_REACH);
    const places = (reach?.vertices ?? []).filter(vertex => {
        const place = VoxelPathUtil.toWorld(vertex);
        return getSpan(place, b.at) >= MIN_WANDER_DISTANCE && isRoomy(s, place);
    });
    if (reach != undefined && places.length > 0)
    {
        const goal = places[Math.floor(Math.random() * places.length)];
        task.goal = VoxelPathUtil.toWorld(goal);
        walkAlong(b, s, reach, goal, PET_TASK_SPEED);
    }
    return true;
}

// Whether it can go to someone it is to tell something, who stands there (see ChatTellUtil): by the ways it walks.
function judgeTellWay(b: PetBehavior, s: PetSurroundings, to: Vec3 | undefined): ChatTellWay
{
    return ChatTellUtil.judge(s.voxels, b.at, to, PET_WALKER, ObjectObstacleUtil.getClearance(s.objectById));
}

// Whoever it has told what it was sent with now speaks to it, or types it a line: the talk is theirs, and its errand is
// done.
function yieldErrandTo(b: PetBehavior, personObjectId: string): void
{
    const task = b.task;
    if (task != undefined && task.kind == ChatTaskKindEnumMap.Tell && task.said && task.targetId == personObjectId)
        b.task = undefined;
}

// Stands turned to a helper or another pet that has come up to it with a word, wherever a pet has got to since, and
// says its word back once it is due, its own last words read. Whether it goes on: until that word has been read, or
// it was kept from saying it too long.
function continueVisit(b: PetBehavior, s: PetSurroundings, visit: NonNullable<PetBehavior["visit"]>): boolean
{
    const now = s.now;
    if (now >= visit.until)
        return false;
    const at = s.pets.find(pet => pet.objectId == visit.byId)?.at ?? visit.at;
    b.standFacing = getFacingToward(b.at, at) ?? b.standFacing;
    if (!visit.said && now >= visit.due && now >= b.sayingUntil)
    {
        visit.said = true;
        speak(b, now, visit.line);
        visit.until = b.sayingUntil;
    }
    return true;
}

// Keeping to whoever asked, wherever they go; its time up, it stands, excuses itself, and is done once that has been
// read.
function continueFollowing(b: PetBehavior, s: PetSurroundings, task: PetTask, asker: PetPersonSighting): boolean
{
    const now = s.now;
    if (b.action != A.Follow)
        setAction(b, now, A.Follow, asker.objectId);
    if (now < task.until)
        return keepBy(b, s, task, asker.at);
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
function keepBy(b: PetBehavior, s: PetSurroundings, task: PetTask, at: Vec3): boolean
{
    if (s.now < task.nextMoveAt)
        b.standFacing = getFacingToward(b.at, at) ?? b.standFacing;
    else if (!keepNear(b, s, at, PET_TASK_SPEED))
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

function remarkOnPerson(b: PetBehavior, s: PetSurroundings, person: PetPersonSighting): void
{
    const line = PetLineMap.pickPersonRemark(isOwner(b, person.userID), person.name, hasOwner(b));
    if (line == undefined)
        return;
    setAction(b, s.now, A.PersonRemark, person.objectId);
    b.standFacing = getFacingToward(b.at, person.at);
    speak(b, s.now, line, person.objectId);
    b.actionUntil = b.sayingUntil;
}

// Goes to say a word on what someone has just built, with a smile, or a little sadly on what they have taken away:
// beside it as whoever built it watches it, out of their way, if it finds a way there (see findEditView); else where it
// is.
function remarkOnEdit(b: PetBehavior, s: PetSurroundings, edit: NonNullable<PetBehavior["pendingEdit"]>): void
{
    const line = PetLineMap.pickEditRemark(edit.kind, hasOwner(b));
    b.pendingEdit = undefined;
    if (line == undefined)
        return;
    setAction(b, s.now, A.EditRemark);
    const site = b.editSites[edit.byUserID];
    if (site != undefined)
        ++site.reactions;
    b.nextEditRemarkAt = s.now + EDIT_REMARK_INTERVAL_MS;
    b.editVisit = {at: {...edit.at}, line: {text: line.text, mood: isTakenAway(edit.kind) ? -1 : 1},
        until: s.now + EDIT_VISIT_MS};
    const view = findEditView(b, s, edit);
    if (view != undefined)
        walkAlong(b, s, view.reach, view.vertex, EDIT_VISIT_SPEED);
    continueEditVisit(b, s);
}

// On its way to say its word on what was built: once there, or having taken too long to get there, it turns to it, and
// then says it.
function continueEditVisit(b: PetBehavior, s: PetSurroundings): void
{
    const visit = b.editVisit!;
    const late = s.now >= visit.until;
    if (b.path.length > 0 && !b.stuck && !late)
        return;
    if (b.path.length > 0)
        setPath(b, [], b.speed);
    b.standFacing = getFacingToward(b.at, visit.at) ?? b.standFacing;
    if (!late && b.standFacing != undefined && Math.abs(NpcFacingUtil.getTurn(b.facing, b.standFacing)) > PET_MAX_DEGREES_OFF_WAY)
        return;
    b.editVisit = undefined;
    speak(b, s.now, visit.line);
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

// Whether it may react to what anyone builds, or go on doing so (see PET_MAX_EDIT_REACTORS): with fewer other pets at it,
// as they show; or, of more that took to it at once, being one of the first so many by their ids.
function mayReactToEdits(b: PetBehavior, s: PetSurroundings): boolean
{
    const others = s.pets.filter(pet => isReactingToEdits(pet.shown.action)).map(pet => pet.objectId);
    return others.length < PET_MAX_EDIT_REACTORS
        || (isReactingToEdits(b.action) && others.filter(id => id < b.objectId).length < PET_MAX_EDIT_REACTORS);
}

function isReactingToEdits(action: PetAction): boolean
{
    return action == A.Watch || action == A.EditRemark;
}

// Whether what someone did took something away, which a pet is a little sad to see.
function isTakenAway(kind: PetEditKind): boolean
{
    return kind == "blockRemoved" || kind == "objectRemoved";
}

// Keeping to someone building, it goes to see what they last built, and watches them at it (see continueWatch).
function startWatch(b: PetBehavior, s: PetSurroundings, companion: PetCompanion): void
{
    setAction(b, s.now, A.Watch, companion.objectId);
    b.pendingEdit = undefined;
    b.watch = {userID: companion.userID, arrived: false, approaching: false, placed: false, seenAt: s.now,
        nextMoveAt: s.now, nextReactionAt: s.now, nextWordAt: s.now, rompUntil: 0, rompFrom: {...b.at}};
    continueWatch(b, s, companion);
}

// Watching someone build: where it sees what they last built, out of their way (see findEditView), it stands turned to
// it, has a word for it as it first comes, and reacts to each thing they do after (see reactToEdit); and as they build
// out of its sight, or come to build too near it, or turn to watch it along a line through where it stands, it goes to
// watch from elsewhere. Its last reaction to them (see PET_EDIT_REACTION_LIMIT) it only sees out. Whether it goes on: for
// as long as it keeps to them, and they build.
function continueWatch(b: PetBehavior, s: PetSurroundings, companion: PetCompanion | undefined): boolean
{
    const watch = b.watch;
    const site = (watch == undefined) ? undefined : getLiveSite(b, s.now, watch.userID);
    if (watch == undefined || site == undefined || companion?.building != true || companion.userID != watch.userID)
        return false;
    const now = s.now;
    if (now < watch.rompUntil)
    {
        if (b.path.length == 0 || b.stuck)
            runAboutForJoy(b, s, watch.rompFrom, WATCH_ROMP_REACH);
        return true;
    }
    if (countReactions(b, now, watch.userID) >= PET_EDIT_REACTION_LIMIT)
        return true;
    // On its way: from afar, only until it is near enough to see where to watch from.
    if (b.path.length > 0 && !b.stuck)
    {
        if (!watch.approaching || flatDistance(b.at, site.at) > EDIT_NOTICE_DISTANCE)
            return true;
        setPath(b, [], b.speed);
        watch.approaching = false;
        watch.nextMoveAt = now;
    }
    if ((!watch.placed || !canWatchFrom(b, s, b.at, site)) && now >= watch.nextMoveAt)
    {
        watch.nextMoveAt = now + WATCH_MOVE_MS;
        if (goToWatch(b, s, site))
            return true;
        watch.placed = true;
    }
    b.standFacing = getFacingToward(b.at, site.at) ?? b.standFacing;
    if (b.standFacing != undefined && Math.abs(NpcFacingUtil.getTurn(b.facing, b.standFacing)) > PET_MAX_DEGREES_OFF_WAY)
        return true;
    if (!watch.arrived)
    {
        watch.arrived = true;
        watch.seenAt = site.lastAt;
        ++site.reactions;
        cheerOn(b, s, site);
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
// a word now and then, as often, else a sad look. Each counts as a reaction (see PET_EDIT_REACTION_LIMIT), but for only
// turning to it, and for a hop or a sad look that merely goes on.
function reactToEdit(b: PetBehavior, s: PetSurroundings, site: PetEditSite): void
{
    const now = s.now;
    const watch = b.watch!;
    let draw = Math.random();
    if (isTakenAway(site.kind))
    {
        if (draw < WATCH_SHARES.word && now >= watch.nextWordAt && now >= b.sayingUntil)
            cheerOn(b, s, site);
        else if (!feelSad(b, now))
            return;
    }
    else if ((draw -= WATCH_SHARES.word) < 0)
    {
        if (now >= watch.nextWordAt && now >= b.sayingUntil)
            cheerOn(b, s, site);
        else if (!hopForJoy(b, now))
            return;
    }
    else if ((draw -= WATCH_SHARES.hop) < 0)
    {
        if (!hopForJoy(b, now))
            return;
    }
    else if ((draw -= WATCH_SHARES.start) < 0)
        b.startledUntil = now + STARTLED_MS;
    else if ((draw -= WATCH_SHARES.romp) < 0)
    {
        watch.rompUntil = now + randomBetween(WATCH_ROMP_MS);
        watch.rompFrom = {...b.at};
        b.joyUntil = watch.rompUntil;
        feelGlad(b, watch.rompUntil);
    }
    else
        return;
    ++site.reactions;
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

// A hop or two for joy where it stands, glad. Whether it wasn't hopping already.
function hopForJoy(b: PetBehavior, now: number): boolean
{
    b.joyUntil = Math.max(b.joyUntil, now + randomBetween(WATCH_HOP_MS));
    feelGlad(b, b.joyUntil);
    return !b.excited;
}

// Its face glad until then, and a while after.
function feelGlad(b: PetBehavior, until: number): void
{
    b.mood = 1;
    b.moodUntil = Math.max(b.moodUntil, until + randomBetween(PET_MOOD_LINGER_MS));
}

// Its face sad for a while from now, its hopping for joy over. Whether it didn't look sad already.
function feelSad(b: PetBehavior, now: number): boolean
{
    b.mood = -1;
    b.moodUntil = Math.max(b.moodUntil, now + randomBetween(PET_MOOD_LINGER_MS));
    b.joyUntil = 0;
    return b.expression != FaceExpressionEnumMap.Sad;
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

// Something placed near it, in its sight, that pets have a word for: any of them.
function findThingToRemarkOn(b: PetBehavior, s: PetSurroundings): AddObjectSignal | undefined
{
    const eyes = {x: b.at.x, y: b.at.y + HEAD_HEIGHT, z: b.at.z};
    const things: AddObjectSignal[] = [];
    for (const objectId in s.objectById)
    {
        const obj = s.objectById[objectId];
        const {pos} = obj.transform;
        if (Math.hypot(pos.x - b.at.x, pos.y - eyes.y, pos.z - b.at.z) > REMARK_DISTANCE
            || !PetLineMap.hasObjectRemark(ObjectTypeConfigMap.getConfigByIndex(obj.objectTypeIndex).objectType))
        {
            continue;
        }
        // Looked at a little way off the face it rests on, which would otherwise hide it.
        const point = {x: pos.x + 0.1 * obj.transform.dir.x, y: pos.y + 0.1 * obj.transform.dir.y,
            z: pos.z + 0.1 * obj.transform.dir.z};
        if (VoxelQueryUtil.isLineClear(s.voxels, eyes, point))
            things.push(obj);
    }
    return things[Math.floor(Math.random() * things.length)];
}

function remarkOnThing(b: PetBehavior, s: PetSurroundings, thing: AddObjectSignal): void
{
    const line = PetLineMap.pickObjectRemark(ObjectTypeConfigMap.getConfigByIndex(thing.objectTypeIndex).objectType,
        hasOwner(b), thing.metadata[ObjectMetadataKeyEnumMap.ImagePath]?.str);
    if (line == undefined)
        return;
    setAction(b, s.now, A.ObjectRemark, thing.objectId);
    b.standFacing = getFacingToward(b.at, thing.transform.pos);
    speak(b, s.now, line);
    b.actionUntil = b.sayingUntil;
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
// it has the floor to back over; once there, or that far from it, it stands again.
function keepTalkSpace(b: PetBehavior, s: PetSurroundings, partner: PetSighting): void
{
    const distance = flatDistance(partner.at, b.at);
    // (Two on one spot part by their ids.)
    const away = (distance > 1e-6) ? {x: (b.at.x - partner.at.x) / distance, z: (b.at.z - partner.at.z) / distance}
        : {x: (b.objectId < partner.objectId) ? 1 : -1, z: 0};
    const to = {x: partner.at.x + away.x * PET_TALK_SPACE, y: b.at.y, z: partner.at.z + away.z * PET_TALK_SPACE};
    const tooNear = onSameFloor(partner.at, b.at) && distance < (b.backingOff ? PET_TALK_SPACE : PET_TALK_MIN_SPACE)
        && flatDistance(b.at, to) > REACHED_DISTANCE;
    if (tooNear && canWalkStraightTo(b, s, to))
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
    speak(b, now, PetLineMap.vary(line));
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

// Whom it goes and presses up against, of those near it playing: whoever it keeps to; and else its owner most often
// (see PET_OWNER_PREFERENCE), or anyone else.
function pickPersonToHug(b: PetBehavior, s: PetSurroundings, companion: PetCompanion | undefined):
    PetPersonSighting | undefined
{
    const near = s.people.filter(person => person.playing && flatDistance(person.at, b.at) <= HUG_SIGHT
        && onSameFloor(person.at, b.at));
    const kept = near.find(person => person.userID == companion?.userID);
    if (kept != undefined)
        return kept;
    const owner = near.find(person => isOwner(b, person.userID));
    const others = near.filter(person => person != owner);
    if (owner != undefined && (others.length == 0 || Math.random() < PET_OWNER_PREFERENCE))
        return owner;
    return others[Math.floor(Math.random() * others.length)];
}

// Goes up to them, wherever they go on its floor, and once there keeps by them for a while (see keepNear); not once they
// are out of play. Whether it goes on. Asked for (task), it comes from however far, on whatever floor, with the word its
// answer gave it for that, said once, however often something takes it from them.
function continueHug(b: PetBehavior, s: PetSurroundings, task?: PetTask): boolean
{
    const now = s.now;
    const hugged = findHugged(b, s, task);
    if (hugged == undefined || (b.pressUntil > 0 && now >= b.pressUntil)
        || (task == undefined && (flatDistance(hugged.at, b.at) > HUG_BREAK_DISTANCE || !onSameFloor(hugged.at, b.at))))
    {
        return false;
    }
    if (b.pressUntil == 0 && isNear(b, hugged.at))
    {
        b.pressUntil = now + randomBetween(PRESS_MS);
        if (task?.said != true)
        {
            speak(b, now, (task != undefined && task.remark.length > 0) ? {text: task.remark, mood: 1}
                : PetLineMap.pickCueLine("hug"), hugged.personObjectId);
        }
        if (task != undefined)
            task.said = true;
        b.moodUntil = Math.max(b.moodUntil, b.pressUntil + randomBetween(PET_MOOD_LINGER_MS));
    }
    return (b.pressUntil > 0) ? keepNear(b, s, hugged.at, PRESS_SPEED) : approach(b, s, hugged.at, HUG_SPEED);
}

// Whom it hugs, where they are now: a person in play, by their player's object; or, named by the line that asked for
// the hug (see ChatSceneUtil.toTask), another pet that lives, or a helper, where it stood.
function findHugged(b: PetBehavior, s: PetSurroundings, task: PetTask | undefined):
    {at: Vec3, personObjectId: string} | undefined
{
    const person = s.people.find(them => them.objectId == b.targetId);
    if (person != undefined)
        return person.playing ? {at: person.at, personObjectId: person.objectId} : undefined;
    const pet = s.pets.find(other => other.objectId == b.targetId);
    if (pet != undefined)
        return (pet.shown.action == A.Dead) ? undefined : {at: pet.at, personObjectId: ""};
    return (task?.at == undefined || task.targetId != b.targetId || s.objectById[b.targetId] == undefined) ? undefined
        : {at: task.at, personObjectId: ""};
}

// A happy moment, whatever it is at until then: now and then, the oftener the more sociable it is, it sets it romping
// about for joy as soon as it is free to after that (see PET_ROMP_CHANCE_BY_SOCIABILITY).
function gladden(b: PetBehavior, until: number): void
{
    if (Math.random() < PET_ROMP_CHANCE_BY_SOCIABILITY[b.identity.traits.sociability])
        b.gleeUntil = until + GLEE_MS;
}

// Off on a romp, running about for joy a while near where it is, hopping, glad, its words to anyone put away as it turns
// from them; or, for joy at the rain or snow, about a place that comes down on, keeping to where it does, with a word on
// it. Whether it found anywhere to run to.
function startRomp(b: PetBehavior, s: PetSurroundings, weatherAt?: Vec3): boolean
{
    setAction(b, s.now, A.Romp);
    b.actionUntil = s.now + randomBetween(ROMP_MS);
    b.rompFrom = {...(weatherAt ?? b.at)};
    b.rompInWeather = weatherAt != undefined;
    if (!runAboutForJoy(b, s, b.rompFrom, ROMP_REACH))
    {
        endAction(b, s.now);
        return false;
    }
    if (b.addressee.length > 0)
        hush(b);
    if ((b.rompInWeather || Math.random() < ROMP_WORDS_CHANCE) && s.now >= b.sayingUntil)
    {
        const line = b.rompInWeather ? pickWeatherLine(b, s) : PetLineMap.pickCueLine("romp");
        if (line != undefined)
            speak(b, s.now, line);
    }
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
// by a pet it hates, nor in the way of anyone building (see isOutOfTheWay), nor where a wind lifts it, nor, on a romp in
// the rain or snow, where none comes down. Whether it found one.
function runAboutForJoy(b: PetBehavior, s: PetSurroundings, from: Vec3, reach: number): boolean
{
    const passes = (place: Vec3) => onSameFloor(place, b.at) && flatDistance(place, from) <= reach
        && flatDistance(place, b.at) >= MIN_ROMP_RUN && isRoomy(s, place) && !isNearHated(b, s, place)
        && isOutOfTheWay(b, s.now, place) && (!b.rompInWeather || isUnderWeather(s, place));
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
// empty; one after the other, if both. Never while its other words are still being read, nor an answer of its own up.
function sayNeeds(b: PetBehavior, now: number): void
{
    const dying = PetBehaviorUtil.isDying(b);
    const powerless = PetBehaviorUtil.isPowerless(b);
    const engaged = b.tone == PetSpeechToneEnumMap.Answer
        || (b.tone == PetSpeechToneEnumMap.Normal && now < b.sayingUntil);
    if (!(dying || powerless) || now < b.nextNeedWordsAt || b.action == A.Sleep || (engaged && !powerless))
        return;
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

// In a fright or a fight by what it is at, or what a talk keeps it from (see holdOff), or by being set on; else just
// woken to talk, or none of these.
function getUpset(b: PetBehavior, attacked: boolean): PetUpset
{
    const U = PetUpsetEnumMap;
    const heldFrom = (b.action == A.Chat) ? b.heldFrom : undefined;
    if (b.action == A.Panic || b.action == A.Flee || heldFrom == A.Panic || heldFrom == A.Flee)
        return U.Fright;
    if (b.action == A.Attack || heldFrom == A.Attack || attacked)
        return U.Fight;
    return (heldFrom == A.Sleep) ? U.Woken : U.None;
}

// The face it shows: a start first; then its panic, its sleep (its eyes shut, whatever else it feels), an attack and
// shying away from a fright; then the face its last line was said with, while that lasts; then, turned to someone
// amid a fright or a fight, that; then its anger, and the mood of what it says or does; and with nothing of the kind,
// sadness in spells once its health is poor.
function getExpression(b: PetBehavior, now: number): number
{
    const E = FaceExpressionEnumMap;
    if (now < b.startledUntil)
        return E.Surprised;
    if (b.action == A.Panic)
        return E.Panicked;
    if (b.action == A.Sleep)
        return E.Asleep;
    if (b.action == A.Attack)
        return E.Angry;
    if (b.action == A.Shy)
        return E.Scared;
    const feeling = b.feeling;
    if (feeling != undefined && (now < feeling.until || (feeling.task != undefined && feeling.task === b.task)))
        return feeling.expression;
    if (b.action == A.Chat && b.upset == PetUpsetEnumMap.Fright)
        return E.Scared;
    if (b.needs.anger >= ANGRY_AT || (b.action == A.Chat && b.upset == PetUpsetEnumMap.Fight))
        return E.Angry;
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

// Whether it has nothing on that a new thing to do would cut short.
function isFree(b: PetBehavior): boolean
{
    return b.action == A.Idle || b.action == A.Wander;
}

// Whether it is in a hurry at what it does: in a fight, a fright, a romp or a game, or keeping away from someone.
function isHurried(action: PetAction): boolean
{
    return action == A.Attack || action == A.Panic || action == A.Flee || action == A.Shy || action == A.Romp
        || isGame(action) || action == A.Avoid;
}

function setAction(b: PetBehavior, now: number, action: number, targetId: string = ""): void
{
    if (action != A.Chat)
    {
        b.talkHeldUntil = 0;
        b.reply = undefined;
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
    b.standFacing = undefined;
    b.editVisit = undefined;
    if (action != A.Watch)
        b.watch = undefined;
    if (action != A.Romp)
    {
        b.rompFrom = undefined;
        b.rompInWeather = false;
    }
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

// Likewise after one of its idle doings, none of which it then begins of its own accord for a while. Its face keeps the
// mood that went with it a while longer.
function endIdleDoing(b: PetBehavior, now: number): void
{
    endAction(b, now);
    b.quietUntil = now + randomBetween(QUIET_MS);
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
// leaving it up a good while after (see BUBBLE_READS), its face in the line's mood (or the face it is said with)
// meanwhile, and a while after it has been read; at a glad one, now and then hopping for joy (see
// PET_JOY_HOP_CHANCE_BY_SOCIABILITY).
function speak(b: PetBehavior, now: number, line: PetLine, addressee: string = ""): void
{
    const readTime = PetBehaviorUtil.getReadTime(line.text);
    b.saying = line.text;
    b.addressee = addressee;
    b.tone = PetSpeechToneEnumMap.Normal;
    b.sayingUntil = now + readTime;
    b.bubbleUntil = now + Math.max(BUBBLE_READS * readTime, PLAYER_MESSAGE_EXPIRATION_MS);
    b.mood = line.mood;
    b.moodUntil = b.sayingUntil + randomBetween(PET_MOOD_LINGER_MS);
    // What it says about what an answer set it about keeps the face that answer was said with.
    if (line.face != undefined)
        b.feeling = {expression: line.face, until: b.moodUntil, task: undefined};
    else if (b.feeling?.task == undefined || b.feeling.task !== b.task)
        b.feeling = undefined;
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

// The share of its pace it goes at: out of battery, PET_POWERLESS_PACE; and else as slowed for whoever faces it (see
// PetBehavior.facedPace), but not leading someone, who faces it all the way.
function getPace(b: PetBehavior): number
{
    if (PetBehaviorUtil.isPowerless(b))
        return PET_POWERLESS_PACE;
    return (b.action == A.Lead) ? 1 : b.facedPace;
}

// A way it has got nowhere along for a while is given up, and at once one that now leads over an edge (the floor ahead
// gone, or itself thrown onto another one); and whatever it was on told so (see PetBehavior.stuck).
function trackProgress(b: PetBehavior, s: PetSurroundings): void
{
    const gotOn = b.path.length == 0 || flatDistance(b.at, b.progressFrom) >= PROGRESS_DISTANCE
        || Math.abs(b.at.y - b.progressFrom.y) >= PROGRESS_DISTANCE;
    if (gotOn)
    {
        b.progressFrom = {...b.at};
        b.progressAt = s.now;
    }
    const patience = STUCK_MS / getPace(b);
    if ((gotOn || s.now - b.progressAt < patience) && !PetBodyUtil.leadsOverEdge(s.voxels, b.at, b.path))
        return;
    setPath(b, [], b.speed);
    b.stuck = true;
    b.progressAt = s.now;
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
