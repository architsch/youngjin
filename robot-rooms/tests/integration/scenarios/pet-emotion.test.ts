/**
 * Integration tests: a pet's emotions wherever it is played (PetEmotionUtil, PetBehaviorUtil), driven directly over an
 * open floor with whoever is about it stood in for: the emotion its needs leave it in, shown to the room; its sadness,
 * which dies down and grows under attack by its nature; and the cry it has once it is sad enough: the four ways of it,
 * each as often as its nature weighs it and only with whom or where to go to, whom it clings to and confides in, where
 * it goes to cry by itself or out loud and the way it turns there, what it says and to whom, how long it lasts, what it
 * takes off its sadness and how long before another, what comes before it, what breaks it off, and the word of comfort
 * a pet has for one come to it in tears. And what the things about it stir in it (PetTasteUtil, PetThemeUtil): how a pet
 * of a sign and nature takes what a thing shows, the table that says what each picture and type of thing shows, and
 * what the things it sees near it, a pet it loves and one it hates do to its anger, its horror, its sadness and its
 * tiredness. And its fights with a pet it hates: when it sets on one, how long it then keeps the peace, what a fight it
 * sees or runs from puts off, and how often a brawl frightens whoever sees it. And what it says by how it feels
 * (PetLineMap): the chat it begins, its word to someone and its word on a thing, each of the emotion it is in or of
 * what the thing stirs in it, with the interjections of that emotion; and what it then does about the thing: which
 * thing its word is on, how often it does anything, each thing it does, the times it gives way to one unprompted, how
 * soon after a doing its next word is due, and what whoever it keeps to has it do first: go after them, or stroll back
 * within its leash of them.
 * And what an answer of its own does to what it feels: the need each change moves and by how much for its nature, the
 * face that shows it, how slowly a need so roused then dies down, and whom it is cross with for a while, and how that
 * shows.
 */
import fs from "fs";
import path from "path";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fc from "fast-check";
import { PET_LINES } from "../../../src/server/agent/data/petLines";
import { PET_PICTURE_THEMES, PET_THEMES, UNFELT_KEYWORDS, UNSPOKEN_KEYWORDS }
    from "../../../src/server/agent/data/petThemes";
import PetThemeUtil from "../../../src/server/agent/util/petThemeUtil";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import PetLineMap, { CLOSER_CHANCE, CLOSERS, OPENER_CHANCE, OPENERS, PET_EMOTION_TOPIC_RADIX, PET_NAME_SLOT,
    PET_THING_SLOT, READING_REMARK_CHANCE, READING_TALK_CHANCE, THEME_LINE_WEIGHT, TYPE_LINE_WEIGHT }
    from "../../../src/shared/object/maps/petLineMap";
import PetThemeMap from "../../../src/shared/object/maps/petThemeMap";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { FaceExpressionEnumMap } from "../../../src/shared/object/types/faceExpression";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import { CANVAS_IMAGE_SUBFOLDER } from "../../../src/shared/object/types/objectTypeConfig/canvasObjectTypeConfig";
import { PetActionEnumMap } from "../../../src/shared/object/types/petAction";
import PetBehavior from "../../../src/shared/object/types/petBehavior";
import { PetCryStyle } from "../../../src/shared/object/types/petCryStyle";
import { PetCue } from "../../../src/shared/object/types/petCue";
import { PetEmotion, PetEmotionEnumMap } from "../../../src/shared/object/types/petEmotion";
import { PetEmotionShift, PetEmotionShiftEnumMap } from "../../../src/shared/object/types/petEmotionShift";
import PetIdentity from "../../../src/shared/object/types/petIdentity";
import { PetInjectionEnumMap } from "../../../src/shared/object/types/petInjection";
import PetLine from "../../../src/shared/object/types/petLine";
import PetLineData from "../../../src/shared/object/types/petLineData";
import PetNeeds from "../../../src/shared/object/types/petNeeds";
import PetPersonSighting from "../../../src/shared/object/types/petPersonSighting";
import PetShownState from "../../../src/shared/object/types/petShownState";
import PetSighting from "../../../src/shared/object/types/petSighting";
import PetSurroundings from "../../../src/shared/object/types/petSurroundings";
import PetTheme from "../../../src/shared/object/types/petTheme";
import PetThemeData from "../../../src/shared/object/types/petThemeData";
import PetThingFeeling from "../../../src/shared/object/types/petThingFeeling";
import PetTraits from "../../../src/shared/object/types/petTraits";
import { PetUpsetEnumMap } from "../../../src/shared/object/types/petUpset";
import NpcFacingUtil from "../../../src/shared/object/util/npcFacingUtil";
import PetAffinityUtil from "../../../src/shared/object/util/petAffinityUtil";
import PetBehaviorUtil, { ATTACK_ANGER, ATTACK_CHANCE, ATTACK_COOLDOWN_MS, ATTACK_SIGHT, ATTACKED_SADNESS_RATE,
    BORED_FATIGUE_SCALE,
    COUNTER_CHANCE_BY_AGGRESSIVENESS, CROSS_MS, CRY_COOLDOWN_MS, CRY_CUES, CRY_MS, CRY_REACH, CRY_RELIEF, CRY_SADNESS,
    CRY_SOLITUDE, CRY_SPEED, CRY_TRAVEL_MS, CRY_WORDS_GAP_MS, CUDDLE_HOP_SHARE, CUDDLE_MS, CUDDLE_TRAVEL_MS,
    EMOTION_ACT_INTERVAL_MS, EMOTION_SPENT_MS, FEEL_DISTANCE, FEEL_PULL_CAP, FEEL_SCAN_MS, FIGHT_SEEN_PEACE_MS, FLEE_MS,
    GLAD_CALM, HATED_ANGER_RATE, HEAD_HEIGHT, HIT_DISTANCE, HUG_SPEED, LULL_MS, MIN_WANDER_DISTANCE, MOAN_RELIEF, MOPE_MS,
    OBJECT_ANGER_CAP, OBJECT_ANGER_RATE, OBJECT_HORROR_CAP, OBJECT_HORROR_RATE, OBJECT_SADNESS_RATE, PERSON_SPACE,
    PET_APPROACH_DISTANCE,
    PET_APPROACH_SLACK, PET_ATTACK_FRIGHT, PET_ATTACK_REACH, PET_CHARGE_STOP_DISTANCE, PET_EDIT_KEEP_OFF,
    PET_EDIT_REACTION_MS, PET_EDIT_SITE_LAPSE_MS, PET_FRIGHT_RADIUS_BY_BRAVERY, PET_LEASH_BY_DEPENDENCE, PET_LEASH_SLACK, PET_PANIC_START, PET_REACTION_MS,
    PET_REPLY_KEEP_MS, PET_ROMP_CHANCE_BY_SOCIABILITY, PET_SHY_MS, PET_START_MS, PLEASANT_CALM, REACHED_DISTANCE,
    REACTION_CHANCE, REACTION_HEIGHT, REACTION_TUNE_SCALE, REMARK_DISTANCE, REPLY_LINGER_DECAY, REPLY_LINGER_MS,
    SAD_THING_CRY_SHARE, SADNESS_DECAY, SAME_FLOOR_HEIGHT, SLEEP_AT, STIR_WEIGHT, STRIKE_MS, STRIKE_RELIEF,
    TALK_DISTANCE, TOP_LEVEL as TOP_TRAIT_LEVEL, TUNE_WEIGHT, WANDER_REACH }
    from "../../../src/shared/object/util/petBehaviorUtil";
import { PET_WALKER } from "../../../src/shared/object/util/petBodyUtil";
import PetEmotionUtil, { ANGER_GAIN_BY_AGGRESSIVENESS, ANGRY_AT, BOREDOM_BY_CURIOSITY, CRY_STYLE_BASE, CRY_STYLE_PEAK,
    FLEE_HORROR, GLAD_BELOW, HORROR_GAIN_BY_BRAVERY, MIDDLE_LEVEL, REPLY_SHIFT, SAD_AT, SADNESS_GAIN_BY_AGGRESSIVENESS,
    SADNESS_GAIN_BY_BRAVERY, SLEEPY_AT } from "../../../src/shared/object/util/petEmotionUtil";
import PetIdentityUtil, { PET_TRAIT_LEVELS } from "../../../src/shared/object/util/petIdentityUtil";
import PetNeedsUtil from "../../../src/shared/object/util/petNeedsUtil";
import PetShownStateUtil from "../../../src/shared/object/util/petShownStateUtil";
import PetTasteUtil, { STRONG_TASTE, TASTE, TASTE_LUCK_WEIGHT, TASTE_SIGN_WEIGHT }
    from "../../../src/shared/object/util/petTasteUtil";
import PetZodiacUtil, { NUM_ZODIAC_SIGNS } from "../../../src/shared/object/util/petZodiacUtil";
import Vec3 from "../../../src/shared/math/types/vec3";
import { COLLISION_LAYER_HEIGHT, MAX_ROOM_X, MAX_ROOM_Z, NUM_COLLISION_LAYERS, NUM_VOXEL_COLS, PET_MESSAGE_MAX_LENGTH,
    VOXEL_CELL_SIZE } from "../../../src/shared/system/sharedConstants";
import Voxel from "../../../src/shared/voxel/types/voxel";
import VoxelGrid from "../../../src/shared/voxel/types/voxelGrid";
import { drawsAbout, evenDraws, holdDraw } from "../helpers/randomDraws";

const A = PetActionEnumMap;
const E = PetEmotionEnumMap;
const F = FaceExpressionEnumMap;
const U = PetUpsetEnumMap;
const BEAT_SECONDS = 0.2;
const BEAT_MS = 1000 * BEAT_SECONDS;
const STEPS_A_BEAT = 10;
// By when a pet has surely taken in what was said to it or what it saw, and what startled it, in seconds: the longest
// it takes, and a beat.
const REACTION_SECONDS = Math.max(...PET_REACTION_MS) / 1000 + BEAT_SECONDS;
const START_SECONDS = Math.max(...PET_START_MS) / 1000 + BEAT_SECONDS;
// The longest a cry lasts once it is where it cries, and the least, in seconds.
const LONGEST_CRY_SECONDS = Math.max(...CRY_MS) / 1000;
const SHORTEST_CRY_SECONDS = Math.min(...CRY_MS) / 1000;

// Where the pet of each scene stands: the open floor of an empty room.
const PET_AT: Vec3 = {x: 14, y: 0, z: 16};
const PET_ID = "petAAAA1";
const OWNER = "an-owner";
const OWNER_USER_ID = `user-of-${OWNER}`;
const ANSWER = "I'm all right.";
const EAST = NpcFacingUtil.getDegrees({x: 1, y: 0, z: 0});
const WEST = NpcFacingUtil.getDegrees({x: -1, y: 0, z: 0});
// How near someone a pet that has come up to them is, at most: the slack it keeps of them, or as far off as it takes
// a point of its way for reached.
const NEAR = PET_APPROACH_DISTANCE + Math.max(PET_APPROACH_SLACK, REACHED_DISTANCE);
// The levels a trait of a pet in these scenes is at: as many as there are, or as the tables a pet is made by hold an
// entry for (the leash's is one of them).
const LEVELS = Math.min(PET_TRAIT_LEVELS, PET_LEASH_BY_DEPENDENCE.length);
const TOP_LEVEL = LEVELS - 1;
// The natures that lean most to each way of crying.
const CLINGING: Partial<PetTraits> = {dependence: TOP_LEVEL, sociability: 0};
const CONFIDING: Partial<PetTraits> = {dependence: TOP_LEVEL, sociability: TOP_LEVEL};
const LONE: Partial<PetTraits> = {dependence: 0, sociability: 0};
const LOUD: Partial<PetTraits> = {dependence: 0, sociability: TOP_LEVEL};
// What even the mildest of pets may hate another for, its sign and luck against it too: as little sociable as pets get,
// and unlike the pets of these scenes in how it clings to people.
const UNLIKABLE: Partial<PetTraits> = {sociability: 0, dependence: TOP_LEVEL};
const STYLES: PetCryStyle[] = ["cling", "confide", "corner", "aloud"];
// How many draws, spread evenly, a count of the ways it cries is taken over.
const DRAWS = 40;
// What a pet shows as written before pets showed their emotion: in a fight with petAAAA2, scowling, its eyes drooping,
// hopping, two cells of its battery lit, rusty, at its seventh strike.
const SHOWN_BEFORE_EMOTIONS = "&&&#$(>#8\"$!petAAAA2";
const SLIGHT_FRIGHT = {anger: 0, horror: 0, reach: 1};

type World = {voxels: Voxel[], people: PetPersonSighting[], pets: PetSighting[], things: AddObjectSignal[]};
type Said = {text: string, at: Vec3, addressee: string};
type Other = {objectId: string, identity: PetIdentity};
type Made = {at?: Vec3, facing?: number, objectId?: string, ownerUserID?: string, name?: string};

// The clock of whoever plays the pet, in milliseconds.
let now = 0;
// By when the line each pet was last seen saying is read: what tells a line said anew from one still up.
const heardUntil = new WeakMap<PetBehavior, number>();

// A room with nothing in it: every voxel open, the room's own floor under all of them.
function openGrid(): Voxel[]
{
    const voxels = VoxelGrid.createBaseGrid().voxels;
    for (const voxel of voxels)
        voxel.blockLayerMask = 0;
    return voxels;
}

// Blocks as high as the room, which no pet climbs, or so many layers high.
function fill(voxels: Voxel[], rows: [number, number], cols: [number, number], layers: number = NUM_COLLISION_LAYERS): void
{
    for (let row = rows[0]; row <= rows[1]; ++row)
        for (let col = cols[0]; col <= cols[1]; ++col)
            voxels[row * NUM_VOXEL_COLS + col].blockLayerMask = (1 << layers) - 1;
}

function east(distance: number): Vec3
{
    return {x: PET_AT.x + distance, y: PET_AT.y, z: PET_AT.z};
}

function west(distance: number): Vec3
{
    return east(-distance);
}

function person(objectId: string, at: Vec3, more: Partial<PetPersonSighting> = {}): PetPersonSighting
{
    return {userID: `user-of-${objectId}`, name: objectId, objectId, at: {...at}, playing: true, ...more};
}

function identityOf(name: string, traits: Partial<PetTraits> = {}): PetIdentity
{
    const identity = PetIdentityUtil.decode("");
    return {...identity, name, traits: {...identity.traits, ...traits}};
}

function traitsOf(traits: Partial<PetTraits> = {}): PetTraits
{
    return identityOf("", traits).traits;
}

// Other pets, of whichever signs and ids suit, each under an id of its own: as many as asked for, if there are as many.
function findOthers(count: number, suits: (other: Other) => boolean, traits: Partial<PetTraits> = {}):
    (Other | undefined)[]
{
    const found: (Other | undefined)[] = [];
    for (let i = 0; i < 200 && found.length < count; ++i)
    {
        for (let zodiac = 0; zodiac < NUM_ZODIAC_SIGNS; ++zodiac)
        {
            const other = {objectId: `petB${String(i).padStart(4, "0")}`, identity: identityOf("Mo", {...traits, zodiac})};
            if (suits(other))
            {
                found.push(other);
                break;
            }
        }
    }
    return Array.from({length: count}, (_, i) => found[i]);
}

// Another pet as one sees it: at its ease, unless it shows otherwise.
function petAt(other: Other, at: Vec3, shown: Partial<PetShownState> = {}): PetSighting
{
    return {objectId: other.objectId, ownerUserID: "someone", at: {...at}, identity: other.identity,
        shown: {...PetShownStateUtil.decode(""), ...shown}};
}

// A pet played here, as another sees it.
function sightingOf(b: PetBehavior): PetSighting
{
    return {objectId: b.objectId, ownerUserID: b.ownerUserID, at: {...b.at}, identity: b.identity,
        shown: PetBehaviorUtil.getShownState(b)};
}

function worldOf(more: Partial<World> = {}): World
{
    return {voxels: more.voxels ?? openGrid(), people: more.people ?? [], pets: more.pets ?? [],
        things: more.things ?? []};
}

function seen(world: World): PetSurroundings
{
    return {now, roomID: "a-room", voxels: world.voxels, pets: world.pets, people: world.people,
        objectById: Object.fromEntries(world.things.map(thing => [thing.objectId, thing]))};
}

// Where the eyes of a pet standing somewhere are.
function eyesOf(at: Vec3 = PET_AT): Vec3
{
    return {x: at.x, y: at.y + HEAD_HEIGHT, z: at.z};
}

// A thing placed in the room, of a type, showing a picture or none.
function thingAt(pos: Vec3, objectType: string, picture: string = "", objectId: string = `a-thing-${picture}`): AddObjectSignal
{
    return new AddObjectSignal("a-room", "someone", "Someone", ObjectTypeConfigMap.getIndexByType(objectType), objectId,
        new ObjectTransform({...pos}, {x: 0, y: 1, z: 0}, {x: 1, y: 1, z: 1}),
        (picture.length > 0) ? {[ObjectMetadataKeyEnumMap.ImagePath]: new EncodableByteString(picture)} : {});
}

// A pet as whoever plays it has it, with nothing on its mind of its own accord.
function behave(traits: Partial<PetTraits> = {}, needs: Partial<PetNeeds> = {}, made: Made = {}): PetBehavior
{
    const b = PetBehaviorUtil.create(made.objectId ?? PET_ID, made.ownerUserID ?? OWNER_USER_ID,
        identityOf(made.name ?? "Rex", traits), {...PetNeedsUtil.getFresh(), ...needs}, {...(made.at ?? PET_AT)},
        made.facing ?? 0, now);
    b.nextWanderAt = b.nextTalkAt = b.nextRemarkAt = b.nextAffectionAt = b.nextPersonRemarkAt = b.nextRompAt = b.nextPlayAt
        = b.nextEmotionActAt = Infinity;
    return b;
}

// Whatever it does next, with no time gone by.
function tick(b: PetBehavior, world: World): void
{
    PetBehaviorUtil.update(b, seen(world), 0);
    heardUntil.set(b, b.sayingUntil);
}

// A beat of the lives of pets played together, each seeing the others as they show, their bodies going where they steer
// them, as over open floor (or held where they are). What each newly says is noted, with where it stood and whom it
// said it to.
function beatAll(pets: PetBehavior[], world: World, saidBy: (b: PetBehavior) => Said[], still: boolean = false): void
{
    now += BEAT_MS;
    for (const b of pets)
    {
        PetBehaviorUtil.update(b, {...seen(world), pets: [...world.pets, ...pets.filter(other => other != b).map(sightingOf)]},
            BEAT_SECONDS);
    }
    for (const b of pets)
    {
        for (let step = 0; step < STEPS_A_BEAT && !still; ++step)
        {
            const velocity = PetBehaviorUtil.steer(b, BEAT_SECONDS / STEPS_A_BEAT);
            b.at = {x: b.at.x + velocity.x * BEAT_SECONDS / STEPS_A_BEAT, y: b.at.y,
                z: b.at.z + velocity.z * BEAT_SECONDS / STEPS_A_BEAT};
        }
        if (b.saying.length > 0 && heardUntil.get(b) != b.sayingUntil)
            saidBy(b).push({text: b.saying, at: {...b.at}, addressee: b.addressee});
        heardUntil.set(b, b.sayingUntil);
    }
}

function beat(b: PetBehavior, world: World, said: Said[], still: boolean = false): void
{
    beatAll([b], world, () => said, still);
}

// Time passes for a pet, a beat at a time (before each, what the scene does meanwhile). What it said, each line once.
function live(b: PetBehavior, world: World, seconds: number, meanwhile: () => void = () => {}): Said[]
{
    const said: Said[] = [];
    for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += BEAT_SECONDS)
    {
        meanwhile();
        beat(b, world, said);
    }
    return said;
}

// Likewise, until something is so, or for so long at most: what it said, and how long it took, in seconds.
function liveUntil(b: PetBehavior, world: World, isSo: () => boolean, maxSeconds: number,
    meanwhile: () => void = () => {}, still: boolean = false): {said: Said[], seconds: number}
{
    const said: Said[] = [];
    let seconds = 0;
    for (; seconds < maxSeconds - 1e-9 && !isSo(); seconds += BEAT_SECONDS)
    {
        meanwhile();
        beat(b, world, said, still);
    }
    return {said, seconds};
}

// A pet as sad as can be has its cry, in the way wanted of those it can now: the draw that picks the way held at one
// that gives it.
function cryAs(style: PetCryStyle, world: World, make: () => PetBehavior): PetBehavior
{
    for (const draw of evenDraws(64))
    {
        const b = make();
        b.needs.sadness = 1;
        holdDraw(draw, () => tick(b, world));
        if (b.cry?.style == style)
            return b;
    }
    throw new Error(`No draw has it cry in this way: ${style}`);
}

// How often it cries in each way, over draws spread evenly.
function countStyles(world: World, traits: Partial<PetTraits>): {[style in PetCryStyle]: number}
{
    const counts = {cling: 0, confide: 0, corner: 0, aloud: 0};
    for (const draw of evenDraws(DRAWS))
    {
        const b = behave(traits, {sadness: 1});
        holdDraw(draw, () => tick(b, world));
        ++counts[b.cry!.style];
    }
    return counts;
}

// Of the ways it can cry now, each has come up as often as its nature weighs it among them, to the draw; no other has.
function expectShares(counts: {[style in PetCryStyle]: number}, traits: Partial<PetTraits>, open: PetCryStyle[]): void
{
    const weights = PetEmotionUtil.getCryStyleWeights(traitsOf(traits));
    const total = open.reduce((sum, style) => sum + weights[style], 0);
    for (const style of STYLES)
    {
        if (open.includes(style))
            expect(Math.abs(counts[style] - DRAWS * weights[style] / total), style).toBeLessThanOrEqual(1 + 1e-9);
        else
            expect(counts[style], style).toBe(0);
    }
}

function readSeconds(text: string): number
{
    return PetBehaviorUtil.getReadTime(text) / 1000;
}

function span(a: Vec3, b: Vec3): number
{
    return Math.hypot(a.x - b.x, a.z - b.z);
}

function facingToward(from: Vec3, to: Vec3): number
{
    return NpcFacingUtil.getDegrees({x: to.x - from.x, y: 0, z: to.z - from.z});
}

function words(said: Said[]): {text: string, addressee: string}[]
{
    return said.map(({text, addressee}) => ({text, addressee}));
}

// What it shows of all that tells a pet in tears.
function tearsOf(b: PetBehavior): {action: number, expression: number, upset: number}
{
    const {action, expression, upset} = PetBehaviorUtil.getShownState(b);
    return {action, expression, upset};
}

