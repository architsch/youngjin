/**
 * Integration tests: what an answer of its own sets a pet about for a while (see ChatTask), wherever it is played
 * (PetBehaviorUtil), driven directly over an open floor with whoever is about it stood in for: going somewhere and
 * having its word there, as near as it gets where there is no way; leading whoever asked at a pace they keep up with,
 * waiting for them and calling them on; going up to someone else (a person, another pet, a helper) and keeping by them;
 * keeping to whoever asked until it excuses itself; hugging them; keeping away from them; hopping; romping about; what replaces,
 * outranks or ends any of these; and the face an answer is said with, which lasts as long.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { PET_LINES } from "../../../src/server/agent/data/petLines";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import PetLineMap from "../../../src/shared/object/maps/petLineMap";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ChatTask from "../../../src/shared/object/types/chatTask";
import { ChatTaskKindEnumMap } from "../../../src/shared/object/types/chatTaskKind";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import { PetActionEnumMap } from "../../../src/shared/object/types/petAction";
import PetBehavior from "../../../src/shared/object/types/petBehavior";
import { PetCue } from "../../../src/shared/object/types/petCue";
import PetPersonSighting from "../../../src/shared/object/types/petPersonSighting";
import PetSighting from "../../../src/shared/object/types/petSighting";
import { PetSpeechToneEnumMap } from "../../../src/shared/object/types/petSpeechTone";
import PetSurroundings from "../../../src/shared/object/types/petSurroundings";
import NpcFacingUtil from "../../../src/shared/object/util/npcFacingUtil";
import { FaceExpression, FaceExpressionEnumMap } from "../../../src/shared/object/types/faceExpression";
import PetBehaviorUtil, { HUG_SPEED, PET_AFFECTION_BREAK_DISTANCE, PET_AFFECTION_SLACK, PET_APPROACH_DISTANCE, PET_APPROACH_SLACK, PET_AVOID_DISTANCE,
    PET_FOLLOW_DISTANCE, PET_HUG_DISTANCE, PET_LEAD_CALL_MS, PET_LEAD_RESUME_DISTANCE, PET_LEAD_WAIT_DISTANCE, PET_LEASH_BY_DEPENDENCE, PET_PANIC_START, PET_PANIC_STOP, PET_REACTION_MS,
    PET_TASK_ARRIVED_DISTANCE, PET_TASK_HOP_MS, PET_TASK_LEAD_SPEED, PET_TASK_MOST_FAILED_WAYS, PET_TASK_MS,
    PET_TASK_RETRY_MS, PET_TASK_SPEED, PET_TASK_STAY_MS, REACHED_DISTANCE, TALK_BREAK_DISTANCE }
    from "../../../src/shared/object/util/petBehaviorUtil";
import { ANGRY_AT } from "../../../src/shared/object/util/petEmotionUtil";
import PetIdentityUtil from "../../../src/shared/object/util/petIdentityUtil";
import PetNeedsUtil from "../../../src/shared/object/util/petNeedsUtil";
import PetShownStateUtil from "../../../src/shared/object/util/petShownStateUtil";
import Vec3 from "../../../src/shared/math/types/vec3";
import { MAX_ROOM_X, NUM_COLLISION_LAYERS, NUM_VOXEL_COLS } from "../../../src/shared/system/sharedConstants";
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
// The same of someone it follows, and of someone it hugs.
const FOLLOW_NEAR = NEAR - PET_APPROACH_DISTANCE + PET_FOLLOW_DISTANCE;
const HUG_NEAR = NEAR - PET_APPROACH_DISTANCE + PET_HUG_DISTANCE;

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

function fill(voxels: Voxel[], rows: [number, number], cols: [number, number]): void
{
    for (let row = rows[0]; row <= rows[1]; ++row)
        for (let col = cols[0]; col <= cols[1]; ++col)
            voxels[row * NUM_VOXEL_COLS + col].blockLayerMask = (1 << NUM_COLLISION_LAYERS) - 1;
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
function behave(needs: {energy?: number} = {}): PetBehavior
{
    const identity = PetIdentityUtil.decode("");
    const dependence = PET_LEASH_BY_DEPENDENCE.indexOf(Math.max(...PET_LEASH_BY_DEPENDENCE));
    const b = PetBehaviorUtil.create("a-pet", "an-owner", {...identity, name: "Rex", traits: {...identity.traits, dependence}},
        {...PetNeedsUtil.getFresh(), ...needs}, {...PET_AT}, 0, now);
    b.nextWanderAt = b.nextTalkAt = b.nextRemarkAt = b.nextAffectionAt = b.nextPersonRemarkAt = b.nextRompAt = b.nextPlayAt
        = b.nextEmotionActAt = Infinity;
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

describe("a pet sent somewhere by its own answer", () => {
    const PLACE: Vec3 = {x: PET_AT.x, y: 0, z: PET_AT.z + 6};

    it("stands until its answer has been read, goes there, has its word turned to whoever asked, stays a moment and is "
        + "done", () => {
        const world = worldWith();
        const b = behave();
        answerWith(b, world, task(K.Go, {at: PLACE, remark: REMARK}));
        live(b, world, readSeconds(ANSWER) - 2 * BEAT_SECONDS);
        expect(b.action).toBe(A.Chat);
        expect(b.at).toEqual(PET_AT);

        live(b, world, 3 * BEAT_SECONDS);
        expect(b.action).toBe(A.Visit);
        expect(PetBehaviorUtil.getShownState(b).targetId).toBe("");
        expect(b.speed).toBe(PET_TASK_SPEED);

        const {said} = liveUntil(b, world, () => b.saying == REMARK, PET_TASK_MS[K.Go] / 1000);
        expect(said.map(line => line.text)).toEqual([REMARK]);
        expect(said[0].addressee).toBe("");
        expect(span(said[0].at, PLACE)).toBeLessThanOrEqual(PET_TASK_ARRIVED_DISTANCE);
        expect(b.path).toEqual([]);
        expect(b.standFacing).toBeCloseTo(facingToward(b.at, ASKER_AT));

        live(b, world, readSeconds(REMARK) + PET_TASK_STAY_MS / 1000 - 2 * BEAT_SECONDS);
        expect(b.action).toBe(A.Visit);
        live(b, world, 4 * BEAT_SECONDS);
        expect(b.action).not.toBe(A.Visit);
        expect(b.task).toBeUndefined();
    });

    it("goes to the floor under a thing, shows which, and turns to it there; with no remark, it says nothing", () => {
        const signAt = {x: PET_AT.x + 5, y: 1.5, z: PET_AT.z};
        const sign = new AddObjectSignal("a-room", "an-admin", "Admin", ObjectTypeConfigMap.getIndexByType("Label"), "sign",
            new ObjectTransform({...signAt}, {x: 0, y: 0, z: 1}, {x: 1, y: 1, z: 1}),
            {[ObjectMetadataKeyEnumMap.Label]: new EncodableByteString("Welcome")});
        const world = worldWith({objects: [sign]});
        const b = behave();
        setAbout(b, world, task(K.Go, {targetId: "sign", at: {...signAt}}));
        expect(b.action).toBe(A.Visit);
        expect(PetBehaviorUtil.getShownState(b).targetId).toBe("sign");

        const {said} = liveUntil(b, world, () => b.path.length == 0 && b.task?.arrived == true, PET_TASK_MS[K.Go] / 1000);
        expect(span(b.at, signAt)).toBeLessThanOrEqual(PET_TASK_ARRIVED_DISTANCE);
        expect(b.at.y).toBe(0);
        live(b, world, BEAT_SECONDS);
        expect(b.standFacing).toBeCloseTo(facingToward(b.at, signAt));
        expect(said).toEqual([]);
        live(b, world, PET_TASK_STAY_MS / 1000 + 2 * BEAT_SECONDS);
        expect(b.task).toBeUndefined();
    });

    it.skipIf(PET_TASK_MOST_FAILED_WAYS * PET_TASK_RETRY_MS >= PET_TASK_MS[K.Go])("with no way there, has its word where it "
        + "stands once it has looked for one a few times", () => {
        // The place is in a chamber walled all round, a body's standing room inside it.
        const voxels = openGrid();
        fill(voxels, [40, 47], [24, 31]);
        for (const row of [43, 44])
            for (const col of [27, 28])
                voxels[row * NUM_VOXEL_COLS + col].blockLayerMask = 0;
        const world = worldWith({voxels});
        const b = behave();
        setAbout(b, world, task(K.Go, {at: {x: 14, y: 0, z: 22}, remark: REMARK}));
        const {said, seconds} = liveUntil(b, world, () => b.saying == REMARK, PET_TASK_MS[K.Go] / 1000);
        expect(said.map(line => line.text)).toEqual([REMARK]);
        expect(b.at).toEqual(PET_AT);
        expect(seconds).toBeGreaterThanOrEqual(PET_TASK_MOST_FAILED_WAYS * PET_TASK_RETRY_MS / 1000 - 2 * BEAT_SECONDS);
    });

    it("gives it up when its time for it is up before it gets there", () => {
        const world = worldWith();
        const b = behave();
        setAbout(b, world, task(K.Go, {at: PLACE, remark: REMARK}));
        // Kept from getting on by whoever plays its body.
        const held = {...b.at};
        const {said} = liveUntil(b, world, () => b.task == undefined, PET_TASK_MS[K.Go] / 1000 + 2,
            () => { b.at = {...held}; });
        expect(b.task).toBeUndefined();
        expect(said).toEqual([]);
        expect(b.action).not.toBe(A.Visit);
    });
});

describe("a pet leading whoever asked somewhere", () => {
    // Far enough for whoever stays behind to fall behind.
    const PLACE: Vec3 = {x: PET_AT.x + PET_LEAD_WAIT_DISTANCE + 4, y: 0, z: PET_AT.z};
    const ROOM_FOR_IT = PLACE.x <= MAX_ROOM_X - 1;
    // Waiting for someone, it goes on once they are this near: never from farther off than it stopped at.
    const GOES_ON_WITHIN = Math.min(PET_LEAD_RESUME_DISTANCE, PET_LEAD_WAIT_DISTANCE);
    // Whoever is led keeps this far behind it, once they come along.
    const KEPT_BEHIND = Math.min(2, 0.5 * GOES_ON_WITHIN);

    function comeAlong(b: PetBehavior, world: World): void
    {
        askerOf(world).at = {x: b.at.x - KEPT_BEHIND, y: 0, z: b.at.z};
    }

    it.skipIf(!ROOM_FOR_IT)("goes at a pace they can keep, stands turned to them while they are too far behind, calling "
        + "them on, goes on once they are near again, and has its word for them there", () => {
        const world = worldWith();
        const b = behave();
        setAbout(b, world, task(K.Lead, {at: PLACE, remark: REMARK}));
        expect(b.action).toBe(A.Lead);
        expect(PetBehaviorUtil.getShownState(b).targetId).toBe(ASKER);
        expect(b.speed).toBe(PET_TASK_LEAD_SPEED);

        // They stay where they were: it stops as soon as they are too far behind.
        const maxWalk = PET_TASK_MS[K.Lead] / 1000;
        liveUntil(b, world, () => b.task?.waiting == true, maxWalk);
        expect(b.task?.waiting).toBe(true);
        const behind = span(b.at, ASKER_AT);
        expect(behind).toBeGreaterThan(PET_LEAD_WAIT_DISTANCE);
        expect(behind).toBeLessThanOrEqual(PET_LEAD_WAIT_DISTANCE + PET_TASK_LEAD_SPEED * BEAT_SECONDS + 0.01);
        const stoodAt = {...b.at};
        // It calls them on every so often (never before its call before has been read), standing there turned to them.
        const call = {text: "<lead>", at: stoodAt, addressee: ASKER};
        const callSeconds = PET_LEAD_CALL_MS / 1000;
        const first = liveUntil(b, world, () => b.saying == call.text, callSeconds + 2 * BEAT_SECONDS);
        expect(first.said).toEqual([call]);
        expect(first.seconds).toBeGreaterThanOrEqual(callSeconds - BEAT_SECONDS);
        expect(live(b, world, Math.max(callSeconds, readSeconds(call.text)) - 2 * BEAT_SECONDS)).toEqual([]);
        expect(live(b, world, 4 * BEAT_SECONDS)).toEqual([call]);
        expect(b.at).toEqual(stoodAt);
        expect(b.standFacing).toBeCloseTo(facingToward(b.at, ASKER_AT));
        expect(b.action).toBe(A.Lead);

        // Not yet near enough, it waits on; near enough, it goes on, and gets there with them.
        askerOf(world).at = {x: b.at.x - GOES_ON_WITHIN - 0.5, y: 0, z: b.at.z};
        live(b, world, 2 * BEAT_SECONDS);
        expect(b.at).toEqual(stoodAt);
        const {said} = liveUntil(b, world, () => b.saying == REMARK, maxWalk, () => comeAlong(b, world));
        expect(said[said.length - 1]).toMatchObject({text: REMARK, addressee: ASKER});
        expect(span(b.at, PLACE)).toBeLessThanOrEqual(PET_TASK_ARRIVED_DISTANCE);
        expect(b.standFacing).toBeCloseTo(facingToward(b.at, askerOf(world).at));

        live(b, world, readSeconds(REMARK) + PET_TASK_STAY_MS / 1000 + 2 * BEAT_SECONDS);
        expect(b.task).toBeUndefined();
        expect(b.action).not.toBe(A.Lead);
    });

    it.skipIf(!ROOM_FOR_IT)("never waits for one who keeps up, and with no remark has a word of its own for getting "
        + "there", () => {
        const world = worldWith();
        const b = behave();
        setAbout(b, world, task(K.Lead, {at: PLACE}));
        let waited = false;
        const {said} = liveUntil(b, world, () => b.task?.said == true, PET_TASK_MS[K.Lead] / 1000, () => {
            comeAlong(b, world);
            waited = waited || b.task?.waiting == true;
        });
        expect(waited).toBe(false);
        expect(said).toEqual([{text: "<arrived>", at: said[0]?.at, addressee: ASKER}]);
        expect(span(b.at, PLACE)).toBeLessThanOrEqual(PET_TASK_ARRIVED_DISTANCE);
    });

    it.skipIf(!ROOM_FOR_IT)("gives it up once its time for it is up, and at once when whoever it leads is gone", () => {
        const world = worldWith();
        const b = behave();
        setAbout(b, world, task(K.Lead, {at: PLACE, remark: REMARK}));
        const {said} = liveUntil(b, world, () => b.task == undefined, PET_TASK_MS[K.Lead] / 1000 + 2);
        expect(b.task).toBeUndefined();
        expect(b.action).not.toBe(A.Lead);
        expect(said.every(line => line.text == "<lead>")).toBe(true);
        expect(span(b.at, PLACE)).toBeGreaterThan(PET_TASK_ARRIVED_DISTANCE);

        const left = worldWith();
        const c = behave();
        setAbout(c, left, task(K.Lead, {at: PLACE, remark: REMARK}));
        expect(c.action).toBe(A.Lead);
        left.people = [];
        live(c, left, BEAT_SECONDS);
        expect(c.task).toBeUndefined();
        expect(c.action).not.toBe(A.Lead);
    });
});

describe("a pet going up to someone else at its own answer", () => {
    const FRIEND_AT: Vec3 = {x: PET_AT.x + 6, y: 0, z: PET_AT.z};

    it("goes up to a person, has its word for them, and keeps by them until its time is up", () => {
        const world = worldWith({people: [person("friend", FRIEND_AT)]});
        const friend = world.people.find(them => them.objectId == "friend")!;
        const b = behave();
        setAbout(b, world, task(K.Join, {targetId: "friend", at: {...FRIEND_AT}, remark: REMARK}));
        expect(b.action).toBe(A.Seek);
        expect(PetBehaviorUtil.getShownState(b).targetId).toBe("friend");
        const until = now - 1000 * BEAT_SECONDS + PET_TASK_MS[K.Join];

        const {said} = liveUntil(b, world, () => b.saying == REMARK, PET_TASK_MS[K.Join] / 1000);
        expect(said).toEqual([{text: REMARK, at: said[0]?.at, addressee: "friend"}]);
        expect(span(said[0].at, FRIEND_AT)).toBeLessThanOrEqual(NEAR);

        // They walk off; it comes after them.
        friend.at = {x: FRIEND_AT.x, y: 0, z: FRIEND_AT.z + 6};
        live(b, world, 6 / PET_TASK_SPEED + 2);
        expect(span(b.at, friend.at)).toBeLessThanOrEqual(NEAR);
        expect(b.action).toBe(A.Seek);

        live(b, world, (until - now) / 1000 - 2 * BEAT_SECONDS);
        expect(b.action).toBe(A.Seek);
        live(b, world, 4 * BEAT_SECONDS);
        expect(b.task).toBeUndefined();
        expect(b.action).not.toBe(A.Seek);
    });

    it("gives it up at once when whoever it went to is gone", () => {
        const world = worldWith({people: [person("friend", FRIEND_AT)]});
        const b = behave();
        setAbout(b, world, task(K.Join, {targetId: "friend", at: {...FRIEND_AT}, remark: REMARK}));
        expect(b.action).toBe(A.Seek);
        world.people = world.people.filter(them => them.objectId != "friend");
        live(b, world, BEAT_SECONDS);
        expect(b.task).toBeUndefined();
        expect(b.action).not.toBe(A.Seek);
        expect(b.saying).not.toBe(REMARK);
    });

    // (A chat begun from as near as it comes is not too far apart to last.)
    it.skipIf(NEAR > TALK_BREAK_DISTANCE)("goes up to another pet, has its word, and then begins a chat with it", () => {
        const husky: PetSighting = {objectId: "husky", ownerUserID: "someone", at: {...FRIEND_AT},
            identity: {...PetIdentityUtil.decode(""), name: "Husky"}, shown: PetShownStateUtil.decode("")};
        const world = worldWith({pets: [husky]});
        const b = behave();
        vi.spyOn(PetLineMap, "vary").mockImplementation(line => line);
        setAbout(b, world, task(K.Join, {targetId: "husky", at: {...FRIEND_AT}, remark: REMARK}));
        const {said} = liveUntil(b, world, () => b.saying == REMARK, PET_TASK_MS[K.Join] / 1000);
        expect(said).toEqual([{text: REMARK, at: said[0]?.at, addressee: ""}]);
        expect(span(said[0].at, FRIEND_AT)).toBeLessThanOrEqual(NEAR);

        live(b, world, readSeconds(REMARK) - 2 * BEAT_SECONDS);
        expect(b.action).toBe(A.Seek);
        live(b, world, 4 * BEAT_SECONDS);
        expect(b.action).toBe(A.SmallTalk);
        expect(b.targetId).toBe("husky");
        expect(b.task).toBeUndefined();
        expect(b.saying).toBe(PetLineMap.getSmallTalk(b.topic)[0].text);
    });

    it("goes up to where a helper stood, has its word there, and gives it up when the helper is no more", () => {
        const npc = new AddObjectSignal("a-room", "an-admin", "Admin", ObjectTypeConfigMap.getIndexByType("Npc"), "mira",
            new ObjectTransform({x: 2, y: 0, z: 2}, {x: 0, y: 0, z: 1}, {x: 1, y: 1, z: 1}));
        const world = worldWith({objects: [npc]});
        const b = behave();
        setAbout(b, world, task(K.Join, {targetId: "mira", at: {...FRIEND_AT}, remark: REMARK}));
        const {said} = liveUntil(b, world, () => b.saying == REMARK, PET_TASK_MS[K.Join] / 1000);
        expect(said).toEqual([{text: REMARK, at: said[0]?.at, addressee: ""}]);
        expect(span(said[0].at, FRIEND_AT)).toBeLessThanOrEqual(NEAR);
        expect(b.action).toBe(A.Seek);

        world.objectById = {};
        live(b, world, BEAT_SECONDS);
        expect(b.task).toBeUndefined();
        expect(b.action).not.toBe(A.Seek);
    });
});

describe("a pet keeping to whoever asked, at its own answer", () => {
    it("goes along with them wherever they go, then stands, excuses itself and is done once that has been "
        + "read", () => {
        for (const remark of [REMARK, ""])
        {
            const world = worldWith();
            const asker = askerOf(world);
            const b = behave();
            setAbout(b, world, task(K.Follow, {remark}));
            expect(b.action).toBe(A.Follow);
            expect(PetBehaviorUtil.getShownState(b).targetId).toBe(ASKER);
            const until = now - 1000 * BEAT_SECONDS + PET_TASK_MS[K.Follow];

            // They go farther off than it lets them get: it comes all the way up to them.
            const away = PET_FOLLOW_DISTANCE + PET_AFFECTION_SLACK + 2;
            asker.at = {x: ASKER_AT.x, y: 0, z: ASKER_AT.z + away};
            live(b, world, away / PET_TASK_SPEED + 2);
            expect(span(b.at, asker.at)).toBeLessThanOrEqual(FOLLOW_NEAR);
            expect(b.speed).toBe(PET_TASK_SPEED);
            // No farther off it than it lets them get, it stays where it stands.
            const stood = {...b.at};
            asker.at = {x: b.at.x, y: 0, z: b.at.z + PET_FOLLOW_DISTANCE + 0.5 * PET_AFFECTION_SLACK};
            live(b, world, 4 * BEAT_SECONDS);
            expect([b.at, b.path]).toEqual([stood, []]);

            const quiet = live(b, world, (until - now) / 1000 - 2 * BEAT_SECONDS);
            expect(quiet).toEqual([]);
            expect(b.action).toBe(A.Follow);
            const excuse = (remark.length > 0) ? remark : "<leave>";
            const said = live(b, world, 4 * BEAT_SECONDS);
            expect(said.map(line => ({text: line.text, addressee: line.addressee})), remark)
                .toEqual([{text: excuse, addressee: ASKER}]);
            expect(b.path).toEqual([]);
            expect(b.standFacing).toBeCloseTo(facingToward(b.at, asker.at));
            expect(b.action).toBe(A.Follow);

            live(b, world, readSeconds(excuse) + 2 * BEAT_SECONDS);
            expect(b.task, remark).toBeUndefined();
            expect(b.action).not.toBe(A.Follow);
            // They go off again; it keeps by them no more.
            asker.at = {x: asker.at.x + 10, y: 0, z: asker.at.z};
            live(b, world, 10 / PET_TASK_SPEED + 2);
            expect(span(b.at, asker.at)).toBeGreaterThan(FOLLOW_NEAR);
            expect(b.action).not.toBe(A.Follow);
        }
    });

    it("gives it up at once when they are gone", () => {
        const world = worldWith();
        const b = behave();
        setAbout(b, world, task(K.Follow, {remark: REMARK}));
        expect(b.action).toBe(A.Follow);
        world.people = [];
        expect(live(b, world, BEAT_SECONDS)).toEqual([]);
        expect(b.task).toBeUndefined();
        expect(b.action).not.toBe(A.Follow);
    });
});

describe("a pet hugging whoever asked, at its own answer", () => {
    // How far off they have got by the time its answer has been read: farther than it goes after anyone to hug of its
    // own accord.
    const AWAY = PET_AFFECTION_BREAK_DISTANCE + 2;
    const THERE: Vec3 = {x: PET_AT.x + AWAY, y: 0, z: PET_AT.z};
    // (They are in the room there, and it gets to them in the time it has for it.)
    const IN_REACH = THERE.x <= MAX_ROOM_X - 1 && 1000 * AWAY / HUG_SPEED < PET_TASK_MS[K.Hug];

    // Its answer said, they go off there, and it sets out after them once the answer has been read.
    function setOut(b: PetBehavior, world: World, remark: string): void
    {
        answerWith(b, world, task(K.Hug, {remark}));
        expect(b.tone).toBe(PetSpeechToneEnumMap.Answer);
        askerOf(world).at = {...THERE};
        live(b, world, readSeconds(ANSWER) + BEAT_SECONDS);
        expect(b.action).toBe(A.Hug);
        expect(PetBehaviorUtil.getShownState(b).targetId).toBe(ASKER);
        expect(b.speed).toBe(HUG_SPEED);
    }

    it.skipIf(!IN_REACH)("goes up to them from however far, presses up against them with its word, which is no answer "
        + "and is said once, and is done when it lets go", () => {
        for (const remark of [REMARK, ""])
        {
            const world = worldWith();
            const b = behave();
            setOut(b, world, remark);

            const {said} = liveUntil(b, world, () => b.pressUntil > 0, PET_TASK_MS[K.Hug] / 1000);
            expect(said.map(line => ({text: line.text, addressee: line.addressee})), remark)
                .toEqual([{text: (remark.length > 0) ? remark : "<hug>", addressee: ASKER}]);
            expect(span(said[0].at, THERE)).toBeLessThanOrEqual(HUG_NEAR);
            expect(b.tone).toBe(PetSpeechToneEnumMap.Normal);
            expect(b.task?.kind).toBe(K.Hug);

            expect(live(b, world, (b.pressUntil - now) / 1000 - 2 * BEAT_SECONDS)).toEqual([]);
            expect(b.action).toBe(A.Hug);
            expect(span(b.at, THERE)).toBeLessThanOrEqual(HUG_NEAR);
            live(b, world, 4 * BEAT_SECONDS);
            expect(b.task, remark).toBeUndefined();
            expect(b.action).not.toBe(A.Hug);
        }
    });

    it.skipIf(!IN_REACH)("gives it up when its time for it is up before it has got to them, and at once when they are "
        + "gone", () => {
        const world = worldWith();
        const b = behave();
        setOut(b, world, REMARK);
        // Kept from getting on by whoever plays its body.
        const held = {...b.at};
        const {said} = liveUntil(b, world, () => b.task == undefined, PET_TASK_MS[K.Hug] / 1000 + 2,
            () => { b.at = {...held}; });
        expect(b.task).toBeUndefined();
        expect(said).toEqual([]);
        expect(b.action).not.toBe(A.Hug);

        const left = worldWith();
        const other = behave();
        setOut(other, left, REMARK);
        left.people = [];
        expect(live(other, left, BEAT_SECONDS)).toEqual([]);
        expect(other.task).toBeUndefined();
        expect(other.action).not.toBe(A.Hug);
    });
});

describe("a pet keeping away from whoever asked, at its own answer", () => {
    // Room to get away to the east of where they stand.
    const ROOM_FOR_IT = ASKER_AT.x + 2 * PET_AVOID_DISTANCE + 2 <= MAX_ROOM_X - 1;

    it.skipIf(!ROOM_FOR_IT)("runs off whenever they are near, stands turned to them once they are not, and is done when "
        + "its time is up", () => {
        const world = worldWith();
        const asker = askerOf(world);
        const b = behave();
        setAbout(b, world, task(K.Avoid));
        expect(b.action).toBe(A.Avoid);
        expect(PetBehaviorUtil.getShownState(b).targetId).toBe(ASKER);
        const until = now - 1000 * BEAT_SECONDS + PET_TASK_MS[K.Avoid];
        const isAway = () => b.path.length == 0 && span(b.at, asker.at) >= PET_AVOID_DISTANCE;

        const maxRun = 0.5 * PET_TASK_MS[K.Avoid] / 1000;
        liveUntil(b, world, isAway, maxRun);
        expect(isAway()).toBe(true);
        live(b, world, 2 * BEAT_SECONDS);
        expect(b.standFacing).toBeCloseTo(facingToward(b.at, asker.at));
        const stoodAt = {...b.at};
        live(b, world, 2);
        expect(b.at).toEqual(stoodAt);

        // They come after it: it runs off again.
        asker.at = {x: b.at.x - 0.5 * PET_AVOID_DISTANCE, y: 0, z: b.at.z};
        live(b, world, 2 * BEAT_SECONDS);
        expect(b.path.length).toBeGreaterThan(0);
        liveUntil(b, world, isAway, (until - now) / 1000 - 2);
        expect(isAway()).toBe(true);

        live(b, world, (until - now) / 1000 - 2 * BEAT_SECONDS);
        expect(b.action).toBe(A.Avoid);
        live(b, world, 4 * BEAT_SECONDS);
        expect(b.task).toBeUndefined();
        expect(b.action).not.toBe(A.Avoid);
        expect(b.saying).toBe("");
    });
});

describe("a pet hopping or romping at its own answer", () => {
    it("hops where it stands, turned to whoever asked, for as long as its answer is read and a while at least", () => {
        const world = worldWith();
        const b = behave();
        answerWith(b, world, task(K.Hop));
        expect(b.task).toBeUndefined();
        expect(PetBehaviorUtil.getShownState(b).excited).toBe(true);
        const hopSeconds = Math.max(readSeconds(ANSWER), PET_TASK_HOP_MS / 1000);
        live(b, world, hopSeconds - 3 * BEAT_SECONDS);
        expect(PetBehaviorUtil.getShownState(b).excited).toBe(true);
        expect(b.action).toBe(A.Chat);
        expect(b.at).toEqual(PET_AT);
        live(b, world, 4 * BEAT_SECONDS);
        expect(PetBehaviorUtil.getShownState(b).excited).toBe(false);
    });

    it("romps about as soon as its answer has been read", () => {
        const world = worldWith();
        const b = behave();
        answerWith(b, world, task(K.RunAbout));
        expect(b.task).toBeUndefined();
        live(b, world, readSeconds(ANSWER) - 2 * BEAT_SECONDS);
        expect(b.action).toBe(A.Chat);
        expect(b.at).toEqual(PET_AT);
        live(b, world, 4 * BEAT_SECONDS);
        expect(b.action).toBe(A.Romp);
        live(b, world, 1);
        expect(span(b.at, PET_AT)).toBeGreaterThan(0);
    });
});

describe("what replaces, outranks or ends what a pet's answer set it about", () => {
    it("an answer that sets it about something else replaces it, one that says to stop ends it, and one about nothing "
        + "leaves it be", () => {
        const world = worldWith();
        const asker = askerOf(world);
        const b = behave();
        setAbout(b, world, task(K.Follow));
        expect(b.action).toBe(A.Follow);

        // A plain answer: it turns to them to say it, and is following them again after.
        answerWith(b, world, undefined, "Sure.");
        expect(b.action).toBe(A.Chat);
        expect(b.task?.kind).toBe(K.Follow);
        liveUntil(b, world, () => b.action != A.Chat, PET_TASK_MS[K.Follow] / 1000);
        expect(b.action).toBe(A.Follow);

        // Another thing to do: it does that instead; and then another.
        setAbout(b, world, task(K.Go, {at: {x: PET_AT.x, y: 0, z: PET_AT.z + 6}}));
        expect(b.action).toBe(A.Visit);
        expect(b.task?.kind).toBe(K.Go);
        setAbout(b, world, task(K.Follow, {remark: REMARK}));
        expect(b.action).toBe(A.Follow);
        expect(b.task?.kind).toBe(K.Follow);

        // Told to stop: it is about nothing, keeps by them no more when they walk off, and has no excuse to make.
        answerWith(b, world, task(K.Stop), "All right.");
        expect(b.task).toBeUndefined();
        liveUntil(b, world, () => b.action != A.Chat, PET_TASK_MS[K.Follow] / 1000);
        asker.at = {x: asker.at.x + 10, y: 0, z: asker.at.z};
        const said = live(b, world, 10 / PET_TASK_SPEED + 2);
        expect(said.map(line => line.text)).not.toContain(REMARK);
        expect(span(b.at, asker.at)).toBeGreaterThan(FOLLOW_NEAR);
        expect(b.action).not.toBe(A.Follow);
    });

    // (Its horror runs from none to one: a fright there can be, and a calm.)
    it.skipIf(PET_PANIC_START > 1 || PET_PANIC_STOP <= 0)("a fright outranks it, and it goes back to it once calm", () => {
        const world = worldWith();
        const b = behave();
        setAbout(b, world, task(K.Follow));
        b.needs.horror = 1;
        live(b, world, BEAT_SECONDS);
        expect(b.action).toBe(A.Panic);
        expect(b.task?.kind).toBe(K.Follow);
        b.needs.horror = 0;
        live(b, world, 2 * BEAT_SECONDS);
        expect(b.action).toBe(A.Follow);
    });

    it("out of battery, it takes no answer, and so nothing an answer would set it about", () => {
        const world = worldWith();
        const b = behave({energy: 0});
        PetBehaviorUtil.answer(b, seen(world), ASKER, {text: ANSWER, mood: 0}, task(K.Follow));
        expect(b.reply).toBeUndefined();
        expect(live(b, world, 4 * REACTION_SECONDS).map(line => line.text)).not.toContain(ANSWER);
        expect(b.task).toBeUndefined();
    });

    it("has its word back for a helper come up to it at once, turned to nobody and about nothing", () => {
        const npc = new AddObjectSignal("a-room", "an-admin", "Admin", ObjectTypeConfigMap.getIndexByType("Npc"), "mira",
            new ObjectTransform({x: PET_AT.x + 2, y: 0, z: PET_AT.z}, {x: 0, y: 0, z: 1}, {x: 1, y: 1, z: 1}));
        const world = worldWith({objects: [npc]});
        const b = behave();
        PetBehaviorUtil.answer(b, seen(world), "mira", {text: "Hmm?", mood: 0}, task(K.Follow));
        expect(b.saying).toBe("Hmm?");
        expect(b.addressee).toBe("");
        expect(b.reply).toBeUndefined();
        expect(b.task).toBeUndefined();
        live(b, world, 2);
        expect(b.action).toBe(A.Idle);
        expect(b.task).toBeUndefined();
    });
});

describe("the face a pet's answer is said with", () => {
    const E = FaceExpressionEnumMap;

    it("shows it in place of its mood's for as long as its words are read and a while after, and then its mood's again",
        () => {
        const world = worldWith();
        const b = behave();
        answerWith(b, world, undefined, "Ha, that's a good one!", E.Laughing);
        expect(b.expression).toBe(E.Laughing);
        const until = b.feeling!.until;
        liveUntil(b, world, () => now >= until - 1000 * BEAT_SECONDS, (until - now) / 1000);
        expect(b.expression).toBe(E.Laughing);
        live(b, world, 2 * BEAT_SECONDS);
        expect(b.expression).toBe(E.Neutral);
    });

    // (Its anger runs from none to one.)
    it.skipIf(ANGRY_AT > 1)("shows it over the scowl of its anger, which comes back once it is over", () => {
        const world = worldWith();
        const b = behave();
        const keepCross = () => { b.needs.anger = 1; };
        keepCross();
        live(b, world, BEAT_SECONDS, keepCross);
        expect(b.expression).toBe(E.Angry);
        answerWith(b, world, undefined, "Oh, a gift? For me?", E.Loving);
        expect(b.expression).toBe(E.Loving);
        const until = b.feeling!.until;
        liveUntil(b, world, () => now > until, (until - now) / 1000 + 1, keepCross);
        live(b, world, BEAT_SECONDS, keepCross);
        expect(b.expression).toBe(E.Angry);
    });

    it("keeps it for as long as what the answer set it about, until an answer said with none", () => {
        const world = worldWith();
        const b = behave();
        setAbout(b, world, task(K.Follow), "Fine, I'll come along.");
        answerWith(b, world, task(K.Follow), "Fine, I'll come along.", E.Sad);
        const until = b.feeling!.until;
        liveUntil(b, world, () => now > until, (until - now) / 1000 + 1);
        live(b, world, BEAT_SECONDS);
        expect(b.task?.kind).toBe(K.Follow);
        expect(b.expression).toBe(E.Sad);

        answerWith(b, world, task(K.Stop), "All right.");
        expect(b.task).toBeUndefined();
        expect(b.expression).toBe(E.Neutral);
    });

    it("hops with it for as long as it hops", () => {
        const world = worldWith();
        const b = behave();
        answerWith(b, world, task(K.Hop), "Yay!", E.Excited);
        liveUntil(b, world, () => !PetBehaviorUtil.getShownState(b).excited, PET_TASK_HOP_MS / 1000 + readSeconds("Yay!"),
            () => expect(b.expression).toBe(E.Excited));
    });
});
