/**
 * Integration tests: what an answer of its own sets a pet about for a while (see ChatTask), driven directly
 * (PetBehaviorUtil) over an open floor with whoever is about it stood in for: each kind of task from its answer to its
 * end, and what replaces, outranks or ends one.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { drawsAbout, holdDraw, seedRandom } from "../helpers/randomDraws";
import { PET_LINES } from "../../../src/server/agent/data/petLines";
import PetLineMap from "../../../src/shared/object/maps/petLineMap";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ChatTask from "../../../src/shared/object/types/chatTask";
import { ChatTaskKindEnumMap } from "../../../src/shared/object/types/chatTaskKind";
import { PetActionEnumMap } from "../../../src/shared/object/types/petAction";
import PetBehavior from "../../../src/shared/object/types/petBehavior";
import { PetCue } from "../../../src/shared/object/types/petCue";
import PetPersonSighting from "../../../src/shared/object/types/petPersonSighting";
import PetSighting from "../../../src/shared/object/types/petSighting";
import PetSurroundings from "../../../src/shared/object/types/petSurroundings";
import NpcFacingUtil from "../../../src/shared/object/util/npcFacingUtil";
import { FaceExpression, FaceExpressionEnumMap } from "../../../src/shared/object/types/faceExpression";
import PetBehaviorUtil, { ANGRY_AT, HUG_BREAK_DISTANCE, HUG_SPEED, PET_APPROACH_DISTANCE, PET_APPROACH_SLACK,
    PET_AVOID_DISTANCE, PET_LEAD_CALL_MS, PET_LEAD_RESUME_DISTANCE, PET_LEAD_WAIT_DISTANCE, PET_LEASH_BY_DEPENDENCE, PET_PANIC_START, PET_PANIC_STOP, PET_REACTION_MS,
    PET_SEARCH_CHANCE_BY_CURIOSITY, PET_SEARCH_MS,
    PET_TASK_ARRIVED_DISTANCE, PET_TASK_HOP_MS, PET_TASK_LEAD_SPEED, PET_TASK_MOST_FAILED_WAYS, PET_TASK_MS,
    PET_TASK_RETRY_MS, PET_TASK_SPEED, PET_TASK_STAY_MS, REACHED_DISTANCE, TALK_BREAK_DISTANCE }
    from "../../../src/shared/object/util/petBehaviorUtil";
import PetIdentityUtil from "../../../src/shared/object/util/petIdentityUtil";
import PetNeedsUtil from "../../../src/shared/object/util/petNeedsUtil";
import PetShownStateUtil from "../../../src/shared/object/util/petShownStateUtil";
import Vec3 from "../../../src/shared/math/types/vec3";
import { MAX_ROOM_X } from "../../../src/shared/system/sharedConstants";
import Voxel from "../../../src/shared/voxel/types/voxel";
import VoxelGrid from "../../../src/shared/voxel/types/voxelGrid";

const K = ChatTaskKindEnumMap;
const A = PetActionEnumMap;
const BEAT_SECONDS = 0.2;
const STEPS_A_BEAT = 10;
// By when a pet has surely turned to whoever spoke to it, in seconds: the longest it takes, and a beat.
const REACTION_SECONDS = PET_REACTION_MS[1] / 1000 + BEAT_SECONDS;

// Where the pet of each scene stands, and whoever speaks to it, two units west of it: the open floor of an empty room.
const PET_AT: Vec3 = {x: 14, y: 0, z: 16};
const ASKER_AT: Vec3 = {x: 12, y: 0, z: 16};
const ASKER = "asker";
const ANSWER = "On it!";
const REMARK = "Look at this.";
// How near someone a pet that has come up to them is, at most: the slack it keeps of them, or as far off as it takes
// a point of its way for reached.
const NEAR = PET_APPROACH_DISTANCE + Math.max(PET_APPROACH_SLACK, REACHED_DISTANCE);

type World = {voxels: Voxel[], people: PetPersonSighting[], pets: PetSighting[], objectById: {[objectId: string]: AddObjectSignal}};
type Said = {text: string, at: Vec3, addressee: string};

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

function person(objectId: string, at: Vec3): PetPersonSighting
{
    return {userID: `user-of-${objectId}`, name: objectId, objectId, at: {...at}, playing: true};
}

// An open room with whoever asked in it, and anyone and anything else given.
function worldWith(more: {people?: PetPersonSighting[], pets?: PetSighting[], objects?: AddObjectSignal[],
    voxels?: Voxel[]} = {}): World
{
    return {voxels: more.voxels ?? openGrid(), people: [person(ASKER, ASKER_AT), ...(more.people ?? [])],
        pets: more.pets ?? [], objectById: Object.fromEntries((more.objects ?? []).map(obj => [obj.objectId, obj]))};
}

function seen(world: World): PetSurroundings
{
    return {now, roomID: "a-room", voxels: world.voxels, objectById: world.objectById, pets: world.pets,
        people: world.people};
}

function askerOf(world: World): PetPersonSighting
{
    return world.people.find(them => them.objectId == ASKER)!;
}

// A pet as whoever plays it has it, with nothing on its mind of its own accord, and of the nature that lets a pet be
// farthest from whoever it keeps to.
function behave(): PetBehavior
{
    const identity = PetIdentityUtil.decode("");
    const dependence = PET_LEASH_BY_DEPENDENCE.indexOf(Math.max(...PET_LEASH_BY_DEPENDENCE));
    const b = PetBehaviorUtil.create("a-pet", "an-owner", {...identity, name: "Rex", traits: {...identity.traits, dependence}},
        PetNeedsUtil.getFresh(), {...PET_AT}, 0, now);
    b.nextWanderAt = b.nextTalkAt = b.nextRemarkAt = b.nextHugAt = b.nextPersonRemarkAt = b.nextRompAt = b.nextPlayAt
        = Infinity;
    return b;
}

// A beat of a pet's life, its body going where it steers it, as over open floor. What it newly says is noted, with where
// it stood and whom it said it to.
function beat(b: PetBehavior, world: World, said: Said[]): void
{
    now += 1000 * BEAT_SECONDS;
    PetBehaviorUtil.update(b, seen(world), BEAT_SECONDS);
    for (let step = 0; step < STEPS_A_BEAT; ++step)
    {
        const velocity = PetBehaviorUtil.steer(b, BEAT_SECONDS / STEPS_A_BEAT);
        b.at = {x: b.at.x + velocity.x * BEAT_SECONDS / STEPS_A_BEAT, y: b.at.y,
            z: b.at.z + velocity.z * BEAT_SECONDS / STEPS_A_BEAT};
    }
    if (b.saying.length > 0 && heardUntil.get(b) != b.sayingUntil)
        said.push({text: b.saying, at: {...b.at}, addressee: b.addressee});
    heardUntil.set(b, b.sayingUntil);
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
    meanwhile: () => void = () => {}): {said: Said[], seconds: number}
{
    const said: Said[] = [];
    let seconds = 0;
    for (; seconds < maxSeconds - 1e-9 && !isSo(); seconds += BEAT_SECONDS)
    {
        meanwhile();
        beat(b, world, said);
    }
    return {said, seconds};
}

function readSeconds(text: string): number
{
    return PetBehaviorUtil.getReadTime(text) / 1000;
}

// Whoever asked speaks to it, and it says its answer, turned to them, with what that sets it about, and with a face of
// its own, if given.
function answerWith(b: PetBehavior, world: World, task: ChatTask | undefined, text: string = ANSWER,
    face?: FaceExpression): void
{
    PetBehaviorUtil.attend(b, seen(world), ASKER);
    liveUntil(b, world, () => b.action == A.Chat && b.targetId == ASKER, 4 * REACTION_SECONDS);
    PetBehaviorUtil.answer(b, seen(world), ASKER, {text, mood: 0, face}, task);
    live(b, world, BEAT_SECONDS);
    expect(b.saying).toBe(text);
}

// Likewise, and then the answer has been read: it is about what the answer set it on.
function setAbout(b: PetBehavior, world: World, task: ChatTask, text: string = ANSWER): void
{
    answerWith(b, world, task, text);
    live(b, world, readSeconds(text) + BEAT_SECONDS);
}

function span(a: Vec3, b: Vec3): number
{
    return Math.hypot(a.x - b.x, a.z - b.z);
}

function facingToward(from: Vec3, to: Vec3): number
{
    return NpcFacingUtil.getDegrees({x: to.x - from.x, y: 0, z: to.z - from.z});
}

function task(kind: number, more: Partial<ChatTask> = {}): ChatTask
{
    return {kind, targetId: "", at: undefined, remark: "", ...more};
}

beforeEach(() => {
    now = 1_000_000;
    PetLineMap.use(PET_LINES);
    // A word for a moment, by the moment, so that a test can tell which it was.
    vi.spyOn(PetLineMap, "pickCueLine").mockImplementation((cue: PetCue) => ({text: `<${cue}>`, mood: 0}));
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe("a pet set about something by its own answer", () => {
    const PLACE: Vec3 = {x: PET_AT.x, y: 0, z: PET_AT.z + 6};
    const FRIEND_AT: Vec3 = {x: PET_AT.x + 6, y: 0, z: PET_AT.z};

    it("goes somewhere once that has been read, has its word there turned to whoever asked, stays a moment and is done", () => {
        const world = worldWith();
        const b = behave();
        answerWith(b, world, task(K.Go, {at: PLACE, remark: REMARK}));
        live(b, world, readSeconds(ANSWER) - 2 * BEAT_SECONDS);
        expect([b.action, b.at]).toEqual([A.Chat, PET_AT]);
        live(b, world, 3 * BEAT_SECONDS);
        expect(b.action).toBe(A.Visit);

        const {said} = liveUntil(b, world, () => b.saying == REMARK, PET_TASK_MS[K.Go] / 1000);
        expect(said.map(line => line.text)).toEqual([REMARK]);
        expect(span(b.at, PLACE)).toBeLessThanOrEqual(PET_TASK_ARRIVED_DISTANCE);
        expect(b.standFacing).toBeCloseTo(facingToward(b.at, ASKER_AT));
        // (There, it shows itself on its way no longer, though it stays a moment yet.)
        expect([b.task?.kind, PetBehaviorUtil.getShownState(b).task]).toEqual([K.Go, 0]);
        live(b, world, readSeconds(REMARK) + PET_TASK_STAY_MS / 1000 + 2 * BEAT_SECONDS);
        expect(b.task).toBeUndefined();
        expect(b.action).not.toBe(A.Visit);
    });

    // Far enough for whoever stays behind to fall behind; and it goes on once they are near again, never from farther off
    // than it stopped at.
    const LED_TO: Vec3 = {x: PET_AT.x + PET_LEAD_WAIT_DISTANCE + 4, y: 0, z: PET_AT.z};
    const GOES_ON_WITHIN = Math.min(PET_LEAD_RESUME_DISTANCE, PET_LEAD_WAIT_DISTANCE);

    it.skipIf(LED_TO.x > MAX_ROOM_X - 1)("leads whoever asked, waits for them and calls them on where they fall behind, and has "
        + "its word for them there", () => {
        const world = worldWith();
        const b = behave();
        setAbout(b, world, task(K.Lead, {at: LED_TO, remark: REMARK}));
        expect([b.action, b.speed]).toEqual([A.Lead, PET_TASK_LEAD_SPEED]);
        // They stay where they were.
        liveUntil(b, world, () => b.task?.waiting == true, PET_TASK_MS[K.Lead] / 1000);
        const stoodAt = {...b.at};
        expect(span(stoodAt, ASKER_AT)).toBeGreaterThan(PET_LEAD_WAIT_DISTANCE);
        const called = liveUntil(b, world, () => b.saying == "<lead>", PET_LEAD_CALL_MS / 1000 + 2 * BEAT_SECONDS);
        expect(called.said).toEqual([{text: "<lead>", at: stoodAt, addressee: ASKER}]);
        // They come along.
        const {said} = liveUntil(b, world, () => b.saying == REMARK, PET_TASK_MS[K.Lead] / 1000, () => {
            askerOf(world).at = {x: b.at.x - 0.5 * GOES_ON_WITHIN, y: 0, z: b.at.z};
        });
        expect(said[said.length - 1]).toMatchObject({text: REMARK, addressee: ASKER});
        expect(span(b.at, LED_TO)).toBeLessThanOrEqual(PET_TASK_ARRIVED_DISTANCE);
    });

    it("goes up to someone else, has its word for them, and keeps by them until its time is up", () => {
        const world = worldWith({people: [person("friend", FRIEND_AT)]});
        const friend = world.people.find(them => them.objectId == "friend")!;
        const b = behave();
        setAbout(b, world, task(K.Join, {targetId: "friend", at: {...FRIEND_AT}, remark: REMARK}));
        expect(b.action).toBe(A.Seek);
        const {said} = liveUntil(b, world, () => b.saying == REMARK, PET_TASK_MS[K.Join] / 1000);
        expect(said).toEqual([{text: REMARK, at: said[0]?.at, addressee: "friend"}]);
        expect(span(said[0].at, FRIEND_AT)).toBeLessThanOrEqual(NEAR);
        friend.at = {x: FRIEND_AT.x, y: 0, z: FRIEND_AT.z + 6};
        live(b, world, 6 / PET_TASK_SPEED + 2);
        expect(span(b.at, friend.at)).toBeLessThanOrEqual(NEAR);
        liveUntil(b, world, () => b.task == undefined, PET_TASK_MS[K.Join] / 1000);
        expect(b.task).toBeUndefined();
    });

    // (A chat begun from as near as it comes is not too far apart to last.)
    it.skipIf(NEAR > TALK_BREAK_DISTANCE)("goes up to another pet, has its word, and then begins a chat with it", () => {
        const husky: PetSighting = {objectId: "husky", ownerUserID: "someone", at: {...FRIEND_AT},
            identity: {...PetIdentityUtil.decode(""), name: "Husky"}, shown: PetShownStateUtil.decode("")};
        const world = worldWith({pets: [husky]});
        const b = behave();
        setAbout(b, world, task(K.Join, {targetId: "husky", at: {...FRIEND_AT}, remark: REMARK}));
        liveUntil(b, world, () => b.saying == REMARK, PET_TASK_MS[K.Join] / 1000);
        live(b, world, readSeconds(REMARK) + 2 * BEAT_SECONDS);
        expect([b.action, b.targetId, b.task]).toEqual([A.SmallTalk, "husky", undefined]);
    });

    it("goes over to another pet and sets on it, and is done once that attack is over", () => {
        const husky: PetSighting = {objectId: "husky", ownerUserID: "someone", at: {...FRIEND_AT},
            identity: {...PetIdentityUtil.decode(""), name: "Husky"}, shown: PetShownStateUtil.decode("")};
        const world = worldWith({pets: [husky]});
        const b = behave();
        setAbout(b, world, task(K.Attack, {targetId: "husky", at: {...FRIEND_AT}}));
        liveUntil(b, world, () => b.action == A.Attack, PET_TASK_MS[K.Attack] / 1000);
        expect([b.action, b.targetId, b.task?.kind]).toEqual([A.Attack, "husky", K.Attack]);
        liveUntil(b, world, () => b.action != A.Attack, (b.actionUntil - now) / 1000 + 1);
        expect(b.action).not.toBe(A.Attack);
        expect(b.task).toBeUndefined();
    });

    it("goes along with whoever asked wherever they go, then excuses itself and is done", () => {
        const world = worldWith();
        const asker = askerOf(world);
        const b = behave();
        setAbout(b, world, task(K.Follow, {remark: REMARK}));
        const until = now - 1000 * BEAT_SECONDS + PET_TASK_MS[K.Follow];
        asker.at = {x: ASKER_AT.x, y: 0, z: ASKER_AT.z + 8};
        live(b, world, 8 / PET_TASK_SPEED + 2);
        expect(b.action).toBe(A.Follow);
        expect(span(b.at, asker.at)).toBeLessThanOrEqual(NEAR);
        expect(live(b, world, (until - now) / 1000 - 2 * BEAT_SECONDS)).toEqual([]);
        expect(live(b, world, 4 * BEAT_SECONDS)).toEqual([{text: REMARK, at: b.at, addressee: ASKER}]);
        live(b, world, readSeconds(REMARK) + 2 * BEAT_SECONDS);
        expect(b.task).toBeUndefined();
        expect(b.action).not.toBe(A.Follow);
    });

    // Farther than it goes after anyone to hug of its own accord; in the room, and near enough to get to in time.
    const HUG_FROM = HUG_BREAK_DISTANCE + 2;
    const GONE_TO: Vec3 = {x: PET_AT.x + HUG_FROM, y: 0, z: PET_AT.z};

    it.skipIf(GONE_TO.x > MAX_ROOM_X - 1 || 1000 * HUG_FROM / HUG_SPEED >= PET_TASK_MS[K.Hug])("goes to hug whoever asked, "
        + "or the pet its answer named, from however far, has its word there once, and is done when it lets go", () => {
        const husky: PetSighting = {objectId: "husky", ownerUserID: "someone", at: {...GONE_TO},
            identity: {...PetIdentityUtil.decode(""), name: "Husky"}, shown: PetShownStateUtil.decode("")};
        for (const [remark, targetId] of [[REMARK, ""], ["", "husky"]])
        {
            const world = worldWith({pets: (targetId == "") ? [] : [husky]});
            const b = behave();
            answerWith(b, world, task(K.Hug, {remark, targetId}));
            if (targetId == "")
                askerOf(world).at = {...GONE_TO};
            live(b, world, readSeconds(ANSWER) + BEAT_SECONDS);
            expect([b.action, b.targetId]).toEqual([A.Hug, targetId || ASKER]);
            const {said} = liveUntil(b, world, () => b.pressUntil > 0, PET_TASK_MS[K.Hug] / 1000);
            expect(said).toEqual([{text: remark || "<hug>", at: said[0]?.at, addressee: (targetId == "") ? ASKER : ""}]);
            expect(span(said[0].at, GONE_TO)).toBeLessThanOrEqual(NEAR);
            expect(live(b, world, (b.pressUntil - now) / 1000 - 2 * BEAT_SECONDS)).toEqual([]);
            expect(b.action).toBe(A.Hug);
            live(b, world, 4 * BEAT_SECONDS);
            expect(b.task).toBeUndefined();
            expect(b.action).not.toBe(A.Hug);
        }
    });

    // (Room to get away to the east of where they stand.)
    it.skipIf(ASKER_AT.x + 2 * PET_AVOID_DISTANCE + 2 > MAX_ROOM_X - 1)("runs from whoever asked whenever they are near, and "
        + "stands turned to them once they are not", () => {
        const world = worldWith();
        const asker = askerOf(world);
        const b = behave();
        setAbout(b, world, task(K.Avoid));
        const isAway = () => b.path.length == 0 && span(b.at, asker.at) >= PET_AVOID_DISTANCE;
        for (let round = 0; round < 2; ++round)
        {
            expect(b.action).toBe(A.Avoid);
            liveUntil(b, world, isAway, 0.4 * PET_TASK_MS[K.Avoid] / 1000);
            expect(isAway()).toBe(true);
            live(b, world, 2 * BEAT_SECONDS);
            expect(b.standFacing).toBeCloseTo(facingToward(b.at, asker.at));
            asker.at = {x: b.at.x - 0.5 * PET_AVOID_DISTANCE, y: 0, z: b.at.z};
            live(b, world, 2 * BEAT_SECONDS);
            expect(b.path.length).toBeGreaterThan(0);
        }
    });

    it("hops where it stands while its answer is read, or romps about once it has been", () => {
        const world = worldWith();
        const hopping = behave();
        answerWith(hopping, world, task(K.Hop));
        expect(PetBehaviorUtil.getShownState(hopping).excited).toBe(true);
        expect([hopping.action, hopping.at]).toEqual([A.Chat, PET_AT]);
        const romping = behave();
        answerWith(romping, world, task(K.RunAbout));
        expect(romping.action).toBe(A.Chat);
        live(romping, world, readSeconds(ANSWER) + 2 * BEAT_SECONDS);
        expect(romping.action).toBe(A.Romp);
    });

    it("has its word back for a helper or a pet come up to it with one, turned to them, once theirs has been read, though "
        + "its name is said or an answer of its own set it about something", () => {
        // (Longer than its own last words take to read, or than it takes to heed its name.)
        const [back, wait] = ["Count me in!", readSeconds("<called>") + REACTION_SECONDS];
        for (const action of [A.Idle, A.Come, A.Follow])
        {
            const world = worldWith();
            const b = behave();
            const hears = () => PetBehaviorUtil.hear(b, seen(world), askerOf(world).userID, "Go and tell Rex!");
            if (action == A.Follow)
                setAbout(b, world, task(K.Follow));
            if (action == A.Come)
                hears();
            liveUntil(b, world, () => b.action == action, REACTION_SECONDS);
            expect(b.action).toBe(action);

            const [at, visitorAt] = [{...b.at}, {x: b.at.x + 2, y: 0, z: b.at.z}];
            PetBehaviorUtil.answerVisitor(b, seen(world), "mira", visitorAt, {text: back, mood: 0}, 1000 * wait);
            hears();
            expect(live(b, world, wait - 2 * BEAT_SECONDS), `at ${action}`).toEqual([]);
            expect(b.standFacing).toBeCloseTo(facingToward(at, visitorAt));
            expect(live(b, world, 3 * BEAT_SECONDS)).toEqual([{text: back, at, addressee: ""}]);
            live(b, world, readSeconds(back) + 2 * BEAT_SECONDS);
            expect(b.visit).toBeUndefined();
        }
    });

    it("sent to tell someone who is not there, says that it doesn't know where they are, or looks about for them first, "
        + "the likelier the more curious it is, and gives that up in time", () => {
        seedRandom(7);
        for (const [curiosity, chance] of PET_SEARCH_CHANCE_BY_CURIOSITY.entries())
        {
            for (const draw of drawsAbout(chance))
            {
                const world = worldWith();
                const b = behave();
                b.identity.traits.curiosity = curiosity;
                answerWith(b, world, task(K.Tell, {remark: REMARK, told: {name: "Bo", answer: ""}}));
                live(b, world, readSeconds(ANSWER) - 2 * BEAT_SECONDS);
                const first = holdDraw(draw, () => live(b, world, 3 * BEAT_SECONDS));
                const searches = draw < chance;
                expect(first, `${curiosity} at ${draw}`)
                    .toEqual([{text: searches ? "<tellSearch>" : "<tellLost>", at: PET_AT, addressee: ASKER}]);
                let farthest = 0;
                const {said} = liveUntil(b, world, () => b.task == undefined, PET_SEARCH_MS / 1000 + 10,
                    () => farthest = Math.max(farthest, span(b.at, PET_AT)));
                expect(b.task).toBeUndefined();
                expect(said.map(line => line.text)).toEqual(searches ? ["<tellNotFound>"] : []);
                expect(farthest > 0).toBe(searches);
            }
        }
    });
});

describe("what replaces, outranks or ends what a pet's answer set it about", () => {
    it("another answer: one about something else replaces it, one that says to stop ends it, and one about nothing leaves "
        + "it be", () => {
        const world = worldWith();
        const b = behave();
        setAbout(b, world, task(K.Follow));
        answerWith(b, world, undefined, "Sure.");
        expect(b.action).toBe(A.Chat);
        liveUntil(b, world, () => b.action != A.Chat, PET_TASK_MS[K.Follow] / 1000);
        expect(b.action).toBe(A.Follow);
        setAbout(b, world, task(K.Go, {at: {x: PET_AT.x, y: 0, z: PET_AT.z + 6}}));
        expect(b.action).toBe(A.Visit);
        answerWith(b, world, task(K.Stop), "All right.");
        expect(b.task).toBeUndefined();
        liveUntil(b, world, () => b.action != A.Chat, PET_TASK_MS[K.Follow] / 1000);
        expect(b.action).toBe(A.Idle);
    });

    // (Its horror runs from none to one: a fright there can be, and a calm.)
    it.skipIf(PET_PANIC_START > 1 || PET_PANIC_STOP <= 0)("a fright, till it is calm again", () => {
        const world = worldWith();
        const b = behave();
        setAbout(b, world, task(K.Follow));
        b.needs.horror = 1;
        live(b, world, BEAT_SECONDS);
        expect([b.action, b.task?.kind]).toEqual([A.Panic, K.Follow]);
        b.needs.horror = 0;
        live(b, world, 2 * BEAT_SECONDS);
        expect(b.action).toBe(A.Follow);
    });

    it("whoever it is about being gone", () => {
        for (const [kind, action] of [[K.Lead, A.Lead], [K.Join, A.Seek], [K.Follow, A.Follow], [K.Hug, A.Hug]])
        {
            const world = worldWith({people: [person("friend", PET_AT)]});
            const b = behave();
            setAbout(b, world, task(kind, {targetId: (kind == K.Join) ? "friend" : "", at: {x: PET_AT.x, y: 0, z: PET_AT.z + 6}}));
            expect(b.action).toBe(action);
            world.people = [];
            live(b, world, BEAT_SECONDS);
            expect(b.task).toBeUndefined();
            expect(b.action).not.toBe(action);
        }
    });
});

describe("the face a pet's answer is said with", () => {
    const E = FaceExpressionEnumMap;

    it("is shown for as long as its words are read and a while after, or as long as what they set it about", () => {
        const world = worldWith();
        for (const about of [undefined, task(K.Follow)])
        {
            const b = behave();
            answerWith(b, world, about, "Ha, that's a good one!", E.Laughing);
            expect(b.expression).toBe(E.Laughing);
            const until = b.feeling!.until;
            liveUntil(b, world, () => now > until, (until - now) / 1000 + 1);
            live(b, world, BEAT_SECONDS);
            expect(b.expression).toBe((about == undefined) ? E.Neutral : E.Laughing);
        }
    });
});