beforeEach(() => {
    now = 1_000_000;
    PetLineMap.use(PET_LINES);
    // A word for a moment, by the moment and by whom it is said to, so that a test can tell which it was.
    vi.spyOn(PetLineMap, "pickCueLine").mockImplementation((cue: PetCue, name: string = "") =>
        ({text: `<${cue}:${name}>`, mood: 0}));
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe("a pet's emotion", () => {
    type Felt = "horror" | "anger" | "sadness" | "fatigue";
    const MARKS: [PetEmotion, Felt, number][] = [[E.Scared, "horror", FLEE_HORROR], [E.Angry, "anger", ANGRY_AT],
        [E.Sad, "sadness", SAD_AT], [E.Sleepy, "fatigue", SLEEPY_AT]];
    const needing = (needs: Partial<PetNeeds>): PetNeeds => ({...PetNeedsUtil.getFresh(), ...needs});

    it("is that of the need furthest past its mark, by how many times over; and with none past its mark, glad while it "
        + "is all but unsad, and else nothing in particular", () => {
        // (Needs drawn as thousandths: fast-check's doubles gather near zero.)
        const level = fc.integer({min: 0, max: 1000}).map(thousandths => thousandths / 1000);
        fc.assert(fc.property(level, level, level, level, (horror, anger, sadness, fatigue) => {
            const needs = needing({horror, anger, sadness, fatigue});
            const emotion = PetEmotionUtil.getEmotion(needs);
            const timesOver = MARKS.map(([, need, mark]) => needs[need] / mark);
            const most = Math.max(...timesOver);
            if (most < 1)
                expect(emotion).toBe((sadness < GLAD_BELOW) ? E.Glad : E.Plain);
            else
                expect(timesOver[MARKS.findIndex(([felt]) => felt == emotion)]).toBe(most);
        }));
    });

    // (Each need exactly at its mark, which a need takes only up to 1.)
    it.skipIf(MARKS.some(([, , mark]) => mark > 1))("is its fright before its anger, its anger before its sadness and "
        + "its sadness before its tiredness, where it is as far past the mark of each", () => {
        const needs = needing(Object.fromEntries(MARKS.map(([, need, mark]) => [need, mark])));
        for (const [emotion, need] of MARKS)
        {
            expect(PetEmotionUtil.getEmotion(needs)).toBe(emotion);
            needs[need] = 0;
        }
    });

    it.skipIf(GLAD_BELOW <= 0 || GLAD_BELOW >= SAD_AT)("is glad only under a sadness of its own mark, short of sad", () => {
        expect(PetEmotionUtil.getEmotion(needing({sadness: 0}))).toBe(E.Glad);
        expect(PetEmotionUtil.getEmotion(needing({sadness: 0.999 * GLAD_BELOW}))).toBe(E.Glad);
        expect(PetEmotionUtil.getEmotion(needing({sadness: GLAD_BELOW}))).toBe(E.Plain);
    });

    it("is told in a word", () => {
        expect([E.Glad, E.Plain, E.Sad, E.Angry, E.Scared, E.Sleepy].map(PetEmotionUtil.getName))
            .toEqual(["glad", "plain", "sad", "angry", "scared", "sleepy"]);
    });

    it("is the one its needs leave it in, as whoever plays it shows it; a pet gone to scrap feels nothing", () => {
        const world = worldOf();
        for (const [emotion, need, mark] of MARKS.filter(([, , mark]) => mark <= 1))
        {
            const b = behave({}, {[need]: mark});
            tick(b, world);
            expect(PetBehaviorUtil.getShownState(b).emotion).toBe(emotion);
        }
        const scrap = behave({}, {health: 0, horror: 1});
        tick(scrap, world);
        expect(scrap.dead).toBe(true);
        expect(PetBehaviorUtil.getShownState(scrap).emotion).toBe(E.Plain);
    });

    it("is shown with the rest of what a pet shows, a state written before it reading as glad and one it has no name "
        + "for as nothing in particular", () => {
        const older = PetShownStateUtil.decode(SHOWN_BEFORE_EMOTIONS);
        expect(older).toMatchObject({action: A.Attack, expression: F.Angry, sleepy: true, powerless: false,
            excited: true, hits: 7, topic: 123, turn: 2, targetId: "petAAAA2", upset: U.Fight, emotion: E.Glad});
        for (const emotion of Object.values(E))
            expect(PetShownStateUtil.decode(PetShownStateUtil.encode({...older, emotion}))).toEqual({...older, emotion});

        // The one character that tells its emotion, at a value a later build might write.
        const [glad, sad] = [E.Glad, E.Sad].map(emotion => PetShownStateUtil.encode({...older, emotion}));
        const index = Array.from(glad).findIndex((char, i) => char != sad[i]);
        expect(index).toBeGreaterThanOrEqual(0);
        expect(PetShownStateUtil.decode(glad.slice(0, index) + "~" + glad.slice(index + 1)))
            .toEqual({...older, emotion: E.Plain});
    });
});

describe("a pet's sadness", () => {
    const SECONDS = 2;
    // Short of what sets it crying.
    const SOME = 0.5 * Math.min(1, CRY_SADNESS);
    const [bully] = findOthers(1, () => true);
    const settingOn = (targetId: string, distance: number): PetSighting =>
        petAt(bully!, east(distance), {action: A.Attack, targetId});

    it("dies down by a share a second with nothing to feed it, and faster while its face is glad", () => {
        const b = behave({}, {sadness: SOME});
        PetBehaviorUtil.update(b, seen(worldOf()), SECONDS);
        expect(b.needs.sadness).toBeCloseTo(SOME * Math.exp(-SADNESS_DECAY * SECONDS), 10);

        const glad = behave({}, {sadness: SOME});
        glad.mood = 1;
        glad.moodUntil = Infinity;
        PetBehaviorUtil.update(glad, seen(worldOf()), SECONDS);
        expect(glad.needs.sadness).toBeCloseTo(SOME * Math.exp(-SADNESS_DECAY * PLEASANT_CALM * SECONDS), 10);
    });

    it("grows while another pet sets on it, the faster the gentler it is and the more timid", () => {
        SADNESS_GAIN_BY_AGGRESSIVENESS.slice(0, LEVELS).forEach((byAggressiveness, aggressiveness) => {
            SADNESS_GAIN_BY_BRAVERY.slice(0, LEVELS).forEach((byBravery, bravery) => {
                const b = behave({aggressiveness, bravery});
                PetBehaviorUtil.update(b, seen(worldOf({pets: [settingOn(PET_ID, 0.5 * PET_ATTACK_REACH)]})), SECONDS);
                expect(b.needs.sadness, `aggressiveness ${aggressiveness}, bravery ${bravery}`)
                    .toBeCloseTo(Math.min(1, ATTACKED_SADNESS_RATE * byAggressiveness * byBravery * SECONDS), 10);
            });
        });

        // One setting on another pet, or from too far off, is nothing to it.
        for (const other of [settingOn("petAAAA9", 0.5 * PET_ATTACK_REACH), settingOn(PET_ID, 2 * PET_ATTACK_REACH)])
        {
            const b = behave();
            PetBehaviorUtil.update(b, seen(worldOf({pets: [other]})), SECONDS);
            expect(b.needs.sadness).toBe(0);
        }
    });
});

describe("the ways a pet cries, by its nature", () => {
    const top = PET_TRAIT_LEVELS - 1;
    const levels = Array.from({length: PET_TRAIT_LEVELS}, (_, level) => level);
    const weigh = (dependence: number, sociability: number) =>
        PetEmotionUtil.getCryStyleWeights(traitsOf({dependence, sociability}));

    // (A nature has to come in two levels at least, for one to lean either way.)
    it.skipIf(PET_TRAIT_LEVELS < 2)("weigh the most each for one that depends on people or doesn't, and seeks out pets "
        + "or doesn't; and for one in between, as much as it is of each", () => {
        const leaning = CRY_STYLE_BASE + CRY_STYLE_PEAK;
        expect(weigh(top, 0)).toEqual({cling: leaning, confide: CRY_STYLE_BASE, corner: CRY_STYLE_BASE, aloud: CRY_STYLE_BASE});
        expect(weigh(top, top)).toEqual({cling: CRY_STYLE_BASE, confide: leaning, corner: CRY_STYLE_BASE, aloud: CRY_STYLE_BASE});
        expect(weigh(0, 0)).toEqual({cling: CRY_STYLE_BASE, confide: CRY_STYLE_BASE, corner: leaning, aloud: CRY_STYLE_BASE});
        expect(weigh(0, top)).toEqual({cling: CRY_STYLE_BASE, confide: CRY_STYLE_BASE, corner: CRY_STYLE_BASE, aloud: leaning});

        for (const dependence of levels)
        {
            for (const sociability of levels)
            {
                const dependent = dependence / top;
                const sociable = sociability / top;
                const weights = weigh(dependence, sociability);
                expect(weights.cling).toBeCloseTo(CRY_STYLE_BASE + CRY_STYLE_PEAK * dependent * (1 - sociable), 10);
                expect(weights.confide).toBeCloseTo(CRY_STYLE_BASE + CRY_STYLE_PEAK * dependent * sociable, 10);
                expect(weights.corner).toBeCloseTo(CRY_STYLE_BASE + CRY_STYLE_PEAK * (1 - dependent) * (1 - sociable), 10);
                expect(weights.aloud).toBeCloseTo(CRY_STYLE_BASE + CRY_STYLE_PEAK * (1 - dependent) * sociable, 10);
            }
        }
    });

    it.skipIf(CRY_STYLE_BASE <= 0)("leave none out and make none certain, whatever its nature", () => {
        for (const dependence of levels)
        {
            for (const sociability of levels)
            {
                const weights = Object.values(weigh(dependence, sociability));
                const total = weights.reduce((sum, weight) => sum + weight, 0);
                expect(weights.every(weight => weight > 0 && weight < total)).toBe(true);
            }
        }
    });
});

describe.skipIf(CRY_SADNESS > 1)("a pet's cry", () => {
    const cling = (world: World, made: Made = {}) => cryAs("cling", world, () => behave(CLINGING, {}, made));
    const confide = (world: World, made: Made = {}) => cryAs("confide", world, () => behave(CONFIDING, {}, made));
    const cryAlone = (world: World, made: Made = {}) => cryAs("corner", world, () => behave(LONE, {}, made));
    const cryAloud = (world: World, made: Made = {}) => cryAs("aloud", world, () => behave(LOUD, {}, made));
    const arrive = (b: PetBehavior, world: World, meanwhile: () => void = () => {}) =>
        liveUntil(b, world, () => b.cry == undefined || b.cry.arrived, CRY_TRAVEL_MS / 1000, meanwhile);
    // A nook open to the west, a few cells east of the pet: blocks north, east and south of one point of the floor.
    const NOOK_CELLS = 6;
    const NOOK = {row: PET_AT.z / VOXEL_CELL_SIZE, col: PET_AT.x / VOXEL_CELL_SIZE + NOOK_CELLS};
    const NOOK_AT: Vec3 = {x: NOOK.col * VOXEL_CELL_SIZE, y: 0, z: NOOK.row * VOXEL_CELL_SIZE};
    const nookGrid = (): Voxel[] => {
        const voxels = openGrid();
        fill(voxels, [NOOK.row - 2, NOOK.row - 2], [NOOK.col - 1, NOOK.col]);
        fill(voxels, [NOOK.row - 1, NOOK.row], [NOOK.col + 1, NOOK.col + 1]);
        fill(voxels, [NOOK.row + 1, NOOK.row + 1], [NOOK.col - 1, NOOK.col]);
        return voxels;
    };
    // Somewhere just too far above or below a place to be on its floor.
    const above = (at: Vec3): Vec3 => ({...at, y: at.y + SAME_FLOOR_HEIGHT + COLLISION_LAYER_HEIGHT});
    // Whether a pet looking for where to cry reaches as far as its room's own edge, by which a place is walled in: the
    // scenes of a cry on a bare floor are those where it doesn't.
    const EDGE_IN_REACH = CRY_REACH >= Math.min(PET_AT.x, PET_AT.z, MAX_ROOM_X - PET_AT.x, MAX_ROOM_Z - PET_AT.z)
        - VOXEL_CELL_SIZE;

    it("begins once it is sad enough and not a whit sooner, in tears from the first", () => {
        const world = worldOf();
        const composed = behave({}, {sadness: 0.999 * CRY_SADNESS});
        tick(composed, world);
        expect(composed.action).not.toBe(A.Cry);

        const sad = behave({}, {sadness: CRY_SADNESS});
        tick(sad, world);
        expect(tearsOf(sad)).toEqual({action: A.Cry, expression: F.Crying, upset: U.Grief});
    });

    it("lets a line of its own be read before its first words", () => {
        const world = worldOf();
        const b = behave();
        PetBehaviorUtil.inject(b, seen(world), PetInjectionEnumMap.Battery);
        // (At a draw that sets it romping at nothing.)
        const {said} = holdDraw(0.999, () => liveUntil(b, world, () => b.saying.length > 0, REACTION_SECONDS));
        expect(said.length).toBe(1);
        const until = b.sayingUntil;

        const sad = () => { b.needs.sadness = 1; };
        live(b, world, BEAT_SECONDS, sad);
        expect([b.action, b.saying]).toEqual([A.Cry, said[0].text]);
        const wept = liveUntil(b, world, () => b.sayingUntil != until, readSeconds(said[0].text) + BEAT_SECONDS, sad).said;
        expect(now).toBeGreaterThanOrEqual(until);
        expect(wept.map(({text}) => text)).toEqual([b.saying]);
        expect([`<${CRY_CUES.corner}:>`, `<${CRY_CUES.aloud}:>`]).toContain(b.saying);
    });

    // (The draw that tells how long it pauses, held near either end; a cry long enough for a second word.)
    it.skipIf(EDGE_IN_REACH || PetBehaviorUtil.getReadTime(`<${CRY_CUES.corner}:>`) + Math.max(...CRY_WORDS_GAP_MS)
        + BEAT_MS >= Math.min(...CRY_MS))("says its words again once those have been read and a pause has gone "
        + "by", () => {
        const world = worldOf();
        for (const draw of [0, 0.999])
        {
            const b = behave({}, {sadness: 1});
            holdDraw(draw, () => tick(b, world));
            const [first, from, until] = [b.saying, now, b.sayingUntil];
            const wait = PetBehaviorUtil.getReadTime(first)
                + CRY_WORDS_GAP_MS[0] + draw * (CRY_WORDS_GAP_MS[1] - CRY_WORDS_GAP_MS[0]);
            liveUntil(b, world, () => b.sayingUntil != until, wait / 1000 + 2 * BEAT_SECONDS, () => { b.needs.sadness = 1; });
            expect([b.action, b.saying]).toEqual([A.Cry, first]);
            expect(now - from).toBeGreaterThanOrEqual(wait);
            expect(now - from).toBeLessThan(wait + BEAT_MS);
        }
    });

    describe("in one of four ways", () => {
        it("each as often as its nature weighs it, whatever its nature, where it has whom and where to go to", () => {
            // Its owner playing near it: someone to cling to, and to confide in.
            const world = worldOf({people: [person(OWNER, east(0.5 * CRY_REACH))]});
            for (let dependence = 0; dependence < LEVELS; ++dependence)
            {
                for (let sociability = 0; sociability < LEVELS; ++sociability)
                {
                    const traits = {dependence, sociability};
                    expectShares(countStyles(world, traits), traits, STYLES);
                }
            }
        });

        it("clinging only with someone playing in its room, and confiding only with someone near it", () => {
            // Nobody about, or only someone who isn't playing: by itself, or out loud.
            expectShares(countStyles(worldOf(), CLINGING), CLINGING, ["corner", "aloud"]);
            const busy = worldOf({people: [person(OWNER, east(0.5 * CRY_REACH), {playing: false})]});
            expectShares(countStyles(busy, CONFIDING), CONFIDING, ["corner", "aloud"]);
            // Someone playing a long way off: to cling to, too far to confide in.
            const far = worldOf({people: [person(OWNER, east(CRY_REACH + 2))]});
            expectShares(countStyles(far, CONFIDING), CONFIDING, ["cling", "corner", "aloud"]);
        });
    });

    describe("clinging", () => {
        it("is to its owner where they play in its room, before anyone nearer, and else to whoever plays nearest", () => {
            const owner = person(OWNER, west(4));
            const neighbor = person("a-neighbor", east(2.5));
            const stranger = person("a-stranger", east(6));
            expect(cling(worldOf({people: [stranger, neighbor, owner]})).targetId).toBe(OWNER);
            expect(cling(worldOf({people: [stranger, neighbor, {...owner, playing: false}]})).targetId)
                .toBe(neighbor.objectId);
            // A pet the room keeps has nobody to put first.
            expect(cling(worldOf({people: [stranger, neighbor, owner]}), {ownerUserID: ""}).targetId)
                .toBe(neighbor.objectId);
        });

        it("goes up to them, weeps to them by name once there, and keeps by them as they move", () => {
            const owner = person(OWNER, east(NEAR + 1.5), {name: "Ann"});
            const world = worldOf({people: [owner]});
            const b = cling(world, {facing: EAST});
            expect(b.cry!.arrived).toBe(false);
            expect(b.saying).toBe("");
            expect(b.speed).toBe(CRY_SPEED);

            const {said} = arrive(b, world);
            expect(b.cry?.arrived).toBe(true);
            expect(span(b.at, owner.at)).toBeLessThanOrEqual(NEAR + 1e-9);
            expect(words(said)).toEqual([{text: "<cryCling:Ann>", addressee: OWNER}]);
            expect(b.standFacing).toBe(facingToward(b.at, owner.at));

            // They step off, farther than it lets them be: it comes after them, weeping still.
            owner.at = {...owner.at, x: owner.at.x + (NEAR - PET_APPROACH_DISTANCE) + 1};
            live(b, world, BEAT_SECONDS);
            expect(b.path.length).toBeGreaterThan(0);
            liveUntil(b, world, () => span(b.at, owner.at) <= NEAR, SHORTEST_CRY_SECONDS - 2 * BEAT_SECONDS);
            expect(span(b.at, owner.at)).toBeLessThanOrEqual(NEAR + 1e-9);
            expect(b.action).toBe(A.Cry);
        });

        it("gives up getting to them once it has taken too long over it, and weeps where it has got to", () => {
            const owner = person(OWNER, east(NEAR + 4), {name: "Ann"});
            const world = worldOf({people: [owner]});
            const b = cling(world);
            const from = now;
            // (Its body held where it is.)
            const {said} = liveUntil(b, world, () => b.cry == undefined || b.cry.arrived,
                CRY_TRAVEL_MS / 1000 + 4 * BEAT_SECONDS, () => {}, true);
            expect(b.cry?.arrived).toBe(true);
            expect(now - from).toBeGreaterThanOrEqual(CRY_TRAVEL_MS);
            expect(now - from).toBeLessThan(CRY_TRAVEL_MS + BEAT_MS);
            expect(words(said)).toEqual([{text: "<cryCling:Ann>", addressee: OWNER}]);
        });

        it("leaves off once they are gone, or play no longer", () => {
            for (const leave of [(world: World) => { world.people = []; },
                (world: World) => { world.people[0].playing = false; }])
            {
                const world = worldOf({people: [person(OWNER, east(NEAR + 1.5))]});
                const b = cling(world, {facing: EAST});
                arrive(b, world);
                expect(b.action).toBe(A.Cry);
                leave(world);
                live(b, world, BEAT_SECONDS);
                expect(b.action).not.toBe(A.Cry);
            }
        });
    });

    describe("confiding", () => {
        const crier = traitsOf(CONFIDING);
        const loves = (other: Other) => PetAffinityUtil.loves(PET_ID, crier, other.objectId, other.identity.traits);
        const hates = (other: Other) => PetAffinityUtil.hates(PET_ID, crier, other.objectId, other.identity.traits);
        const [loved] = findOthers(1, loves);
        const [hated] = findOthers(1, hates);
        const [plain, busy, flat, far, aloft] = findOthers(5, other => !loves(other) && !hates(other));

        it.skipIf(loved == undefined || plain == undefined)("is in a pet it loves before anyone nearer", () => {
            const world = worldOf({people: [person("a-stranger", east(0.3 * CRY_REACH))],
                pets: [petAt(plain!, west(0.4 * CRY_REACH)), petAt(loved!, east(0.8 * CRY_REACH))]});
            expect(confide(world).targetId).toBe(loved!.objectId);
        });

        it.skipIf(plain == undefined)("is else in whoever is nearest, of the pets it bears no grudge and the people "
            + "playing", () => {
            const stranger = person("a-stranger", east(0.4 * CRY_REACH));
            expect(confide(worldOf({people: [stranger], pets: [petAt(plain!, west(0.6 * CRY_REACH))]})).targetId)
                .toBe(stranger.objectId);
            expect(confide(worldOf({people: [stranger], pets: [petAt(plain!, west(0.2 * CRY_REACH))]})).targetId)
                .toBe(plain!.objectId);
        });

        it.skipIf([hated, plain, busy, flat, far, aloft].includes(undefined))("is never in a pet it hates, one busy or "
            + "out of battery, anyone far off or on another floor, or someone not playing", () => {
            const unfit = {
                people: [person("an-editor", east(0.15 * CRY_REACH), {playing: false}),
                    person("someone-upstairs", above(east(0.25 * CRY_REACH)))],
                pets: [petAt(hated!, west(0.1 * CRY_REACH)), petAt(busy!, west(0.2 * CRY_REACH), {action: A.Sleep}),
                    petAt(flat!, east(0.2 * CRY_REACH), {powerless: true}), petAt(far!, west(1.1 * CRY_REACH)),
                    petAt(aloft!, above(west(0.15 * CRY_REACH)))],
            };
            expect(countStyles(worldOf(unfit), CONFIDING).confide).toBe(0);
            // With someone fit for it beyond them all, it is in them.
            const stranger = person("a-stranger", east(0.9 * CRY_REACH));
            expect(confide(worldOf({people: [...unfit.people, stranger], pets: unfit.pets})).targetId)
                .toBe(stranger.objectId);
        });

        it.skipIf(plain == undefined)("leaves off once the pet it confides in is scrap", () => {
            const world = worldOf({pets: [petAt(plain!, east(0.5 * CRY_REACH))]});
            const b = confide(world, {facing: EAST});
            arrive(b, world);
            expect(b.action).toBe(A.Cry);
            world.pets[0].shown.action = A.Dead;
            live(b, world, BEAT_SECONDS);
            expect(b.action).not.toBe(A.Cry);
        });
    });

    describe("by itself", () => {
        it.skipIf(NOOK_CELLS * VOXEL_CELL_SIZE > CRY_REACH)("goes to the most walled-in place it can get to, and weeps "
            + "there turned to its walls, to nobody", () => {
            const world = worldOf({voxels: nookGrid()});
            const b = cryAlone(world, {facing: EAST});
            expect(b.cry!.arrived).toBe(false);
            expect(b.path[b.path.length - 1]).toEqual(NOOK_AT);
            expect(b.speed).toBe(CRY_SPEED);

            const {said} = arrive(b, world);
            expect(b.cry?.arrived).toBe(true);
            expect(span(b.at, NOOK_AT)).toBeLessThanOrEqual(REACHED_DISTANCE);
            expect(b.standFacing).toBe(EAST);
            expect(words(said)).toEqual([{text: "<cryCorner:>", addressee: ""}]);
        });

        it("in such a place already, stays where it is", () => {
            const b = cryAlone(worldOf({voxels: nookGrid()}), {at: NOOK_AT});
            expect(b.cry!.arrived).toBe(true);
            expect(b.path).toEqual([]);
            expect(b.standFacing).toBe(EAST);
            expect([b.saying, b.addressee]).toEqual(["<cryCorner:>", ""]);
        });

        // (Its body moved by hand, at a pace that has it no more than half-way there by then.)
        it.skipIf(NOOK_CELLS * VOXEL_CELL_SIZE > CRY_REACH)("slowed on its way there, weeps where it has got to once it "
            + "has taken too long over it, and goes no farther", () => {
            const world = worldOf({voxels: nookGrid()});
            const b = cryAlone(world, {facing: EAST});
            const from = now;
            const stride = 0.5 * span(NOOK_AT, PET_AT) * BEAT_MS / (CRY_TRAVEL_MS + BEAT_MS);
            const {said} = liveUntil(b, world, () => b.cry == undefined || b.cry.arrived,
                CRY_TRAVEL_MS / 1000 + 4 * BEAT_SECONDS, () => { b.at = {...b.at, x: b.at.x + stride}; }, true);
            expect(b.cry?.arrived).toBe(true);
            expect(now - from).toBeLessThan(CRY_TRAVEL_MS + BEAT_MS);
            expect(b.path).toEqual([]);
            expect(span(b.at, NOOK_AT)).toBeGreaterThan(REACHED_DISTANCE);
            expect(words(said)).toEqual([{text: "<cryCorner:>", addressee: ""}]);
        });

        // (The nearest place far enough from them is then one with room by them.)
        it.skipIf(EDGE_IN_REACH || CRY_SOLITUDE < PERSON_SPACE)("with no wall to turn to, leaves anyone near for the "
            + "nearest place apart from them, and weeps there turned away from them", () => {
            const stranger = person("a-stranger", east(0.5 * CRY_SOLITUDE));
            const world = worldOf({people: [stranger]});
            const b = cryAlone(world, {facing: WEST});
            const goal = b.path[b.path.length - 1];
            expect(goal).toBeDefined();
            expect(span(goal, stranger.at)).toBeGreaterThanOrEqual(CRY_SOLITUDE);
            expect(span(goal, PET_AT)).toBeLessThanOrEqual(0.5 * CRY_SOLITUDE + VOXEL_CELL_SIZE);

            arrive(b, world);
            expect(b.cry?.arrived).toBe(true);
            expect(span(b.at, goal)).toBeLessThanOrEqual(REACHED_DISTANCE);
            expect(b.standFacing).toBe(facingToward(stranger.at, b.at));
        });

        it.skipIf(EDGE_IN_REACH)("apart from the others already, stays where it is, turned away from them", () => {
            const stranger = person("a-stranger", east(1.5 * Math.max(CRY_SOLITUDE, PERSON_SPACE)));
            const b = cryAlone(worldOf({people: [stranger]}));
            expect(b.cry!.arrived).toBe(true);
            expect(b.path).toEqual([]);
            expect(b.standFacing).toBe(WEST);
        });

        it.skipIf(EDGE_IN_REACH)("with nobody about on its floor, weeps where it stands, facing as it did", () => {
            for (const people of [[], [person("someone-upstairs", above(east(0.5 * CRY_SOLITUDE)))]])
            {
                const b = cryAlone(worldOf({people}), {facing: 123});
                expect(b.cry!.arrived).toBe(true);
                expect(b.path).toEqual([]);
                expect(b.standFacing).toBe(123);
            }
        });

        // (Done watching them at it, with what they built still known to it.)
        it.skipIf(NOOK_CELLS * VOXEL_CELL_SIZE > CRY_REACH || PET_EDIT_SITE_LAPSE_MS <= PET_EDIT_REACTION_MS[1] + BEAT_MS)(
            "goes nowhere in the way of someone building", () => {
            const world = worldOf({voxels: nookGrid()});
            const b = cryAs("corner", world, () => {
                const pet = behave(LONE, {}, {facing: EAST});
                PetBehaviorUtil.noticeEdit(pet, seen(world), "blockAdded", NOOK_AT, "a-builder");
                live(pet, world, REACTION_SECONDS);
                liveUntil(pet, world, () => pet.action != A.Watch, PET_EDIT_REACTION_MS[1] / 1000);
                return pet;
            });
            const goal = b.path[b.path.length - 1] ?? b.at;
            expect(span(goal, NOOK_AT)).toBeGreaterThanOrEqual(PET_EDIT_KEEP_OFF);
        });

        // A stair up from the floor, east of the pet: steps as high as it climbs at once, up to a landing higher than
        // its floor reaches, with a nook on that as walled in as the one above.
        const STEPS = Math.floor(SAME_FLOOR_HEIGHT / (PET_WALKER.climbLayers * COLLISION_LAYER_HEIGHT)) + 1;
        const STAIR = {row: PET_AT.z / VOXEL_CELL_SIZE, col: PET_AT.x / VOXEL_CELL_SIZE + 2};
        const LANDING = {col: STAIR.col + 2 * (STEPS - 1), layers: STEPS * PET_WALKER.climbLayers};
        const HIGH_NOOK_AT: Vec3 = {x: (LANDING.col + 2) * VOXEL_CELL_SIZE, y: LANDING.layers * COLLISION_LAYER_HEIGHT,
            z: PET_AT.z};
        const stairGrid = (): Voxel[] => {
            const voxels = openGrid();
            const rows: [number, number] = [STAIR.row - 2, STAIR.row + 1];
            for (let step = 1; step < STEPS; ++step)
            {
                fill(voxels, rows, [STAIR.col + 2 * (step - 1), STAIR.col + 2 * step - 1],
                    step * PET_WALKER.climbLayers);
            }
            fill(voxels, rows, [LANDING.col, LANDING.col + 3], LANDING.layers);
            fill(voxels, [STAIR.row - 2, STAIR.row - 2], [LANDING.col + 1, LANDING.col + 2]);
            fill(voxels, [STAIR.row - 1, STAIR.row], [LANDING.col + 3, LANDING.col + 3]);
            fill(voxels, [STAIR.row + 1, STAIR.row + 1], [LANDING.col + 1, LANDING.col + 2]);
            return voxels;
        };

        it.skipIf(span(HIGH_NOOK_AT, PET_AT) + HIGH_NOOK_AT.y > CRY_REACH || LANDING.layers >= NUM_COLLISION_LAYERS)(
            "goes to no place on another floor, however walled in", () => {
            const world = worldOf({voxels: stairGrid()});
            // (From the landing, it goes to that nook.)
            const fromLanding = {...HIGH_NOOK_AT, x: HIGH_NOOK_AT.x - VOXEL_CELL_SIZE};
            expect(cryAlone(world, {at: fromLanding}).path).toEqual([HIGH_NOOK_AT]);

            const b = cryAlone(world);
            const goal = b.path[b.path.length - 1] ?? b.at;
            expect(Math.abs(goal.y - PET_AT.y)).toBeLessThanOrEqual(SAME_FLOOR_HEIGHT);
        });
    });

    describe("out loud", () => {
        // How far off the others of these scenes are.
        const AWAY = 4;

        it.skipIf(PERSON_SPACE + 4 * VOXEL_CELL_SIZE > CRY_REACH)("goes as near the others as leaves them room, and "
            + "wails there turned to them, to nobody in particular", () => {
            const stranger = person("a-stranger", east(PERSON_SPACE + 4 * VOXEL_CELL_SIZE));
            const world = worldOf({people: [stranger]});
            const b = cryAloud(world, {facing: EAST});
            const goal = b.path[b.path.length - 1];
            expect(goal).toBeDefined();
            expect(span(goal, stranger.at)).toBeGreaterThanOrEqual(PERSON_SPACE);
            // (No farther than room for them asks, to the grid: by less than a cell's diagonal.)
            expect(span(goal, stranger.at)).toBeLessThan(PERSON_SPACE + Math.SQRT2 * VOXEL_CELL_SIZE);

            const {said} = arrive(b, world);
            expect(b.cry?.arrived).toBe(true);
            expect(span(b.at, goal)).toBeLessThanOrEqual(REACHED_DISTANCE);
            expect(b.standFacing).toBe(facingToward(b.at, stranger.at));
            expect(words(said)).toEqual([{text: "<cryAloud:>", addressee: ""}]);
        });

        it.skipIf(AWAY > CRY_REACH)("goes to the middle of the others, where that has room for it", () => {
            const middle = east(AWAY);
            const apart = PERSON_SPACE + 1;
            const people = [person("one", {...middle, z: middle.z - apart}), person("another", {...middle, z: middle.z + apart})];
            const b = cryAloud(worldOf({people}));
            expect(b.path[b.path.length - 1]).toEqual(middle);
        });

        // (The middle of two people either side of a nook, beyond its walls, is the nook.)
        it.skipIf(NOOK_CELLS * VOXEL_CELL_SIZE > CRY_REACH)("goes to no walled-in place, however near the middle of the "
            + "others, but the nearest it in the open", () => {
            const apart = Math.max(PERSON_SPACE, 2 * VOXEL_CELL_SIZE) + 2 * VOXEL_CELL_SIZE;
            const people = [person("one", {...NOOK_AT, z: NOOK_AT.z - apart}),
                person("another", {...NOOK_AT, z: NOOK_AT.z + apart})];
            const b = cryAloud(worldOf({voxels: nookGrid(), people}));
            expect(b.path[b.path.length - 1]).toEqual({...NOOK_AT, x: NOOK_AT.x - 2 * VOXEL_CELL_SIZE});
        });

        it("with nobody about on its floor, wails where it stands", () => {
            for (const people of [[], [person("someone-upstairs", above(east(AWAY)))]])
            {
                const b = cryAloud(worldOf({people}));
                expect(b.cry!.arrived).toBe(true);
                expect(b.path).toEqual([]);
                expect([b.saying, b.addressee]).toEqual(["<cryAloud:>", ""]);
            }
        });
    });

    it.skipIf(EDGE_IN_REACH)("lasts a while once it is where it cries, takes a good deal off its sadness, and is not "
        + "had again for a good while, however sad it is", () => {
        const world = worldOf();
        // (The draw that tells how long it lasts, held near either end.)
        for (const draw of [0, 0.999])
        {
            const b = behave({}, {sadness: 1});
            const sad = () => { b.needs.sadness = 1; };
            holdDraw(draw, () => tick(b, world));
            expect(b.cry?.arrived).toBe(true);
            const from = now;
            const lasting = CRY_MS[0] + draw * (CRY_MS[1] - CRY_MS[0]);
            liveUntil(b, world, () => b.action != A.Cry, LONGEST_CRY_SECONDS + 1, sad);
            expect(now - from).toBeGreaterThanOrEqual(lasting);
            expect(now - from).toBeLessThan(lasting + BEAT_MS);
            expect(b.needs.sadness).toBeCloseTo(Math.max(0, Math.exp(-SADNESS_DECAY * BEAT_SECONDS) - CRY_RELIEF), 10);

            const ended = now;
            liveUntil(b, world, () => b.action == A.Cry, CRY_COOLDOWN_MS / 1000 + 1, sad);
            expect(b.action).toBe(A.Cry);
            expect(now - ended).toBeGreaterThanOrEqual(CRY_COOLDOWN_MS);
            expect(now - ended).toBeLessThan(CRY_COOLDOWN_MS + BEAT_MS);
        }
    });

    describe("among what else it does", () => {
        const [foe] = findOthers(1, other => PetAffinityUtil.hates(PET_ID, traitsOf(), other.objectId, other.identity.traits));

        it.skipIf(PET_PANIC_START > 1)("gives way to a panic, comes once that is over, and is ended by one", () => {
            const world = worldOf();
            const b = behave({}, {sadness: 1, horror: 1});
            tick(b, world);
            expect(b.action).toBe(A.Panic);
            for (let beats = 0; beats < 10; ++beats)
            {
                b.needs.sadness = b.needs.horror = 1;
                beat(b, world, []);
                expect(b.action).toBe(A.Panic);
            }
            b.needs.sadness = 1;
            b.needs.horror = 0;
            tick(b, world);
            expect(b.action).toBe(A.Cry);
            b.needs.horror = 1;
            tick(b, world);
            expect(b.action).toBe(A.Panic);
        });

        // (The fight begun by the draw for that, held low.)
        it.skipIf(ATTACK_ANGER > 1 || !(ATTACK_CHANCE > 0) || foe == undefined)("gives way to a fight, and comes once "
            + "that is over", () => {
            const world = worldOf({pets: [petAt(foe!, east(2))]});
            const b = behave({}, {sadness: 1, anger: 1});
            holdDraw(0, () => tick(b, world));
            expect(b.action).toBe(A.Attack);
            for (let beats = 0; beats < 5; ++beats)
            {
                b.needs.sadness = b.needs.anger = 1;
                beat(b, world, []);
                expect(b.action).toBe(A.Attack);
            }
            world.pets = [];
            b.needs.sadness = 1;
            tick(b, world);
            expect(b.action).toBe(A.Cry);
        });

        it.skipIf(SLEEP_AT > 1)("comes before the sleep a worn-out pet lies down to, which one asleep already stays "
            + "in", () => {
            const world = worldOf();
            const b = behave({}, {sadness: 1, fatigue: 1});
            tick(b, world);
            expect(b.action).toBe(A.Cry);
            liveUntil(b, world, () => b.action != A.Cry, LONGEST_CRY_SECONDS + 1);
            expect(b.action).toBe(A.Sleep);

            const asleep = behave({}, {fatigue: 1});
            tick(asleep, world);
            expect(asleep.action).toBe(A.Sleep);
            asleep.needs.sadness = 1;
            tick(asleep, world);
            expect(asleep.action).toBe(A.Sleep);
        });

        it("waits on a call by its name, which it goes to first", () => {
            const caller = person("a-caller", west(4));
            const world = worldOf({people: [caller]});
            const b = behave();
            const sad = () => { b.needs.sadness = 1; };
            PetBehaviorUtil.hear(b, seen(world), caller.userID, "Rex, come here!");
            liveUntil(b, world, () => b.action != A.Idle, REACTION_SECONDS, sad);
            expect(b.action).toBe(A.Come);
            // All the way to them, and by them as long as it stays; only then its cry.
            let reached = false;
            liveUntil(b, world, () => b.action != A.Come, 120, () => {
                sad();
                reached ||= span(b.at, caller.at) <= NEAR;
            });
            expect(reached).toBe(true);
            live(b, world, BEAT_SECONDS, sad);
            expect(b.action).toBe(A.Cry);
        });
    });

    describe("broken off", () => {
        it("by its name, leaves off the better for the cry it has had, and goes to whoever said it", () => {
            const owner = person(OWNER, east(NEAR + 1.5), {name: "Ann"});
            const caller = person("a-caller", west(4));
            const world = worldOf({people: [owner, caller]});
            const b = cling(world, {facing: EAST});
            const sad = () => { b.needs.sadness = 1; };
            arrive(b, world, sad);
            PetBehaviorUtil.hear(b, seen(world), caller.userID, "Rex, come here!");
            expect(b.action).toBe(A.Cry);

            liveUntil(b, world, () => b.action != A.Cry, REACTION_SECONDS, sad);
            expect([b.action, b.targetId]).toEqual([A.Come, caller.objectId]);
            expect(b.needs.sadness).toBeCloseTo(Math.max(0, Math.exp(-SADNESS_DECAY * BEAT_SECONDS) - CRY_RELIEF), 10);
        });

        // Whoever it weeps to speaks to it: it turns to them in tears, and its answer is said so.
        function answerInTears(b: PetBehavior, world: World, meanwhile: () => void): void
        {
            PetBehaviorUtil.attend(b, seen(world), OWNER);
            liveUntil(b, world, () => b.action == A.Chat, REACTION_SECONDS, meanwhile);
            expect([b.targetId, b.path]).toEqual([OWNER, []]);
            expect(tearsOf(b)).toEqual({action: A.Chat, expression: F.Crying, upset: U.Grief});
            // (Turning to them takes nothing off its sadness, as a cry it has had does.)
            expect(b.needs.sadness).toBeCloseTo(Math.exp(-SADNESS_DECAY * BEAT_SECONDS), 10);

            PetBehaviorUtil.answer(b, seen(world), OWNER, {text: ANSWER, mood: 0});
            live(b, world, BEAT_SECONDS, meanwhile);
            expect(b.saying).toBe(ANSWER);
            expect(tearsOf(b)).toEqual({action: A.Chat, expression: F.Crying, upset: U.Grief});
        }

        it("by someone speaking to it, answers them in tears, and takes its cry up again once that has been read, as "
            + "sad as it was", () => {
            const world = worldOf({people: [person(OWNER, east(NEAR + 1.5))]});
            const b = cling(world, {facing: EAST});
            const sad = () => { b.needs.sadness = 1; };
            arrive(b, world, sad);
            answerInTears(b, world, sad);
            liveUntil(b, world, () => b.action != A.Chat, readSeconds(ANSWER) + 2 * BEAT_SECONDS, sad);
            expect(b.action).toBe(A.Cry);
        });

        it("by someone speaking to it, has no more of its cry once its sadness is gone", () => {
            const world = worldOf({people: [person(OWNER, east(NEAR + 1.5))]});
            const b = cling(world, {facing: EAST});
            const sad = () => { b.needs.sadness = 1; };
            arrive(b, world, sad);
            answerInTears(b, world, sad);
            b.needs.sadness = 0;
            const actions = new Set<number>();
            live(b, world, readSeconds(ANSWER) + LONGEST_CRY_SECONDS, () => { actions.add(b.action); });
            expect(actions.has(A.Cry)).toBe(false);
        });

        // (Sad enough only after they spoke: it takes that in no sooner than a beat on.)
        it.skipIf(Math.min(...PET_REACTION_MS) <= BEAT_MS)("before it has begun, by someone speaking to it: turns to "
            + "them in tears, and has its cry once its answer has been read", () => {
            const world = worldOf({people: [person(OWNER, east(2))]});
            const b = behave();
            const sad = () => { b.needs.sadness = 1; };
            answerInTears(b, world, sad);
            liveUntil(b, world, () => b.action != A.Chat, readSeconds(ANSWER) + 2 * BEAT_SECONDS, sad);
            expect(b.action).toBe(A.Cry);
        });

        // (As above; and the fright one it would run from, short of a panic.)
        it.skipIf(Math.min(...PET_REACTION_MS) <= BEAT_MS || FLEE_HORROR > 1 || FLEE_HORROR >= PET_PANIC_START)(
            "kept from it by a talk, shows a fright the talk keeps it from too, rather than its tears", () => {
            const world = worldOf({people: [person(OWNER, east(2))]});
            const b = behave();
            const horror = Math.min(1, 0.5 * (FLEE_HORROR + PET_PANIC_START));
            const sad = () => { b.needs.sadness = 1; };
            PetBehaviorUtil.attend(b, seen(world), OWNER);
            liveUntil(b, world, () => b.action == A.Chat, REACTION_SECONDS, sad);
            expect(tearsOf(b)).toEqual({action: A.Chat, expression: F.Crying, upset: U.Grief});

            PetBehaviorUtil.expose(b, seen(world), east(1), SLIGHT_FRIGHT);
            liveUntil(b, world, () => b.upset == U.Fright, START_SECONDS, () => {
                sad();
                b.needs.horror = horror;
            });
            expect(tearsOf(b)).toEqual({action: A.Chat, expression: F.Scared, upset: U.Fright});
        });

        it("by nothing so slight as a start, which it weeps on through", () => {
            const world = worldOf();
            const b = behave({}, {sadness: 1});
            tick(b, world);
            PetBehaviorUtil.expose(b, seen(world), east(1), SLIGHT_FRIGHT);
            liveUntil(b, world, () => PetBehaviorUtil.getShownState(b).expression == F.Surprised, START_SECONDS);
            expect(PetBehaviorUtil.getShownState(b)).toMatchObject({action: A.Cry, expression: F.Surprised});
        });
    });
});

describe("a pet come to in tears", () => {
    const self = traitsOf();
    const grudges = (other: Other) => PetAffinityUtil.hates(PET_ID, self, other.objectId, other.identity.traits);
    const [mourner] = findOthers(1, other => !grudges(other));
    const [foe] = findOthers(1, grudges);
    // Within its hearing of what is said to it.
    const BY_IT = east(0.9 * TALK_DISTANCE);
    const inTears = (who: Other, at: Vec3, to: string = PET_ID): PetSighting =>
        petAt(who, at, {action: A.Cry, targetId: to});
    // Somewhere just too far above a place to be on its floor.
    const aboveIt = (at: Vec3): Vec3 => ({...at, y: at.y + SAME_FLOOR_HEIGHT + COLLISION_LAYER_HEIGHT});

    it.skipIf(mourner == undefined)("turns to it with a word of comfort by its name, once it has taken that in; once "
        + "for a cry, and again for another", () => {
        const world = worldOf({pets: [inTears(mourner!, BY_IT)]});
        const b = behave();
        const {said, seconds} = liveUntil(b, world, () => b.saying.length > 0, REACTION_SECONDS + BEAT_SECONDS);
        expect(words(said)).toEqual([{text: "<comfort:Mo>", addressee: ""}]);
        expect(seconds).toBeGreaterThanOrEqual(Math.min(...PET_REACTION_MS) / 1000);
        expect([b.action, b.targetId]).toEqual([A.PersonRemark, mourner!.objectId]);
        expect(b.standFacing).toBe(EAST);

        // Its word read, it is at its ease, with no other for as long as that cry goes on.
        const later = live(b, world, readSeconds(said[0].text) + 3 * REACTION_SECONDS);
        expect(later).toEqual([]);
        expect(b.action).toBe(A.Idle);

        // The other done crying, and then in tears to it again.
        world.pets = [petAt(mourner!, BY_IT)];
        live(b, world, BEAT_SECONDS);
        world.pets = [inTears(mourner!, BY_IT)];
        const again = liveUntil(b, world, () => b.action == A.PersonRemark, REACTION_SECONDS + BEAT_SECONDS).said;
        expect(words(again)).toEqual([{text: "<comfort:Mo>", addressee: ""}]);
    });

    it.skipIf(mourner == undefined || foe == undefined)("has none for one out of its hearing or on another floor, one "
        + "that cries to someone else, one turned to it dry-eyed, or one it bears a grudge", () => {
        for (const other of [inTears(mourner!, east(1.1 * TALK_DISTANCE)), inTears(mourner!, aboveIt(BY_IT)),
            inTears(mourner!, BY_IT, "someone-else"), petAt(mourner!, BY_IT, {action: A.PersonRemark, targetId: PET_ID}),
            inTears(foe!, BY_IT)])
        {
            const b = behave();
            const turnedTo = new Set<string>();
            const said = live(b, worldOf({pets: [other]}), 2 * REACTION_SECONDS, () => { turnedTo.add(b.targetId); });
            expect(said).toEqual([]);
            expect([...turnedTo]).toEqual([""]);
        }
    });

    describe.skipIf(CRY_SADNESS > 1)("by one played beside it", () => {
        const crier = traitsOf(CONFIDING);
        const [friend] = findOthers(1, other => !PetAffinityUtil.hates(PET_ID, crier, other.objectId, other.identity.traits)
            && !PetAffinityUtil.hates(other.objectId, other.identity.traits, PET_ID, crier));
        const APART = NEAR + 1.5;

        // (A pet that has come up to another is then within its hearing, and one so far off within reach to confide in.)
        it.skipIf(friend == undefined || NEAR >= TALK_DISTANCE || APART > CRY_REACH)("is gone up to, wept to by name, "
            + "and answers with its word of comfort, the once", () => {
            const other = behave(friend!.identity.traits, {}, {objectId: friend!.objectId, name: "Mo", at: east(APART),
                ownerUserID: "someone"});
            const world = worldOf();
            const b = cryAs("confide", {...world, pets: [sightingOf(other)]}, () => behave(CONFIDING, {}, {facing: EAST}));
            expect(b.targetId).toBe(other.objectId);

            const said = new Map<PetBehavior, Said[]>([[b, []], [other, []]]);
            let weptFrom: Vec3 | undefined = undefined;
            for (let seconds = 0; seconds < CRY_TRAVEL_MS / 1000 + LONGEST_CRY_SECONDS + 1 && b.action == A.Cry;
                seconds += BEAT_SECONDS)
            {
                const from = {...b.at};
                beatAll([b, other], world, pet => said.get(pet)!);
                if (said.get(other)!.length > 0 && weptFrom == undefined)
                {
                    weptFrom = from;
                    expect([other.action, other.targetId]).toEqual([A.PersonRemark, PET_ID]);
                    expect(other.standFacing).toBe(facingToward(other.at, weptFrom));
                    expect(span(b.at, other.at)).toBeLessThanOrEqual(TALK_DISTANCE);
                }
            }
            expect(b.action).not.toBe(A.Cry);
            expect(words(said.get(other)!)).toEqual([{text: "<comfort:Rex>", addressee: ""}]);
            const wept = words(said.get(b)!);
            expect(wept.length).toBeGreaterThan(0);
            expect(wept.every(({text, addressee}) => text == "<cryConfide:Mo>" && addressee == "")).toBe(true);
        });
    });
});

describe("what a pet says in tears, and to one in tears", () => {
    it("is said by name to whoever it is said to, and to nobody by none", () => {
        const told: PetCue[] = [CRY_CUES.cling, CRY_CUES.confide, "comfort"];
        const untold: PetCue[] = [CRY_CUES.corner, CRY_CUES.aloud];
        for (const cue of [...told, ...untold])
        {
            const lines = PetLineMap.getCueLines(cue, "Zed");
            expect(lines.length, cue).toBeGreaterThan(0);
            for (const line of lines)
            {
                expect(line.text, cue).not.toContain(PET_NAME_SLOT);
                expect(line.text.includes("Zed"), line.text).toBe(told.includes(cue));
            }
        }
    });

    it("is said as it is written, with nothing put before it", () => {
        vi.mocked(PetLineMap.pickCueLine).mockRestore();
        for (const cue of [...Object.values(CRY_CUES), "comfort"] as PetCue[])
        {
            const written = PetLineMap.getCueLines(cue, "Zed").map(line => line.text);
            // (A draw at which a line that is varied gets a word put before it.)
            for (let times = 0; times < 2 * written.length; ++times)
                expect(written).toContain(holdDraw(0, () => PetLineMap.pickCueLine(cue, "Zed")).text);
        }
    });
});

const NATURE = ["dependence", "sociability", "aggressiveness", "bravery", "curiosity"] as const;
// What a pet that can't stand a theme may feel at it.
const DISLIKES: PetEmotion[] = [E.Sad, E.Angry, E.Scared, E.Sleepy];

describe("how a pet takes what a thing shows", () => {
    const top = PET_TRAIT_LEVELS - 1;
    const level = fc.integer({min: 0, max: top});
    const sign = fc.integer({min: 0, max: NUM_ZODIAC_SIGNS - 1});
    const anyTraits: fc.Arbitrary<PetTraits> = fc.record({dependence: level, sociability: level, aggressiveness: level,
        bravery: level, curiosity: level, zodiac: sign});
    // (Leanings drawn as tenths: fast-check's doubles gather near zero.)
    const leaning = fc.integer({min: -40, max: 40}).map(tenths => tenths / 10);
    const anyTaste = fc.record({sign, disliked: fc.constantFrom(...DISLIKES), leanings: fc.record({dependence: leaning,
        sociability: leaning, aggressiveness: leaning, bravery: leaning, curiosity: leaning}, {requiredKeys: []})});
    const showing = (themes: {[name: string]: PetTheme}): void => PetThemeMap.use({themes, pictures: {}, objectTypes: {}});
    // A leaning to curiosity so steep that a pet at either end of it takes a theme so far one way or the other,
    // whatever its sign and its luck with it.
    const steep = (past: number): number =>
        (past + Math.abs(TASTE_SIGN_WEIGHT) + Math.abs(TASTE_LUCK_WEIGHT) + 1) / (0.5 * top);

    it("feels at what common sense settles what every pet does, in full, whatever its sign and its nature", () => {
        fc.assert(fc.property(anyTraits, fc.constantFrom(...Object.values(E)), (traits, emotion) => {
            showing({settled: {everyone: emotion}});
            expect(PetTasteUtil.getFeeling(traits, "settled")).toEqual({emotion, strength: 1, theme: "settled"});
        }));
    });

    it("takes a matter of taste by how its sign takes to the theme's, by each trait the theme leans on, for every level "
        + "it is past the middle one, and by its luck with it, which is the same every time", () => {
        fc.assert(fc.property(anyTraits, anyTaste, fc.string({minLength: 1, maxLength: 12}), (traits, taste, name) => {
            const luck = PetTasteUtil.getLuck(traits, name);
            expect(Math.abs(luck)).toBeLessThanOrEqual(1);
            expect(PetTasteUtil.getLuck({...traits}, name)).toBe(luck);
            const leant = NATURE.reduce((sum, trait) => sum + (taste.leanings[trait] ?? 0) * (traits[trait] - 0.5 * top), 0);
            expect(PetTasteUtil.getScore(traits, name, taste)).toBeCloseTo(
                TASTE_SIGN_WEIGHT * PetZodiacUtil.getPull(traits.zodiac, taste.sign) + leant + TASTE_LUCK_WEIGHT * luck, 10);
        }));
    });

    it.skipIf(top < 1)("has a luck of its own with each theme, and another with it for its sign and for each trait of "
        + "its nature", () => {
        const themes = ["first", "second", "third", "fourth", "fifth", "sixth"];
        const traits = traitsOf();
        const lucks = (of: PetTraits): number[] => themes.map(name => PetTasteUtil.getLuck(of, name));
        expect(new Set(lucks(traits)).size).toBeGreaterThan(1);
        expect(lucks({...traits, zodiac: (traits.zodiac + 1) % NUM_ZODIAC_SIGNS})).not.toEqual(lucks(traits));
        for (const trait of NATURE)
            expect(lucks({...traits, [trait]: (traits[trait] + 1) % PET_TRAIT_LEVELS}), trait).not.toEqual(lucks(traits));
    });

    it("loves a theme it takes to that far and can't stand one it is put off that far, the more strongly the further, "
        + "up to as strongly as can be; and one in between is nothing to it", () => {
        fc.assert(fc.property(anyTraits, anyTaste, (traits, taste) => {
            showing({tasted: taste});
            const score = PetTasteUtil.getScore(traits, "tasted", taste);
            const feeling = PetTasteUtil.getFeeling(traits, "tasted");
            if (Math.abs(score) < TASTE)
                expect(feeling).toBeUndefined();
            else
            {
                expect(feeling).toEqual({emotion: (score > 0) ? E.Glad : taste.disliked,
                    strength: Math.min(1, Math.abs(score) / STRONG_TASTE), theme: "tasted"});
            }
        }));
    });

    it.skipIf(top < 1)("is gladdened by a theme its nature leans to far enough, and feels what the theme stirs in a pet "
        + "that can't stand it where its nature leans from it as far, whatever its sign", () => {
        for (const disliked of DISLIKES)
        {
            showing({tasted: {sign: 0, leanings: {curiosity: steep(TASTE)}, disliked},
                craved: {sign: 0, leanings: {curiosity: steep(STRONG_TASTE)}, disliked}});
            for (let zodiac = 0; zodiac < NUM_ZODIAC_SIGNS; ++zodiac)
            {
                const [keen, cool] = [top, 0].map(curiosity => traitsOf({zodiac, curiosity}));
                expect(PetTasteUtil.getFeeling(keen, "tasted")?.emotion).toBe(E.Glad);
                expect(PetTasteUtil.getFeeling(cool, "tasted")?.emotion).toBe(disliked);
                expect(PetTasteUtil.getFeeling(keen, "craved")).toEqual({emotion: E.Glad, strength: 1, theme: "craved"});
                expect(PetTasteUtil.getFeeling(cool, "craved")).toEqual({emotion: disliked, strength: 1, theme: "craved"});
            }
        }
    });

    it("takes a thing by its type and by the picture it shows: by the first of what it shows that every pet feels "
        + "alike, and else by what this pet feels most strongly of the rest; a thing that shows nothing it feels about "
        + "is nothing to it, and no thing is anything to it until what things show is known", () => {
        const tastes = ["first", "second", "third"];
        const data: PetThemeData = {
            themes: {dreaded: {everyone: E.Scared}, mourned: {everyone: E.Sad},
                first: {sign: 0, leanings: {curiosity: 1}, disliked: E.Angry},
                second: {sign: 4, leanings: {bravery: -1.5}, disliked: E.Sleepy},
                third: {sign: 8, leanings: {dependence: 2}, disliked: E.Sad}},
            pictures: {"some/tastes": tastes, "some/both": ["third", "mourned", "dreaded"], "some/unknown": ["nowhere"]},
            objectTypes: {Lamp: ["second"], Cannon: ["dreaded"]},
        };
        const strongest = (traits: PetTraits, names: string[]) => names.map(name => PetTasteUtil.getFeeling(traits, name))
            .reduce((most, feeling) => (feeling != undefined && (most == undefined || feeling.strength > most.strength))
                ? feeling : most, undefined);
        const stirred = (traits: PetTraits, objectType: string, picture: string = "") =>
            PetTasteUtil.getStirred(traits, thingAt(PET_AT, objectType, picture));
        for (let zodiac = 0; zodiac < NUM_ZODIAC_SIGNS; ++zodiac)
        {
            for (let nature = 0; nature <= top; ++nature)
            {
                const traits = traitsOf({zodiac, curiosity: nature, bravery: nature, dependence: top - nature});
                PetThemeMap.use(data);
                expect(stirred(traits, "Canvas", "some/tastes")).toEqual(strongest(traits, tastes));
                expect(stirred(traits, "Lamp")).toEqual(PetTasteUtil.getFeeling(traits, "second"));
                expect(stirred(traits, "Lamp", "some/tastes")).toEqual(strongest(traits, ["second", ...tastes]));
                expect(stirred(traits, "Canvas", "some/both")).toEqual({emotion: E.Sad, strength: 1, theme: "mourned"});
                expect(stirred(traits, "Cannon", "some/both")).toEqual({emotion: E.Scared, strength: 1, theme: "dreaded"});
                expect(stirred(traits, "Cannon")).toEqual({emotion: E.Scared, strength: 1, theme: "dreaded"});
                for (const [objectType, picture] of [["Canvas", ""], ["Canvas", "some/other"], ["Canvas", "some/unknown"],
                    ["Door", ""]])
                {
                    expect(stirred(traits, objectType, picture), `${objectType} ${picture}`).toBeUndefined();
                }
                PetThemeMap.use(undefined);
                expect(stirred(traits, "Cannon", "some/both")).toBeUndefined();
            }
        }
    });

    it("is reached by what a thing stirs in full right beside it, by less the farther off, and not at all from as far "
        + "off as anything reaches it", () => {
        const shares = [0, 0.25, 0.5, 0.75, 1, 2];
        for (const reach of [FEEL_DISTANCE, 2 * FEEL_DISTANCE])
        {
            for (const share of shares)
                expect(PetTasteUtil.getNearness(share * reach, reach)).toBeCloseTo(Math.max(0, 1 - share ** 2), 10);
        }
        expect(PetTasteUtil.getNearness(0, FEEL_DISTANCE)).toBe(1);
        expect(PetTasteUtil.getNearness(FEEL_DISTANCE, FEEL_DISTANCE)).toBe(0);
        expect(PetTasteUtil.getNearness(1, 0)).toBe(0);
    });
});

describe("what the things in a room show to pets", () => {
    // Each picture the picture map's manifest lists, and its own keywords.
    const PICTURES: {path: string, keywords?: string, disabled?: boolean}[] = JSON.parse(fs.readFileSync(
        path.resolve(__dirname, "../../../../public/app/assets/pictures/manifest.json"), "utf8")).images;
    const keywordsOf = (picture: {keywords?: string}): string[] =>
        (picture.keywords ?? "").split(",").map(keyword => keyword.trim()).filter(keyword => keyword.length > 0);
    const names = Object.keys(PET_THEMES);
    const isForEveryone = (name: string): boolean => "everyone" in PET_THEMES[name];

    it("names, for each keyword a picture in the picture map's manifest has, the one theme it shows, or that it shows "
        + "nothing pets feel about, so that no picture's new keyword is left out of what pets feel at it", () => {
        const named = new Map<string, string>();
        const name = (keywords: string[], as: string): void => {
            for (const keyword of keywords)
            {
                expect(named.get(keyword), keyword).toBeUndefined();
                named.set(keyword, as);
            }
        };
        for (const theme of names)
            name(PET_THEMES[theme].keywords, theme);
        name(UNFELT_KEYWORDS, "nothing");
        name(UNSPOKEN_KEYWORDS, "never spoken of");
        // A keyword missing here is one to add to petThemes.ts: to a theme, or to UNFELT_KEYWORDS. Disabled pictures'
        // too, so that a new sample's keywords are named as it is saved, before anyone enables it.
        const used = new Set(PICTURES.flatMap(keywordsOf));
        expect([...used].filter(keyword => !named.has(keyword))).toEqual([]);
        // And one no picture has any longer is one to take out of it.
        expect([...named.keys()].filter(keyword => !used.has(keyword))).toEqual([]);
    });

    it("says what each picture a canvas may show shows, which its title alone doesn't tell, by pictures and themes "
        + "there are", () => {
        const paths = new Set(PICTURES.map(picture => picture.path));
        const canvases = PICTURES.filter(picture => picture.path.startsWith(`${CANVAS_IMAGE_SUBFOLDER}/`));
        expect(canvases.length).toBeGreaterThan(0);
        expect(canvases.map(picture => picture.path).filter(picturePath => PET_PICTURE_THEMES[picturePath] == undefined))
            .toEqual([]);
        for (const [picturePath, themes] of Object.entries(PET_PICTURE_THEMES))
        {
            expect(paths.has(picturePath), picturePath).toBe(true);
            expect(themes.filter(theme => PET_THEMES[theme] == undefined), picturePath).toEqual([]);
            expect(new Set(themes).size, picturePath).toBe(themes.length);
        }
    });

    it("writes each theme by a sign, traits, emotions and types of thing there are, those every pet takes alike before "
        + "the others", () => {
        // (A sign's name finds the first sign that goes by it: itself, while each has a name of its own.)
        const signs = Array.from({length: NUM_ZODIAC_SIGNS}, (_, zodiac) => zodiac);
        for (const zodiac of signs)
        {
            expect(PetZodiacUtil.getSign(PetZodiacUtil.getName(zodiac)))
                .toBe(signs.find(other => PetZodiacUtil.getName(other) == PetZodiacUtil.getName(zodiac)));
        }
        expect(PetZodiacUtil.getSign("Nonesuch")).toBeUndefined();

        for (const name of names)
        {
            const source = PET_THEMES[name];
            for (const objectType of source.objectTypes ?? [])
                expect(() => ObjectTypeConfigMap.getIndexByType(objectType), `${name}: ${objectType}`).not.toThrow();
            if ("everyone" in source)
            {
                expect([E.Glad, ...DISLIKES], name).toContain(source.everyone);
                continue;
            }
            expect(PetZodiacUtil.getSign(source.sign), `${name}: ${source.sign}`).toBeDefined();
            expect(DISLIKES, name).toContain(source.disliked);
            expect(Object.keys(source.leanings).filter(trait => !(NATURE as readonly string[]).includes(trait)), name)
                .toEqual([]);
        }
        const tastesFrom = names.findIndex(name => !isForEveryone(name));
        expect((tastesFrom < 0) ? [] : names.slice(tastesFrom).filter(isForEveryone)).toEqual([]);
    });

    it("hands whoever plays a pet the themes as written, each type of thing's, and each picture's by its keywords and "
        + "by what is said of it alone, in the themes' own order: none for a picture not in use, nor for one never "
        + "spoken of", () => {
        const data = PetThemeUtil.build();
        expect(Object.keys(data.themes)).toEqual(names);
        const objectTypes: {[objectType: string]: string[]} = {};
        for (const name of names)
        {
            const source = PET_THEMES[name];
            expect(data.themes[name], name).toEqual(("everyone" in source) ? {everyone: source.everyone}
                : {sign: PetZodiacUtil.getSign(source.sign), leanings: source.leanings, disliked: source.disliked});
            for (const objectType of source.objectTypes ?? [])
                objectTypes[objectType] = [...(objectTypes[objectType] ?? []), name];
        }
        expect(data.objectTypes).toEqual(objectTypes);

        const pictures: {[picturePath: string]: string[]} = {};
        for (const picture of PICTURES)
        {
            const keywords = keywordsOf(picture);
            const shown = names.filter(name => PET_THEMES[name].keywords.some(keyword => keywords.includes(keyword))
                || PET_PICTURE_THEMES[picture.path]?.includes(name));
            if (!picture.disabled && !keywords.some(keyword => UNSPOKEN_KEYWORDS.includes(keyword)))
                pictures[picture.path] = shown;
        }
        expect(data.pictures).toEqual(pictures);
    });

    it("stirs the same in pets of every sign and nature, where it is a thing every pet takes alike", () => {
        const level = fc.integer({min: 0, max: PET_TRAIT_LEVELS - 1});
        const anyTraits: fc.Arbitrary<PetTraits> = fc.record({dependence: level, sociability: level, aggressiveness: level,
            bravery: level, curiosity: level, zodiac: fc.integer({min: 0, max: NUM_ZODIAC_SIGNS - 1})});
        fc.assert(fc.property(anyTraits, fc.constantFrom(...names.filter(isForEveryone)), (traits, name) => {
            const source = PET_THEMES[name];
            expect(PetTasteUtil.getFeeling(traits, name))
                .toEqual({emotion: ("everyone" in source) ? source.everyone : undefined, strength: 1, theme: name});
        }));
    });

    it("comes with what pets chat in: the server's as that loads, a browser's in what it fetches, and none with a copy "
        + "written before there were any", () => {
        expect(PET_LINES.themes).toEqual(PetThemeUtil.build());
        const [name] = names;
        PetLineMap.use({...PET_LINES, themes: undefined});
        expect(PetThemeMap.getTheme(name)).toBeUndefined();
        PetLineMap.use(JSON.parse(JSON.stringify(PET_LINES)));
        expect(PetThemeMap.getTheme(name)).toEqual(PetThemeUtil.build().themes[name]);
    });
});

// Themes made up for the scenes below, each shown by the picture of its own name: one that stirs each emotion in every
// pet, the scary one being a type of thing too, whatever it shows; and one that is a matter of taste.
const FELT_BY_ALL: {[picture: string]: PetEmotion} = {"felt/glad": E.Glad, "felt/sad": E.Sad, "felt/angry": E.Angry,
    "felt/scared": E.Scared, "felt/sleepy": E.Sleepy};
const TASTED = "felt/tasted";
const TASTE_THEME = {sign: 0, leanings: {curiosity: 2}, disliked: E.Angry};
const MADE_UP: PetThemeData = {
    themes: {...Object.fromEntries(Object.entries(FELT_BY_ALL).map(([picture, everyone]) => [picture, {everyone}])),
        [TASTED]: TASTE_THEME},
    pictures: Object.fromEntries([...Object.keys(FELT_BY_ALL), TASTED].map(picture => [picture, [picture]])),
    objectTypes: {Cannon: ["felt/scared"]},
};

describe("what the things about a pet stir in it", () => {
    const SECONDS = 2;
    // Short of what sets it crying.
    const SOME = 0.5 * Math.min(1, CRY_SADNESS);
    // How far from its eyes the things of most scenes are, and how much of what they stir reaches it from so far.
    const NEAR_BY = 0.5 * FEEL_DISTANCE;
    const nearness = (distance: number): number => PetTasteUtil.getNearness(distance, FEEL_DISTANCE);
    // What one thing every pet takes alike pulls at in a pet from so far, things pulling only so hard together.
    const pullFrom = (distance: number): number => Math.min(FEEL_PULL_CAP, nearness(distance));
    // So far east of the pet's eyes, at their height.
    const off = (distance: number): Vec3 => ({...eyesOf(), x: PET_AT.x + distance});
    const showing = (picture: string, distance: number = NEAR_BY, objectId?: string): AddObjectSignal =>
        thingAt(off(distance), "Canvas", picture, objectId);
    // As many things showing a picture, right at its eyes, as stir what they stir as much as things can.
    const crowd = (picture: string): AddObjectSignal[] => Array.from({length: Math.ceil(FEEL_PULL_CAP)}, (_, i) =>
        thingAt(eyesOf(), "Canvas", picture, `${picture}-${i}`));
    const above = (at: Vec3): Vec3 => ({...at, y: at.y + SAME_FLOOR_HEIGHT + COLLISION_LAYER_HEIGHT});

    // A pet looks about it, with no time gone by for its needs.
    function look(b: PetBehavior, world: World): void
    {
        now += FEEL_SCAN_MS;
        tick(b, world);
    }

    // What the things about a pet that has just looked about it pull at in it.
    function pullsBy(world: World, traits: Partial<PetTraits> = {}, made: Made = {}): {[emotion: number]: number}
    {
        const b = behave(traits, {}, made);
        look(b, world);
        return b.pulls;
    }

    // What so long does to pets that have just looked about them, each in its own surroundings.
    function feel(pets: [PetBehavior, World][], seconds: number = SECONDS): void
    {
        now += FEEL_SCAN_MS;
        for (const [b, world] of pets)
        {
            tick(b, world);
            PetBehaviorUtil.update(b, seen(world), seconds);
        }
    }

    function expectPulls(pulls: {[emotion: number]: number}, expected: [PetEmotion, number][]): void
    {
        expect(Object.keys(pulls).sort()).toEqual(expected.map(([emotion]) => String(emotion)).sort());
        for (const [emotion, pull] of expected)
            expect(pulls[emotion], PetEmotionUtil.getName(emotion)).toBeCloseTo(Math.min(FEEL_PULL_CAP, pull), 10);
    }

    beforeEach(() => {
        PetThemeMap.use(MADE_UP);
    });

    it("is saddened by a thing every pet finds sad, by its nature, and the more the nearer its eyes the thing is, "
        + "whichever way from them", () => {
        const eyes = eyesOf();
        const aslant = 0.25 * FEEL_DISTANCE;
        const spots: [Vec3, number][] = [[eyes, 0], [off(NEAR_BY), NEAR_BY], [{...eyes, y: eyes.y + NEAR_BY}, NEAR_BY],
            [{x: eyes.x - aslant, y: eyes.y + aslant, z: eyes.z + aslant}, Math.hypot(aslant, aslant, aslant)]];
        SADNESS_GAIN_BY_AGGRESSIVENESS.slice(0, LEVELS).forEach((byAggressiveness, aggressiveness) => {
            SADNESS_GAIN_BY_BRAVERY.slice(0, LEVELS).forEach((byBravery, bravery) => {
                for (const [pos, distance] of spots)
                {
                    const b = behave({aggressiveness, bravery});
                    feel([[b, worldOf({things: [thingAt(pos, "Canvas", "felt/sad")]})]]);
                    expect(b.needs.sadness, `aggressiveness ${aggressiveness}, bravery ${bravery}, ${distance} off`)
                        .toBeCloseTo(Math.min(1, OBJECT_SADNESS_RATE * byAggressiveness * byBravery * SECONDS
                            * pullFrom(distance)), 10);
                }
            });
        });
    });

    // A moment too short for anything to die down far in.
    const MOMENT = 0.001;

    it("is angered by things that anger it, by how aggressive it is, as far as things alone anger a pet and no further: "
        + "one angrier than that already takes none from them", () => {
        const world = worldOf({things: crowd("felt/angry")});
        // (The last: angrier than things make a pet, for a moment.)
        const cases = [[0, SECONDS], [Math.min(1, OBJECT_ANGER_CAP), SECONDS],
            ...((OBJECT_ANGER_CAP < 1) ? [[0.5 * (OBJECT_ANGER_CAP + 1), MOMENT]] : [])];
        ANGER_GAIN_BY_AGGRESSIVENESS.slice(0, LEVELS).forEach((gain, aggressiveness) => {
            for (const [anger, seconds] of cases)
            {
                const [b, left] = [behave({aggressiveness}, {anger}), behave({aggressiveness}, {anger})];
                feel([[b, world], [left, worldOf()]], seconds);
                const roused = Math.min(Math.max(0, OBJECT_ANGER_CAP - left.needs.anger),
                    OBJECT_ANGER_RATE * gain * seconds * FEEL_PULL_CAP);
                expect(b.needs.anger, `aggressiveness ${aggressiveness}, from ${anger}`)
                    .toBeCloseTo(Math.min(1, left.needs.anger + roused), 10);
                // (With nothing about it, as angry a moment later as it was, all but.)
                if (seconds == MOMENT)
                    expect(left.needs.anger).toBeGreaterThan(OBJECT_ANGER_CAP);
            }
        });
    });

    it("is frightened by things that frighten it, by how timid it is, as far as things alone frighten a pet and no "
        + "further: one more afraid than that already takes none from them", () => {
        const world = worldOf({things: crowd("felt/scared")});
        // (The last: more afraid than things make a pet, short of a panic, for a moment.)
        const cases = [[0, SECONDS], [Math.min(1, OBJECT_HORROR_CAP), SECONDS],
            ...((OBJECT_HORROR_CAP < Math.min(1, PET_PANIC_START))
                ? [[0.5 * (OBJECT_HORROR_CAP + Math.min(1, PET_PANIC_START)), MOMENT]] : [])];
        HORROR_GAIN_BY_BRAVERY.slice(0, LEVELS).forEach((gain, bravery) => {
            for (const [horror, seconds] of cases)
            {
                const [b, left] = [behave({bravery}, {horror}), behave({bravery}, {horror})];
                feel([[b, world], [left, worldOf()]], seconds);
                const roused = Math.min(Math.max(0, OBJECT_HORROR_CAP - left.needs.horror),
                    OBJECT_HORROR_RATE * gain * seconds * FEEL_PULL_CAP);
                expect(b.needs.horror, `bravery ${bravery}, from ${horror}`)
                    .toBeCloseTo(Math.min(1, left.needs.horror + roused), 10);
                // (With nothing about it, as afraid a moment later as it was, all but.)
                if (seconds == MOMENT)
                    expect(left.needs.horror).toBeGreaterThan(OBJECT_HORROR_CAP);
            }
        });
    });

    it("is never roused past that by things alone, however many, however long, whatever its nature", () => {
        const world = worldOf({things: [...crowd("felt/angry"), ...crowd("felt/scared")]});
        for (let aggressiveness = 0; aggressiveness < LEVELS; ++aggressiveness)
        {
            for (let bravery = 0; bravery < LEVELS; ++bravery)
            {
                const b = behave({aggressiveness, bravery});
                const most = {anger: 0, horror: 0};
                live(b, world, 60, () => {
                    most.anger = Math.max(most.anger, b.needs.anger);
                    most.horror = Math.max(most.horror, b.needs.horror);
                });
                expect(most.anger).toBeGreaterThan(0);
                expect(most.anger).toBeLessThanOrEqual(OBJECT_ANGER_CAP + 1e-9);
                expect(most.horror).toBeGreaterThan(0);
                expect(most.horror).toBeLessThanOrEqual(OBJECT_HORROR_CAP + 1e-9);
            }
        }
    });

    it.skipIf(OBJECT_HORROR_CAP >= PET_PANIC_START)("is set in no panic by things alone, the most timid of pets among "
        + "the most frightening", () => {
        const world = worldOf({things: crowd("felt/scared")});
        for (let bravery = 0; bravery < LEVELS; ++bravery)
        {
            const b = behave({bravery});
            let panicked = false;
            live(b, world, 60, () => { panicked ||= b.action == A.Panic; });
            expect(panicked, `bravery ${bravery}`).toBe(false);
        }
    });

    it("tires the faster awake beside a thing that bores it, by so much of how fast it tires anyway", () => {
        const [b, left] = [behave(), behave()];
        feel([[b, worldOf({things: [showing("felt/sleepy")]})], [left, worldOf()]]);
        expect(left.needs.fatigue).toBeGreaterThan(0);
        expect(b.needs.fatigue).toBeCloseTo((1 + BORED_FATIGUE_SCALE * pullFrom(NEAR_BY)) * left.needs.fatigue, 10);
    });

    it("gets over its anger and its sadness the faster beside a thing that gladdens it", () => {
        const start = {anger: SOME, sadness: SOME};
        const [b, left] = [behave({}, start), behave({}, start)];
        feel([[b, worldOf({things: [showing("felt/glad")]})], [left, worldOf()]]);
        const timesAsFast = 1 + GLAD_CALM * pullFrom(NEAR_BY);
        for (const need of ["anger", "sadness"] as const)
        {
            expect(left.needs[need], need).toBeLessThan(SOME);
            expect(b.needs[need], need).toBeCloseTo(SOME * (left.needs[need] / SOME) ** timesAsFast, 10);
        }
    });

    describe("by its own taste", () => {
        // Pets of every sign, and as curious as a pet gets or as little: the first that loves the theme that is a matter
        // of taste, the first that can't stand it, and the first it is nothing to.
        const natures: Partial<PetTraits>[] = Array.from({length: NUM_ZODIAC_SIGNS * LEVELS}, (_, i) =>
            ({zodiac: i % NUM_ZODIAC_SIGNS, curiosity: Math.floor(i / NUM_ZODIAC_SIGNS)}));
        const scoreOf = (nature: Partial<PetTraits>): number => PetTasteUtil.getScore(traitsOf(nature), TASTED, TASTE_THEME);
        const lover = natures.find(nature => scoreOf(nature) >= TASTE);
        const hater = natures.find(nature => scoreOf(nature) <= -TASTE);
        const neither = natures.find(nature => Math.abs(scoreOf(nature)) < TASTE);

        it.skipIf(lover == undefined || hater == undefined || neither == undefined)("is gladdened by a thing that shows "
            + "what it loves, as strongly as it loves that, and stirred by one that shows what it can't stand as that "
            + "stirs such a pet; a thing that is nothing to it stirs nothing, and two pets alike in sign and nature "
            + "take a thing alike", () => {
            const world = worldOf({things: [showing(TASTED)]});
            const feelings = [lover!, hater!].map(nature => PetTasteUtil.getFeeling(traitsOf(nature), TASTED)!);
            expect(feelings.map(({emotion}) => emotion)).toEqual([E.Glad, TASTE_THEME.disliked]);
            [lover!, hater!].forEach((nature, i) => {
                const pulls = pullsBy(world, nature);
                expectPulls(pulls, [[feelings[i].emotion, feelings[i].strength * nearness(NEAR_BY)]]);
                expect(pullsBy(world, nature, {objectId: "petZZZZ9", name: "Another"})).toEqual(pulls);
            });
            expect(pullsBy(world, neither!)).toEqual({});
        });
    });

    it("is pulled at by all the things of one emotion together, as hard as things pull at most, each emotion apart", () => {
        const [farther, farthest] = [0.75 * FEEL_DISTANCE, 0.9 * FEEL_DISTANCE];
        expectPulls(pullsBy(worldOf({things: [showing("felt/sad", farther, "one"), showing("felt/sad", farthest, "two"),
            showing("felt/scared", farthest), showing("felt/glad", farther)]})),
            [[E.Sad, nearness(farther) + nearness(farthest)], [E.Scared, nearness(farthest)], [E.Glad, nearness(farther)]]);
        expect(pullsBy(worldOf({things: [...crowd("felt/sad"), showing("felt/sad", 0, "one more")]})))
            .toEqual({[E.Sad]: FEEL_PULL_CAP});
    });

    it("takes a thing by its type too, whatever it shows", () => {
        expectPulls(pullsBy(worldOf({things: [thingAt(off(NEAR_BY), "Cannon")]})), [[E.Scared, nearness(NEAR_BY)]]);
    });

    // (A wall a cell thick, halfway to a thing: with room for it between the two.)
    const WALLED_OFF = 0.75 * FEEL_DISTANCE;
    it.skipIf(WALLED_OFF <= 2 * VOXEL_CELL_SIZE)("is stirred by nothing it can't see, nothing farther from its eyes than "
        + "things reach it, and nothing that shows nothing pets feel about", () => {
        const thing = showing("felt/sad", WALLED_OFF);
        expectPulls(pullsBy(worldOf({things: [thing]})), [[E.Sad, nearness(WALLED_OFF)]]);
        const voxels = openGrid();
        const row = PET_AT.z / VOXEL_CELL_SIZE;
        const col = Math.floor((PET_AT.x + 0.5 * WALLED_OFF) / VOXEL_CELL_SIZE);
        fill(voxels, [row - 3, row + 2], [col, col]);
        expect(pullsBy(worldOf({voxels, things: [thing]}))).toEqual({});

        expect(Object.keys(pullsBy(worldOf({things: [showing("felt/sad", 0.999 * FEEL_DISTANCE)]})))).toEqual([String(E.Sad)]);
        expect(pullsBy(worldOf({things: [showing("felt/sad", 1.001 * FEEL_DISTANCE)]}))).toEqual({});
        for (const shown of [thingAt(eyesOf(), "Canvas"), thingAt(eyesOf(), "Canvas", "felt/nothing"), thingAt(eyesOf(), "Door")])
            expect(pullsBy(worldOf({things: [shown]}))).toEqual({});
    });

    it.skipIf(SLEEP_AT > 1)("is stirred by nothing in its sleep, from the moment it lies down", () => {
        const world = worldOf({things: [...crowd("felt/sad"), ...crowd("felt/sleepy"), ...crowd("felt/scared")]});
        const [b, left] = [behave(), behave()];
        // Awake still, it has looked about it; then, worn out, it lies down.
        look(b, world);
        look(left, worldOf());
        expectPulls(b.pulls, [[E.Sad, FEEL_PULL_CAP], [E.Sleepy, FEEL_PULL_CAP], [E.Scared, FEEL_PULL_CAP]]);
        expect([b.action, left.action]).not.toContain(A.Sleep);
        b.needs.fatigue = left.needs.fatigue = 1;
        tick(b, world);
        tick(left, worldOf());
        expect([b.action, left.action]).toEqual([A.Sleep, A.Sleep]);

        PetBehaviorUtil.update(b, seen(world), SECONDS);
        PetBehaviorUtil.update(left, seen(worldOf()), SECONDS);
        expect([b.action, b.needs.sadness, b.needs.horror]).toEqual([A.Sleep, 0, 0]);
        expect(left.needs.fatigue).toBeLessThan(1);
        expect(b.needs.fatigue).toBe(left.needs.fatigue);
    });

    it("looks about it only now and then: a thing put by it is nothing to it until it next looks, and one taken away "
        + "stirs it until then", () => {
        const world = worldOf();
        const b = behave();
        look(b, world);
        expect(b.pulls).toEqual({});

        world.things = [thingAt(eyesOf(), "Canvas", "felt/sad")];
        now += FEEL_SCAN_MS - 1;
        tick(b, world);
        expect(b.pulls).toEqual({});
        now += 1;
        tick(b, world);
        expectPulls(b.pulls, [[E.Sad, 1]]);

        world.things = [];
        now += FEEL_SCAN_MS - 1;
        tick(b, world);
        expectPulls(b.pulls, [[E.Sad, 1]]);
        now += 1;
        tick(b, world);
        expect(b.pulls).toEqual({});
    });

    it("first looks about it within one such while of coming, pets that come together at moments of their own", () => {
        const waits = Array.from({length: 8}, (_, i) => behave({}, {}, {objectId: `petC000${i}`}).nextFeelAt - now);
        expect(waits.every(wait => wait >= 0 && wait < FEEL_SCAN_MS)).toBe(true);
        expect(new Set(waits).size).toBeGreaterThan(1);
    });

    it.skipIf(CRY_SADNESS > 1)("takes no sadness from the things about it for a while after a cry, having let it out, "
        + "though they stir the rest in it as ever", () => {
        // (The draws that tell how long its cry lasts and how long it is spent, held near either end.)
        for (const draw of [0, 0.999])
        {
            const world = worldOf();
            const b = behave({}, {sadness: 1});
            holdDraw(draw, () => {
                tick(b, world);
                expect(b.action).toBe(A.Cry);
                liveUntil(b, world, () => b.action != A.Cry, (CRY_TRAVEL_MS + Math.max(...CRY_MS)) / 1000 + 5 * BEAT_SECONDS);
            });
            expect(b.action).not.toBe(A.Cry);
            const ended = now;
            const spentFor = EMOTION_SPENT_MS[0] + draw * (EMOTION_SPENT_MS[1] - EMOTION_SPENT_MS[0]);
            world.things = [thingAt(eyesOf(b.at), "Canvas", "felt/sad"), thingAt(eyesOf(b.at), "Canvas", "felt/scared")];
            b.needs.sadness = b.needs.horror = 0;

            now = ended + spentFor - 1;
            PetBehaviorUtil.update(b, seen(world), SECONDS);
            expectPulls(b.pulls, [[E.Sad, 1], [E.Scared, 1]]);
            expect(b.needs.sadness).toBe(0);
            expect(b.needs.horror).toBeGreaterThan(0);

            now = ended + spentFor;
            PetBehaviorUtil.update(b, seen(world), SECONDS);
            expect(b.needs.sadness).toBeCloseTo(Math.min(1, OBJECT_SADNESS_RATE
                * PetEmotionUtil.getSadnessGain(b.identity.traits) * SECONDS * Math.min(FEEL_PULL_CAP, 1)), 10);
        }
    });

    describe("and a pet it loves, near it", () => {
        const traits = traitsOf();
        const loves = (other: Other) => PetAffinityUtil.loves(PET_ID, traits, other.objectId, other.identity.traits);
        const hates = (other: Other) => PetAffinityUtil.hates(PET_ID, traits, other.objectId, other.identity.traits);
        const [loved] = findOthers(1, loves);
        const [plain] = findOthers(1, other => !loves(other) && !hates(other));

        it.skipIf(loved == undefined || plain == undefined)("gladdens it, the more the nearer, along with the things "
            + "that do: not one on another floor, nor one farther off than things reach it, nor a pet that is nothing "
            + "to it", () => {
            expectPulls(pullsBy(worldOf({pets: [petAt(loved!, east(NEAR_BY))]})), [[E.Glad, nearness(NEAR_BY)]]);
            expectPulls(pullsBy(worldOf({pets: [petAt(loved!, east(NEAR_BY))], things: [showing("felt/glad", 0.75 * FEEL_DISTANCE)]})),
                [[E.Glad, nearness(NEAR_BY) + nearness(0.75 * FEEL_DISTANCE)]]);
            for (const pet of [petAt(loved!, above(east(NEAR_BY))), petAt(loved!, east(1.001 * FEEL_DISTANCE)),
                petAt(plain!, east(NEAR_BY))])
            {
                expect(pullsBy(worldOf({pets: [pet]}))).toEqual({});
            }
        });

        it.skipIf(loved == undefined)("has it over its sadness the faster", () => {
            const b = behave({}, {sadness: SOME});
            feel([[b, worldOf({pets: [petAt(loved!, east(NEAR_BY))]})]]);
            expect(b.needs.sadness).toBeCloseTo(
                SOME * Math.exp(-SADNESS_DECAY * (1 + GLAD_CALM * pullFrom(NEAR_BY)) * SECONDS), 10);
        });
    });

    describe("and a pet it hates, near enough to set on", () => {
        const hatedBy = (traits: Partial<PetTraits>) => (other: Other): boolean =>
            PetAffinityUtil.hates(PET_ID, traitsOf(traits), other.objectId, other.identity.traits);
        // One that a pet as aggressive as each level hates; and of a pet of these scenes' nature, one it hates and one
        // it does not.
        const foes = Array.from({length: LEVELS}, (_, aggressiveness) =>
            findOthers(1, hatedBy({aggressiveness}), UNLIKABLE)[0]);
        const [foe] = findOthers(1, hatedBy({}));
        const [plain] = findOthers(1, other => !hatedBy({})(other));
        const WITHIN = 0.5 * ATTACK_SIGHT;

        it.skipIf(foes.includes(undefined))("angers it, by how aggressive it is", () => {
            ANGER_GAIN_BY_AGGRESSIVENESS.slice(0, LEVELS).forEach((gain, aggressiveness) => {
                const b = behave({aggressiveness});
                feel([[b, worldOf({pets: [petAt(foes[aggressiveness]!, east(0.999 * ATTACK_SIGHT))]})]]);
                expect(b.needs.anger, `aggressiveness ${aggressiveness}`)
                    .toBeCloseTo(Math.min(1, HATED_ANGER_RATE * gain * SECONDS), 10);
            });
        });

        it.skipIf(foe == undefined || plain == undefined || SLEEP_AT > 1)("does not from farther off, from another "
            + "floor or dead, nor does a pet that is nothing to it, nor any while it sleeps", () => {
            for (const pet of [petAt(foe!, east(1.001 * ATTACK_SIGHT)), petAt(foe!, above(east(WITHIN))),
                petAt(foe!, east(WITHIN), {action: A.Dead}), petAt(plain!, east(WITHIN))])
            {
                const b = behave();
                feel([[b, worldOf({pets: [pet]})]]);
                expect(b.needs.anger).toBe(0);
            }

            const world = worldOf({pets: [petAt(foe!, east(WITHIN))]});
            const asleep = behave({}, {fatigue: 1});
            tick(asleep, world);
            expect(asleep.action).toBe(A.Sleep);
            feel([[asleep, world]]);
            expect(asleep.needs.anger).toBe(0);
        });

        it.skipIf(foe == undefined)("is calmed out of its anger at it no faster by the things that gladden it", () => {
            const pets = [petAt(foe!, east(WITHIN))];
            const [b, left] = [behave({}, {anger: SOME}), behave({}, {anger: SOME})];
            feel([[b, worldOf({pets, things: [showing("felt/glad")]})], [left, worldOf({pets})]]);
            expect(b.pulls[E.Glad]).toBeGreaterThan(0);
            expect(b.needs.anger).toBeCloseTo(left.needs.anger, 10);
        });
    });

    // A type of thing the game's own themes have every pet take alike, if there is one.
    const typed = Object.entries(PET_LINES.themes?.objectTypes ?? {})
        .find(([, [name]]) => "everyone" in (PET_LINES.themes?.themes[name] ?? {}));
    it.skipIf(typed == undefined)("is stirred by the game's own things once what they show has come with what pets chat "
        + "in, and by none before", () => {
        const [objectType, [name]] = typed!;
        const theme = PET_LINES.themes!.themes[name];
        const world = worldOf({things: [thingAt(eyesOf(), objectType)]});
        PetLineMap.use({...PET_LINES, themes: undefined});
        expect(pullsBy(world)).toEqual({});
        PetLineMap.use(PET_LINES);
        expectPulls(pullsBy(world), [[("everyone" in theme) ? theme.everyone : E.Plain, 1]]);
    });
});

describe("a pet's fight with a pet it hates", () => {
    const SECONDS = 2;
    const MILDEST = 0;
    // (The top level of any trait.)
    const FIERCEST = TOP_TRAIT_LEVEL;
    const between = ([least, most]: number[], draw: number): number => least + draw * (most - least);
    const hatedBy = (traits: Partial<PetTraits>) => (other: Other): boolean =>
        PetAffinityUtil.hates(PET_ID, traitsOf(traits), other.objectId, other.identity.traits);
    // One that a pet as aggressive as each level hates; and pets that neither the mildest of pets nor the fiercest
    // hates, each under an id of its own.
    const foes = Array.from({length: LEVELS}, (_, aggressiveness) =>
        findOthers(1, hatedBy({aggressiveness}), UNLIKABLE)[0]);
    const strangers = findOthers(5, other => !hatedBy({aggressiveness: MILDEST})(other)
        && !hatedBy({aggressiveness: FIERCEST})(other) && !foes.some(foe => foe?.objectId == other.objectId));
    // How far off a pet it hates stands, near enough to set on; and how far off a fight is, near enough to frighten any
    // pet.
    const WITHIN = 0.5 * ATTACK_SIGHT;
    const IN_SIGHT = 0.5 * PET_ATTACK_FRIGHT.reach * Math.min(...PET_FRIGHT_RADIUS_BY_BRAVERY);
    // A fight's fright, less what it rouses, so that no pet panics over it.
    const FIGHT_SEEN = {anger: 0, horror: 0, reach: PET_ATTACK_FRIGHT.reach};
    // Whether a pet is over its flight or its start before it is over keeping the peace.
    const PEACE_OUTLASTS_FLIGHT = Math.min(...FIGHT_SEEN_PEACE_MS) > Math.max(...FLEE_MS, ...PET_SHY_MS) + 1;

    // A pet keeps the peace with one it hates, near it, until a moment and no longer: over any fright, and as angry as
    // can be, with the draw by which it then sets on that pet held low.
    function expectPeaceUntil(b: PetBehavior, world: World, foe: PetSighting, until: number): void
    {
        world.pets = [foe];
        for (const [moment, fights] of [[until - 1, false], [until, true]] as const)
        {
            b.needs.horror = 0;
            b.needs.anger = 1;
            now = moment;
            holdDraw(0, () => tick(b, world));
            expect(b.action == A.Attack && b.targetId == foe.objectId, fights ? "from then" : "till then").toBe(fights);
        }
    }

    it.skipIf(foes.includes(undefined) || ATTACK_ANGER > 1 || !(ATTACK_CHANCE > 0))("is begun as often as pets set on "
        + "one, once it is angry enough at one near enough to set on, which it else lets be; and that fight over, or "
        + "that pet let be, it is neither angered by one nor sets on one for a while", () => {
        // (The same draw tells how long it then keeps the peace.)
        for (const draw of drawsAbout(ATTACK_CHANCE))
        {
            const foe = petAt(foes[traitsOf().aggressiveness]!, east(WITHIN));
            const world = worldOf({pets: [foe]});
            const b = behave({}, {anger: ATTACK_ANGER});
            holdDraw(draw, () => tick(b, world));
            expect(b.action == A.Attack && b.targetId == foe.objectId, `${draw}`).toBe(draw < ATTACK_CHANCE);
            if (b.action == A.Attack)
            {
                // (Its foe gone, which ends the fight.)
                world.pets = [];
                holdDraw(draw, () => tick(b, world));
                expect(b.action, `${draw}`).toBe(A.Idle);
            }
            const until = now + between(ATTACK_COOLDOWN_MS, draw);

            world.pets = [foe];
            b.needs.anger = 0;
            now = until - 1;
            PetBehaviorUtil.update(b, seen(world), SECONDS);
            expect(b.needs.anger, `${draw}`).toBe(0);
            expectPeaceUntil(b, world, foe, until);
        }
    });

    it.skipIf(foes.includes(undefined) || strangers.includes(undefined) || LEVELS < 2 || ATTACK_ANGER > 1
        || !PEACE_OUTLASTS_FLIGHT)("of other pets, seen to begin near it, puts off any of its own for a while", () => {
        const [attacker, victim] = strangers as Other[];
        // (The draw that tells how long it then keeps the peace, held near either end.)
        for (const draw of [0, 0.999])
        {
            const foe = petAt(foes[MILDEST]!, west(WITHIN));
            const world = worldOf({pets: [petAt(attacker, east(IN_SIGHT)), petAt(victim, east(IN_SIGHT + 1)), foe]});
            const b = behave({aggressiveness: MILDEST});
            PetBehaviorUtil.expose(b, seen(world), east(IN_SIGHT), FIGHT_SEEN, [attacker.objectId, victim.objectId]);
            now += Math.max(...PET_START_MS);
            holdDraw(draw, () => tick(b, world));
            expectPeaceUntil(b, world, foe, now + between(FIGHT_SEEN_PEACE_MS, draw));
        }
    });

    it.skipIf(strangers.includes(undefined) || ATTACK_ANGER > 1 || FIERCEST < 0 || FIERCEST >= LEVELS)("of other pets is "
        + "joined by the most aggressive of pets that sees it begin, angry enough, against one of them, as often as pets "
        + "set on one: unless it has just fought", () => {
        const [attacker, victim] = strangers as Other[];
        const world = worldOf({pets: [petAt(attacker, east(IN_SIGHT)), petAt(victim, east(IN_SIGHT + 1))]});
        // It takes the fight in, by such a draw.
        const takeIn = (b: PetBehavior, draw: number): void => {
            tick(b, world);
            expect(b.action).toBe(A.Idle);
            PetBehaviorUtil.expose(b, seen(world), east(IN_SIGHT), FIGHT_SEEN, [attacker.objectId, victim.objectId]);
            now += Math.max(...PET_START_MS);
            holdDraw(draw, () => tick(b, world));
        };
        for (const draw of drawsAbout(ATTACK_CHANCE))
        {
            const joining = behave({aggressiveness: FIERCEST}, {anger: ATTACK_ANGER});
            takeIn(joining, draw);
            expect(joining.action == A.Attack, `${draw}`).toBe(draw < ATTACK_CHANCE);
            if (joining.action == A.Attack)
                expect([attacker.objectId, victim.objectId]).toContain(joining.targetId);
        }

        // (As after a fight of its own, which it is not over yet.)
        const spent = behave({aggressiveness: FIERCEST}, {anger: ATTACK_ANGER});
        spent.nextAttackAt = now + Math.max(...PET_START_MS) + 1;
        takeIn(spent, 0);
        expect(spent.action).not.toBe(A.Attack);
    });

    it.skipIf(foes.includes(undefined) || ATTACK_ANGER > 1 || !PEACE_OUTLASTS_FLIGHT)("is taken up by a pet set on as "
        + "often as its aggressiveness has it, and else run from, crying out; and having run, it starts none of its own "
        + "for a while", () => {
        COUNTER_CHANCE_BY_AGGRESSIVENESS.slice(0, LEVELS).forEach((chance, aggressiveness) => {
            for (const draw of drawsAbout(chance))
            {
                const label = `aggressiveness ${aggressiveness}, at ${draw}`;
                const at = east(0.5 * Math.min(PET_ATTACK_REACH, ATTACK_SIGHT));
                const attacker = petAt(foes[aggressiveness]!, at, {action: A.Attack, targetId: PET_ID});
                const world = worldOf({pets: [attacker]});
                const b = behave({aggressiveness});
                tick(b, world);
                now += Math.max(...PET_START_MS);
                holdDraw(draw, () => tick(b, world));
                if (draw < chance)
                    expect([b.action, b.targetId], label).toEqual([A.Attack, attacker.objectId]);
                else
                {
                    expect([b.action, b.saying], label).toEqual([A.Flee, "<attacked:>"]);
                    expectPeaceUntil(b, world, petAt(foes[aggressiveness]!, at), now + between(FIGHT_SEEN_PEACE_MS, draw));
                }
            }
        });
    });

    it.skipIf(strangers.includes(undefined))("frightens a pet that sees it begin, and no more as another joins in "
        + "against the one set on or as that one fights back, which a fight begun apart from it does", () => {
        const [first, second, third, fourth, fifth] = strangers as Other[];
        const spot = (steps: number): Vec3 => ({...east(IN_SIGHT), z: PET_AT.z + steps});
        const fighting = (who: Other, whom: Other, steps: number): PetSighting =>
            petAt(who, spot(steps), {action: A.Attack, targetId: whom.objectId});
        const expose = vi.spyOn(PetBehaviorUtil, "expose");
        const b = behave();
        const world = worldOf();
        const seeing = (pets: PetSighting[]): number => {
            world.pets = pets;
            tick(b, world);
            return expose.mock.calls.length;
        };

        expect(seeing([petAt(first, spot(0)), petAt(second, spot(1))])).toBe(0);
        expect(seeing([fighting(first, second, 0), petAt(second, spot(1))])).toBe(1);
        expect(expose).toHaveBeenLastCalledWith(b, expect.anything(), spot(0), PET_ATTACK_FRIGHT,
            [first.objectId, second.objectId]);
        expect(seeing([fighting(first, second, 0), petAt(second, spot(1)), fighting(third, second, 2)])).toBe(1);
        expect(seeing([fighting(first, second, 0), fighting(second, first, 1), fighting(third, second, 2)])).toBe(1);
        expect(seeing([fighting(first, second, 0), fighting(second, first, 1), fighting(third, second, 2),
            fighting(fourth, fifth, 3), petAt(fifth, spot(4))])).toBe(2);
    });
});

// What pets chat in, made up for a scene: nothing but what the scene gives it.
function linesOf(more: Partial<PetLineData> = {}): PetLineData
{
    return {talks: [], readingTalks: [], objectRemarks: {}, readingObjectRemarks: {}, ownerRemarks: [],
        strangerRemarks: [], readingPersonRemarks: [],
        editRemarks: {blockAdded: [], blockRemoved: [], blockChanged: [], objectAdded: [], objectRemoved: [],
            objectChanged: []}, ...more};
}

function say(text: string, mood: number = 0, more: Partial<PetLine> = {}): PetLine
{
    return {text, mood, ...more};
}

describe("what a pet says, by how it feels", () => {
    const EERIE: PetThingFeeling = {emotion: E.Scared, strength: 1, theme: "eerie"};
    const DEAR: PetThingFeeling = {emotion: E.Glad, strength: 1, theme: "dear"};
    // What a chat written for an emotion is told to the room as, by its place among that emotion's.
    const told = (emotion: PetEmotion, place: number): number => PET_EMOTION_TOPIC_RADIX * emotion + place;

    // What a pick gives at draws spread evenly, with nothing said lately each time: each of a pool as often as any
    // other of it.
    function picks<T>(data: PetLineData, pick: () => T): T[]
    {
        return evenDraws(DRAWS).map(draw => {
            PetLineMap.use(data);
            return holdDraw(draw, pick);
        });
    }

    // The lines picked, each once, in order.
    function textsOf(picked: (PetLine | undefined)[]): string[]
    {
        return [...new Set(picked.map(line => line?.text ?? "(nothing)"))].sort();
    }

    // Each of some lines was picked as often as its share of the picks, by what it weighs among them, to the draw; and
    // nothing else was.
    function expectLineShares(picked: (PetLine | undefined)[], weights: [string, number][]): void
    {
        const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
        expect(textsOf(picked)).toEqual(weights.map(([text]) => text).sort());
        for (const [text, weight] of weights)
        {
            expect(Math.abs(picked.filter(line => line?.text == text).length - picked.length * weight / total), text)
                .toBeLessThanOrEqual(1 + 1e-9);
        }
    }

    beforeEach(() => {
        // (Lines as written: how one is said is a scene of its own.)
        vi.spyOn(PetLineMap, "vary").mockImplementation(line => line);
    });

    it("takes a line written for a pet at ease as one of an emotion by its mark, and else by its mood: a glad line as a "
        + "glad pet's, a sorry one as a sad pet's, and one of neither as a glad or a plain pet's", () => {
        const data = linesOf({ownerRemarks: [say("Glad.", 1), say("Neither."), say("Sorry.", -1),
            say("Cross.", -1, {emotion: E.Angry}), say("Drowsy.", 0, {emotion: E.Sleepy}),
            say("Afraid, said merrily.", 1, {emotion: E.Scared})]});
        const said = (emotion: PetEmotion): string[] =>
            textsOf(picks(data, () => PetLineMap.pickPersonRemark(true, "Zed", true, emotion)));
        expect(said(E.Glad)).toEqual(["Glad.", "Neither."]);
        expect(said(E.Plain)).toEqual(["Neither."]);
        expect(said(E.Sad)).toEqual(["Sorry."]);
        expect(said(E.Angry)).toEqual(["Cross."]);
        expect(said(E.Sleepy)).toEqual(["Drowsy."]);
        expect(said(E.Scared)).toEqual(["Afraid, said merrily."]);
    });

    it("says a line picked in an emotion other than a pet's at ease as one of that emotion, whatever it was written "
        + "as, and one of a pet at ease as written", () => {
        PetLineMap.use(linesOf({ownerRemarks: [say("Neither."), say("Sorry.", -1)],
            objectRemarks: {Canvas: [say("A picture."), say("Poor picture.", -1)]},
            emotions: {[E.Sleepy]: {ownerRemarks: [say("Written plainly.")], objectRemarks: {Canvas: [say("Dull.")]}}}}));
        expect(PetLineMap.pickPersonRemark(true, "Zed", true, E.Sad)).toEqual(say("Sorry.", -1, {emotion: E.Sad}));
        expect(PetLineMap.pickPersonRemark(true, "Zed", true, E.Sleepy)).toEqual(say("Written plainly.", 0, {emotion: E.Sleepy}));
        expect(PetLineMap.pickObjectRemark("Canvas", true, E.Sad)).toEqual(say("Poor picture.", -1, {emotion: E.Sad}));
        expect(PetLineMap.pickObjectRemark("Canvas", true, E.Sleepy)).toEqual(say("Dull.", 0, {emotion: E.Sleepy}));
        for (const atEase of [E.Glad, E.Plain])
        {
            expect(PetLineMap.pickPersonRemark(true, "Zed", true, atEase)).toEqual(say("Neither."));
            expect(PetLineMap.pickObjectRemark("Canvas", true, atEase)).toEqual(say("A picture."));
        }
    });

    it("has a word for its owner, for anyone else, and, kept by a room, of its being the room's among those for anyone, "
        + "each by name and of the emotion it is in: those written for that emotion beside a pet at ease's that are of "
        + "it", () => {
        const data = linesOf({
            ownerRemarks: [say(`Mine, ${PET_NAME_SLOT}.`, -1), say("Not this.", 1)],
            strangerRemarks: [say(`Anyone, ${PET_NAME_SLOT}.`, -1), say("Nor this.")],
            residentRemarks: [say(`The room's, ${PET_NAME_SLOT}.`, -1), say("Nor yet this.", 1)],
            emotions: {[E.Sad]: {ownerRemarks: [say(`Mine in tears, ${PET_NAME_SLOT}.`, -1)],
                strangerRemarks: [say(`Anyone in tears, ${PET_NAME_SLOT}.`, -1), say("My owner is away.", -1, {owned: true})],
                residentRemarks: [say(`The room's in tears, ${PET_NAME_SLOT}.`, -1)]},
                [E.Angry]: {ownerRemarks: [say("Nor this either.", -1)]}},
        });
        const said = (toOwner: boolean, owned: boolean): string[] =>
            textsOf(picks(data, () => PetLineMap.pickPersonRemark(toOwner, "Zed", owned, E.Sad)));
        expect(said(true, true)).toEqual(["Mine in tears, Zed.", "Mine, Zed."].sort());
        expect(said(false, true)).toEqual(["Anyone in tears, Zed.", "Anyone, Zed.", "My owner is away."].sort());
        expect(said(false, false)).toEqual(["Anyone in tears, Zed.", "Anyone, Zed.", "The room's in tears, Zed.",
            "The room's, Zed."].sort());
    });

    it("with no word of its emotion for someone, says a plain pet's; and none where it has not even that", () => {
        const data = linesOf({ownerRemarks: [say("Glad.", 1), say("Neither."), say("Sorry.", -1)]});
        for (const emotion of [E.Angry, E.Scared, E.Sleepy])
        {
            expect(picks(data, () => PetLineMap.pickPersonRemark(true, "Zed", true, emotion)))
                .toEqual(Array.from({length: DRAWS}, () => say("Neither.")));
        }
        PetLineMap.use(linesOf({ownerRemarks: [say("Glad.", 1), say("Sorry.", -1)]}));
        for (const emotion of [E.Plain, E.Angry])
            expect(PetLineMap.pickPersonRemark(true, "Zed", true, emotion)).toBeUndefined();
    });

    it("begins a chat of the emotion it is in: at ease one written for a pet at ease, by its first line; else one of "
        + "those that is of its emotion, or one written for that emotion, told to the room by the emotion and its place "
        + "among that emotion's; and with none of its emotion, a plain pet's", () => {
        const data = linesOf({
            talks: [[say("Glad.", 1), say("Oh?")], [say("Neither."), say("Oh?")], [say("Sorry.", -1), say("Oh?")],
                [say("Cross.", -1, {emotion: E.Angry}), say("Oh?")]],
            emotions: {[E.Sad]: {talks: [[say("In tears.", -1), say("There.")], [say("In tears still.", -1), say("There.")]]},
                [E.Scared]: {talks: [[say("Afraid.", -1), say("There.")]]}},
        });
        const begun = (emotion: PetEmotion): (number | undefined)[] =>
            [...new Set(picks(data, () => PetLineMap.pickSmallTalk(true, emotion)))].sort((a, b) => (a ?? -1) - (b ?? -1));
        expect(begun(E.Glad)).toEqual([0, 1]);
        expect(begun(E.Plain)).toEqual([1]);
        expect(begun(E.Sad)).toEqual([2, told(E.Sad, 0), told(E.Sad, 1)]);
        expect(begun(E.Angry)).toEqual([3]);
        expect(begun(E.Scared)).toEqual([told(E.Scared, 0)]);
        expect(begun(E.Sleepy)).toEqual([1]);
        PetLineMap.use(data);
        expect(PetLineMap.getSmallTalkTopics()).toEqual([0, 1, 2, 3, told(E.Sad, 0), told(E.Sad, 1), told(E.Scared, 0)]);
    });

    it("begins a chat that holds a line presuming an owner only between two pets that each have one, in whatever "
        + "emotion", () => {
        const data = linesOf({
            talks: [[say("Neither."), say("Oh?")], [say("My owner.", 0, {owned: true}), say("Oh?")]],
            emotions: {[E.Sad]: {talks: [[say("In tears.", -1), say("Is your owner by?", 0, {owned: true})],
                [say("In tears still.", -1), say("There.")]]}},
        });
        const begun = (owned: boolean, emotion: PetEmotion): (number | undefined)[] =>
            [...new Set(picks(data, () => PetLineMap.pickSmallTalk(owned, emotion)))].sort((a, b) => (a ?? -1) - (b ?? -1));
        expect(begun(true, E.Plain)).toEqual([0, 1]);
        expect(begun(false, E.Plain)).toEqual([0]);
        expect(begun(true, E.Sad)).toEqual([told(E.Sad, 0), told(E.Sad, 1)]);
        expect(begun(false, E.Sad)).toEqual([told(E.Sad, 1)]);
    });

    it("says its own lines of a chat written for an emotion in that emotion, but for a glad one and one marked "
        + "otherwise, the other's being as written; and has no line of a chat there is none of", () => {
        const talk = [say("In tears.", -1), say("There, there.", 1), say("No better."), say("Oh dear."),
            say("Thank you.", 1), say("Mm."), say("And cross.", -1, {emotion: E.Angry})];
        PetLineMap.use(linesOf({talks: [[say("Neither."), say("Oh?")]], emotions: {[E.Sad]: {talks: [talk]}}}));
        expect(PetLineMap.getSmallTalk(told(E.Sad, 0))).toEqual([{...talk[0], emotion: E.Sad}, talk[1],
            {...talk[2], emotion: E.Sad}, talk[3], talk[4], talk[5], talk[6]]);
        expect(PetLineMap.getSmallTalk(0)).toEqual([say("Neither."), say("Oh?")]);
        for (const unknown of [1, told(E.Sad, 1), told(E.Angry, 0)])
            expect(PetLineMap.getSmallTalk(unknown)).toEqual([]);
    });

    it("has a word on a thing of what the thing stirs in the pet, whatever the pet feels itself: on what the thing "
        + "shows, on a thing of its type, or one that does for any thing, with what a thing of that type is called in "
        + "it, each as often as it weighs", () => {
        const data = linesOf({thingNames: {Canvas: "picture"}, emotions: {[E.Scared]: {
            themeRemarks: {eerie: [say("How eerie.", -1)], other: [say("Not this.", -1)]},
            objectRemarks: {Canvas: [say("A scary picture.", -1)], Lamp: [say("Nor this.", -1)]},
            thingRemarks: [say(`That ${PET_THING_SLOT} scares me. Bad ${PET_THING_SLOT}.`, -1)]}}});
        for (const own of [E.Glad, E.Sad, E.Scared])
        {
            const picked = picks(data, () => PetLineMap.pickObjectRemark("Canvas", true, own, EERIE));
            expectLineShares(picked, [["How eerie.", THEME_LINE_WEIGHT], ["A scary picture.", TYPE_LINE_WEIGHT],
                ["That picture scares me. Bad picture.", 1]]);
            expect(picked.every(line => line?.emotion == E.Scared)).toBe(true);
        }
    });

    it("says of a thing that stirs nothing in it a word of the emotion it is in itself: on a thing of its type, a pet "
        + "at ease's that is of that emotion among them, or one that does for any thing, where a thing of that type is "
        + "called anything", () => {
        const data = linesOf({thingNames: {Canvas: "picture"},
            objectRemarks: {Canvas: [say("Pictures make me drowsy.", 0, {emotion: E.Sleepy}), say("A picture.")]},
            emotions: {[E.Sleepy]: {themeRemarks: {eerie: [say("Not this.")]}, objectRemarks: {Lamp: [say("A dull lamp.")]},
                thingRemarks: [say(`That ${PET_THING_SLOT} bores me.`)]}}});
        expectLineShares(picks(data, () => PetLineMap.pickObjectRemark("Canvas", true, E.Sleepy)),
            [["Pictures make me drowsy.", TYPE_LINE_WEIGHT], ["That picture bores me.", 1]]);
        expectLineShares(picks(data, () => PetLineMap.pickObjectRemark("Lamp", true, E.Sleepy)), [["A dull lamp.", 1]]);
    });

    it("speaks of a thing it loves in a glad line alone, whatever it feels itself, never in one of neither mood, which "
        + "it has for a thing that is nothing to it", () => {
        const data = linesOf({objectRemarks: {Canvas: [say("Lovely!", 1), say("A picture."), say("Poor picture.", -1)]},
            emotions: {[E.Glad]: {themeRemarks: {dear: [say("My favorite!", 1)]}}}});
        for (const own of [E.Glad, E.Plain, E.Sad])
        {
            expect(textsOf(picks(data, () => PetLineMap.pickObjectRemark("Canvas", true, own, DEAR))))
                .toEqual(["Lovely!", "My favorite!"]);
        }
        expect(textsOf(picks(data, () => PetLineMap.pickObjectRemark("Canvas", true, E.Glad))))
            .toEqual(["A picture.", "Lovely!"]);

        // Its word on a thing it loves, said lately, is not taken for another of those it has on a thing that is
        // nothing to it.
        PetLineMap.use(linesOf({objectRemarks: {Canvas: [say("A picture."), say("Lovely!", 1)]}}));
        expect(holdDraw(0, () => PetLineMap.pickObjectRemark("Canvas", true, E.Glad, DEAR))).toEqual(say("Lovely!", 1));
        expect(holdDraw(0, () => PetLineMap.pickObjectRemark("Canvas", true, E.Glad))).toEqual(say("A picture."));
    });

    it("with no word of that emotion on the thing, says a plain pet's on a thing of its type; and has a word on a thing "
        + "only where it has either", () => {
        const mournful: PetThingFeeling = {emotion: E.Sad, strength: 1, theme: "bleak"};
        PetLineMap.use(linesOf({objectRemarks: {Canvas: [say("A picture."), say("Lovely!", 1)], Lamp: [say("Bright!", 1)]},
            emotions: {[E.Sad]: {objectRemarks: {Door: [say("A sad door.", -1)]}}}}));
        expect(PetLineMap.pickObjectRemark("Canvas", true, E.Plain, EERIE)).toEqual(say("A picture."));
        expect(PetLineMap.pickObjectRemark("Canvas", true, E.Angry)).toEqual(say("A picture."));
        expect(PetLineMap.pickObjectRemark("Door", true, E.Glad, mournful)).toEqual(say("A sad door.", -1, {emotion: E.Sad}));
        const cases: [string, PetEmotion, PetThingFeeling | undefined, boolean][] = [
            ["Canvas", E.Plain, EERIE, true], ["Canvas", E.Angry, undefined, true], ["Lamp", E.Glad, undefined, true],
            ["Lamp", E.Plain, EERIE, false], ["Lamp", E.Plain, undefined, false], ["Door", E.Glad, mournful, true],
            ["Door", E.Sad, undefined, true], ["Door", E.Glad, undefined, false], ["Mirror", E.Glad, undefined, false]];
        for (const [objectType, own, stirred, has] of cases)
        {
            const about = `${objectType}, ${PetEmotionUtil.getName(own)}, ${stirred?.theme}`;
            expect(PetLineMap.hasObjectRemark(objectType, own, stirred), about).toBe(has);
            expect(PetLineMap.pickObjectRemark(objectType, true, own, stirred) != undefined, about).toBe(has);
        }
    });

    it("speaks of a writing only at ease, and then only now and then: in the chat it begins, in its word to someone and "
        + "in its word on a thing that stirs nothing else in it", () => {
        const link = `<link href="/somewhere">here</link>`;
        const data = linesOf({
            talks: [[say("Neither."), say("Oh?")]], readingTalks: [[say("Read this."), say(`It is ${link}.`)]],
            ownerRemarks: [say("Neither.")], readingPersonRemarks: [say(`Read ${link}.`)],
            objectRemarks: {Canvas: [say("A picture.")]}, readingObjectRemarks: {Canvas: [say(`As ${link} says.`)]},
        });
        // How often, what is picked in an emotion, what that gives when it is of a writing, and when not.
        const cases: [number, (emotion: PetEmotion) => unknown, unknown, unknown][] = [
            [READING_TALK_CHANCE, emotion => PetLineMap.pickSmallTalk(true, emotion), 1, 0],
            [READING_REMARK_CHANCE, emotion => PetLineMap.pickPersonRemark(true, "Zed", true, emotion)?.text,
                `Read ${link}.`, "Neither."],
            [READING_REMARK_CHANCE, emotion => PetLineMap.pickObjectRemark("Canvas", true, emotion)?.text,
                `As ${link} says.`, "A picture."],
        ];
        for (const [chance, pick, ofWriting, other] of cases)
        {
            for (const draw of drawsAbout(chance))
            {
                for (const emotion of Object.values(E))
                {
                    PetLineMap.use(data);
                    const atEase = emotion == E.Glad || emotion == E.Plain;
                    expect(holdDraw(draw, () => pick(emotion)), `${PetEmotionUtil.getName(emotion)} at ${draw}`)
                        .toBe((atEase && draw < chance) ? ofWriting : other);
                }
            }
        }
        // (Nor on a thing that frightens a pet at ease.)
        PetLineMap.use(data);
        expect(holdDraw(0, () => PetLineMap.pickObjectRemark("Canvas", true, E.Glad, EERIE))).toEqual(say("A picture."));
    });

    const TEXT = "A made-up line.";
    // Whether a bubble has room for it with any interjection before it and any after it.
    const ROOMY = TEXT.length + Math.max(...Object.values(OPENERS).flat().map(opener => opener.length))
        + Math.max(...Object.values(CLOSERS).flat().map(closer => closer.length)) <= PET_MESSAGE_MAX_LENGTH;
    // Whether a line begins with the interjection that would come after it.
    const beginsWith = (text: string, closer: string): boolean =>
        text.toLowerCase().startsWith(closer.trim().replace(/[.!?]+$/, "").toLowerCase());
    // The interjections of an emotion that may come after a line: all but the one it begins with.
    const closersAfter = (emotion: PetEmotion, begun: string): string[] =>
        (CLOSERS[emotion] ?? []).filter(closer => !beginsWith(begun, closer));
    // A line as it is said at a draw, with the interjections of an emotion.
    const variedAs = (emotion: PetEmotion, draw: number): string => {
        const openers = OPENERS[emotion];
        const begun = ((draw < OPENER_CHANCE) ? openers[Math.floor(draw * openers.length)] : "") + TEXT;
        const closers = closersAfter(emotion, begun);
        return begun + ((draw < CLOSER_CHANCE && closers.length > 0) ? closers[Math.floor(draw * closers.length)] : "");
    };

    it.skipIf(!ROOMY)("puts an interjection before a line now and then, and one after it: of the emotion the line is "
        + "of, by its mark or else its mood, or of the one the pet is in, where that is drowsy, or sorry and the line no "
        + "glad one", () => {
        vi.mocked(PetLineMap.vary).mockRestore();
        const [glad, neither, sorry] = [say(TEXT, 1), say(TEXT), say(TEXT, -1)];
        const afraid = say(TEXT, -1, {emotion: E.Scared});
        // A line, the emotion of the pet that says it, if that is told, and the emotion its interjections are of.
        const cases: [PetLine, PetEmotion | undefined, PetEmotion][] = [
            ...[undefined, E.Glad, E.Plain].flatMap((own): [PetLine, PetEmotion | undefined, PetEmotion][] =>
                [[glad, own, E.Glad], [neither, own, E.Plain], [sorry, own, E.Sad], [afraid, own, E.Scared]]),
            ...[E.Sad, E.Angry, E.Scared].flatMap((own): [PetLine, PetEmotion | undefined, PetEmotion][] =>
                [[glad, own, E.Glad], [neither, own, own], [sorry, own, own], [afraid, own, own]]),
            ...[glad, neither, sorry, afraid].map((line): [PetLine, PetEmotion | undefined, PetEmotion] =>
                [line, E.Sleepy, E.Sleepy]),
        ];
        for (const [line, own, emotion] of cases)
        {
            for (const draw of [...drawsAbout(OPENER_CHANCE), ...drawsAbout(CLOSER_CHANCE)])
            {
                expect(holdDraw(draw, () => PetLineMap.vary(line, own)), `${line.mood}, ${line.emotion}, ${own}, ${draw}`)
                    .toEqual({...line, text: variedAs(emotion, draw)});
            }
            // And every way it may come to be said, for what checks them all: with each of those, or none.
            expect(PetLineMap.getVariations(line, own).sort()).toEqual(["", ...OPENERS[emotion]].flatMap(before =>
                ["", ...closersAfter(emotion, before + TEXT)].map(after => before + TEXT + after)).sort());
        }
    });

    it("puts none before a line that begins with one already, none after one that ends with one or asks something, "
        + "and none about one with a link in it", () => {
        vi.mocked(PetLineMap.vary).mockRestore();
        const said = (text: string): string => holdDraw(0, () => PetLineMap.vary(say(text, 1))).text;
        const [before, after] = [OPENERS[E.Glad][0], CLOSERS[E.Glad][0]];
        expect(said("A line.")).toBe(`${before}A line.${after}`);
        expect(said("Ooh, a line.")).toBe(`Ooh, a line.${after}`);
        expect(said("A line. Yay!")).toBe(`${before}A line. Yay!`);
        expect(said("Is it a line?")).toBe(`${before}Is it a line?`);
        expect(said(`A line: <link href="/somewhere">here</link>.`)).toBe(`A line: <link href="/somewhere">here</link>.`);
        for (const text of ["Ooh, a line.", "A line. Yay!", "Is it a line?", `A line: <link href="/somewhere">here</link>.`])
            expect(PetLineMap.getVariations(say(text, 1))).toContain(said(text));
        expect(PetLineMap.getVariations(say(`A line: <link href="/somewhere">here</link>.`, 1))).toHaveLength(1);
    });

    it("never puts after a line the interjection it begins with, whether it was written so or that was put before "
        + "it", () => {
        vi.mocked(PetLineMap.vary).mockRestore();
        for (const [emotion, closers] of Object.entries(CLOSERS))
        {
            for (const closer of closers)
            {
                const lines = [say(`${closer.trim()} A line.`, 0, {emotion: Number(emotion)}),
                    say("A line.", 0, {emotion: Number(emotion)})];
                for (const line of lines)
                {
                    const ways = PetLineMap.getVariations(line);
                    expect(ways.filter(text => text.endsWith(closer) && beginsWith(text, closer)),
                        `${line.text}: ${closer}`).toEqual([]);
                    // (And however it is said, it is one of those.)
                    for (const draw of evenDraws(DRAWS))
                        expect(ways).toContain(holdDraw(draw, () => PetLineMap.vary(line)).text);
                }
                // A longer word that only begins like it is none: the interjection still comes after such a line, where a
                // bubble has room for both.
                const longer = say(`${closer.trim().replace(/[.!?]+$/, "")}s.`, 0, {emotion: Number(emotion)});
                if (`${longer.text}${closer}`.length <= PET_MESSAGE_MAX_LENGTH)
                    expect(PetLineMap.getVariations(longer), longer.text).toContain(`${longer.text}${closer}`);
            }
        }
    });

    it("leaves off an interjection that would take a line past what a bubble takes", () => {
        vi.mocked(PetLineMap.vary).mockRestore();
        const [before, after] = [OPENERS[E.Glad][0], CLOSERS[E.Glad][0]];
        const filling = (length: number): PetLine => say(`${"x".repeat(length - 1)}.`, 1);
        const said = (line: PetLine): string => holdDraw(0, () => PetLineMap.vary(line)).text;
        // No room for either; room for the one before it alone; and for both.
        const [full, tight, loose] = [filling(PET_MESSAGE_MAX_LENGTH), filling(PET_MESSAGE_MAX_LENGTH - before.length),
            filling(PET_MESSAGE_MAX_LENGTH - before.length - after.length)];
        expect(said(full)).toBe(full.text);
        expect(said(tight)).toBe(before + tight.text);
        expect(said(loose)).toBe(before + loose.text + after);
        for (const line of [full, tight, loose])
        {
            const ways = PetLineMap.getVariations(line);
            expect(ways).toContain(said(line));
            expect(ways.filter(text => text.length > PET_MESSAGE_MAX_LENGTH)).toEqual([]);
        }
        expect(new Set(PetLineMap.getVariations(full))).toEqual(new Set([full.text]));
    });

    it.skipIf(!ROOMY)("colors its word to someone and its word on a thing with the emotion it is in itself, where it "
        + "has only a plain pet's for them", () => {
        vi.mocked(PetLineMap.vary).mockRestore();
        const data = linesOf({ownerRemarks: [say(TEXT)], objectRemarks: {Canvas: [say(TEXT)]}});
        for (const own of [E.Angry, E.Sleepy])
        {
            for (const pick of [() => PetLineMap.pickPersonRemark(true, "Zed", true, own),
                () => PetLineMap.pickObjectRemark("Canvas", true, own)])
            {
                PetLineMap.use(data);
                expect(holdDraw(0, pick)?.text, PetEmotionUtil.getName(own)).toBe(variedAs(own, 0));
            }
        }
    });

    it("has for a moment the words every build holds, those for setting on a thing, pressing up to one and running "
        + "from one among them, and with them any that came with what pets chat in", () => {
        vi.mocked(PetLineMap.pickCueLine).mockRestore();
        const cues: PetCue[] = ["strike", "cuddle", "shun"];
        PetLineMap.use(linesOf());
        const held = cues.map(cue => PetLineMap.getCueLines(cue));
        for (const lines of held)
            expect(lines.length).toBeGreaterThan(0);

        const more = say("And that!", -1, {emotion: E.Angry});
        const data = linesOf({cues: {strike: [more]}});
        PetLineMap.use(data);
        expect(cues.map(cue => PetLineMap.getCueLines(cue))).toEqual([[...held[0], more], held[1], held[2]]);
        expect(textsOf(picks(data, () => PetLineMap.pickCueLine("strike"))))
            .toEqual([...held[0], more].map(line => line.text).sort());
    });

    it("gives what checks every line those of each emotion too: a word to someone with a name in it, and one on any "
        + "thing with the longest any thing is called", () => {
        PetLineMap.use(linesOf({thingNames: {Canvas: "picture", Lamp: "lamp"}, cues: {shun: [say("Away!", -1)]},
            emotions: {[E.Sad]: {talks: [[say("In tears.", -1), say("There.")]],
                thingRemarks: [say(`Poor ${PET_THING_SLOT}. Poor, poor ${PET_THING_SLOT}.`, -1)],
                objectRemarks: {Lamp: [say("A sad lamp.", -1)]},
                themeRemarks: {bleak: [say("How bleak.", -1)]}, ownerRemarks: [say(`Mine, ${PET_NAME_SLOT}.`, -1)],
                strangerRemarks: [say(`Anyone, ${PET_NAME_SLOT}.`, -1)],
                residentRemarks: [say(`The room's, ${PET_NAME_SLOT}.`, -1)]}}}));
        const texts = PetLineMap.getAllLines().map(line => line.text);
        for (const text of ["In tears.", "There.", "Poor picture. Poor, poor picture.", "A sad lamp.", "How bleak.", "Away!"])
            expect(texts).toContain(text);
        for (const start of ["Mine, ", "Anyone, ", "The room's, "])
            expect(texts.filter(text => text.startsWith(start) && text.length > start.length + 1)).toHaveLength(1);
        expect(texts.filter(text => text.includes(PET_NAME_SLOT) || text.includes(PET_THING_SLOT))).toEqual([]);
    });

    describe("in what pets really chat in", () => {
        const emotions = PET_LINES.emotions ?? {};
        const themes = PET_LINES.themes ?? {themes: {}, pictures: {}, objectTypes: {}};
        const stirs = (theme: PetTheme | undefined, emotion: PetEmotion): boolean => (theme == undefined) ? false
            : ("everyone" in theme) ? theme.everyone == emotion : (emotion == E.Glad || theme.disliked == emotion);

        it("writes a word on what a thing shows only for a theme there is, in an emotion that theme stirs in some pet; "
            + "a word on a type of thing, and what a thing of a type is called, only for a type there is; and every "
            + "chat with the lines of a pet at ease or with those of an emotion that is none of theirs", () => {
            for (const [emotion, of] of Object.entries(emotions))
            {
                for (const name of Object.keys(of.themeRemarks ?? {}))
                    expect(stirs(themes.themes[name], Number(emotion)), `${emotion}: ${name}`).toBe(true);
                for (const objectType of Object.keys(of.objectRemarks ?? {}))
                    expect(() => ObjectTypeConfigMap.getIndexByType(objectType), objectType).not.toThrow();
                if (Number(emotion) == E.Glad || Number(emotion) == E.Plain)
                    expect(of.talks ?? [], emotion).toEqual([]);
            }
            for (const objectType of Object.keys(PET_LINES.thingNames ?? {}))
                expect(() => ObjectTypeConfigMap.getIndexByType(objectType), objectType).not.toThrow();
        });

        it("begins each chat written for an emotion with a line that is no glad one, which another pet answers", () => {
            for (const of of Object.values(emotions))
            {
                for (const talk of of.talks ?? [])
                {
                    expect(talk.length, talk[0]?.text).toBeGreaterThanOrEqual(2);
                    expect(talk[0].mood, talk[0].text).toBeLessThanOrEqual(0);
                }
            }
        });

        it("writes of a type of thing every pet takes alike no word that such a thing would never bring a pet to "
            + "say", () => {
            for (const [objectType, names] of Object.entries(themes.objectTypes))
            {
                const name = names.find(each => "everyone" in themes.themes[each]);
                const theme = (name == undefined) ? undefined : themes.themes[name];
                if (name == undefined || theme == undefined || !("everyone" in theme))
                    continue;
                const said = PetLineMap.getObjectRemarks(objectType, E.Plain, {emotion: theme.everyone, strength: 1,
                    theme: name}).map(line => line.text);
                const written = [...(PET_LINES.objectRemarks[objectType] ?? []),
                    ...Object.values(emotions).flatMap(of => of.objectRemarks?.[objectType] ?? [])];
                expect(written.map(line => line.text).filter(text => !said.includes(text)), objectType).toEqual([]);
            }
        });

        it("leaves no line with a place for a name or for what a thing is called unfilled, for what checks them "
            + "all", () => {
            expect(PetLineMap.getAllLines().map(line => line.text)
                .filter(text => text.includes(PET_NAME_SLOT) || text.includes(PET_THING_SLOT))).toEqual([]);
        });

        it("keeps the lines of a pet at ease as a build from before pets had emotions reads them: under the keys it "
            + "knows, each a text and a mood, what it knows nothing of being only added to them", () => {
            const isLine = (line: PetLine): boolean => typeof line.text == "string" && [-1, 0, 1].includes(line.mood);
            const {talks, readingTalks, objectRemarks, readingObjectRemarks, editRemarks, cheers, ownerRemarks,
                strangerRemarks, readingPersonRemarks, residentRemarks} = JSON.parse(JSON.stringify(PET_LINES)) as PetLineData;
            const lists = [...talks, ...readingTalks, ...Object.values(objectRemarks), ...Object.values(readingObjectRemarks),
                ...Object.values(editRemarks), cheers ?? [], ownerRemarks, strangerRemarks, readingPersonRemarks,
                residentRemarks ?? []];
            expect(lists.length).toBeGreaterThan(0);
            for (const list of lists)
            {
                expect(Array.isArray(list) && list.length > 0).toBe(true);
                expect(list.filter(line => !isLine(line))).toEqual([]);
            }
        });
    });
});

describe("what a pet does about a thing, having had its word on it", () => {
    const SECONDS = 2;
    // Short of what sets it crying.
    const SOME = 0.5 * Math.min(1, CRY_SADNESS);
    // How far east of the pet the thing of most scenes hangs: a whole number of the grid's steps, so that the floor
    // under it is a point of the grid, well within what a pet has a word on. And likewise, as far off as a pet still
    // strikes a thing from.
    const AWAY = VOXEL_CELL_SIZE * Math.floor(0.5 * REMARK_DISTANCE / VOXEL_CELL_SIZE);
    const WITHIN_REACH = VOXEL_CELL_SIZE * Math.floor(HIT_DISTANCE / VOXEL_CELL_SIZE);
    // How high above the floor it hangs: at the height of a pet's eyes, or as high as a pet gets at a thing, where that
    // is lower. A pet sees it over a step a block high where it hangs no lower than the step.
    const HUNG_HEIGHT = Math.min(HEAD_HEIGHT, REACTION_HEIGHT);
    const BELOW_A_STEP = HUNG_HEIGHT < COLLISION_LAYER_HEIGHT;
    // A room with blocks across the way to such a thing, halfway, a cell thick: as high as the room, or so many layers.
    const barred = (layers: number = NUM_COLLISION_LAYERS): Voxel[] => {
        const voxels = openGrid();
        const [row, col] = [PET_AT.z / VOXEL_CELL_SIZE, Math.floor((PET_AT.x + 0.5 * AWAY) / VOXEL_CELL_SIZE)];
        fill(voxels, [row - 3, row + 2], [col, col], layers);
        return voxels;
    };
    const hung = (picture: string, distance: number = AWAY): AddObjectSignal =>
        thingAt({x: PET_AT.x + distance, y: PET_AT.y + HUNG_HEIGHT, z: PET_AT.z}, "Canvas", picture);
    const pictureOf = (emotion: PetEmotion): string =>
        Object.keys(FELT_BY_ALL).find(picture => FELT_BY_ALL[picture] == emotion) ?? "";
    // What pets chat in here: one word on a picture in each emotion, and no other. And the face each is said with.
    const WORD: {[emotion: number]: PetLine} = {[E.Glad]: say("A picture I love!", 1), [E.Plain]: say("A picture."),
        [E.Sad]: say("A sad picture.", -1), [E.Angry]: say("A picture I can't stand.", -1),
        [E.Scared]: say("A scary picture.", -1), [E.Sleepy]: say("A dull picture.")};
    const WORDS = linesOf({themes: MADE_UP, objectRemarks: {Canvas: [WORD[E.Plain]]},
        emotions: Object.fromEntries(Object.entries(WORD).filter(([emotion]) => Number(emotion) != E.Plain)
            .map(([emotion, line]) => [emotion, {objectRemarks: {Canvas: [line]}}]))});
    const FACE: {[emotion: number]: number} = {[E.Glad]: F.Happy, [E.Plain]: F.Neutral, [E.Sad]: F.Sad,
        [E.Angry]: F.Angry, [E.Scared]: F.Scared, [E.Sleepy]: F.Bored};
    // A draw at which a pet that has had its word does nothing more about the thing, and one at which it does.
    const [NO_MORE, MORE] = [0.999, 0];
    const faceOf = (b: PetBehavior): number => PetBehaviorUtil.getShownState(b).expression;
    const between = ([least, most]: number[], draw: number): number => least + draw * (most - least);

    // A pet has its word on a thing by it, being due one, the draws of that moment held.
    function remark(b: PetBehavior, world: World, draw: number): void
    {
        b.nextRemarkAt = now;
        holdDraw(draw, () => tick(b, world));
        b.nextRemarkAt = Infinity;
    }

    // Its word read, what it does next, the draws of that moment held.
    function readOn(b: PetBehavior, world: World, draw: number = NO_MORE): void
    {
        now = b.actionUntil;
        holdDraw(draw, () => tick(b, world));
    }

    // A pet that has had its word on a picture so far east of it, which it faces, and is to do something about it.
    function roused(picture: string, distance: number = AWAY): {b: PetBehavior, world: World, thing: AddObjectSignal}
    {
        const thing = hung(picture, distance);
        const world = worldOf({things: [thing]});
        const b = behave({}, {}, {facing: EAST});
        remark(b, world, MORE);
        expect(b.action).toBe(A.ObjectRemark);
        return {b, world, thing};
    }

    // A pet goes on at what it is at, its body going where it steers it, up to the last beat before a moment.
    function liveUpTo(b: PetBehavior, world: World, moment: number): void
    {
        liveUntil(b, world, () => now + BEAT_MS >= moment, (moment - now) / 1000);
    }

    // The things about a pet stir no more of what it has just let out in it until so long after, and then again.
    function expectSpent(b: PetBehavior, picture: string, need: "anger" | "horror", ended: number, spentFor: number): void
    {
        const world = worldOf({things: [thingAt(eyesOf(b.at), "Canvas", picture)]});
        b.needs[need] = 0;
        now = ended + spentFor - 1;
        PetBehaviorUtil.update(b, seen(world), SECONDS);
        expect(b.needs[need]).toBe(0);
        now = ended + spentFor;
        PetBehaviorUtil.update(b, seen(world), SECONDS);
        expect(b.needs[need]).toBeGreaterThan(0);
    }

    beforeEach(() => {
        PetLineMap.use(WORDS);
        // (Lines as written, so that each takes as long to read whatever the draw.)
        vi.spyOn(PetLineMap, "vary").mockImplementation(line => line);
    });

    it("says its word on a thing as it takes the thing, turned to it, with the face of what the thing stirs in it, or "
        + "the one the word was written with; and only a sad word lets any of its sadness out", () => {
        for (const [picture, emotion] of [...Object.entries(FELT_BY_ALL), ["", E.Plain]] as [string, PetEmotion][])
        {
            const thing = hung(picture);
            // (A pet a little sad, where the thing stirs something, though not so sad as to feel it.)
            const sadness = (emotion == E.Plain) ? 0 : 0.5 * Math.min(1, SAD_AT, CRY_SADNESS);
            const b = behave({}, {sadness});
            // (Of a thing that is nothing to it, the first of the words a pet at ease has on one.)
            remark(b, worldOf({things: [thing]}), (emotion == E.Plain) ? 0 : NO_MORE);
            expect([b.action, b.targetId, b.saying, b.addressee], picture)
                .toEqual([A.ObjectRemark, thing.objectId, WORD[emotion].text, ""]);
            expect(b.standFacing).toBe(EAST);
            expect(faceOf(b), picture).toBe(FACE[emotion]);
            expect(b.needs.sadness, picture).toBeCloseTo((emotion == E.Sad) ? Math.max(0, sadness - MOAN_RELIEF) : sadness, 10);
        }

        PetLineMap.use(linesOf({themes: MADE_UP,
            emotions: {[E.Angry]: {objectRemarks: {Canvas: [say("Said with a wink.", -1, {face: F.Winking})]}}}}));
        const winking = behave();
        remark(winking, worldOf({things: [hung("felt/angry")]}), NO_MORE);
        expect([winking.saying, faceOf(winking)]).toEqual(["Said with a wink.", F.Winking]);
    });

    it.skipIf(AWAY <= 2 * VOXEL_CELL_SIZE)("has a word only on a thing it sees, no farther from its eyes than a pet has "
        + "words on things from", () => {
        for (const [distance, near] of [[0.999 * REMARK_DISTANCE, true], [1.001 * REMARK_DISTANCE, false]] as const)
        {
            const b = behave();
            // (At the height of its eyes, so that it is as far from them as it is east of the pet.)
            remark(b, worldOf({things: [thingAt({...eyesOf(), x: PET_AT.x + distance}, "Canvas", "felt/sad")]}), NO_MORE);
            expect(b.action == A.ObjectRemark, String(distance)).toBe(near);
        }

        // (Behind a wall.)
        const b = behave();
        remark(b, worldOf({voxels: barred(), things: [hung("felt/sad")]}), NO_MORE);
        expect(b.action).toBe(A.Idle);
    });

    it("has a word on a thing that stirs in it what pets have a word of, where a pet at ease has none on such a "
        + "thing", () => {
        PetLineMap.use(linesOf({themes: MADE_UP, emotions: {[E.Sad]: {objectRemarks: {Canvas: [WORD[E.Sad]]}}}}));
        for (const [picture, word] of [["felt/sad", WORD[E.Sad].text], ["felt/angry", ""], ["", ""]])
        {
            const b = behave();
            remark(b, worldOf({things: [hung(picture)]}), NO_MORE);
            expect([b.action, b.saying], picture).toEqual([(word.length > 0) ? A.ObjectRemark : A.Idle, word]);
        }
    });

    it("turned from its word to someone typing it a line, does nothing about the thing, then or having had its next "
        + "word on it", () => {
        const {b, world} = roused("felt/angry");
        const typist = person("a-typist", west(1));
        world.people = [typist];
        PetBehaviorUtil.waitFor(b, seen(world), typist.objectId);
        tick(b, world);
        expect([b.action, b.targetId]).toEqual([A.Chat, typist.objectId]);
        PetBehaviorUtil.letGo(b, now);
        tick(b, world);
        expect(b.action).toBe(A.Idle);

        // (Once it is over keeping to itself a while.)
        now = Math.max(now, b.quietUntil);
        remark(b, world, NO_MORE);
        expect(b.action).toBe(A.ObjectRemark);
        readOn(b, world);
        expect(b.action).toBe(A.Idle);
    });

    it("is due its next word on a thing no later than a lull after any doing of its own, nor any later than it was "
        + "already", () => {
        // (The draw that tells how long a lull, held near either end.)
        for (const draw of [0, 0.999])
        {
            const {b, world} = roused("");
            readOn(b, world, draw);
            expect([b.action, b.nextRemarkAt]).toEqual([A.Idle, now + between(LULL_MS, draw)]);

            const sooner = roused("");
            sooner.b.nextRemarkAt = sooner.b.actionUntil + 1;
            readOn(sooner.b, sooner.world, draw);
            expect(sooner.b.nextRemarkAt).toBe(now + Math.min(1, between(LULL_MS, draw)));
        }
    });

    describe("which thing", () => {
        const things = (): AddObjectSignal[] => [hung(""), hung("felt/sad"), hung("felt/scared", -AWAY)];

        // Its word is on each of some things as often as the thing weighs among them, to the draw, over draws spread
        // evenly.
        function expectWordShares(of: AddObjectSignal[], weights: number[], traits: Partial<PetTraits>,
            needs: Partial<PetNeeds>): void
        {
            const world = worldOf({things: of});
            const counts = of.map(() => 0);
            for (const draw of evenDraws(DRAWS))
            {
                const b = behave(traits, needs);
                remark(b, world, draw);
                expect(b.action).toBe(A.ObjectRemark);
                ++counts[of.findIndex(thing => thing.objectId == b.targetId)];
            }
            const total = weights.reduce((sum, weight) => sum + weight, 0);
            counts.forEach((count, i) => expect(Math.abs(count - DRAWS * weights[i] / total), of[i].objectId)
                .toBeLessThanOrEqual(1 + 1e-9));
        }

        it("is any of those near it, one that stirs something in it so much the likelier", () => {
            expectWordShares(things(), [1, 1 + STIR_WEIGHT, 1 + STIR_WEIGHT], {}, {});
        });

        it.skipIf(SAD_AT > 1 || SAD_AT >= CRY_SADNESS)("is likelier again one that stirs what it feels already", () => {
            expectWordShares(things(), [1, (1 + STIR_WEIGHT) * TUNE_WEIGHT, 1 + STIR_WEIGHT], {}, {sadness: SAD_AT});
        });
    });

    // What each emotion a thing may stir has a pet do about the thing: the least of a need that leaves a pet in that
    // emotion itself, needs that leave it in another, whether a pet can be so and still have a word on a thing, and
    // what it is then at.
    const REACTIONS: {stirs: PetEmotion, tuned: Partial<PetNeeds>, untuned: Partial<PetNeeds>, fits: boolean,
        does: number}[] = [
        {stirs: E.Angry, tuned: {anger: ANGRY_AT}, untuned: {}, fits: ANGRY_AT <= 1, does: A.Strike},
        {stirs: E.Scared, tuned: {horror: FLEE_HORROR}, untuned: {},
            fits: FLEE_HORROR <= 1 && FLEE_HORROR < PET_PANIC_START, does: A.Flee},
        {stirs: E.Glad, tuned: {}, untuned: {sadness: GLAD_BELOW},
            fits: GLAD_BELOW > 0 && GLAD_BELOW <= 1 && GLAD_BELOW < CRY_SADNESS,
            does: (NO_MORE >= CUDDLE_HOP_SHARE) ? A.Cuddle : A.Romp},
        {stirs: E.Sad, tuned: {sadness: SAD_AT}, untuned: {}, fits: SAD_AT <= 1 && SAD_AT < CRY_SADNESS,
            does: (NO_MORE >= SAD_THING_CRY_SHARE) ? A.ObjectRemark : A.Cry},
        {stirs: E.Sleepy, tuned: {fatigue: SLEEPY_AT}, untuned: {}, fits: SLEEPY_AT <= 1 && SLEEPY_AT < SLEEP_AT,
            does: A.ObjectRemark},
    ];

    for (const {stirs, tuned, untuned, fits, does} of REACTIONS)
    {
        it.skipIf(!fits)(`does something about a thing that stirs it only now and then, and so many times as often `
            + `where that is what it feels already: ${PetEmotionUtil.getName(stirs)}`, () => {
            const world = worldOf({things: [hung(pictureOf(stirs))]});
            for (const [needs, scale] of [[untuned, 1], [tuned, REACTION_TUNE_SCALE]] as [Partial<PetNeeds>, number][])
            {
                const chance = Math.min(1, REACTION_CHANCE * scale);
                for (const draw of drawsAbout(chance))
                {
                    const b = behave({}, needs);
                    remark(b, world, draw);
                    expect(b.action).toBe(A.ObjectRemark);
                    readOn(b, world);
                    expect(b.action, `${scale} times, at ${draw}`).toBe((draw < chance) ? does : A.Idle);
                }
            }
        });
    }

    describe("by its own taste", () => {
        // A pet that takes the theme that is a matter of taste one way or the other, though not as strongly as a pet
        // takes anything, if one of these natures does.
        const natures: Partial<PetTraits>[] = Array.from({length: NUM_ZODIAC_SIGNS * LEVELS}, (_, i) =>
            ({zodiac: i % NUM_ZODIAC_SIGNS, curiosity: Math.floor(i / NUM_ZODIAC_SIGNS)}));
        const scoreOf = (nature: Partial<PetTraits>): number => PetTasteUtil.getScore(traitsOf(nature), TASTED, TASTE_THEME);
        const mild = natures.find(nature => Math.abs(scoreOf(nature)) >= TASTE && Math.abs(scoreOf(nature)) < STRONG_TASTE);

        it.skipIf(mild == undefined)("has its word on a thing the likelier, and does something about it the oftener, "
            + "the more strongly the thing stirs it", () => {
            const [plain, tasted] = [hung(""), hung(TASTED)];
            const stirred = PetTasteUtil.getStirred(traitsOf(mild), tasted)!;
            expect(stirred.strength).toBeGreaterThan(0);
            expect(stirred.strength).toBeLessThan(1);
            const inTune = stirred.emotion == PetEmotionUtil.getEmotion(PetNeedsUtil.getFresh());

            const world = worldOf({things: [plain, tasted]});
            const count = evenDraws(DRAWS).filter(draw => {
                const b = behave(mild);
                remark(b, world, draw);
                return b.targetId == tasted.objectId;
            }).length;
            const weight = (1 + STIR_WEIGHT * stirred.strength) * (inTune ? TUNE_WEIGHT : 1);
            expect(Math.abs(count - DRAWS * weight / (1 + weight))).toBeLessThanOrEqual(1 + 1e-9);

            const chance = Math.min(1, REACTION_CHANCE * stirred.strength * (inTune ? REACTION_TUNE_SCALE : 1));
            for (const draw of drawsAbout(chance))
            {
                const b = behave(mild);
                remark(b, worldOf({things: [tasted]}), draw);
                expect(b.action).toBe(A.ObjectRemark);
                readOn(b, worldOf({things: [tasted]}));
                expect(b.action != A.Idle, String(draw)).toBe(draw < chance);
            }
        });
    });

    describe("that it can't stand", () => {
        it.skipIf(AWAY <= HIT_DISTANCE)("sets on it once its word is read and not before, saying so, scowling: at a run "
            + "for the floor by it, up to a little short of that", () => {
            const {b, world, thing} = roused("felt/angry");
            now = b.actionUntil - 1;
            holdDraw(NO_MORE, () => tick(b, world));
            expect([b.action, b.saying]).toEqual([A.ObjectRemark, WORD[E.Angry].text]);
            readOn(b, world);
            expect([b.action, b.targetId, b.saying, b.addressee]).toEqual([A.Strike, thing.objectId, "<strike:>", ""]);
            expect(faceOf(b)).toBe(F.Angry);
            expect(b.hits).toBe(0);
            expect(b.path).toHaveLength(1);
            expect(span(b.path[0], east(AWAY))).toBeCloseTo(Math.min(AWAY, PET_CHARGE_STOP_DISTANCE), 10);
            expect(span(b.path[0], PET_AT)).toBeCloseTo(Math.max(0, AWAY - PET_CHARGE_STOP_DISTANCE), 10);
        });

        it("strikes it at once from where it reaches it, which is counted for all to see, and backs off from it", () => {
            const {b, world, thing} = roused("felt/angry", WITHIN_REACH);
            const before = PetBehaviorUtil.getShownState(b).hits;
            readOn(b, world);
            expect(PetBehaviorUtil.getShownState(b)).toMatchObject({action: A.Strike, targetId: thing.objectId,
                hits: PetShownStateUtil.countHit(before)});
            expect(b.path).toHaveLength(1);
            expect(span(b.path[0], east(WITHIN_REACH))).toBeGreaterThan(WITHIN_REACH);
        });

        it("keeps at it for a while and no longer, which takes so much off its anger, as far as it has any; and the "
            + "things about it anger it no more for a while after", () => {
            // (The draws that tell how long it keeps at it and how long it is spent, held near either end; and by then
            // as angry as can be, or with less anger left than a go at a thing lets out.)
            for (const [draw, anger] of [[0, 1], [0.999, 0.5 * Math.min(1, STRIKE_RELIEF)]])
            {
                const {b, world} = roused("felt/angry");
                readOn(b, world, draw);
                const until = now + between(STRIKE_MS, draw);
                liveUpTo(b, world, until);
                now = until - 1;
                tick(b, world);
                expect(b.action).toBe(A.Strike);

                b.needs.anger = anger;
                now = until;
                holdDraw(draw, () => tick(b, world));
                expect(b.action).toBe(A.Idle);
                expect(b.needs.anger).toBeCloseTo(Math.max(0, anger - STRIKE_RELIEF), 10);
                expectSpent(b, "felt/angry", "anger", until, between(EMOTION_SPENT_MS, draw));
            }
        });

        // (A step a block high across the way, which a pet sees over.)
        it.skipIf(BELOW_A_STEP || AWAY <= 2 * VOXEL_CELL_SIZE || PET_CHARGE_STOP_DISTANCE >= 0.5 * AWAY)("sets on it "
            + "only where it has a straight run at it: with a step on the way, it leaves it at its word", () => {
            const world = worldOf({voxels: barred(1), things: [hung("felt/angry")]});
            const b = behave();
            remark(b, world, MORE);
            expect(b.action).toBe(A.ObjectRemark);
            readOn(b, world);
            expect(b.action).toBe(A.Idle);
        });

        it("leaves off once the thing is gone", () => {
            const {b, world} = roused("felt/angry");
            readOn(b, world);
            expect(b.action).toBe(A.Strike);
            world.things = [];
            tick(b, world);
            expect(b.action).toBe(A.Idle);
        });

        it("frightens no pet that sees it at it, as its setting on another pet would", () => {
            const {b, world} = roused("felt/angry");
            readOn(b, world);
            const striking = sightingOf(b);
            expect(striking.shown.action).toBe(A.Strike);
            const frightOf = (shown: PetShownState): number => {
                const witness = behave({bravery: 0}, {}, {objectId: "petW0001", at: west(1)});
                live(witness, worldOf({pets: [{...striking, shown}]}), START_SECONDS);
                return witness.needs.horror;
            };
            expect(frightOf(striking.shown)).toBe(0);
            expect(frightOf({...striking.shown, action: A.Attack})).toBeGreaterThan(0);
        });
    });

    describe("that frightens it", () => {
        it("runs from it, crying out, afraid; having run, it stops and looks back at it a moment, wary still; and the "
            + "things about it frighten it no more for a while after", () => {
            // (The draws that tell how long it runs, how long it looks back and how long it is spent, held near either
            // end.)
            for (const draw of [0, 0.999])
            {
                const {b, world, thing} = roused("felt/scared");
                readOn(b, world, draw);
                expect([b.action, b.saying, b.addressee]).toEqual([A.Flee, "<shun:>", ""]);
                expect(faceOf(b)).toBe(F.Scared);
                const until = b.actionUntil;
                expect(until).toBeGreaterThan(now);
                liveUpTo(b, world, until);
                expect(span(b.at, thing.transform.pos)).toBeGreaterThan(AWAY);
                now = until - 1;
                tick(b, world);
                expect([b.action, faceOf(b)]).toEqual([A.Flee, F.Scared]);

                now = until;
                holdDraw(draw, () => tick(b, world));
                expect([b.action, faceOf(b)]).toEqual([A.Shy, F.Scared]);
                expect(b.standFacing).toBe(facingToward(b.at, thing.transform.pos));
                const looked = until + between(PET_SHY_MS, draw);
                now = looked - 1;
                tick(b, world);
                expect(b.action).toBe(A.Shy);
                now = looked;
                tick(b, world);
                expect(b.action).toBe(A.Idle);
                expectSpent(b, "felt/scared", "horror", until, between(EMOTION_SPENT_MS, draw));
            }
        });

        it.skipIf(FLEE_HORROR > 1 || FLEE_HORROR >= PET_PANIC_START || PET_PANIC_START > 1)("thrown into a panic as it "
            + "runs, looks back at nothing after: nor when it next runs from a fright, which ends as any flight", () => {
            const {b, world} = roused("felt/scared");
            readOn(b, world);
            expect(b.action).toBe(A.Flee);
            b.needs.horror = PET_PANIC_START;
            tick(b, world);
            expect(b.action).toBe(A.Panic);
            b.needs.horror = 0;
            world.things = [];
            tick(b, world);
            expect(b.action).toBe(A.Idle);

            // A fright that finds it afraid enough to run, and no more.
            b.needs.horror = FLEE_HORROR;
            PetBehaviorUtil.expose(b, seen(world), east(1), SLIGHT_FRIGHT);
            now += Math.max(...PET_START_MS);
            tick(b, world);
            expect(b.action).toBe(A.Flee);
            now = b.actionUntil;
            b.needs.horror = 0;
            tick(b, world);
            expect(b.action).toBe(A.Idle);
        });
    });

    describe("that it loves", () => {
        // A draw at which it presses up to the thing, and one at which it romps about it, where there is either.
        const PRESSES = [Math.max(0, CUDDLE_HOP_SHARE), 0.999].filter(draw => draw >= CUDDLE_HOP_SHARE && draw < 1);
        const ROMPS = [0, 0.999 * Math.min(1, CUDDLE_HOP_SHARE)].filter(draw => draw < CUDDLE_HOP_SHARE);
        // Whether the thing is too far off for a pet to get to it in the time it gives itself, and be seen there, which
        // takes a beat more, and one for the beat it sets off after.
        const TOO_FAR = AWAY / HUG_SPEED + 2 * BEAT_SECONDS >= CUDDLE_TRAVEL_MS / 1000;

        it.skipIf(PRESSES.length == 0 || TOO_FAR)("goes to the floor by it and "
            + "presses up to it a while, turned to it, saying so, its face full of love", () => {
            for (const draw of PRESSES)
            {
                const {b, world, thing} = roused("felt/glad");
                readOn(b, world, draw);
                expect([b.action, b.targetId]).toEqual([A.Cuddle, thing.objectId]);
                expect(faceOf(b)).toBe(F.Loving);
                expect([b.path, b.speed]).toEqual([[east(AWAY)], HUG_SPEED]);
                const {said} = holdDraw(draw, () => liveUntil(b, world, () => b.pressUntil > 0, CUDDLE_TRAVEL_MS / 1000));
                const pressed = now;
                expect(words(said)).toEqual([{text: "<cuddle:>", addressee: ""}]);
                expect(span(b.at, east(AWAY))).toBeLessThanOrEqual(REACHED_DISTANCE + 1e-9);
                expect([b.action, b.standFacing, faceOf(b)]).toEqual([A.Cuddle, EAST, F.Loving]);

                const until = pressed + between(CUDDLE_MS, draw);
                now = until - 1;
                tick(b, world);
                expect([b.action, faceOf(b)]).toEqual([A.Cuddle, F.Loving]);
                now = until;
                holdDraw(NO_MORE, () => tick(b, world));
                expect(b.action).toBe(A.Idle);
            }
        });

        it.skipIf(PRESSES.length == 0)("gives it up, with no word, once the thing is gone or it can't get on to "
            + "it", () => {
            const gone = roused("felt/glad");
            readOn(gone.b, gone.world, PRESSES[0]);
            expect(gone.b.action).toBe(A.Cuddle);
            gone.world.things = [];
            tick(gone.b, gone.world);
            expect(gone.b.action).toBe(A.Idle);

            // (Held where it stands.)
            const {b, world} = roused("felt/glad");
            readOn(b, world, PRESSES[0]);
            const {said} = liveUntil(b, world, () => b.action != A.Cuddle, CUDDLE_TRAVEL_MS / 1000 + BEAT_SECONDS,
                () => {}, true);
            expect(b.action).not.toBe(A.Cuddle);
            expect(said).toEqual([]);
        });

        it.skipIf(PRESSES.length == 0 || HUG_SPEED * BEAT_SECONDS >= 0.5 * AWAY)("gives it up, with no word, once it "
            + "has been so long getting to it, though it gets on", () => {
            const {b, world} = roused("felt/glad");
            readOn(b, world, PRESSES[0]);
            const until = now + CUDDLE_TRAVEL_MS;
            // (Set back to where it began whenever it is halfway there.)
            const setBack = (): void => {
                if (span(b.at, PET_AT) >= 0.5 * AWAY)
                    b.at = {...PET_AT};
            };
            const {said} = liveUntil(b, world, () => now + BEAT_MS >= until, CUDDLE_TRAVEL_MS / 1000, setBack);
            setBack();
            now = until - 1;
            tick(b, world);
            expect([b.action, b.pressUntil]).toEqual([A.Cuddle, 0]);
            now = until;
            holdDraw(0, () => tick(b, world));
            expect(b.action).toBe(A.Idle);
            expect(said).toEqual([]);
        });

        it.skipIf(PRESSES.length == 0 || TOO_FAR)("having pressed up to it, now and "
            + "then romps about for joy, as after any happy moment", () => {
            const chance = PET_ROMP_CHANCE_BY_SOCIABILITY[traitsOf().sociability];
            for (const draw of drawsAbout(chance))
            {
                const {b, world} = roused("felt/glad");
                readOn(b, world, PRESSES[0]);
                holdDraw(PRESSES[0], () => liveUntil(b, world, () => b.pressUntil > 0, CUDDLE_TRAVEL_MS / 1000));
                expect(b.pressUntil).toBeGreaterThan(0);
                // (Done pressing up to it, its word on that read.)
                now = Math.max(b.pressUntil, b.sayingUntil);
                holdDraw(draw, () => tick(b, world));
                expect(b.action, String(draw)).toBe((draw < chance) ? A.Romp : A.Idle);
            }
        });

        // (A step a block high across the way, which a pet sees over and climbs.)
        it.skipIf(BELOW_A_STEP || PRESSES.length == 0 || AWAY <= 2 * VOXEL_CELL_SIZE)("goes to it round or over what is "
            + "in its way", () => {
            const world = worldOf({voxels: barred(1), things: [hung("felt/glad")]});
            const b = behave();
            remark(b, world, MORE);
            expect(b.action).toBe(A.ObjectRemark);
            readOn(b, world, PRESSES[0]);
            expect(b.action).toBe(A.Cuddle);
            expect(b.path.length).toBeGreaterThan(1);
            // (The floor by the thing: under it, or the step itself, where that is right by it.)
            expect(span(b.path[b.path.length - 1], east(AWAY))).toBeLessThanOrEqual(VOXEL_CELL_SIZE + 1e-9);
        });

        it.skipIf(ROMPS.length == 0)("or romps about it instead, its face full of love", () => {
            for (const draw of ROMPS)
            {
                const {b, world, thing} = roused("felt/glad");
                readOn(b, world, draw);
                expect(b.action).toBe(A.Romp);
                expect(b.rompFrom).toEqual(thing.transform.pos);
                expect(faceOf(b)).toBe(F.Loving);
            }
        });
    });

    describe("that saddens or bores it", () => {
        it("lets a little of its sadness out with its sad word, and having just cried, stays by a thing that saddens "
            + "it a moment longer, in tears, which lets out as much again", () => {
            // (The draw that tells how long it stays, held near either end.)
            for (const draw of [0, 0.999])
            {
                const thing = hung("felt/sad");
                const world = worldOf({things: [thing]});
                const [b, wordOnly] = [behave({}, {sadness: SOME}), behave({}, {sadness: SOME})];
                b.nextCryAt = Infinity;
                remark(b, world, MORE);
                remark(wordOnly, world, NO_MORE);
                for (const pet of [b, wordOnly])
                {
                    expect([pet.action, pet.saying, faceOf(pet)]).toEqual([A.ObjectRemark, WORD[E.Sad].text, F.Sad]);
                    expect(pet.needs.sadness).toBeCloseTo(Math.max(0, SOME - MOAN_RELIEF), 10);
                }

                const read = b.actionUntil;
                readOn(wordOnly, world, draw);
                expect(wordOnly.action).toBe(A.Idle);
                expect(wordOnly.needs.sadness).toBeCloseTo(Math.max(0, SOME - MOAN_RELIEF), 10);
                now = read;
                holdDraw(draw, () => tick(b, world));
                expect([b.action, b.standFacing, faceOf(b)]).toEqual([A.ObjectRemark, EAST, F.Crying]);
                expect(b.needs.sadness).toBeCloseTo(Math.max(0, SOME - 2 * MOAN_RELIEF), 10);

                const until = read + between(MOPE_MS, draw);
                now = until - 1;
                tick(b, world);
                expect([b.action, faceOf(b)]).toEqual([A.ObjectRemark, F.Crying]);
                expect(b.needs.sadness).toBeCloseTo(Math.max(0, SOME - 2 * MOAN_RELIEF), 10);
                now = until;
                tick(b, world);
                expect(b.action).toBe(A.Idle);
            }
        });

        it.skipIf(CRY_SADNESS > 1)("has a cry over a thing that saddens it instead, for a share of those times, as sad "
            + "by then as a cry takes: unless it has just cried, or its name was just said", () => {
            const moping = [A.ObjectRemark, F.Crying];
            for (const draw of drawsAbout(SAD_THING_CRY_SHARE))
            {
                const {b, world} = roused("felt/sad");
                readOn(b, world, draw);
                expect([b.action, faceOf(b)], String(draw)).toEqual((draw < SAD_THING_CRY_SHARE) ? [A.Cry, F.Crying] : moping);
                if (draw < SAD_THING_CRY_SHARE)
                    expect(b.needs.sadness).toBe(CRY_SADNESS);
            }

            // (At a draw that would have it cry.)
            const cried = roused("felt/sad");
            cried.b.nextCryAt = cried.b.actionUntil + 1;
            readOn(cried.b, cried.world, MORE);
            expect([cried.b.action, faceOf(cried.b)]).toEqual(moping);

            const called = roused("felt/sad");
            const caller = person("a-caller", west(4));
            called.world.people = [caller];
            // (Said so late that it has not taken that in by the time its word is read.)
            now = called.b.actionUntil - 0.5 * Math.min(...PET_REACTION_MS);
            PetBehaviorUtil.hear(called.b, seen(called.world), caller.userID, "Rex, come here!");
            readOn(called.b, called.world, MORE);
            expect([called.b.action, faceOf(called.b)]).toEqual(moping);
        });

        it("stands by a thing that bores it a moment longer, turned from it, looking bored", () => {
            // (The draw that tells how long it stands, held near either end.)
            for (const draw of [0, 0.999])
            {
                const {b, world} = roused("felt/sleepy");
                expect([b.standFacing, faceOf(b)]).toEqual([EAST, F.Bored]);
                const read = b.actionUntil;
                readOn(b, world, draw);
                expect([b.action, b.standFacing, faceOf(b)]).toEqual([A.ObjectRemark, WEST, F.Bored]);

                const until = read + between(MOPE_MS, draw);
                now = until - 1;
                tick(b, world);
                expect([b.action, b.standFacing, faceOf(b)]).toEqual([A.ObjectRemark, WEST, F.Bored]);
                now = until;
                tick(b, world);
                expect(b.action).toBe(A.Idle);
            }
        });
    });

    // (A thing hung a little higher than a pet gets at, which it still has a word on from so far off.)
    const TOO_HIGH = REACTION_HEIGHT + 0.01;
    it.skipIf(Math.hypot(AWAY, TOO_HIGH - HEAD_HEIGHT) > REMARK_DISTANCE)("gets at a thing no higher above the floor by "
        + "it than a pet reaches: one higher it neither sets on nor presses up to, though it may romp about under "
        + "it", () => {
        const after = (picture: string, height: number): number => {
            const world = worldOf({things: [thingAt({x: PET_AT.x + AWAY, y: PET_AT.y + height, z: PET_AT.z}, "Canvas",
                picture)]});
            const b = behave();
            remark(b, world, MORE);
            expect(b.action).toBe(A.ObjectRemark);
            readOn(b, world);
            return b.action;
        };
        expect(after("felt/angry", REACTION_HEIGHT)).toBe(A.Strike);
        expect(after("felt/angry", TOO_HIGH)).toBe(A.Idle);
        expect(after("felt/glad", REACTION_HEIGHT)).toBe((NO_MORE >= CUDDLE_HOP_SHARE) ? A.Cuddle : A.Romp);
        expect(after("felt/glad", TOO_HIGH)).toBe(A.Romp);
    });

    // A stair up from the floor, east of the pet: steps as high as it climbs at once, up to a landing higher than its
    // floor reaches; and a place on that landing, over which a thing hangs at the height of a pet's eyes.
    const STEPS = Math.floor(SAME_FLOOR_HEIGHT / (PET_WALKER.climbLayers * COLLISION_LAYER_HEIGHT)) + 1;
    const LANDING = {col: PET_AT.x / VOXEL_CELL_SIZE + 2 * STEPS, layers: STEPS * PET_WALKER.climbLayers};
    const ON_LANDING: Vec3 = {x: (LANDING.col + 1) * VOXEL_CELL_SIZE, y: LANDING.layers * COLLISION_LAYER_HEIGHT,
        z: PET_AT.z};
    it.skipIf(Math.hypot(ON_LANDING.x - PET_AT.x, ON_LANDING.y) > REMARK_DISTANCE || HEAD_HEIGHT > REACTION_HEIGHT
        || LANDING.layers >= NUM_COLLISION_LAYERS)("gets at a thing only from the floor by it: one by a floor up a stair "
        + "from its own it neither sets on nor goes up to, though a pet up there does both", () => {
        const voxels = openGrid();
        const rows: [number, number] = [PET_AT.z / VOXEL_CELL_SIZE - 2, PET_AT.z / VOXEL_CELL_SIZE + 1];
        for (let step = 1; step < STEPS; ++step)
        {
            const col = LANDING.col - 2 * (STEPS - step);
            fill(voxels, rows, [col, col + 1], step * PET_WALKER.climbLayers);
        }
        fill(voxels, rows, [LANDING.col, LANDING.col + 3], LANDING.layers);
        const after = (picture: string, at: Vec3): number => {
            const world = worldOf({voxels, things: [thingAt(eyesOf(ON_LANDING), "Canvas", picture)]});
            const b = behave({}, {}, {at});
            remark(b, world, MORE);
            expect(b.action).toBe(A.ObjectRemark);
            readOn(b, world);
            return b.action;
        };
        const upThere = {...ON_LANDING, x: ON_LANDING.x + 2 * VOXEL_CELL_SIZE};
        expect(after("felt/angry", upThere)).toBe(A.Strike);
        expect(after("felt/angry", PET_AT)).toBe(A.Idle);
        expect(after("felt/glad", upThere)).toBe((NO_MORE >= CUDDLE_HOP_SHARE) ? A.Cuddle : A.Romp);
        expect(after("felt/glad", PET_AT)).toBe(A.Romp);
    });

    describe("unprompted, every so often", () => {
        // A pet gives way to what a thing by it stirs in it, being due to, the draws of that moment held.
        function giveWay(b: PetBehavior, world: World, draw: number): void
        {
            b.nextEmotionActAt = now;
            holdDraw(draw, () => tick(b, world));
        }

        // Its word read with the thing gone, it is at nothing, and over keeping to itself.
        function freeAgain(b: PetBehavior, world: World): void
        {
            world.things = [];
            readOn(b, world);
            expect(b.action).toBe(A.Idle);
            now = Math.max(now, b.quietUntil);
        }

        it("has its word on a thing that stirs something in it, then does something about it for certain; and is due "
            + "the next only a good while after", () => {
            // (The draw that tells how long after, held near either end: at the one, a word alone leads to no more.)
            for (const draw of [0, 0.999])
            {
                const thing = hung("felt/angry");
                const world = worldOf({things: [hung("", -AWAY), thing]});
                const b = behave({}, {}, {facing: EAST});
                giveWay(b, world, draw);
                expect([b.action, b.targetId, b.saying]).toEqual([A.ObjectRemark, thing.objectId, WORD[E.Angry].text]);
                expect(b.nextEmotionActAt).toBe(now + between(EMOTION_ACT_INTERVAL_MS, draw));
                readOn(b, world);
                expect(b.action).toBe(A.Strike);
            }
        });

        it("gives way to another emotion than the one it last gave way to, where the things by it stir another", () => {
            const [angry, glad] = [hung("felt/angry"), hung("felt/glad", -AWAY)];
            for (const draw of evenDraws(6))
            {
                const world = worldOf({things: [angry]});
                const b = behave();
                giveWay(b, world, draw);
                expect(b.targetId).toBe(angry.objectId);
                for (const next of [glad, angry])
                {
                    freeAgain(b, world);
                    world.things = [angry, glad];
                    giveWay(b, world, draw);
                    expect([b.action, b.targetId], String(draw)).toEqual([A.ObjectRemark, next.objectId]);
                }
                // (With nothing by it that stirs another, the same again.)
                freeAgain(b, world);
                world.things = [angry];
                giveWay(b, world, draw);
                expect(b.targetId).toBe(angry.objectId);
            }
        });

        it.skipIf(Math.hypot(AWAY, TOO_HIGH - HEAD_HEIGHT) > REMARK_DISTANCE)("leaves alone a thing that stirs nothing "
            + "in it, and one it can't stand that it can't get at, though it has a word on either", () => {
            const high = thingAt({x: PET_AT.x + AWAY, y: PET_AT.y + TOO_HIGH, z: PET_AT.z}, "Canvas", "felt/angry");
            for (const thing of [hung(""), high])
            {
                const world = worldOf({things: [thing]});
                const b = behave();
                giveWay(b, world, 0);
                expect(b.action, thing.objectId).toBe(A.Idle);
                remark(b, world, NO_MORE);
                expect(b.action, thing.objectId).toBe(A.ObjectRemark);
            }
        });
    });

    describe("by whoever it keeps to", () => {
        const LEASH = PET_LEASH_BY_DEPENDENCE[TOP_LEVEL];
        // Blocks as high as the room right across it, east of the thing; and its owner beyond them, farther off than
        // it lets them get, and farther from the blocks than its leash of them (which it keeps to through a wall too).
        const WALL_COL = Math.floor((PET_AT.x + AWAY) / VOXEL_CELL_SIZE) + 2;
        const BEYOND: Vec3 = {...PET_AT,
            x: Math.max(PET_AT.x + LEASH + PET_LEASH_SLACK, (WALL_COL + 1) * VOXEL_CELL_SIZE + LEASH) + 1};
        const walled = (): Voxel[] => {
            const voxels = openGrid();
            fill(voxels, [0, voxels.length / NUM_VOXEL_COLS - 1], [WALL_COL, WALL_COL]);
            return voxels;
        };
        // Outside its leash of them, though no farther than it lets them get before it goes after them. And whether a
        // stroll can end within its leash of someone so far off: somewhere clear of them, far enough off to stroll to
        // and near enough to get to.
        const SLIPPED = LEASH + 0.5 * PET_LEASH_SLACK;
        const CAN_STROLL_BACK = PERSON_SPACE < LEASH && Math.max(MIN_WANDER_DISTANCE, 0.5 * PET_LEASH_SLACK)
            + VOXEL_CELL_SIZE < Math.min(WANDER_REACH, SLIPPED + LEASH);
        const clinging = (): PetBehavior => behave({dependence: TOP_LEVEL}, {}, {facing: EAST});

        it.skipIf(LEASH == Infinity || BEYOND.x > MAX_ROOM_X - 1)("has no word on it while it has yet to go after them, "
            + "gone too far off, and goes; but with no way to them at all, has its word", () => {
            for (const [voxels, hasWay] of [[openGrid(), true], [walled(), false]] as const)
            {
                const world = worldOf({voxels, people: [person(OWNER, BEYOND)], things: [hung("")]});
                const b = clinging();
                // (A word on the thing due all the while; and the draws held at which it takes longest to set off.)
                b.nextRemarkAt = now;
                holdDraw(0.999, () => tick(b, world));
                expect(b.action).toBe(A.Idle);
                now = b.nextFollowAt;
                holdDraw(0.999, () => tick(b, world));
                expect(b.action, `way: ${hasWay}`).toBe(hasWay ? A.Wander : A.Idle);
                holdDraw(0.999, () => tick(b, world));
                expect(b.action, `way: ${hasWay}`).toBe(hasWay ? A.Wander : A.ObjectRemark);
            }
        });

        it.skipIf(LEASH == Infinity || PET_LEASH_SLACK <= 0 || SLIPPED > PET_AT.x - 1 || !CAN_STROLL_BACK)("left outside "
            + "its leash of them by its word, though no farther, strolls back within it a moment later: not left within "
            + "it, nor for having only stood there", () => {
            for (const draw of [0, 0.999])
            {
                const owner = person(OWNER, west(SLIPPED));
                const world = worldOf({people: [owner], things: [hung("")]});
                const b = clinging();
                tick(b, world);
                expect(b.nextWanderAt).toBe(Infinity);

                remark(b, world, MORE);
                readOn(b, world, draw);
                expect([b.action, b.nextWanderAt]).toEqual([A.Idle, now + between(PET_REACTION_MS, draw)]);
                now = b.nextWanderAt;
                holdDraw(draw, () => tick(b, world));
                expect(b.action).toBe(A.Wander);
                expect(span(b.path[b.path.length - 1], owner.at)).toBeLessThanOrEqual(LEASH);

                const near = worldOf({people: [person(OWNER, west(0.999 * LEASH))], things: [hung("")]});
                const content = clinging();
                remark(content, near, MORE);
                readOn(content, near, draw);
                expect([content.action, content.nextWanderAt]).toEqual([A.Idle, Infinity]);
            }
        });
    });
});

const S = PetEmotionShiftEnumMap;
type Moved = keyof typeof REPLY_SHIFT;
// Each change in what a pet feels that an answer of its own may tell of: the need it is of, whether it rouses that, and
// the face that shows it.
const SHIFTS: [PetEmotionShift, Moved, boolean, number][] = [
    [S.Annoyed, "anger", true, F.Angry], [S.Soothed, "anger", false, F.Happy],
    [S.Spooked, "horror", true, F.Scared], [S.Reassured, "horror", false, F.Happy],
    [S.Bored, "fatigue", true, F.Bored], [S.Thrilled, "fatigue", false, F.Excited],
    [S.Saddened, "sadness", true, F.Sad], [S.Cheered, "sadness", false, F.Happy]];
// The needs that die down, each with the change that rouses it, the one that settles it, and how much of it has a pet
// do something about it by itself.
const DYING_DOWN: [PetEmotionShift, PetEmotionShift, "anger" | "horror" | "sadness", number][] = [
    [S.Annoyed, S.Soothed, "anger", 1], [S.Spooked, S.Reassured, "horror", PET_PANIC_START],
    [S.Saddened, S.Cheered, "sadness", CRY_SADNESS]];
const OTHER_ANSWER = "Oh, all right.";

describe("what an answer of its own does to what a pet feels", () => {
    // How many times as readily as a pet of middling nature one of such a nature is roused, in each need.
    const gainOf = (need: Moved, {aggressiveness, bravery, curiosity}: PetTraits): number =>
        (need == "anger") ? ANGER_GAIN_BY_AGGRESSIVENESS[aggressiveness]
            : (need == "horror") ? HORROR_GAIN_BY_BRAVERY[bravery] / (HORROR_GAIN_BY_BRAVERY[MIDDLE_LEVEL] || 1)
            : (need == "fatigue") ? BOREDOM_BY_CURIOSITY[curiosity]
            : SADNESS_GAIN_BY_AGGRESSIVENESS[aggressiveness] * SADNESS_GAIN_BY_BRAVERY[bravery];
    const byOf = (shift: PetEmotionShift, traits: Partial<PetTraits> = {}): number =>
        PetEmotionUtil.getShift(shift, traitsOf(traits))!.by;
    const faceOf = (b: PetBehavior): number => PetBehaviorUtil.getShownState(b).expression;
    const between = ([least, most]: number[], draw: number): number => least + draw * (most - least);
    const withOwner = (): World => worldOf({people: [person(OWNER, east(2))]});

    // Someone speaks to a pet, which turns to them, its answer still to come.
    function hearOut(b: PetBehavior, world: World, speaker: string = OWNER): void
    {
        PetBehaviorUtil.attend(b, seen(world), speaker);
        liveUntil(b, world, () => b.action == A.Chat, REACTION_SECONDS);
        expect([b.action, b.targetId]).toEqual([A.Chat, speaker]);
    }

    // Its answer to them, said at once, with how the talk changed what it feels.
    function answerFeeling(b: PetBehavior, world: World, feels: PetEmotionShift[], line: Partial<PetLine> = {},
        speaker: string = OWNER): void
    {
        const said = {text: ANSWER, mood: 0, ...line};
        PetBehaviorUtil.answer(b, seen(world), speaker, said, undefined, feels);
        tick(b, world);
        expect(b.saying).toBe(said.text);
    }

    // A pet turned to its owner, who has just spoken to it.
    function spokenTo(world: World, traits: Partial<PetTraits> = {}): PetBehavior
    {
        const b = behave(traits, {}, {facing: EAST});
        hearOut(b, world);
        return b;
    }

    it("moves the need each change is of: up by so many times what moves a pet of middling nature as its nature rouses "
        + "it, down by one part in so many, and nothing for a change it doesn't know", () => {
        for (let aggressiveness = 0; aggressiveness < LEVELS; ++aggressiveness)
        {
            for (let bravery = 0; bravery < LEVELS; ++bravery)
            {
                for (let curiosity = 0; curiosity < LEVELS; ++curiosity)
                {
                    const traits = traitsOf({aggressiveness, bravery, curiosity});
                    for (const [shift, need, rouses] of SHIFTS)
                    {
                        const gain = gainOf(need, traits);
                        const moved = PetEmotionUtil.getShift(shift, traits)!;
                        expect(moved.need, `${shift}`).toBe(need);
                        if (rouses)
                            expect(moved.by, `${shift}`).toBeCloseTo(REPLY_SHIFT[need] * gain, 10);
                        else if (gain > 0)
                            expect(moved.by, `${shift}`).toBeCloseTo(-REPLY_SHIFT[need] / gain, 10);
                    }
                }
            }
        }
        for (const unknown of [0, Math.max(...Object.values(S)) + 1])
            expect(PetEmotionUtil.getShift(unknown, traitsOf())).toBeUndefined();
    });

    // (Where a pet of middling bravery is one its table holds, and one that frightens at all.)
    it.skipIf(!(HORROR_GAIN_BY_BRAVERY[MIDDLE_LEVEL] > 0))("frightens a pet of middling bravery by just what moves one "
        + "of middling nature", () => {
        expect(byOf(S.Spooked, {bravery: MIDDLE_LEVEL})).toBeCloseTo(REPLY_SHIFT.horror, 10);
    });

    it("moves that need as its answer is said, by what the change does to a pet of its nature and no further than a "
        + "need goes, and no other need", () => {
        const world = withOwner();
        const natures: Partial<PetTraits>[] = [{}, {aggressiveness: 0, bravery: 0, curiosity: 0},
            {aggressiveness: TOP_LEVEL, bravery: TOP_LEVEL, curiosity: TOP_LEVEL}];
        for (const traits of natures)
        {
            for (const [shift, need] of SHIFTS)
            {
                for (const from of [0, 0.5, 1])
                {
                    const b = spokenTo(world, traits);
                    b.needs[need] = from;
                    const before = {...b.needs};
                    answerFeeling(b, world, [shift]);
                    expect(b.needs, `${shift} from ${from}`).toEqual({...before,
                        [need]: Math.min(1, Math.max(0, from + byOf(shift, traits)))});
                }
            }
        }
        // Two changes of one answer, each in its own need.
        const b = spokenTo(world);
        const before = {...b.needs};
        answerFeeling(b, world, [S.Saddened, S.Spooked]);
        expect(b.needs).toEqual({...before, sadness: Math.min(1, byOf(S.Saddened)), horror: Math.min(1, byOf(S.Spooked))});
    });

    it("takes nothing to heart of an answer it never gets to say", () => {
        const world = withOwner();
        const b = behave();
        PetBehaviorUtil.answer(b, seen(world), OWNER, {text: ANSWER, mood: 0}, undefined, [S.Annoyed, S.Saddened]);
        // Whoever it was for is gone before it has turned to them.
        world.people = [];
        const said = live(b, world, (Math.max(...PET_REACTION_MS) + PET_REPLY_KEEP_MS) / 1000 + BEAT_SECONDS);
        expect([said, b.reply]).toEqual([[], undefined]);
        expect([b.needs.anger, b.needs.sadness, b.crossUntil, b.rousedUntil]).toEqual([0, 0, {},
            {anger: 0, horror: 0, sadness: 0}]);
    });

    it("says its answer with the face that shows the first of the changes, where the answer names none of its own", () => {
        const world = withOwner();
        for (const [shift, need, , face] of SHIFTS)
        {
            const another = SHIFTS.find(([, otherNeed]) => otherNeed != need)![0];
            for (const feels of [[shift], [shift, another]])
            {
                const b = spokenTo(world);
                answerFeeling(b, world, feels);
                const inTears = shift == S.Saddened && b.needs.sadness >= CRY_SADNESS;
                expect(faceOf(b), `${feels}`).toBe(inTears ? F.Crying : face);
            }
        }
        // With none, its face is what it would be anyway.
        const unmoved = spokenTo(world);
        answerFeeling(unmoved, world, []);
        expect(faceOf(unmoved)).toBe(F.Neutral);
    });

    it.skipIf(CRY_SADNESS > 1)("says it in tears where the first of the changes is a sadness that brings it to them, and "
        + "at any other with that change's own face, however sad it is", () => {
        const world = withOwner();
        const [sadder, bored] = [spokenTo(world), spokenTo(world)];
        sadder.needs.sadness = bored.needs.sadness = 1;
        answerFeeling(sadder, world, [S.Saddened]);
        answerFeeling(bored, world, [S.Bored, S.Saddened]);
        expect([faceOf(sadder), faceOf(bored)]).toEqual([F.Crying, F.Bored]);
    });

    it("says it with the answer's own face where it names one, and takes the change to heart all the same", () => {
        const world = withOwner();
        const b = spokenTo(world);
        answerFeeling(b, world, [S.Annoyed], {face: F.Winking});
        expect([faceOf(b), b.needs.anger]).toEqual([F.Winking, Math.min(1, byOf(S.Annoyed))]);
    });

    describe("a need it roused", () => {
        // How fast a need of its dies down over a beat, from so much of it: the logarithm of the share of it left.
        function decayOver(b: PetBehavior, world: World, need: "anger" | "horror" | "sadness", level: number): number
        {
            b.needs[need] = level;
            live(b, world, BEAT_SECONDS);
            return Math.log(b.needs[need] / level);
        }

        // (So much of each as it does nothing about by itself.)
        const levelOf = (mark: number): number => 0.5 * Math.min(1, mark);

        it.skipIf(REPLY_LINGER_MS <= 2 * BEAT_MS + 1)("dies down but slowly for a while after, and then as ever", () => {
            const world = withOwner();
            for (const [rousing, , need, mark] of DYING_DOWN)
            {
                const b = spokenTo(world);
                answerFeeling(b, world, [rousing]);
                const until = now + REPLY_LINGER_MS;
                const atFirst = decayOver(b, world, need, levelOf(mark));
                now = until - BEAT_MS - 1;
                const atLast = decayOver(b, world, need, levelOf(mark));
                const after = decayOver(b, world, need, levelOf(mark));
                expect(atFirst, need).toBeCloseTo(REPLY_LINGER_DECAY * after, 10);
                expect(atLast, need).toBeCloseTo(REPLY_LINGER_DECAY * after, 10);
            }
        });

        it("dies down as ever again from an answer that settles it, and one it never roused does so all along", () => {
            const world = withOwner();
            for (const [rousing, settling, need, mark] of DYING_DOWN)
            {
                const [b, unmoved] = [spokenTo(world), spokenTo(world)];
                answerFeeling(b, world, [rousing]);
                answerFeeling(unmoved, world, DYING_DOWN.filter(([, , other]) => other != need).map(([other]) => other));
                const until = now + REPLY_LINGER_MS;
                answerFeeling(b, world, [settling], {text: OTHER_ANSWER});
                const [settled, never] = [b, unmoved].map(pet => {
                    const from = now;
                    const rate = decayOver(pet, world, need, levelOf(mark));
                    now = from;
                    return rate;
                });
                now = until;
                const after = decayOver(b, world, need, levelOf(mark));
                expect(settled, need).toBeCloseTo(after, 10);
                expect(never, need).toBeCloseTo(after, 10);
            }
        });

        it.skipIf(PET_PANIC_START > 1 || REPLY_LINGER_MS <= PetBehaviorUtil.getReadTime(ANSWER) + 4 * BEAT_MS)(
            "calms from a panic at a panic's own pace, though it is its horror that an answer roused", () => {
            const world = withOwner();
            const b = spokenTo(world);
            answerFeeling(b, world, [S.Spooked]);
            // The answer read, the talk holds it from a panic no longer.
            liveUntil(b, world, () => b.action == A.Panic, readSeconds(ANSWER) + 2 * BEAT_SECONDS,
                () => { b.needs.horror = 1; });
            expect(b.action).toBe(A.Panic);
            // One in a panic that no answer roused.
            const plain = behave({}, {horror: 1});
            tick(plain, world);
            expect(plain.action).toBe(A.Panic);
            const from = now;
            const roused = decayOver(b, world, "horror", 1);
            now = from;
            expect(roused).toBeCloseTo(decayOver(plain, world, "horror", 1), 10);
        });
    });

    // (It is to be cross for longer than a talk with someone else takes to begin; and whether it is shows in whom it
    // goes up to, to follow or hug them.)
    describe.skipIf(ANGRY_AT > 1 || Math.min(...CROSS_MS) <= 1000 * (REACTION_SECONDS + BEAT_SECONDS))(
        "annoyed into anger by someone", () => {
        const CLINGY: Partial<PetTraits> = {dependence: TOP_LEVEL};
        // The most dependent of pets that keeps to where someone builds, as one on a leash does; -1 where none is on one.
        const LEASHED = Math.max(-1,
            ...PET_LEASH_BY_DEPENDENCE.slice(0, LEVELS).map((leash, level) => (leash < Infinity) ? level : -1));
        const stranger = person("a-stranger", west(2));
        const withBoth = (): World => worldOf({people: [person(OWNER, east(2)), stranger]});

        // The talk it is in is over at once, whoever it was with gone for the moment, and it is free for whatever it next
        // does of its own accord.
        function endTalk(b: PetBehavior): void
        {
            tick(b, worldOf());
            expect(b.action).toBe(A.Idle);
            b.quietUntil = 0;
        }

        // Someone speaks to a pet and has its answer, with how the talk changed what it feels, the pet as angry before
        // it as has it scowl; and then the talk is over.
        function talkWith(b: PetBehavior, world: World, feels: PetEmotionShift[], speaker: string = OWNER,
            anger: number = Math.min(1, ANGRY_AT)): void
        {
            hearOut(b, world, speaker);
            b.needs.anger = anger;
            answerFeeling(b, world, feels, {}, speaker);
            endTalk(b);
        }

        // A pet that depends on people, after such a talk with its owner.
        function after(world: World, feels: PetEmotionShift[], traits: Partial<PetTraits> = CLINGY): PetBehavior
        {
            const b = behave(traits, {}, {facing: EAST});
            talkWith(b, world, feels);
            return b;
        }

        // Whom it keeps to; whom it goes up to, to follow or hug them, due that; and whom it has a word for, due one.
        const keepsTo = (b: PetBehavior, world: World): string | undefined => {
            tick(b, world);
            return b.companion?.userID;
        };
        const goesUpTo = (b: PetBehavior, world: World): string | undefined => {
            b.nextAffectionAt = now;
            tick(b, world);
            return (b.action == A.Hug || b.action == A.Follow) ? b.targetId : undefined;
        };
        const speaksTo = (b: PetBehavior, world: World): string | undefined => {
            b.nextPersonRemarkAt = now;
            tick(b, world);
            return (b.action == A.PersonRemark) ? b.targetId : undefined;
        };

        it("is cross with them: it neither keeps to them as they play nor goes up to them, as one as angry that they "
            + "never annoyed does, and its word for them is a cross one, as that one's is not", () => {
            const world = withOwner();
            for (const [feels, cross] of [[[S.Annoyed], true], [[S.Cheered], false], [[], false]] as const)
            {
                expect(keepsTo(after(world, [...feels]), world), `${feels}`).toBe(cross ? undefined : OWNER_USER_ID);
                expect(goesUpTo(after(world, [...feels]), world), `${feels}`).toBe(cross ? undefined : OWNER);
                const b = after(world, [...feels]);
                expect(speaksTo(b, world), `${feels}`).toBe(OWNER);
                expect(b.saying == `<cross:${OWNER}>`, `${feels}`).toBe(cross);
            }
        });

        it("says its cross word to them by their name, scowling, though its anger has died down since", () => {
            vi.mocked(PetLineMap.pickCueLine).mockRestore();
            const lines = PetLineMap.getCueLines("cross", OWNER);
            const written = lines.map(line => line.text);
            expect(written.length).toBeGreaterThan(0);
            // Each has a place for a name, and takes the one it is given.
            const [toOne, toAnother] = ["A", "B"].map(name => PetLineMap.getCueLines("cross", name).map(line => line.text));
            expect(toOne.filter((text, i) => text == toAnother[i] || text.includes(PET_NAME_SLOT))).toEqual([]);
            expect(lines.filter(line => line.emotion != E.Angry)).toEqual([]);

            const world = withOwner();
            const b = after(world, [S.Annoyed]);
            b.needs.anger = 0;
            // (The draw held: nothing is put before the line or after it.)
            expect(holdDraw(0.999, () => speaksTo(b, world))).toBe(OWNER);
            expect(written).toContain(b.saying);
            expect([b.addressee, faceOf(b)]).toEqual([OWNER, F.Angry]);
        });

        it.skipIf(byOf(S.Annoyed, CLINGY) >= ANGRY_AT)("is cross with nobody while that leaves it short of anger", () => {
            const world = withOwner();
            const b = behave(CLINGY, {}, {facing: EAST});
            talkWith(b, world, [S.Annoyed], OWNER, 0);
            expect(goesUpTo(b, world)).toBe(OWNER);
        });

        it("is cross with them for a while, as long as the draw has it and no longer, and then forgets it was", () => {
            const world = withOwner();
            for (const draw of [0, 0.5, 0.999])
            {
                const b = behave(CLINGY, {}, {facing: EAST});
                hearOut(b, world);
                b.needs.anger = Math.min(1, ANGRY_AT);
                const until = now + between(CROSS_MS, draw);
                holdDraw(draw, () => answerFeeling(b, world, [S.Annoyed]));
                endTalk(b);
                now = until - 1;
                expect(goesUpTo(b, world), `${draw}`).toBeUndefined();
                now = until;
                expect(goesUpTo(b, world), `${draw}`).toBe(OWNER);
                talkWith(b, world, []);
                expect(b.crossUntil).toEqual({});
            }
        });

        it("is cross with them no longer once an answer to them says it is soothed, as no answer to another does, nor "
            + "one to them that says anything else of it; nor at one that says it is annoyed and soothed at once", () => {
            const [both, alone] = [withBoth(), withOwner()];
            const b = after(both, [S.Annoyed]);
            talkWith(b, both, [S.Soothed], stranger.objectId);
            expect(goesUpTo(b, alone)).toBeUndefined();
            talkWith(b, both, [S.Soothed]);
            expect(goesUpTo(b, alone)).toBe(OWNER);

            for (const [other] of SHIFTS.filter(([shift]) => shift != S.Soothed))
            {
                const still = after(alone, [S.Annoyed]);
                hearOut(still, alone);
                answerFeeling(still, alone, [other]);
                // (As it was but for the talks, so that only its being cross keeps it from going up to them.)
                still.needs = PetNeedsUtil.getFresh();
                endTalk(still);
                expect(goesUpTo(still, alone), `${other}`).toBeUndefined();
                still.crossUntil = {};
                expect(goesUpTo(still, alone), `${other}`).toBe(OWNER);
            }

            const torn = behave(CLINGY, {}, {facing: EAST});
            talkWith(torn, alone, [S.Annoyed, S.Soothed], OWNER, 1);
            expect(goesUpTo(torn, alone)).toBe(OWNER);
        });

        it("keeps to someone else meanwhile and goes up to them, and has its word for whichever of them it turns to, a "
            + "cross one only for the one it is cross with", () => {
            const world = withBoth();
            expect(keepsTo(after(world, [S.Annoyed]), world)).toBe(stranger.userID);
            expect(goesUpTo(after(world, [S.Annoyed]), world)).toBe(stranger.objectId);
            // (Its owner is the first of the two it picks between: by the draw that picks either.)
            for (const [draw, spokenTo] of [[0, OWNER], [0.999, stranger.objectId]] as const)
            {
                const b = after(world, [S.Annoyed]);
                expect(holdDraw(draw, () => speaksTo(b, world)), `${draw}`).toBe(spokenTo);
                expect(b.saying == `<cross:${OWNER}>`, `${draw}`).toBe(spokenTo == OWNER);
            }
        });

        it.skipIf(CRY_SADNESS > 1)("goes to them in tears no more: with nobody else by, it clings to nobody and confides "
            + "in nobody, and with someone else by, in them", () => {
            const [both, alone] = [withBoth(), withOwner()];
            const counts = {cling: 0, confide: 0, corner: 0, aloud: 0};
            for (const draw of evenDraws(DRAWS))
            {
                const b = after(alone, [S.Annoyed]);
                b.needs.sadness = 1;
                holdDraw(draw, () => tick(b, alone));
                ++counts[b.cry!.style];
            }
            expectShares(counts, CLINGY, ["corner", "aloud"]);
            for (const style of ["cling", "confide"] as const)
                expect(cryAs(style, both, () => after(both, [S.Annoyed])).targetId, style).toBe(stranger.objectId);
            // One they never annoyed goes to them.
            for (const style of ["cling", "confide"] as const)
                expect(cryAs(style, alone, () => after(alone, [S.Cheered])).targetId, style).toBe(OWNER);
        });

        it.skipIf(LEASHED < 0)("watches what they build all the same, and comes at its name when they say it", () => {
            const near = withOwner();
            // In edit mode, they are about as a builder alone.
            const building = worldOf({people: [person(OWNER, east(4), {playing: false})]});
            const watcher = after(near, [S.Annoyed], {dependence: LEASHED});
            // (The draws held: it takes the building in as late as it may, with no word of its own on it first.)
            holdDraw(0.999, () => PetBehaviorUtil.noticeEdit(watcher, seen(building), "blockAdded", east(3),
                OWNER_USER_ID));
            liveUntil(watcher, building, () => watcher.action == A.Watch, REACTION_SECONDS + BEAT_SECONDS);
            expect([watcher.action, watcher.targetId]).toEqual([A.Watch, OWNER]);

            const far = worldOf({people: [person(OWNER, east(4))]});
            const called = after(near, [S.Annoyed]);
            PetBehaviorUtil.hear(called, seen(far), OWNER_USER_ID, "Rex, come here!");
            liveUntil(called, far, () => called.action == A.Come, REACTION_SECONDS);
            expect([called.action, called.targetId]).toEqual([A.Come, OWNER]);
        });
    });
});
