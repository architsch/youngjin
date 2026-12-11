/**
 * Integration tests: how a helper wanders and chats wherever it is played (HelperBehaviorUtil), driven directly over a
 * grid built for each case, with whoever plays it stood in for: where it wanders to (only where it can walk to, on the
 * floor of home unless it may climb), home after each place or on from place to place, how long it idles between, what
 * it does when kept from where it is going, how it passes other helpers, two helpers chatting in turn, where it goes to
 * look at something, and when, how it stands waiting on someone typing it a line, what an answer of its own sets
 * it about for a while (going somewhere, leading or following someone, going up to someone, keeping away, hopping,
 * running about), and the face its screen shows for what it says and does.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import HelperBehaviorUtil, { APPROACH_FROM, ARRIVED_WITHIN, AVOID_DISTANCE, AVOID_KEEP, BLOCKED_GIVE_UP_MS, BUBBLE_CLEARED_AFTER_MS,
    BUBBLE_MS_PER_CHAR, BUBBLE_NOTICE_MS, FACE_GAP, FIRST_SMALL_TALK_MS, FOLLOW_EXCUSES, FOLLOW_SLACK, FOLLOW_SPEED,
    HELPER_SPACE, HOP_HEIGHT, HOP_MS, JOIN_DISTANCE, KEPT_FROM_HELPER, KEPT_FROM_PERSON, LEAD_ARRIVALS,
    LEAD_CALL_INTERVAL_MS, LEAD_CALLS, LEAD_GLANCE_INTERVAL_MS, LEAD_RESUME_DISTANCE, LEAD_SPEED, LEAD_WAIT_DISTANCE,
    MAX_ASIDE_LANES, MIN_BUBBLE_MS, MOST_FAILED_PLANS, MOST_VIEW_DEGREES_OFF, PERSONAL_SPACE, PLANNED_SPACE,
    REPICK_DISTANCE, RUN_RADIUS,
    RUN_SPEED, SAME_FLOOR_HEIGHT, SMALL_TALK_DISTANCE, SMALL_TALK_INTERVAL_MS, STAY_AFTER_TALK_MS, TASK_AFTER_MS,
    TASK_HOPS, TASK_MS, TASK_PLAN_INTERVAL_MS, TASK_QUIET_MS, VIEW_DISTANCE, VIEW_DISTANCE_PER_SIZE, VISIT_REPLIES, WALK_SPEED,
    WANDER_STAY_MS, FEELING_LINGER_MS } from "../../../src/shared/object/util/helperBehaviorUtil";
import { FaceExpression, FaceExpressionEnumMap } from "../../../src/shared/object/types/faceExpression";
import ChatTask from "../../../src/shared/object/types/chatTask";
import { ChatTaskKind, ChatTaskKindEnumMap } from "../../../src/shared/object/types/chatTaskKind";
import ObjectScaleUtil from "../../../src/shared/object/util/objectScaleUtil";
import PetBodyUtil from "../../../src/shared/object/util/petBodyUtil";
import BehaviorPrefsUtil from "../../../src/shared/object/util/behaviorPrefsUtil";
import BehaviorPrefs from "../../../src/shared/object/types/behaviorPrefs";
import HelperBehavior from "../../../src/shared/object/types/helperBehavior";
import HelperSurroundings from "../../../src/shared/object/types/helperSurroundings";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { CannonPhaseEnumMap } from "../../../src/shared/object/types/cannonPhase";
import CannonState from "../../../src/shared/object/types/cannonState";
import CannonStateUtil from "../../../src/shared/object/util/cannonStateUtil";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import { PLAYER_HEIGHT,
    PLAYER_RADIUS_XZ } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import VoxelGrid from "../../../src/shared/voxel/types/voxelGrid";
import Voxel from "../../../src/shared/voxel/types/voxel";
import VoxelPathUtil from "../../../src/shared/voxel/util/voxelPathUtil";
import NpcFacingUtil from "../../../src/shared/object/util/npcFacingUtil";
import Vec3 from "../../../src/shared/math/types/vec3";
import { MAX_ROOM_X, MAX_ROOM_Z, NUM_VOXEL_COLS, VOXEL_CELL_SIZE } from "../../../src/shared/system/sharedConstants";

const NPC_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Npc");

// A room with nothing in it: every voxel open, the room's own floor under all of them.
function openGrid(): Voxel[]
{
    const voxels = VoxelGrid.createBaseGrid().voxels;
    for (const voxel of voxels)
        voxel.blockLayerMask = 0;
    return voxels;
}

function fill(voxels: Voxel[], rows: [number, number], cols: [number, number], layers: [number, number]): void
{
    for (let row = rows[0]; row <= rows[1]; ++row)
        for (let col = cols[0]; col <= cols[1]; ++col)
            for (let layer = layers[0]; layer <= layers[1]; ++layer)
                voxels[row * NUM_VOXEL_COLS + col].blockLayerMask |= 1 << layer;
}

// Two platforms two units high (four layers) in an open room, each with stairs of one-block steps up its west side and a
// sheer drop everywhere else, the ground between them: home is on top of the first (x up to 22.5), at (20, 2, 16), and
// the second (x from 27) is as high, but there is no way to it but down to the ground and up again.
const PLATFORM_HOME: Vec3 = {x: 20, y: 2, z: 16};
const FIRST_PLATFORM_EAST_EDGE = 22.5;
// The lowest step is a block above the ground: the floor of home takes in neither where SAME_FLOOR_HEIGHT is more.
const PLATFORM_OFF_HOME_FLOOR = SAME_FLOOR_HEIGHT < PLATFORM_HOME.y - VOXEL_CELL_SIZE;
function platformGrid(): Voxel[]
{
    const voxels = openGrid();
    for (const [westCol, eastCol] of [[20, 44], [54, 62]])
    {
        fill(voxels, [20, 44], [westCol, eastCol], [0, 3]);
        for (let step = 1; step <= 3; ++step)
            fill(voxels, [30, 33], [westCol - 8 + 2 * step, westCol - 7 + 2 * step], [0, step - 1]);
    }
    return voxels;
}

// An NPC an admin stood there, with these settings (the rest the defaults).
function npcAt(home: Vec3, prefs: Partial<BehaviorPrefs>): AddObjectSignal
{
    return new AddObjectSignal("room", "admin", "Admin", NPC_TYPE_INDEX, `npc-${home.x}-${home.z}`,
        new ObjectTransform({...home}, {x: 0, y: 1, z: 0}, {x: 1, y: 1, z: 1}),
        {[ObjectMetadataKeyEnumMap.BehaviorPrefs]: new EncodableByteString(
            BehaviorPrefsUtil.encode({...BehaviorPrefsUtil.decode(""), ...prefs}))});
}

// A helper as that NPC would be played.
function helperAt(home: Vec3, prefs: Partial<BehaviorPrefs>, now: number = 0): HelperBehavior
{
    return HelperBehaviorUtil.create(npcAt(home, prefs), now);
}

// Where it is played: these blocks, people standing at these floor points (a player's position is its middle), other
// helpers, and things placed there.
function around(voxels: Voxel[], peopleFeet: Vec3[] = [], others: HelperBehavior[] = [],
    objects: AddObjectSignal[] = []): HelperSurroundings
{
    const people = () => peopleFeet.map(feet => ({x: feet.x, y: feet.y + 0.5 * PLAYER_HEIGHT, z: feet.z}));
    return {voxels, objectById: Object.fromEntries(objects.map(obj => [obj.objectId, obj])), getPeople: people,
        getPerson: () => undefined, getOtherHelpers: () => others, hasLinesWaiting: () => false, isHeld: () => false,
        showAt: () => {}, showFacing: () => {}, showSaying: () => {}, showThinking: () => {}, showFace: () => {}};
}

// A corridor running east and west from x = 10 to x = 22.5, as many voxels wide as given (from row 31 on), walled in
// north and south of it, the open floor beyond either end; the z of each row of vertices a body stands on in it.
function corridorGrid(width: number): {voxels: Voxel[], lanes: number[]}
{
    const voxels = openGrid();
    fill(voxels, [0, 30], [20, 44], [0, 7]);
    fill(voxels, [31 + width, 63], [20, 44], [0, 7]);
    return {voxels, lanes: Array.from({length: width - 1}, (_, i) => 16 + 0.5 * i)};
}

// Seconds of several helpers' lives together, each with the others about it, as whoever plays them gives them (see
// live), the places each stood at after each flush seen; the moment after them.
function liveTogether(helpers: HelperBehavior[], voxels: Voxel[], from: number, seconds: number,
    seen: Vec3[][] = helpers.map(() => [])): number
{
    const surroundings = helpers.map(helper => around(voxels, [], helpers.filter(other => other !== helper)));
    let now = from;
    for (let i = 0; i < seconds; ++i)
    {
        for (let flush = 0; flush < 5; ++flush)
        {
            now += 200;
            helpers.forEach((helper, j) => {
                HelperBehaviorUtil.act(helper, surroundings[j], 0.2, now);
                seen[j].push({...helper.at});
            });
        }
        helpers.forEach((helper, j) => HelperBehaviorUtil.beat(helper, surroundings[j], now, false));
    }
    return now;
}

// A helper away from home, which it heads back to at once.
function headingHome(home: Vec3, at: Vec3, prefs: Partial<BehaviorPrefs> = {}): HelperBehavior
{
    const helper = helperAt(home, prefs);
    helper.at = {...at};
    helper.returnHomeAt = 0;
    return helper;
}

// Seconds of its life from a moment on, as whoever plays it gives them (a beat each second, flushes between), each place
// it stood at after a flush seen; the moment after them.
function live(helper: HelperBehavior, surroundings: HelperSurroundings, from: number, seconds: number,
    seen: Vec3[] = []): number
{
    let now = from;
    for (let i = 0; i < seconds; ++i)
    {
        for (let flush = 0; flush < 5; ++flush)
        {
            now += 200;
            HelperBehaviorUtil.act(helper, surroundings, 0.2, now);
            seen.push({...helper.at});
        }
        HelperBehaviorUtil.beat(helper, surroundings, now, false);
    }
    return now;
}

// Sets it off wandering from where it stands, as a beat does once it is time: where it is going.
function wanderNow(helper: HelperBehavior, surroundings: HelperSurroundings, now: number): Vec3 | undefined
{
    helper.path = [];
    helper.nextWanderAt = now;
    HelperBehaviorUtil.beat(helper, surroundings, now, false);
    return helper.path[helper.path.length - 1];
}

// Steps it until it stands blocked on its way, as flushes do: the moment it was first.
function stepUntilBlocked(helper: HelperBehavior, surroundings: HelperSurroundings, from: number): number
{
    let now = from;
    while (helper.blockedSince == undefined && now - from < 10_000)
    {
        now += 200;
        HelperBehaviorUtil.act(helper, surroundings, 0.2, now);
    }
    expect(helper.blockedSince).toBeDefined();
    return now;
}

// A random sequence the same every run.
function seedRandom(seed: number): void
{
    let state = seed;
    vi.spyOn(Math, "random").mockImplementation(() => {
        state = (state * 1103515245 + 12345) % 2147483648;
        return state / 2147483648;
    });
}

function across(a: Vec3, b: Vec3): number
{
    return Math.hypot(a.x - b.x, a.z - b.z);
}

function isStandable(voxels: Voxel[], feet: Vec3): boolean
{
    const vertex = VoxelPathUtil.toVertex(feet);
    return vertex != undefined && VoxelPathUtil.isStandable(voxels, vertex);
}

describe("how a helper wanders", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.skipIf(!PLATFORM_OFF_HOME_FLOOR)("wanders only to where it can walk, never into mid-air, on the floor of home "
        + "unless it may climb", () => {
        seedRandom(7);
        const voxels = platformGrid();
        const surroundings = around(voxels);
        for (const canClimb of [false, true])
        {
            const helper = helperAt(PLATFORM_HOME, {wanderRadius: 10, canClimb});
            const goals: Vec3[] = [];
            for (let pick = 0; pick < 25; ++pick)
            {
                helper.at = {...PLATFORM_HOME};
                const goal = wanderNow(helper, surroundings, 1000 * pick)!;
                expect(goal, `pick ${pick}`).toBeDefined();
                goals.push(goal);
                // Every step of the way is one a body can stand on, and each is one step from the last.
                for (let i = 0; i < helper.path.length; ++i)
                {
                    expect(isStandable(voxels, helper.path[i]), JSON.stringify(helper.path[i])).toBe(true);
                    if (i > 0)
                        expect(across(helper.path[i - 1], helper.path[i])).toBeLessThan(0.75);
                }
            }
            expect(goals.every(goal => across(goal, PLATFORM_HOME) <= 10)).toBe(true);
            const onGround = goals.filter(goal => goal.y == 0);
            if (canClimb)
                expect(onGround.length).toBeGreaterThan(0);
            else
            {
                // Never by the ground, so never to the other platform, which is as high.
                expect(goals.every(goal => Math.abs(goal.y - PLATFORM_HOME.y) <= SAME_FLOOR_HEIGHT)).toBe(true);
                expect(goals.every(goal => goal.x <= FIRST_PLATFORM_EAST_EDGE)).toBe(true);
            }
        }
    });

    it.skipIf(!PLATFORM_OFF_HOME_FLOOR)("keeps to the floor of home on its way, as well as where it goes, unless it may "
        + "climb", () => {
        seedRandom(17);
        const voxels = platformGrid();
        const surroundings = around(voxels);
        const helper = helperAt(PLATFORM_HOME, {wanderRadius: 10, canClimb: false});
        for (let pick = 0; pick < 25; ++pick)
        {
            helper.at = {...PLATFORM_HOME};
            wanderNow(helper, surroundings, 1000 * pick);
            expect(helper.path.every(point => Math.abs(point.y - PLATFORM_HOME.y) <= SAME_FLOOR_HEIGHT),
                `pick ${pick}`).toBe(true);
        }
    });

    it.skipIf(!PLATFORM_OFF_HOME_FLOOR)("finds its way back up to the floor of home, if it stands off it once it may no "
        + "longer climb", () => {
        seedRandom(3);
        const voxels = platformGrid();
        const helper = helperAt(PLATFORM_HOME, {wanderRadius: 10, canClimb: false, anchoredToHome: false});
        // Stood on the ground between the platforms, as one that could climb had left it.
        helper.at = {x: 24, y: 0, z: 16};
        const surroundings = around(voxels);
        for (let pick = 0; pick < 10; ++pick)
        {
            const goal = wanderNow(helper, surroundings, 1000 * pick)!;
            expect(Math.abs(goal.y - PLATFORM_HOME.y), JSON.stringify(goal)).toBeLessThanOrEqual(SAME_FLOOR_HEIGHT);
            expect(helper.path.some(point => point.y > 0 && point.y < 2)).toBe(true);
        }
    });

    it("goes home after each place it wanders to when anchored there, and wanders on from place to place when not",
        () => {
        seedRandom(11);
        const home: Vec3 = {x: 16.25, y: 0, z: 16.25};
        const voxels = openGrid();
        const surroundings = around(voxels);
        for (const anchoredToHome of [true, false])
        {
            const helper = helperAt(home, {wanderRadius: 8, anchoredToHome});
            const seen: Vec3[] = [];
            const walks = new Set<string>();
            let now = 0;
            for (let second = 0; second < 400; ++second)
            {
                now = live(helper, surroundings, now, 1, seen);
                if (helper.path.length > 0)
                    walks.add(helper.walk);
            }
            // Each place it stood a while at, all within its radius (and its ways between them close by).
            const stays = seen.filter((at, i) => i > 0 && HelperBehaviorUtil.isSamePlace(at, seen[i - 1]))
                .filter((at, i, all) => i == 0 || !HelperBehaviorUtil.isSamePlace(at, all[i - 1]));
            expect(stays.every(at => across(at, home) <= 8)).toBe(true);
            expect(seen.every(at => across(at, home) <= 9)).toBe(true);
            const atHome = stays.filter(at => HelperBehaviorUtil.isSamePlace(at, home));
            if (anchoredToHome)
            {
                expect(walks).toEqual(new Set(["wander", "home"]));
                // Home, then somewhere, then home again.
                expect(atHome.length).toBeGreaterThanOrEqual(stays.length / 2 - 1);
                expect(stays.length).toBeGreaterThan(4);
            }
            else
            {
                expect(walks).toEqual(new Set(["wander"]));
                expect(atHome).toHaveLength(1);
                expect(stays.length).toBeGreaterThan(4);
            }
        }
    });

    it("idles between wanders a while picked at random between the least and the most an admin sets, taking new times up "
        + "at once", () => {
        seedRandom(23);
        const home: Vec3 = {x: 16.25, y: 0, z: 16.25};
        const surroundings = around(openGrid());
        // Roaming, so that it stands idle between every two wanders, from each arrival to the next set-off.
        const roaming = helperAt(home, {wanderRadius: 3, anchoredToHome: false, minIdleTime: 2, maxIdleTime: 5});
        const idles: number[] = [];
        let arrivedAt: number | undefined = undefined;
        let now = 0;
        for (let second = 0; second < 120; ++second)
        {
            for (let flush = 0; flush < 5; ++flush)
            {
                now += 200;
                const walking = roaming.path.length > 0;
                HelperBehaviorUtil.act(roaming, surroundings, 0.2, now);
                if (walking && roaming.path.length == 0)
                    arrivedAt = now;
            }
            const standing = roaming.path.length == 0;
            HelperBehaviorUtil.beat(roaming, surroundings, now, false);
            if (standing && roaming.path.length > 0 && arrivedAt != undefined)
                idles.push(now - arrivedAt);
        }
        // Each up to a beat past the while picked, as it sets off on a beat.
        expect(idles.length).toBeGreaterThan(8);
        expect(idles.every(idle => idle >= 2000 && idle < 6000), String(idles)).toBe(true);
        expect(new Set(idles).size).toBeGreaterThan(2);

        // Waiting at home as it was stood there to, it waits as long as new times say instead, once it is given them.
        const npc = npcAt(home, {});
        const helper = HelperBehaviorUtil.create(npc, 0);
        const waitingUntil = helper.nextWanderAt;
        expect(waitingUntil).toBeLessThanOrEqual(30_000);
        HelperBehaviorUtil.takeSettings(helper, npc, 1000);
        expect(helper.nextWanderAt).toBe(waitingUntil);
        HelperBehaviorUtil.takeSettings(helper, npcAt(home, {minIdleTime: 1, maxIdleTime: 2}), 1000);
        expect(helper.nextWanderAt).toBeGreaterThanOrEqual(2000);
        expect(helper.nextWanderAt).toBeLessThanOrEqual(3000);
    });

    it("is found some way into its first wait, so that helpers found together don't idle in step", () => {
        seedRandom(29);
        const found = Array.from({length: 20}, (_, i) => helperAt({x: 4 + 2 * i, y: 0, z: 16},
            {minIdleTime: 10, maxIdleTime: 10}, 1000));
        const waits = found.map(helper => helper.nextWanderAt - 1000);
        expect(waits.every(wait => wait >= 0 && wait <= 10_000), String(waits)).toBe(true);
        expect(Math.max(...waits) - Math.min(...waits)).toBeGreaterThan(5000);
    });

    it("picks somewhere else at once, far from where it was headed, once someone has stood in its way a while", () => {
        seedRandom(5);
        const home: Vec3 = {x: 16, y: 0, z: 16};
        const voxels = openGrid();
        const helper = helperAt(home, {wanderRadius: 15});
        const goal = wanderNow(helper, around(voxels), 0)!;
        expect(across(goal, home)).toBeGreaterThan(4);
        // Someone steps onto its way, a few steps ahead of it.
        const inTheWay = around(voxels, [helper.path[8]]);
        let now = stepUntilBlocked(helper, inTheWay, 0);
        const blockedAt = {...helper.at};
        while (now - helper.blockedSince! < BLOCKED_GIVE_UP_MS - 200)
        {
            now += 200;
            HelperBehaviorUtil.act(helper, inTheWay, 0.2, now);
        }
        // Still on its way there, standing where it stopped.
        expect(helper.path[helper.path.length - 1]).toEqual(goal);
        expect(helper.at).toEqual(blockedAt);

        now += 200;
        HelperBehaviorUtil.act(helper, inTheWay, 0.2, now);
        const newGoal = helper.path[helper.path.length - 1];
        expect(newGoal).toBeDefined();
        expect(across(newGoal, goal)).toBeGreaterThanOrEqual(REPICK_DISTANCE);
        expect(across(newGoal, home)).toBeLessThanOrEqual(15);
        // And off it goes, never up close to whoever stood in its way.
        const stoppedAt = {...helper.at};
        const seen: Vec3[] = [];
        live(helper, inTheWay, now, 10, seen);
        expect(seen.some(at => across(at, stoppedAt) > 1)).toBe(true);
        const them = inTheWay.getPeople()[0];
        expect(seen.every(at => across(at, them) >= PERSONAL_SPACE || across(at, them) >= across(stoppedAt, them)))
            .toBe(true);
    });

    it.skipIf(MAX_ASIDE_LANES * VOXEL_CELL_SIZE < HELPER_SPACE)(
        "never stops for another helper standing in its way, but walks on past it, a body's width or more to one side",
        ({skip}) => {
        seedRandom(5);
        const home: Vec3 = {x: 16, y: 0, z: 16};
        const voxels = openGrid();
        const helper = helperAt(home, {wanderRadius: 15});
        const goal = wanderNow(helper, around(voxels), 0)!;
        // The other stands on its way, well short of where it goes: a walk too short for that is no such scene.
        const otherAt = helper.path[8];
        if (otherAt == undefined || across(otherAt, goal) < 2 * HELPER_SPACE)
            skip();
        const other = helperAt(otherAt, {});
        const inTheWay = around(voxels, [], [other]);
        const seen: Vec3[] = [];
        for (let now = 200; helper.path.length > 0 && now < 20_000; now += 200)
        {
            HelperBehaviorUtil.act(helper, inTheWay, 0.2, now);
            expect(helper.blockedSince).toBeUndefined();
            seen.push({...helper.at});
        }
        expect(helper.at).toEqual(goal);
        expect(Math.min(...seen.map(at => across(at, other.at)))).toBeGreaterThanOrEqual(HELPER_SPACE - 0.1);
    });

    it("goes on past another helper coming the other way, however narrow the way, so that neither waits on the other "
        + "for good", () => {
        // Each stands at the other's home, its own a few steps along the corridor the other way, as two that met on
        // their ways home would.
        for (const width of [2, 3, 4, 6])
        {
            const {voxels, lanes} = corridorGrid(width);
            const lane = lanes[Math.floor((lanes.length - 1) / 2)];
            const helpers = [headingHome({x: 17, y: 0, z: lane}, {x: 12, y: 0, z: lane}),
                headingHome({x: 12, y: 0, z: lane}, {x: 17, y: 0, z: lane})];
            liveTogether(helpers, voxels, 0, 10);
            for (const helper of helpers)
                expect(helper.at, `${width} voxels wide`).toEqual(helper.home);
        }
    });

    it("passes one coming the other way on its own right where there is room, a body's width or more from it", () => {
        const {voxels, lanes} = corridorGrid(4);
        // On the middle of three lanes, each bound for where the other stands.
        const lane = lanes[1];
        const eastward = headingHome({x: 17, y: 0, z: lane}, {x: 12, y: 0, z: lane});
        const westward = headingHome({x: 12, y: 0, z: lane}, {x: 17, y: 0, z: lane});
        const seen: Vec3[][] = [[], []];
        liveTogether([eastward, westward], voxels, 0, 10, seen);
        const flushes = seen[0].map((_, i) => i);
        expect(Math.min(...flushes.map(i => across(seen[0][i], seen[1][i])))).toBeGreaterThanOrEqual(0.9);
        // The right of one bound east is south (more z), of one bound west north.
        const abreast = flushes.filter(i => Math.abs(seen[0][i].x - seen[1][i].x) < 0.5);
        expect(abreast.length).toBeGreaterThan(0);
        expect(abreast.every(i => seen[0][i].z > lane && seen[1][i].z < lane)).toBe(true);
        expect(eastward.at).toEqual(eastward.home);
        expect(westward.at).toEqual(westward.home);
    });

    it("falls in behind another helper walking its way abreast of it, where the way is too narrow for two", () => {
        const {voxels, lanes} = corridorGrid(3);
        // Abreast on the corridor's two lanes, bound east: the one on the south, to the right of the other, goes first.
        const north = headingHome({x: 21, y: 0, z: lanes[0]}, {x: 11, y: 0, z: lanes[0]});
        const south = headingHome({x: 25, y: 0, z: lanes[1]}, {x: 11, y: 0, z: lanes[1]});
        const seen: Vec3[][] = [[], []];
        const seconds = Math.max(3, Math.ceil(6 / WALK_SPEED));
        const after = liveTogether([north, south], voxels, 0, seconds, seen);
        // From the first beat, which sets them off.
        const distances = seen[0].map((at, i) => across(at, seen[1][i])).slice(5);
        expect(distances.filter(distance => distance < 2 * PLAYER_RADIUS_XZ).length).toBeLessThanOrEqual(1);
        expect(Math.min(...distances.slice(3))).toBeGreaterThanOrEqual(HELPER_SPACE - 0.1);
        expect(seen[1].every((at, i) => at.x >= seen[0][i].x)).toBe(true);
        liveTogether([north, south], voxels, after, Math.ceil(2 * 15 / WALK_SPEED));
        expect(north.at).toEqual(north.home);
        expect(south.at).toEqual(south.home);
    });

    it("stops a little way short of another helper standing where it is going, never walking into it", () => {
        const home: Vec3 = {x: 16, y: 0, z: 16};
        const voxels = openGrid();
        const helper = headingHome(home, {x: 22, y: 0, z: 16}, {wanderRadius: 10});
        // Another stands on its home, never wandering.
        const onHome = helperAt({x: 16.5, y: 0, z: 16}, {wanderRadius: 0});
        // Long enough for it to try for home again a while after it stops there, which may take it a step nearer.
        const seen: Vec3[][] = [[], []];
        liveTogether([helper, onHome], voxels, 0, 20, seen);
        expect(onHome.at).toEqual(onHome.home);
        expect(Math.min(...seen[0].map(at => across(at, onHome.at)))).toBeGreaterThanOrEqual(2 * PLAYER_RADIUS_XZ);
        // There a while, short of its home.
        expect(seen[0].slice(-25).every(at => HelperBehaviorUtil.isSamePlace(at, helper.at))).toBe(true);
        expect(across(helper.at, onHome.at)).toBeLessThan(HELPER_SPACE + VOXEL_CELL_SIZE);
    });

    it("never wanders to where another helper stands, or is going", () => {
        seedRandom(19);
        const home: Vec3 = {x: 16, y: 0, z: 16};
        const voxels = openGrid();
        const standing = helperAt({x: 18, y: 0, z: 17}, {});
        const walking = helperAt({x: 14, y: 0, z: 17}, {});
        walking.path = [{x: 14, y: 0, z: 16.5}, {x: 14, y: 0, z: 16}];
        const helper = helperAt(home, {wanderRadius: 4});
        const surroundings = around(voxels, [], [standing, walking]);
        for (let pick = 0; pick < 40; ++pick)
        {
            helper.at = {...home};
            const goal = wanderNow(helper, surroundings, 1000 * pick)!;
            expect(across(goal, standing.at), `pick ${pick}`).toBeGreaterThanOrEqual(1);
            expect(across(goal, {x: 14, y: 0, z: 16}), `pick ${pick}`).toBeGreaterThanOrEqual(1);
        }
    });

    it.skipIf(PERSONAL_SPACE <= 1 || 3 * PERSONAL_SPACE > 12)("walks round someone standing between it and home, "
        + "rather than waiting on them", () => {
        const home: Vec3 = {x: 16, y: 0, z: 16};
        const voxels = openGrid();
        const helper = helperAt(home, {wanderRadius: 3 * PERSONAL_SPACE});
        helper.at = {x: home.x + 3 * PERSONAL_SPACE, y: 0, z: 16};
        helper.returnHomeAt = 0;
        // Off to one side of the straight way, just within the space it keeps from people, home outside it.
        const person = {x: home.x + 2 * PERSONAL_SPACE, y: 0, z: 16 + PERSONAL_SPACE - 0.5};
        const inTheWay = around(voxels, [person]);
        const seen: Vec3[] = [];
        live(helper, inTheWay, 0, 20, seen);
        expect(seen.some(at => HelperBehaviorUtil.isSamePlace(at, home))).toBe(true);
        expect(Math.min(...seen.map(at => across(at, person)))).toBeGreaterThanOrEqual(PERSONAL_SPACE);
        expect(seen.some(at => at.z < 15.5)).toBe(true);
    });

    it.skipIf(3 * WALK_SPEED > 10)("turns the way it was put as soon as it is home from a walk, though it talked a moment "
        + "ago, with nobody near to look at", () => {
        const home: Vec3 = {x: 16, y: 0, z: 16};
        const put = HelperBehaviorUtil.getFacingPut(0);
        const ahead = NpcFacingUtil.getDir(put);
        // Out in front of home, three seconds' walk from it, so that it walks back in facing away from the way it was put.
        const helper = helperAt(home, {wanderRadius: 10});
        helper.at = {x: home.x + 3 * WALK_SPEED * ahead.x, y: 0, z: home.z + 3 * WALK_SPEED * ahead.z};
        helper.returnHomeAt = 0;
        // Its greeting to someone who has gone since.
        HelperBehaviorUtil.say(helper, "Hi, welcome to Robot Rooms!", ["gone"], 0);
        const surroundings = around(openGrid());
        let now = live(helper, surroundings, 0, 2);
        expect(helper.walk).toBe("home");
        expect(helper.path.length).toBeGreaterThan(0);
        expect(Math.abs(NpcFacingUtil.getTurn(helper.facing, put))).toBeGreaterThan(150);

        for (let second = 0; second < 5 && !HelperBehaviorUtil.isSamePlace(helper.at, home); ++second)
            now = live(helper, surroundings, now, 1);
        expect(HelperBehaviorUtil.isSamePlace(helper.at, home)).toBe(true);
        // Long before the talk would be over.
        expect(now).toBeLessThan(10_000);
        expect(helper.facing).toBe(put);
    });

    it("goes on where it was headed once whoever stood in its way steps aside in time", () => {
        seedRandom(5);
        const home: Vec3 = {x: 16, y: 0, z: 16};
        const voxels = openGrid();
        const helper = helperAt(home, {wanderRadius: 15});
        const goal = wanderNow(helper, around(voxels), 0)!;
        const inTheWay = around(voxels, [helper.path[8]]);
        let now = stepUntilBlocked(helper, inTheWay, 0);
        // Not so long that it gives up.
        for (let flush = 0; flush < Math.floor(BLOCKED_GIVE_UP_MS / 200) - 2; ++flush)
        {
            now += 200;
            HelperBehaviorUtil.act(helper, inTheWay, 0.2, now);
        }
        expect(helper.path[helper.path.length - 1]).toEqual(goal);
        const seen: Vec3[] = [];
        live(helper, around(voxels), now, 30, seen);
        expect(seen.some(at => HelperBehaviorUtil.isSamePlace(at, goal))).toBe(true);
    });

    it("gives up a way a block has come to stand in, and wanders off somewhere else instead", () => {
        seedRandom(9);
        const home: Vec3 = {x: 16, y: 0, z: 16};
        const voxels = openGrid();
        const surroundings = around(voxels);
        const helper = helperAt(home, {wanderRadius: 15});
        const goal = wanderNow(helper, surroundings, 0)!;
        // A pillar on its way, a few steps on.
        const vertex = VoxelPathUtil.toVertex(helper.path[Math.min(4, helper.path.length - 1)])!;
        fill(voxels, [vertex.row - 1, vertex.row], [vertex.col - 1, vertex.col], [0, 7]);

        const seen: Vec3[] = [];
        let now = 0;
        for (let flush = 0; flush < 25; ++flush)
        {
            now += 200;
            HelperBehaviorUtil.act(helper, surroundings, 0.2, now);
            seen.push({...helper.at});
        }
        expect(helper.path[helper.path.length - 1]).not.toEqual(goal);
        expect(seen.every(at => !(across(at, VoxelPathUtil.toWorld(vertex)) < 0.1))).toBe(true);
    });

    it("stays still a while when there is nowhere it can wander to, and tries again later", () => {
        const home: Vec3 = {x: 16, y: 0, z: 16};
        const voxels = openGrid();
        // Walled in, a body's width each way.
        fill(voxels, [30, 30], [30, 33], [0, 15]);
        fill(voxels, [33, 33], [30, 33], [0, 15]);
        fill(voxels, [30, 33], [30, 30], [0, 15]);
        fill(voxels, [30, 33], [33, 33], [0, 15]);
        const surroundings = around(voxels);
        const helper = helperAt(home, {wanderRadius: 8});
        expect(wanderNow(helper, surroundings, 0)).toBeUndefined();
        expect(helper.nextWanderAt).toBeGreaterThanOrEqual(20_000);
        const later = live(helper, surroundings, 0, 15);
        expect(helper.path).toEqual([]);
        expect(helper.at).toEqual(home);
        expect(later).toBeLessThan(helper.nextWanderAt);
    });

    it.skipIf(PERSONAL_SPACE <= 1)("gives up and stays still a while, kept from home with nowhere far enough from it to "
        + "go instead", () => {
        const home: Vec3 = {x: 16, y: 0, z: 16};
        const voxels = openGrid();
        // Everywhere it may wander is within the space kept from whoever stands on home.
        const helper = helperAt(home, {wanderRadius: PERSONAL_SPACE - 0.5});
        const stuckAt: Vec3 = {x: home.x + PERSONAL_SPACE, y: 0, z: 16};
        helper.at = {...stuckAt};
        helper.returnHomeAt = 0;
        const seen: Vec3[] = [];
        // Someone stands on its home a few seconds, then goes.
        let now = live(helper, around(voxels, [home]), 0, Math.ceil(BLOCKED_GIVE_UP_MS / 1000) + 1, seen);
        expect(helper.path).toEqual([]);
        // Still there, though its home is free again, for the while it drew when it gave up.
        const setsOffAt = helper.returnHomeAt;
        expect(setsOffAt).toBeGreaterThan(now);
        while (now < setsOffAt)
            now = live(helper, around(voxels), now, 1, seen);
        expect(seen.every(at => HelperBehaviorUtil.isSamePlace(at, stuckAt))).toBe(true);
        live(helper, around(voxels), now, 20, seen);
        expect(seen.some(at => HelperBehaviorUtil.isSamePlace(at, home))).toBe(true);
    });

    it("wanders off far from home instead while someone stands on its home, once it has waited a moment", () => {
        seedRandom(13);
        const home: Vec3 = {x: 16, y: 0, z: 16};
        const voxels = openGrid();
        const helper = helperAt(home, {wanderRadius: 10});
        helper.at = {x: 22, y: 0, z: 16};
        helper.returnHomeAt = 0;
        // Someone stands at its home.
        const onHome = around(voxels, [{x: 16.5, y: 0, z: 16}]);
        let now = live(helper, onHome, 0, Math.ceil(BLOCKED_GIVE_UP_MS / 1000) - 1);
        expect(helper.path).toEqual([]);
        now = live(helper, onHome, now, 2);
        const goal = helper.path[helper.path.length - 1];
        expect(goal).toBeDefined();
        expect(across(goal, home)).toBeGreaterThanOrEqual(REPICK_DISTANCE);
        expect(helper.walk).toBe("wander");
    });
});

describe("helpers chatting", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    const LINES = [{by: 0, text: "Hey Bo! Why did the block go to school?"}, {by: 1, text: "To build is to think."},
        {by: 0, text: "Ha! I'll steal that one."}];
    // Someone far off, so that someone is about to see them.
    const SOMEONE: Vec3[] = [{x: 4, y: 0, z: 4}];

    // Two helpers a few steps apart on an open floor, each free to chat.
    function twoHelpers(): {a: HelperBehavior, b: HelperBehavior, voxels: Voxel[]}
    {
        const a = helperAt({x: 15, y: 0, z: 16}, {wanderRadius: 6});
        const b = helperAt({x: 18, y: 0, z: 16}, {wanderRadius: 6});
        a.nextSmallTalkAt = b.nextSmallTalkAt = 0;
        return {a, b, voxels: openGrid()};
    }

    it("finds two to chat only near each other on one floor, in sight, not lately talking with someone, and not again "
        + "too soon", () => {
        const {a, b, voxels} = twoHelpers();
        const now = 100_000;
        expect(HelperBehaviorUtil.findSmallTalkPair([a, b], voxels, now)).toEqual([a, b]);

        // Farther apart.
        b.at = {x: a.at.x + SMALL_TALK_DISTANCE + 1, y: 0, z: 16};
        expect(HelperBehaviorUtil.findSmallTalkPair([a, b], voxels, now)).toBeUndefined();
        b.at = {x: 18, y: 0, z: 16};
        // A wall between them, taller than they are.
        const wall = openGrid();
        fill(wall, [28, 36], [33, 33], [0, 7]);
        expect(HelperBehaviorUtil.findSmallTalkPair([a, b], wall, now)).toBeUndefined();
        // A counter between them is no wall.
        const counter = openGrid();
        fill(counter, [28, 36], [33, 33], [0, 1]);
        expect(HelperBehaviorUtil.findSmallTalkPair([a, b], counter, now)).toEqual([a, b]);
        // One on another floor.
        b.at = {x: 18, y: 4, z: 16};
        expect(HelperBehaviorUtil.findSmallTalkPair([a, b], voxels, now)).toBeUndefined();
        b.at = {x: 18, y: 0, z: 16};
        // One that has just talked with someone.
        HelperBehaviorUtil.say(a, "Hi Alice!", ["alice"], now);
        HelperBehaviorUtil.beat(a, around(voxels, SOMEONE), now, false);
        const stayedAfterTalk = now + STAY_AFTER_TALK_MS + 10_000;
        expect(HelperBehaviorUtil.findSmallTalkPair([a, b], voxels, now + STAY_AFTER_TALK_MS / 3)).toBeUndefined();
        expect(HelperBehaviorUtil.findSmallTalkPair([a, b], voxels, stayedAfterTalk)).toEqual([a, b]);
        // Once they have chatted, not again for a while.
        HelperBehaviorUtil.startSmallTalk([a, b], [], stayedAfterTalk);
        expect(HelperBehaviorUtil.findSmallTalkPair([a, b], voxels, stayedAfterTalk + 10_000)).toBeUndefined();
        expect(HelperBehaviorUtil.findSmallTalkPair([a, b], voxels, now + 400_000)).toEqual([a, b]);
    });

    it("takes turns, each once the other's last words have been read, facing each other, and walks on after", () => {
        seedRandom(21);
        const {a, b, voxels} = twoHelpers();
        let now = 100_000;
        // One of them is on its way somewhere.
        const goal = wanderNow(a, around(voxels, SOMEONE, [b]), now)!;
        expect(goal).toBeDefined();
        const [aAround, bAround] = [around(voxels, SOMEONE, [b]), around(voxels, SOMEONE, [a])];
        HelperBehaviorUtil.startSmallTalk([a, b], LINES, now);
        expect(HelperBehaviorUtil.getSmallTalkPartner(a)).toBe(b);

        const said: {who: string, text: string, at: number}[] = [];
        const lastSaid = {a: "", b: ""};
        const startedAt = {...a.at};
        const seen: Vec3[] = [];
        // Seconds in a row both bubbles were up: the one before is taken down within a beat of the answer.
        let bothUp = 0;
        let mostBothUp = 0;
        for (let second = 0; second < 30; ++second)
        {
            // Its last words still up, a beat before they would be taken down.
            if (a.saying.length > 0 && now + 1000 >= a.nextBubbleAt + BUBBLE_CLEARED_AFTER_MS)
                break;
            for (let flush = 0; flush < 5; ++flush)
            {
                now += 200;
                HelperBehaviorUtil.act(a, aAround, 0.2, now);
                HelperBehaviorUtil.act(b, bAround, 0.2, now);
            }
            HelperBehaviorUtil.beat(a, aAround, now, false);
            HelperBehaviorUtil.beat(b, bAround, now, false);
            seen.push({...a.at});
            for (const [who, helper] of [["a", a], ["b", b]] as [keyof typeof lastSaid, HelperBehavior][])
            {
                if (helper.saying != lastSaid[who] && helper.saying.length > 0)
                    said.push({who, text: helper.saying, at: now});
                lastSaid[who] = helper.saying;
            }
            bothUp = (a.saying.length > 0 && b.saying.length > 0) ? bothUp + 1 : 0;
            mostBothUp = Math.max(mostBothUp, bothUp);
            if (a.smallTalk != undefined)
            {
                // Standing where it was, its way kept, and the two looking at each other.
                expect(a.at).toEqual(startedAt);
                expect(a.path[a.path.length - 1]).toEqual(goal);
                if (second > 0)
                {
                    expect(a.facing).toBe(90);
                    expect(b.facing).toBe(270);
                }
            }
        }
        expect(said.map(({who, text}) => ({who, text}))).toEqual([{who: "a", text: LINES[0].text},
            {who: "b", text: LINES[1].text}, {who: "a", text: LINES[2].text}]);
        // Each waits until the words before have been up long enough to read, a few seconds at least.
        expect(said[1].at - said[0].at).toBeGreaterThanOrEqual(3000);
        expect(said[2].at - said[1].at).toBeGreaterThanOrEqual(3000);
        // One bubble at a time, but for the beat an answer takes to bring the line before down.
        expect(mostBothUp).toBe(1);
        expect(b.saying).toBe("");
        expect(a.saying).toBe(LINES[2].text);
        expect(a.smallTalk).toBeUndefined();
        expect(b.smallTalk).toBeUndefined();
        // Then on to where it was headed, though it may be home again by the end.
        expect(seen.some(at => HelperBehaviorUtil.isSamePlace(at, goal))).toBe(true);
    });

    it("ends a chat for both the moment someone talks to either, turning to them", () => {
        const {a, b, voxels} = twoHelpers();
        let now = 100_000;
        const surroundings = around(voxels);
        HelperBehaviorUtil.startSmallTalk([a, b], LINES, now);
        HelperBehaviorUtil.beat(a, surroundings, now, false);
        expect(a.saying).toBe(LINES[0].text);

        now += 1000;
        HelperBehaviorUtil.hear(b, surroundings, "alice", now);
        expect(a.smallTalk).toBeUndefined();
        expect(b.smallTalk).toBeUndefined();
        expect(b.talkingWith).toEqual(["alice"]);
        for (let second = 0; second < 20; ++second)
        {
            now += 1000;
            HelperBehaviorUtil.beat(a, surroundings, now, false);
            HelperBehaviorUtil.beat(b, surroundings, now, true);
        }
        expect(b.saying).toBe("");
    });

    it("skips a chat that comes due with nobody about to see it, rather than saving it up for whoever comes next", () => {
        const {a, b, voxels} = twoHelpers();
        const now = 100_000;
        HelperBehaviorUtil.beat(a, around(voxels, [], [b]), now, false);
        HelperBehaviorUtil.beat(b, around(voxels, [], [a]), now, false);
        // As someone comes: no chat yet, but one as long after as after a chat.
        expect(HelperBehaviorUtil.findSmallTalkPair([a, b], voxels, now + 1000)).toBeUndefined();
        expect(HelperBehaviorUtil.findSmallTalkPair([a, b], voxels, now + SMALL_TALK_INTERVAL_MS[1])).toEqual([a, b]);
    });

    it("starts no chat it is no longer free for, and none in no words", () => {
        const {a, b} = twoHelpers();
        const now = 100_000;
        HelperBehaviorUtil.startSmallTalk([a, b], [], now);
        expect(a.smallTalk).toBeUndefined();
        a.nextSmallTalkAt = b.nextSmallTalkAt = 0;
        HelperBehaviorUtil.startAnswering(a, around(openGrid()), "alice", now);
        HelperBehaviorUtil.startSmallTalk([a, b], LINES, now);
        expect(a.smallTalk).toBeUndefined();
        expect(b.smallTalk).toBeUndefined();
    });
});

const CANVAS_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Canvas");

// A wall running east and west from x = 10 to x = 22, from z = 20 to z = 21, taller than anyone.
function wallGrid(): Voxel[]
{
    const voxels = openGrid();
    fill(voxels, [40, 41], [20, 44], [0, 7]);
    return voxels;
}

// A painting hung at x on the wall's north face, or on its south face, facing away from the north.
function canvasAt(x: number, face: "north" | "south" = "north"): AddObjectSignal
{
    return new AddObjectSignal("room", "admin", "Admin", CANVAS_TYPE_INDEX, "canvas",
        new ObjectTransform({x, y: 1.5, z: (face == "north") ? 20 : 21}, {x: 0, y: 0, z: (face == "north") ? -1 : 1},
            {x: 1, y: 1, z: 1}), {[ObjectMetadataKeyEnumMap.ImagePath]: new EncodableByteString("1/3")});
}

// Whether it faces a place, as nearly as it is shown turned.
function faces(helper: HelperBehavior, feet: Vec3): boolean
{
    return Math.abs(NpcFacingUtil.getTurn(helper.facing,
        NpcFacingUtil.getDegrees({x: feet.x - helper.at.x, y: 0, z: feet.z - helper.at.z}))) < 2;
}

describe("helpers looking at things", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    // Someone far off, so that someone is about to see it.
    const SOMEONE: Vec3[] = [{x: 4, y: 0, z: 4}];
    const REMARK = "What a lovely picture!";

    // A helper at home with nothing to do, just as it would wander off.
    function dueHelper(home: Vec3, prefs: Partial<BehaviorPrefs> = {}): HelperBehavior
    {
        const helper = helperAt(home, {wanderRadius: 3, ...prefs});
        helper.nextSightAt = 0;
        helper.nextWanderAt = 0;
        return helper;
    }

    it("finds things to look at only from where it may stand in front of them, in sight of them, and only as it would "
        + "wander off, with someone about to see it", () => {
        const voxels = wallGrid();
        const helper = dueHelper({x: 16, y: 0, z: 17});
        const surroundings = around(voxels, SOMEONE, [], [canvasAt(16)]);
        const now = 100_000;
        expect(HelperBehaviorUtil.isDueForSight(helper, surroundings, now)).toBe(true);
        expect(HelperBehaviorUtil.findSights(helper, surroundings))
            .toEqual([{objectId: "canvas", subject: {objectType: "Canvas", picture: "1/3"}}]);
        // Not with nobody about, nor before it would wander off, nor if it never wanders.
        expect(HelperBehaviorUtil.isDueForSight(helper, around(voxels, [], [], [canvasAt(16)]), now)).toBe(false);
        helper.nextWanderAt = now + 1000;
        expect(HelperBehaviorUtil.isDueForSight(helper, surroundings, now)).toBe(false);
        expect(HelperBehaviorUtil.isDueForSight(dueHelper({x: 16, y: 0, z: 17}, {wanderRadius: 0}), surroundings, now))
            .toBe(false);
        // None on the wall's far side, none seen only from far off to one side (past the wall's end, though nothing
        // stands between), none beyond where it may go, and none with a screen between.
        expect(HelperBehaviorUtil.findSights(helper, around(voxels, SOMEONE, [], [canvasAt(16, "south")]))).toEqual([]);
        expect(HelperBehaviorUtil.findSights(dueHelper({x: 26, y: 0, z: 20.5}),
            around(voxels, SOMEONE, [], [canvasAt(21)]))).toEqual([]);
        expect(HelperBehaviorUtil.findSights(dueHelper({x: 16, y: 0, z: 10}), surroundings)).toEqual([]);
        const screened = wallGrid();
        fill(screened, [38, 38], [24, 40], [0, 7]);
        expect(HelperBehaviorUtil.findSights(helper, around(screened, SOMEONE, [], [canvasAt(16)]))).toEqual([]);
    });

    it("finds a cannon near it worth a look, but none that is scrap", () => {
        const cannon = (state: Partial<CannonState>) => new AddObjectSignal("room", "admin", "Admin",
            ObjectTypeConfigMap.getIndexByType("Cannon"), "cannon",
            new ObjectTransform({x: 16.5, y: 0, z: 19.5}, {x: 0, y: 1, z: 0}, {x: 1, y: 1, z: 1}),
            {[ObjectMetadataKeyEnumMap.CannonState]: new EncodableByteString(
                CannonStateUtil.encode({...CannonStateUtil.decode(""), ...state}))});
        const helper = dueHelper({x: 16, y: 0, z: 17});
        expect(HelperBehaviorUtil.findSights(helper, around(openGrid(), SOMEONE, [], [cannon({on: false})])))
            .toEqual([{objectId: "cannon", subject: {objectType: "Cannon"}}]);
        expect(HelperBehaviorUtil.findSights(helper, around(openGrid(), SOMEONE, [],
            [cannon({phase: CannonPhaseEnumMap.Scrap, ballsLeft: 0})]))).toEqual([]);
    });

    it("walks to a place in front of what it was given to look at, faces it, says its remark once it has looked a moment, "
        + "and stays there a while once its words have been read", () => {
        const voxels = wallGrid();
        // One that roams, which stays there a while as anywhere it wanders to (one anchored to home heads home).
        const helper = dueHelper({x: 16, y: 0, z: 14}, {wanderRadius: 4, anchoredToHome: false});
        const surroundings = around(voxels, SOMEONE, [], [canvasAt(16)]);
        let now = 100_000;
        const [sight] = HelperBehaviorUtil.findSights(helper, surroundings);
        HelperBehaviorUtil.startSight(helper, surroundings, sight, REMARK, now);
        // Somewhere in front of the painting, as far off as suits one its size.
        const point: Vec3 = {x: 16, y: 1.5, z: 19.9};
        const end = helper.path[helper.path.length - 1];
        expect(across(end, point)).toBeGreaterThanOrEqual(VIEW_DISTANCE[0]);
        expect(across(end, point)).toBeLessThanOrEqual(VIEW_DISTANCE[1]);
        expect(point.z - end.z)
            .toBeGreaterThanOrEqual(Math.cos(MOST_VIEW_DEGREES_OFF * Math.PI / 180) * across(end, point));
        expect(HelperBehaviorUtil.getLookedAt(helper)).toBeUndefined();

        let arrivedAt: number | undefined = undefined;
        let saidAt: number | undefined = undefined;
        let doneAt: number | undefined = undefined;
        for (let second = 0; second < 20; ++second)
        {
            for (let flush = 0; flush < 5; ++flush)
            {
                now += 200;
                HelperBehaviorUtil.act(helper, surroundings, 0.2, now);
                if (arrivedAt == undefined && helper.sight?.saysAt != undefined)
                {
                    arrivedAt = now;
                    // Turned away, it turns back to look.
                    helper.facing = (helper.facing + 180) % 360;
                }
            }
            HelperBehaviorUtil.beat(helper, surroundings, now, false);
            if (saidAt == undefined && helper.saying == REMARK)
            {
                saidAt = now;
                expect(HelperBehaviorUtil.getLookedAt(helper)).toBe("canvas");
                expect(helper.at).toEqual(end);
            }
            if (saidAt != undefined && doneAt == undefined && helper.sight == undefined)
                doneAt = now;
            // Facing it, from when it is there until it is done.
            if (helper.sight?.saysAt != undefined && now > helper.sight.saysAt)
            {
                const toward = NpcFacingUtil.getDegrees({x: point.x - helper.at.x, y: 0, z: point.z - helper.at.z});
                expect(Math.abs(NpcFacingUtil.getTurn(helper.facing, toward))).toBeLessThan(2);
            }
        }
        expect(saidAt! - arrivedAt!).toBeGreaterThanOrEqual(1500);
        // Up as long as any bubble before it goes on, and a moment more.
        expect(doneAt! - saidAt!).toBeGreaterThanOrEqual(4000);
        expect(helper.at).toEqual(end);
        expect(helper.nextWanderAt).toBeGreaterThan(doneAt!);
    });

    it("stops looking the moment someone talks to it, types it a line or it greets someone, and once the thing is taken "
        + "away or moved", () => {
        const voxels = wallGrid();
        const start = () => {
            const helper = dueHelper({x: 16, y: 0, z: 17});
            const surroundings = around(voxels, SOMEONE, [], [canvasAt(16)]);
            const [sight] = HelperBehaviorUtil.findSights(helper, surroundings);
            HelperBehaviorUtil.startSight(helper, surroundings, sight, REMARK, 100_000);
            expect(helper.sight).toBeDefined();
            return {helper, surroundings};
        };
        let {helper, surroundings} = start();
        HelperBehaviorUtil.hear(helper, surroundings, "alice", 100_500);
        expect(helper.sight).toBeUndefined();
        ({helper, surroundings} = start());
        HelperBehaviorUtil.waitFor(helper, "alice", 100_500);
        expect(helper.sight).toBeUndefined();
        expect(helper.path).toEqual([]);
        ({helper, surroundings} = start());
        HelperBehaviorUtil.say(helper, "Hi Alice!", ["alice"], 100_500);
        expect(helper.sight).toBeUndefined();
        ({helper, surroundings} = start());
        delete surroundings.objectById["canvas"];
        HelperBehaviorUtil.beat(helper, surroundings, 101_000, false);
        expect(helper.sight).toBeUndefined();
        ({helper, surroundings} = start());
        surroundings.objectById["canvas"] = canvasAt(14);
        HelperBehaviorUtil.beat(helper, surroundings, 101_000, false);
        expect(helper.sight).toBeUndefined();
    });

    it("goes to look at nothing without words for it, or once it is no longer free to, and looks for nothing else a "
        + "while, a shorter while when there was nothing to look at", () => {
        const surroundings = around(wallGrid(), SOMEONE, [], [canvasAt(16)]);
        const helper = dueHelper({x: 16, y: 0, z: 17});
        const now = 100_000;
        const [sight] = HelperBehaviorUtil.findSights(helper, surroundings);
        // However the whiles fall, one after nothing to look at is shorter than any after a look.
        const whiles = (given: typeof sight | undefined) => Array.from({length: 10}, () => {
            helper.nextSightAt = 0;
            HelperBehaviorUtil.startSight(helper, surroundings, given, "", now);
            expect(helper.sight).toBeUndefined();
            return helper.nextSightAt - now;
        });
        expect(Math.min(...whiles(undefined))).toBeGreaterThan(0);
        expect(Math.max(...whiles(undefined))).toBeLessThan(Math.min(...whiles(sight)));
        helper.nextSightAt = 0;
        HelperBehaviorUtil.startAnswering(helper, surroundings, "alice", now);
        HelperBehaviorUtil.startSight(helper, surroundings, sight, REMARK, now);
        expect(helper.sight).toBeUndefined();
    });

    it("skips a look that comes due with nobody about to see it, rather than saving it up for whoever comes next", () => {
        const voxels = wallGrid();
        const helper = dueHelper({x: 16, y: 0, z: 17});
        const now = 100_000;
        HelperBehaviorUtil.beat(helper, around(voxels, [], [], [canvasAt(16)]), now, false);
        // Home again, just as it would wander off, as someone comes: no look yet, but one as long after as after a look.
        Object.assign(helper, {path: [], at: {...helper.home}, nextWanderAt: 0});
        const watched = around(voxels, SOMEONE, [], [canvasAt(16)]);
        expect(HelperBehaviorUtil.isDueForSight(helper, watched, now + 1000)).toBe(false);
        expect(HelperBehaviorUtil.isDueForSight(helper, watched, now + 600_000)).toBe(true);
    });

    it("chats with no other helper while it looks at something", () => {
        const voxels = wallGrid();
        const a = dueHelper({x: 15, y: 0, z: 17});
        const b = helperAt({x: 18, y: 0, z: 17}, {wanderRadius: 6});
        a.nextSmallTalkAt = b.nextSmallTalkAt = 0;
        const now = 100_000;
        expect(HelperBehaviorUtil.findSmallTalkPair([a, b], voxels, now)).toEqual([a, b]);
        const surroundings = around(voxels, SOMEONE, [b], [canvasAt(16)]);
        const [sight] = HelperBehaviorUtil.findSights(a, surroundings);
        HelperBehaviorUtil.startSight(a, surroundings, sight, REMARK, now);
        expect(a.sight).toBeDefined();
        expect(HelperBehaviorUtil.findSmallTalkPair([a, b], voxels, now)).toBeUndefined();
    });
});

describe("helpers waiting on someone typing them a line", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    const HOME: Vec3 = {x: 16, y: 0, z: 16};
    // A few steps from home, just outside the space kept from people: in earshot of anywhere a few steps from it.
    const ALICE: Vec3 = {x: 16, y: 0, z: HOME.z + PERSONAL_SPACE + 1};
    // Off the other way, farther than it answers anyone from without walking up to them.
    const BOB: Vec3 = {x: 16, y: 0, z: HOME.z - APPROACH_FROM - 2};

    // Where it is played, with Alice and Bob there by their user ids, and these other helpers.
    function withPeople(voxels: Voxel[], others: HelperBehavior[] = []): HelperSurroundings
    {
        const middle = (feet: Vec3) => ({x: feet.x, y: feet.y + 0.5 * PLAYER_HEIGHT, z: feet.z});
        return {...around(voxels, [ALICE, BOB], others),
            getPerson: (userID: string) => (userID == "alice") ? middle(ALICE) : (userID == "bob") ? middle(BOB) : undefined};
    }

    // Seconds of its life as whoever plays it gives them (see live), with whoever types it a line meanwhile, if anyone:
    // each place it stood at after a flush seen; the moment after them.
    function liveTypedTo(helper: HelperBehavior, surroundings: HelperSurroundings, from: number, seconds: number,
        typist: string | undefined, seen: Vec3[] = []): number
    {
        let now = from;
        for (let i = 0; i < seconds; ++i)
        {
            for (let flush = 0; flush < 5; ++flush)
            {
                now += 200;
                HelperBehaviorUtil.act(helper, surroundings, 0.2, now);
                seen.push({...helper.at});
            }
            HelperBehaviorUtil.waitFor(helper, typist, now);
            HelperBehaviorUtil.beat(helper, surroundings, now, false);
        }
        return now;
    }

    it.skipIf(PERSONAL_SPACE + 1 > APPROACH_FROM)("stops where it is on its way, faces whoever types it a line, and "
        + "stands there until they stop, and a while after, as after a talk", () => {
        seedRandom(5);
        const surroundings = withPeople(openGrid());
        const helper = helperAt(HOME, {wanderRadius: 15});
        wanderNow(helper, surroundings, 0);
        let now = 0;
        for (let flush = 0; flush < 5; ++flush)
        {
            now += 200;
            HelperBehaviorUtil.act(helper, surroundings, 0.2, now);
        }
        expect(helper.path.length).toBeGreaterThan(0);
        const stopped = {...helper.at};

        const seen: Vec3[] = [];
        HelperBehaviorUtil.waitFor(helper, "alice", now);
        now = liveTypedTo(helper, surroundings, now, 60, "alice", seen);
        expect(seen.every(at => HelperBehaviorUtil.isSamePlace(at, stopped))).toBe(true);
        expect(faces(helper, ALICE)).toBe(true);

        // Once she stops, it stays, still facing her; then heads home, as it does a while after each wander.
        const after: Vec3[] = [];
        now = liveTypedTo(helper, surroundings, now, STAY_AFTER_TALK_MS / 1000 - 5, undefined, after);
        expect(after.every(at => HelperBehaviorUtil.isSamePlace(at, stopped))).toBe(true);
        expect(faces(helper, ALICE)).toBe(true);
        liveTypedTo(helper, surroundings, now, STAY_AFTER_TALK_MS / 1000, undefined, after);
        expect(after.some(at => HelperBehaviorUtil.isSamePlace(at, HOME))).toBe(true);
    });

    it("breaks off a chat with another helper for someone typing it a line, turning to them, and while they type starts "
        + "no other, nor goes to look at anything", () => {
        const voxels = openGrid();
        const a = helperAt({x: 15, y: 0, z: 16}, {wanderRadius: 6});
        const b = helperAt({x: 18, y: 0, z: 16}, {wanderRadius: 6});
        const surroundings = withPeople(voxels, [b]);
        let now = FIRST_SMALL_TALK_MS[1] + 10_000;
        HelperBehaviorUtil.startSmallTalk([a, b], [{by: 0, text: "Hey Bo!"}, {by: 1, text: "Hello!"}], now);
        HelperBehaviorUtil.beat(a, surroundings, now, false);
        expect(a.saying).toBe("Hey Bo!");

        HelperBehaviorUtil.waitFor(a, "alice", now + 500);
        expect(a.smallTalk).toBeUndefined();
        expect(b.smallTalk).toBeUndefined();
        HelperBehaviorUtil.act(a, surroundings, 0.2, now + 700);
        expect(faces(a, ALICE)).toBe(true);

        // Long after, when both would be free to chat again, and it to go and look at something as it would wander off,
        // had nobody talked to it lately: not while she types.
        now += 1_000_000;
        HelperBehaviorUtil.waitFor(a, "alice", now);
        Object.assign(a, {nextSmallTalkAt: 0, nextSightAt: 0, nextWanderAt: 0, lastTalkAt: -Infinity});
        b.nextSmallTalkAt = 0;
        expect(HelperBehaviorUtil.findSmallTalkPair([a, b], voxels, now)).toBeUndefined();
        expect(HelperBehaviorUtil.isDueForSight(a, surroundings, now)).toBe(false);
        HelperBehaviorUtil.waitFor(a, undefined, now);
        a.lastTalkAt = -Infinity;
        expect(HelperBehaviorUtil.findSmallTalkPair([a, b], voxels, now)).toEqual([a, b]);
        expect(HelperBehaviorUtil.isDueForSight(a, surroundings, now)).toBe(true);
    });

    it("turns to someone typing it a line only once its words to someone else have been read, and walks up to nobody "
        + "while they type", () => {
        const surroundings = withPeople(openGrid());
        const helper = helperAt(HOME, {wanderRadius: 10});
        let now = 100_000;
        HelperBehaviorUtil.sayAnswer(helper, "Hello Bob, welcome!", ["bob"], now);
        HelperBehaviorUtil.beat(helper, surroundings, now, false);
        expect(helper.saying).toBe("Hello Bob, welcome!");

        HelperBehaviorUtil.waitFor(helper, "alice", now + 200);
        HelperBehaviorUtil.act(helper, surroundings, 0.2, now + 400);
        expect(faces(helper, BOB)).toBe(true);
        HelperBehaviorUtil.meet(helper, surroundings, "bob", now + 400);
        expect(helper.path).toEqual([]);
        now = liveTypedTo(helper, surroundings, now + 400, Math.ceil(MIN_BUBBLE_MS / 1000) + 2, "alice");
        expect(faces(helper, ALICE)).toBe(true);
        expect(helper.at).toEqual(HOME);

        // Done waiting, it walks up to whom it answers from farther off, as ever.
        HelperBehaviorUtil.waitFor(helper, undefined, now);
        HelperBehaviorUtil.meet(helper, surroundings, "bob", now);
        expect(helper.path.length).toBeGreaterThan(0);
    });
});

describe("helpers about what an answer of theirs set them on", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    const K = ChatTaskKindEnumMap;
    const ASKER = "alice";
    const HOME: Vec3 = {x: 2, y: 0, z: 16};
    // Whoever asked, a few steps north of home, just outside the space kept from people: nowhere it goes from home in
    // these scenes, east or south, brings it nearer them.
    const ASKED_FROM: Vec3 = {x: HOME.x, y: 0, z: HOME.z - (PERSONAL_SPACE + 1)};
    // Someone else in its room, as far south of home.
    const BOB: Vec3 = {x: HOME.x, y: 0, z: HOME.z + (PERSONAL_SPACE + 1)};
    const FAR_EAST: Vec3 = {x: HOME.x + 12, y: 0, z: HOME.z};
    const ANSWER = "Sure, I can do that!";
    const REMARK = "Here it is!";
    // As whoever plays it gives it its life (see live).
    const FLUSH_SECONDS = 0.2;
    const BEAT_MS = 1000;
    // Somewhere to lead someone from home: so far east that, with them left behind, it stops for them well short of it.
    const LEAD_TO: Vec3 = {x: HOME.x + Math.ceil((LEAD_WAIT_DISTANCE + 4 * LEAD_SPEED) / VOXEL_CELL_SIZE) * VOXEL_CELL_SIZE
        + 2, y: 0, z: HOME.z};
    // (It sets off before it stops for them, and the place is in the room.)
    const CANNOT_LEAD = across(HOME, ASKED_FROM) > LEAD_WAIT_DISTANCE || LEAD_TO.x > MAX_ROOM_X - 1;
    // How often a way far east is cut short, more than it bears, and how far apart, all before it would be near enough to
    // be there; each must bring it a grid step nearer than the last, beyond a flush's walk.
    const CUTS = MOST_FAILED_PLANS + 2;
    const CUT_EVERY = (across(HOME, FAR_EAST) - ARRIVED_WITHIN) / (CUTS + 1);
    const CANNOT_CUT = CUT_EVERY <= WALK_SPEED * FLUSH_SECONDS + VOXEL_CELL_SIZE;

    // Where it is played: these blocks, whoever is there by user id (each at a floor point, which a scene may move),
    // other helpers and things; whether an admin holds it; and all it says, noted as it is shown with where it stood.
    function sceneOf(helper: HelperBehavior, feet: {[userID: string]: Vec3} = {[ASKER]: ASKED_FROM},
        voxels: Voxel[] = openGrid(), others: HelperBehavior[] = [], objects: AddObjectSignal[] = [])
    {
        const middle = (at: Vec3) => ({x: at.x, y: at.y + 0.5 * PLAYER_HEIGHT, z: at.z});
        const said: {text: string, at: Vec3}[] = [];
        const hold = {held: false};
        const surroundings: HelperSurroundings = {...around(voxels, [], others, objects),
            getPeople: () => Object.values(feet).map(middle),
            getPerson: (userID: string) => (feet[userID] == undefined) ? undefined : middle(feet[userID]),
            isHeld: () => hold.held,
            showSaying: () => {
                if (helper.saying.length > 0)
                    said.push({text: helper.saying, at: {...helper.at}});
            }};
        return {surroundings, feet, said, hold};
    }

    // Its answer to whoever asked, with what that sets it about, as whoever plays it gives them (see HelperAgentUtil):
    // whether it took that up.
    function answerWith(helper: HelperBehavior, surroundings: HelperSurroundings,
        task: Partial<ChatTask> & {kind: ChatTaskKind}, now: number): boolean
    {
        HelperBehaviorUtil.startAnswering(helper, surroundings, ASKER, now);
        const taken = HelperBehaviorUtil.startTask(helper, surroundings,
            {targetId: "", at: undefined, remark: "", ...task}, ASKER, now);
        HelperBehaviorUtil.meet(helper, surroundings, ASKER, now);
        HelperBehaviorUtil.sayAnswer(helper, ANSWER, [ASKER], now);
        HelperBehaviorUtil.stopAnswering(helper, surroundings);
        return taken;
    }

    // Seconds of its life as whoever plays it gives them (see live), while something holds, up to a most: each place it
    // stood at after a flush seen; the moment after.
    function liveWhile(helper: HelperBehavior, surroundings: HelperSurroundings, from: number, mostSeconds: number,
        holds: (now: number) => boolean, seen: Vec3[] = []): number
    {
        let now = from;
        for (let i = 0; i < mostSeconds && holds(now); ++i)
            now = live(helper, surroundings, now, 1, seen);
        return now;
    }

    // How long its words stay up before it goes on to anything else (see MIN_BUBBLE_MS).
    function readingMs(text: string): number
    {
        return Math.max(MIN_BUBBLE_MS, BUBBLE_NOTICE_MS + BUBBLE_MS_PER_CHAR * text.length);
    }

    // Seconds enough to go that far at a pace, and some to spare.
    function secondsToGo(distance: number, speed: number): number
    {
        return Math.ceil(distance / speed) + 4;
    }

    // Seconds enough, once it is where it was going, for its word there to be up: its answer read first, if need be.
    function secondsToSpeak(): number
    {
        return Math.ceil((TASK_QUIET_MS + readingMs(ANSWER)) / BEAT_MS) + 3;
    }

    // The farthest it went in one flush, from where it stood before the first of them.
    function longestStep(from: Vec3, seen: Vec3[]): number
    {
        return Math.max(...seen.map((at, i) => across(at, seen[i - 1] ?? from)));
    }

    it("sets off once its answer is up, to a place however far from home, at a walk, says its word there after a "
        + "moment, is done once that has been read a while, and heads home a while after", () => {
        seedRandom(3);
        let now = 100_000;
        const helper = helperAt(HOME, {wanderRadius: 3}, now);
        const {surroundings, said} = sceneOf(helper);
        expect(answerWith(helper, surroundings, {kind: K.Go, at: FAR_EAST, remark: REMARK}, now)).toBe(true);
        expect(HelperBehaviorUtil.getTask(helper)).toEqual({kind: K.Go, userID: ASKER, targetId: ""});
        // Not before its answer is up.
        for (let flush = 0; flush < 4; ++flush)
            HelperBehaviorUtil.act(helper, surroundings, FLUSH_SECONDS, now += 1000 * FLUSH_SECONDS);
        expect(helper.path).toEqual([]);
        HelperBehaviorUtil.beat(helper, surroundings, now, false);
        expect(helper.saying).toBe(ANSWER);
        expect(helper.path.length).toBeGreaterThan(0);

        const seen: Vec3[] = [];
        now = liveWhile(helper, surroundings, now, secondsToGo(across(HOME, FAR_EAST), WALK_SPEED),
            () => helper.path.length > 0, seen);
        expect(across(helper.at, FAR_EAST)).toBeLessThanOrEqual(VOXEL_CELL_SIZE);
        expect(longestStep(HOME, seen)).toBeCloseTo(WALK_SPEED * FLUSH_SECONDS, 5);
        expect(said.map(({text}) => text)).toEqual([ANSWER]);
        // There, its word after a moment, to whoever asked.
        now = liveWhile(helper, surroundings, now, secondsToSpeak(), () => helper.saying != REMARK);
        const saidAt = now;
        expect(said[said.length - 1]).toEqual({text: REMARK, at: helper.at});
        expect(across(helper.at, FAR_EAST)).toBeLessThanOrEqual(VOXEL_CELL_SIZE);
        expect(helper.talkingWith).toEqual([ASKER]);
        // Done once that has been read, and a while more; then it stays a while, as after a wander, and heads home.
        now = liveWhile(helper, surroundings, now, Math.ceil((readingMs(REMARK) + TASK_AFTER_MS) / BEAT_MS) + 2,
            () => HelperBehaviorUtil.getTask(helper) != undefined);
        expect(HelperBehaviorUtil.getTask(helper)).toBeUndefined();
        expect(now - saidAt).toBeGreaterThanOrEqual(readingMs(REMARK) + TASK_AFTER_MS);
        expect(helper.returnHomeAt).toBeGreaterThanOrEqual(now + WANDER_STAY_MS[0]);
        expect(helper.returnHomeAt).toBeLessThanOrEqual(now + WANDER_STAY_MS[1]);
        now = liveWhile(helper, surroundings, now,
            Math.ceil(WANDER_STAY_MS[1] / BEAT_MS) + secondsToGo(across(HOME, FAR_EAST), WALK_SPEED),
            () => !HelperBehaviorUtil.isSamePlace(helper.at, HOME));
        expect(HelperBehaviorUtil.isSamePlace(helper.at, HOME)).toBe(true);
    });

    it("goes to a thing to stand where it would to look at it, though too far from home for a look of its own, and "
        + "says its word facing it", () => {
        seedRandom(4);
        let now = 100_000;
        const home: Vec3 = {x: 16, y: 0, z: 4};
        const helper = helperAt(home, {wanderRadius: 3}, now);
        const canvas = canvasAt(16);
        const {pos} = canvas.transform;
        const {surroundings} = sceneOf(helper, {[ASKER]: {x: home.x - (PERSONAL_SPACE + 1), y: 0, z: home.z}},
            wallGrid(), [], [canvas]);
        expect(HelperBehaviorUtil.findSights(helper, surroundings)).toEqual([]);
        answerWith(helper, surroundings, {kind: K.Go, targetId: canvas.objectId, at: {...pos}, remark: REMARK}, now);
        expect(HelperBehaviorUtil.getTask(helper)?.targetId).toBe(canvas.objectId);
        now = liveWhile(helper, surroundings, now, secondsToGo(across(home, pos), WALK_SPEED) + secondsToSpeak(),
            () => helper.saying != REMARK);
        expect(helper.saying).toBe(REMARK);
        // In front of the painting, as far off as suits one its size.
        const size = ObjectScaleUtil.getObjectSize(canvas.objectTypeIndex, canvas.transform.scale);
        const [nearest, farthest] = VIEW_DISTANCE.map((distance, i) =>
            Math.max(distance, VIEW_DISTANCE_PER_SIZE[i] * Math.max(size.x, size.y)));
        const point: Vec3 = {x: pos.x, y: pos.y, z: pos.z - FACE_GAP};
        expect(across(helper.at, point)).toBeGreaterThanOrEqual(nearest);
        expect(across(helper.at, point)).toBeLessThanOrEqual(farthest);
        expect(point.z - helper.at.z)
            .toBeGreaterThanOrEqual(Math.cos(MOST_VIEW_DEGREES_OFF * Math.PI / 180) * across(helper.at, point));
        expect(faces(helper, point)).toBe(true);
    });

    it("goes as near as it can get to a place it has no way to, and says its word there; or where it stands, if it can "
        + "get no nearer", () => {
        seedRandom(5);
        let now = 100_000;
        // The place is in the middle of a block of wall, which a body stands a cell clear of.
        const walled = openGrid();
        fill(walled, [28, 35], [24, 31], [0, 7]);
        const blockWest = 12;
        const place: Vec3 = {x: blockWest + 2, y: 0, z: HOME.z};
        const helper = helperAt(HOME, {wanderRadius: 3}, now);
        const {surroundings} = sceneOf(helper, undefined, walled);
        answerWith(helper, surroundings, {kind: K.Go, at: place, remark: REMARK}, now);
        now = liveWhile(helper, surroundings, now, secondsToGo(across(HOME, place), WALK_SPEED) + secondsToSpeak(),
            () => helper.saying != REMARK);
        expect(helper.saying).toBe(REMARK);
        expect(helper.at).toEqual({x: blockWest - VOXEL_CELL_SIZE, y: 0, z: HOME.z});

        // Home is walled in on every side, a step of floor round it.
        const pen = openGrid();
        const [row, col] = [HOME.z / VOXEL_CELL_SIZE, HOME.x / VOXEL_CELL_SIZE];
        fill(pen, [row - 3, row - 3], [col - 3, col + 2], [0, 7]);
        fill(pen, [row + 2, row + 2], [col - 3, col + 2], [0, 7]);
        fill(pen, [row - 3, row + 2], [col - 3, col - 3], [0, 7]);
        fill(pen, [row - 3, row + 2], [col + 2, col + 2], [0, 7]);
        const penned = helperAt(HOME, {wanderRadius: 3}, now);
        const inPen = sceneOf(penned, undefined, pen);
        answerWith(penned, inPen.surroundings, {kind: K.Go, at: FAR_EAST, remark: REMARK}, now);
        liveWhile(penned, inPen.surroundings, now, secondsToSpeak() + 2, () => penned.saying != REMARK);
        expect(inPen.said[inPen.said.length - 1]).toEqual({text: REMARK, at: HOME});
    });

    it("sets off from right beside whoever asked, well inside the space it keeps from people, and goes round them to a "
        + "place behind them, never nearer them than a way that keeps as far from them as it stood cuts", () => {
        seedRandom(16);
        let now = 100_000;
        const beside = 0.5 * PERSONAL_SPACE;
        const asker: Vec3 = {x: HOME.x + beside, y: 0, z: HOME.z};
        const helper = helperAt(HOME, {wanderRadius: 3}, now);
        const {surroundings} = sceneOf(helper, {[ASKER]: asker});
        answerWith(helper, surroundings, {kind: K.Go, at: FAR_EAST, remark: REMARK}, now);
        const seen: Vec3[] = [];
        now = liveWhile(helper, surroundings, now, secondsToGo(across(HOME, FAR_EAST) + Math.PI * PLANNED_SPACE,
            WALK_SPEED) + secondsToSpeak(), () => helper.saying != REMARK, seen);
        expect(helper.saying).toBe(REMARK);
        expect(across(helper.at, FAR_EAST)).toBeLessThanOrEqual(VOXEL_CELL_SIZE);
        // A straight step between two grid vertices as far from them as it stood cuts this near them.
        const cut = Math.sqrt(Math.max(0, beside * beside - 0.5 * VOXEL_CELL_SIZE * VOXEL_CELL_SIZE));
        expect(Math.min(...seen.map(at => across(at, asker)))).toBeGreaterThanOrEqual(cut - 1e-9);
        // Nor did it once stop short on its way.
        const goes = seen.map((at, i) => across(at, seen[i - 1] ?? HOME) > 0);
        expect(goes.slice(goes.indexOf(true), goes.lastIndexOf(true))).not.toContain(false);
    });

    it("sets off from where it was stopped between two steps of a way, though its first step, back onto the grid, is one "
        + "toward someone it stands close to", () => {
        seedRandom(17);
        let now = 100_000;
        // Stopped a little south of home, as when a line is said to it mid-walk, with whoever asked close by to the north.
        const helper = helperAt(HOME, {wanderRadius: 3}, now);
        helper.at = {x: HOME.x, y: 0, z: HOME.z + 0.3 * VOXEL_CELL_SIZE};
        const {surroundings} = sceneOf(helper, {[ASKER]: {x: HOME.x, y: 0, z: HOME.z - 0.5 * PERSONAL_SPACE}});
        answerWith(helper, surroundings, {kind: K.Go, at: FAR_EAST, remark: REMARK}, now);
        // In flushes too short to take it on past the vertex it steps back onto.
        const flushSeconds = 0.2 * VOXEL_CELL_SIZE / WALK_SPEED;
        const flushes = (secondsToGo(across(HOME, FAR_EAST), WALK_SPEED) + secondsToSpeak()) / flushSeconds;
        for (let flush = 0, sinceBeat = 0; flush < flushes && helper.saying != REMARK; ++flush)
        {
            HelperBehaviorUtil.act(helper, surroundings, flushSeconds, now += 1000 * flushSeconds);
            sinceBeat += 1000 * flushSeconds;
            if (sinceBeat >= BEAT_MS)
            {
                sinceBeat = 0;
                HelperBehaviorUtil.beat(helper, surroundings, now, false);
            }
        }
        expect(helper.saying).toBe(REMARK);
        expect(across(helper.at, FAR_EAST)).toBeLessThanOrEqual(VOXEL_CELL_SIZE);
    });

    it.skipIf(CANNOT_CUT)("keeps on to a place though its way is cut short more often than it bears, while each way "
        + "brought it nearer; and says its word where it stands once as many ways as it bears, and one more, brought it no "
        + "nearer", () => {
        seedRandom(18);
        let now = 100_000;
        const helper = helperAt(HOME, {wanderRadius: 3}, now);
        const {surroundings, feet} = sceneOf(helper);
        answerWith(helper, surroundings, {kind: K.Go, at: FAR_EAST, remark: REMARK}, now);
        // Someone steps into its way, close ahead of it, each time it has come so much farther, and out of it once it has
        // stopped.
        let numCuts = 0;
        const seconds = secondsToGo(across(HOME, FAR_EAST), WALK_SPEED)
            + CUTS * (Math.ceil(TASK_PLAN_INTERVAL_MS / BEAT_MS) + 1) + secondsToSpeak();
        for (let second = 0; second < seconds && helper.saying != REMARK; ++second)
        {
            for (let flush = 0; flush < 5; ++flush)
            {
                if (feet.bob == undefined && numCuts < CUTS && helper.path.length > 0
                    && across(HOME, helper.at) >= (numCuts + 1) * CUT_EVERY)
                {
                    feet.bob = {x: helper.at.x + 0.9 * PERSONAL_SPACE, y: 0, z: helper.at.z};
                }
                HelperBehaviorUtil.act(helper, surroundings, FLUSH_SECONDS, now += 1000 * FLUSH_SECONDS);
                if (feet.bob != undefined && helper.path.length == 0)
                {
                    delete feet.bob;
                    ++numCuts;
                }
            }
            HelperBehaviorUtil.beat(helper, surroundings, now, false);
        }
        expect(numCuts).toBe(CUTS);
        expect(helper.saying).toBe(REMARK);
        expect(across(helper.at, FAR_EAST)).toBeLessThanOrEqual(VOXEL_CELL_SIZE);

        // A block comes to be on the first step of each way it finds, and is gone again as it looks for the next.
        const shut = openGrid();
        const [row, col] = [HOME.z / VOXEL_CELL_SIZE, HOME.x / VOXEL_CELL_SIZE];
        fill(shut, [row - 1, row], [col + 1, col + 2], [0, 7]);
        const open = openGrid();
        const stuck = helperAt(HOME, {wanderRadius: 3}, now);
        const scene = sceneOf(stuck, undefined, open);
        answerWith(stuck, scene.surroundings, {kind: K.Go, at: FAR_EAST, remark: REMARK}, now);
        let ways = 0;
        for (let second = 0; second < (MOST_FAILED_PLANS + 2) * (Math.ceil(TASK_PLAN_INTERVAL_MS / BEAT_MS) + 1)
            + secondsToSpeak() && stuck.saying != REMARK; ++second)
        {
            ways += Number(stuck.path.length > 0);
            scene.surroundings.voxels = (stuck.path.length > 0) ? shut : open;
            for (let flush = 0; flush < 5; ++flush)
                HelperBehaviorUtil.act(stuck, scene.surroundings, FLUSH_SECONDS, now += 1000 * FLUSH_SECONDS);
            scene.surroundings.voxels = open;
            HelperBehaviorUtil.beat(stuck, scene.surroundings, now, false);
        }
        expect(ways).toBe(MOST_FAILED_PLANS + 1);
        expect(scene.said[scene.said.length - 1]).toEqual({text: REMARK, at: HOME});
    });

    it.skipIf(CANNOT_LEAD)("leads whoever asked to a place at a pace of its own: it stops for them once they are far "
        + "behind, facing them and calling them on, goes on once they are near, looks back at them as it goes, and "
        + "tells them once they are there", () => {
        seedRandom(6);
        let now = 100_000;
        const helper = helperAt(HOME, {wanderRadius: 3}, now);
        const {surroundings, feet, said} = sceneOf(helper);
        answerWith(helper, surroundings, {kind: K.Lead, at: LEAD_TO}, now);
        const began = now = live(helper, surroundings, now, 1);
        // Off, until whoever it leads, who has stayed where they were, is too far behind.
        const seen: Vec3[] = [];
        now = liveWhile(helper, surroundings, now, secondsToGo(LEAD_WAIT_DISTANCE, LEAD_SPEED),
            () => helper.path.length > 0, seen);
        const waitedFrom = now;
        const stoodAt = {...helper.at};
        expect(across(stoodAt, ASKED_FROM)).toBeGreaterThan(LEAD_WAIT_DISTANCE);
        expect(across(stoodAt, ASKED_FROM)).toBeLessThanOrEqual(LEAD_WAIT_DISTANCE + LEAD_SPEED * BEAT_MS / 1000 + 1e-6);
        expect(longestStep(HOME, seen)).toBeCloseTo(LEAD_SPEED * FLUSH_SECONDS, 5);
        // It stands there facing them, and calls them on once it has waited a while (and on, until it is time it looked
        // back at them as it goes).
        const called: {at: number | undefined} = {at: undefined};
        now = liveWhile(helper, surroundings, now,
            Math.ceil(Math.max(LEAD_CALL_INTERVAL_MS, LEAD_GLANCE_INTERVAL_MS) / BEAT_MS) + 3, time => {
                if (LEAD_CALLS.includes(helper.saying))
                    called.at = called.at ?? time;
                return called.at == undefined || time < began + LEAD_GLANCE_INTERVAL_MS;
            });
        expect(called.at! - waitedFrom).toBeGreaterThanOrEqual(LEAD_CALL_INTERVAL_MS);
        expect(helper.at).toEqual(stoodAt);
        expect(faces(helper, ASKED_FROM)).toBe(true);
        expect(helper.talkingWith).toEqual([ASKER]);

        // They come up behind it, and keep up from there on: it goes on, stopping now and then to look back at them.
        const behind = 0.9 * Math.min(LEAD_RESUME_DISTANCE, LEAD_WAIT_DISTANCE);
        const saidBefore = said.length;
        const onward: Vec3[] = [];
        let lookedBack = false;
        feet[ASKER] = {x: helper.at.x - behind, y: 0, z: helper.at.z};
        for (let second = 0; second < 2 * secondsToGo(across(stoodAt, LEAD_TO), LEAD_SPEED) + secondsToSpeak()
            && !LEAD_ARRIVALS.includes(helper.saying); ++second)
        {
            for (let flush = 0; flush < 5; ++flush)
            {
                const before = {...helper.at};
                HelperBehaviorUtil.act(helper, surroundings, FLUSH_SECONDS, now += 1000 * FLUSH_SECONDS);
                onward.push({...helper.at});
                lookedBack ||= helper.path.length > 0 && across(before, helper.at) == 0 && faces(helper, feet[ASKER]);
            }
            feet[ASKER] = {x: helper.at.x - behind, y: 0, z: helper.at.z};
            HelperBehaviorUtil.beat(helper, surroundings, now, false);
        }
        expect(LEAD_ARRIVALS).toContain(helper.saying);
        expect(across(helper.at, LEAD_TO)).toBeLessThanOrEqual(VOXEL_CELL_SIZE);
        expect(lookedBack).toBe(true);
        expect(longestStep(stoodAt, onward)).toBeCloseTo(LEAD_SPEED * FLUSH_SECONDS, 5);
        expect(faces(helper, feet[ASKER])).toBe(true);
        expect(said.slice(saidBefore).some(({text}) => LEAD_CALLS.includes(text))).toBe(false);
    });

    it.skipIf(CANNOT_LEAD)("gives up leading someone who never comes along, once it has been about it long enough, "
        + "wherever it has got to", () => {
        seedRandom(7);
        let now = 100_000;
        const helper = helperAt(HOME, {wanderRadius: 3}, now);
        const {surroundings, said} = sceneOf(helper);
        answerWith(helper, surroundings, {kind: K.Lead, at: LEAD_TO, remark: REMARK}, now);
        const began = now = live(helper, surroundings, now, 1);
        now = liveWhile(helper, surroundings, now, TASK_MS[K.Lead] / BEAT_MS + 2,
            () => HelperBehaviorUtil.getTask(helper) != undefined);
        expect(HelperBehaviorUtil.getTask(helper)).toBeUndefined();
        expect(now - began).toBeGreaterThanOrEqual(TASK_MS[K.Lead]);
        expect(now - began).toBeLessThan(TASK_MS[K.Lead] + 2 * BEAT_MS);
        expect(across(helper.at, LEAD_TO)).toBeGreaterThan(VOXEL_CELL_SIZE);
        expect(said.every(({text}) => text == ANSWER || LEAD_CALLS.includes(text))).toBe(true);
    });

    it("goes up to another helper and has its word with it once near, which the other answers, turned to it, once "
        + "that word is up; keeps to it as it moves off, and is done once it has been about it long enough", () => {
        seedRandom(8);
        let now = 100_000;
        const visitor = helperAt(HOME, {wanderRadius: 3}, now);
        const host = helperAt({x: HOME.x + 10, y: 0, z: HOME.z}, {wanderRadius: 0}, now);
        const mine = sceneOf(visitor, undefined, undefined, [host]);
        const theirs = sceneOf(host, mine.feet, undefined, [visitor]);
        const word = "Hello over there!";
        answerWith(visitor, mine.surroundings, {kind: K.Join, targetId: host.objectId, at: {...host.at}, remark: word},
            now);
        expect(HelperBehaviorUtil.getTask(visitor)).toEqual({kind: K.Join, userID: ASKER, targetId: host.objectId});

        const seen: Vec3[] = [];
        const addressed: string[] = [];
        // Seconds of both their lives, while something holds, up to a most: the one gone up to answers as whoever plays
        // them is told of the word (see HelperAgentUtil).
        const liveBoth = (mostSeconds: number, holds: () => boolean): void => {
            for (let i = 0; i < mostSeconds && holds(); ++i)
            {
                for (let flush = 0; flush < 5; ++flush)
                {
                    now += 1000 * FLUSH_SECONDS;
                    HelperBehaviorUtil.act(visitor, mine.surroundings, FLUSH_SECONDS, now);
                    HelperBehaviorUtil.act(host, theirs.surroundings, FLUSH_SECONDS, now);
                    seen.push({...visitor.at});
                }
                HelperBehaviorUtil.beat(visitor, mine.surroundings, now, false);
                HelperBehaviorUtil.beat(host, theirs.surroundings, now, false);
                const told = HelperBehaviorUtil.takeAddressed(visitor);
                if (told != undefined)
                {
                    addressed.push(told);
                    expect(visitor.saying).toBe(word);
                    HelperBehaviorUtil.answerVisitor(host, theirs.surroundings, visitor.at, now);
                }
            }
        };
        const began = now + BEAT_MS;
        liveBoth(secondsToGo(across(HOME, host.at), FOLLOW_SPEED) + secondsToSpeak() + 2,
            () => !VISIT_REPLIES.includes(host.saying));
        expect(VISIT_REPLIES).toContain(host.saying);
        expect(addressed).toEqual([host.objectId]);
        expect(mine.said.map(({text}) => text)).toEqual([ANSWER, word]);
        // A little way short of it, at its pace about that, each turned to the other.
        expect(across(visitor.at, host.at)).toBeLessThanOrEqual(KEPT_FROM_HELPER + VOXEL_CELL_SIZE);
        expect(across(visitor.at, host.at)).toBeGreaterThanOrEqual(HELPER_SPACE);
        expect(longestStep(HOME, seen)).toBeCloseTo(FOLLOW_SPEED * FLUSH_SECONDS, 5);
        expect(faces(visitor, host.at)).toBe(true);
        expect(faces(host, visitor.at)).toBe(true);

        // The other is put somewhere else, its home with it: it comes after it, with no more to say, until it is as
        // near as it keeps to whoever it keeps to.
        host.home = {x: host.at.x, y: 0, z: host.at.z + 8};
        host.at = {...host.home};
        const isNear = () => across(visitor.at, host.at) <= KEPT_FROM_HELPER + FOLLOW_SLACK;
        expect(isNear()).toBe(false);
        liveBoth(secondsToGo(8, FOLLOW_SPEED) + Math.ceil(TASK_PLAN_INTERVAL_MS / BEAT_MS) + 2,
            () => !isNear() || visitor.path.length > 0 || !faces(visitor, host.at));
        expect(isNear()).toBe(true);
        expect(faces(visitor, host.at)).toBe(true);
        liveBoth(TASK_MS[K.Join] / BEAT_MS + 2, () => HelperBehaviorUtil.getTask(visitor) != undefined);
        expect(HelperBehaviorUtil.getTask(visitor)).toBeUndefined();
        expect(now - began).toBeGreaterThanOrEqual(TASK_MS[K.Join]);
        expect(now - began).toBeLessThan(TASK_MS[K.Join] + 2 * BEAT_MS);
        expect(addressed).toEqual([host.objectId]);
        expect(mine.said.map(({text}) => text)).toEqual([ANSWER, word]);
    });

    it.skipIf(FOLLOW_SLACK < VOXEL_CELL_SIZE)("goes up to a person as near as it comes to anyone it keeps to, and to a "
        + "pet as near as it may, and has its word with each, facing them; and gives it up once they are gone", () => {
        const upright = (pos: Vec3) => new ObjectTransform(pos, {x: 0, y: 0, z: 1}, {x: 1, y: 1, z: 1});
        const person = new AddObjectSignal("room", "bob", "Bob", ObjectTypeConfigMap.getIndexByType("Player"),
            "player-bob", upright({x: FAR_EAST.x, y: FAR_EAST.y + 0.5 * PLAYER_HEIGHT, z: FAR_EAST.z}), {});
        const pet = new AddObjectSignal("room", "bob", "Bob", ObjectTypeConfigMap.getIndexByType("Pet"), "pet-of-bob",
            upright(PetBodyUtil.getStandingPos(FAR_EAST)), {});
        for (const {target, feet, keep} of [
            {target: person, feet: {[ASKER]: ASKED_FROM, bob: FAR_EAST}, keep: KEPT_FROM_PERSON},
            {target: pet, feet: {[ASKER]: ASKED_FROM}, keep: JOIN_DISTANCE}])
        {
            seedRandom(9);
            let now = 100_000;
            const helper = helperAt(HOME, {wanderRadius: 3}, now);
            const {surroundings, said} = sceneOf(helper, feet, openGrid(), [], [target]);
            answerWith(helper, surroundings, {kind: K.Join, targetId: target.objectId, at: FAR_EAST, remark: REMARK},
                now);
            const seen: Vec3[] = [];
            now = liveWhile(helper, surroundings, now, secondsToGo(across(HOME, FAR_EAST), FOLLOW_SPEED)
                + secondsToSpeak(), () => helper.saying != REMARK, seen);
            expect(said.map(({text}) => text)).toEqual([ANSWER, REMARK]);
            expect(HelperBehaviorUtil.takeAddressed(helper)).toBe(target.objectId);
            expect(HelperBehaviorUtil.takeAddressed(helper)).toBeUndefined();
            expect(across(helper.at, FAR_EAST)).toBeLessThanOrEqual(keep + VOXEL_CELL_SIZE);
            expect(across(helper.at, FAR_EAST)).toBeGreaterThanOrEqual(keep - VOXEL_CELL_SIZE);
            expect(Math.min(...seen.map(at => across(at, FAR_EAST)))).toBe(across(helper.at, FAR_EAST));
            expect(faces(helper, FAR_EAST)).toBe(true);

            delete surroundings.objectById[target.objectId];
            live(helper, surroundings, now, 1);
            expect(HelperBehaviorUtil.getTask(helper)).toBeUndefined();
        }
    });

    it.skipIf(FOLLOW_SLACK < 2 * VOXEL_CELL_SIZE)("follows whoever asked, a little way short of them and never nearer "
        + "than it comes to anyone, at its pace about that; and once it has long enough, excuses itself in words of "
        + "its own or the answer's, and heads home a while after those have been read", () => {
        for (const excuse of ["", "I have to go and water my plants now. Bye!"])
        {
            seedRandom(10);
            let now = 100_000;
            const helper = helperAt(HOME, {wanderRadius: 3}, now);
            const {surroundings, feet, said} = sceneOf(helper);
            answerWith(helper, surroundings, {kind: K.Follow, remark: excuse}, now);
            const began = now = live(helper, surroundings, now, 1);
            // Near them already, it stands, turned to them.
            now = live(helper, surroundings, now, 2);
            expect(helper.at).toEqual(HOME);
            expect(faces(helper, ASKED_FROM)).toBe(true);
            // They go off across the room: it comes after them.
            feet[ASKER] = {x: HOME.x + 14, y: 0, z: HOME.z + 6};
            const seen: Vec3[] = [];
            now = live(helper, surroundings, now, secondsToGo(across(HOME, feet[ASKER]), FOLLOW_SPEED), seen);
            expect(across(helper.at, feet[ASKER])).toBeLessThanOrEqual(KEPT_FROM_PERSON + FOLLOW_SLACK);
            expect(Math.min(...seen.map(at => across(at, feet[ASKER])))).toBeGreaterThanOrEqual(PERSONAL_SPACE - 1e-6);
            expect(longestStep(HOME, seen)).toBeCloseTo(FOLLOW_SPEED * FLUSH_SECONDS, 5);
            expect(faces(helper, feet[ASKER])).toBe(true);

            // Its time up, it says it must go, and is done once that has been read a while.
            now = liveWhile(helper, surroundings, now, TASK_MS[K.Follow] / BEAT_MS + 2,
                time => time < began + TASK_MS[K.Follow]);
            expect(HelperBehaviorUtil.getTask(helper)?.kind).toBe(K.Follow);
            expect(said.map(({text}) => text)).toEqual([ANSWER]);
            const saidAt = now = live(helper, surroundings, now, 1);
            const excusedWith = helper.saying;
            expect((excuse.length > 0) ? [excuse] : FOLLOW_EXCUSES).toContain(excusedWith);
            expect(helper.talkingWith).toEqual([ASKER]);
            now = liveWhile(helper, surroundings, now, Math.ceil((readingMs(excusedWith) + TASK_AFTER_MS) / BEAT_MS) + 2,
                () => HelperBehaviorUtil.getTask(helper) != undefined);
            expect(HelperBehaviorUtil.getTask(helper)).toBeUndefined();
            expect(now - saidAt).toBeGreaterThanOrEqual(readingMs(excusedWith) + TASK_AFTER_MS);
            const away = across(helper.at, HOME);
            liveWhile(helper, surroundings, now, Math.ceil(WANDER_STAY_MS[1] / BEAT_MS) + secondsToGo(away, WALK_SPEED),
                () => !HelperBehaviorUtil.isSamePlace(helper.at, HOME));
            expect(helper.at).toEqual(HOME);
        }
    });

    // (They are near enough at first to be kept from, and the room has somewhere far enough from them, which is out of
    // the reach it moves off at.)
    it.skipIf(across(HOME, ASKED_FROM) >= AVOID_DISTANCE || AVOID_KEEP > MAX_ROOM_Z - 1 - ASKED_FROM.z
        || AVOID_KEEP < AVOID_DISTANCE)("keeps away from whoever asked: off, once they are near, to somewhere far enough "
        + "from them, there while they keep their distance, and off again as they come after it; until it has kept "
        + "away long enough, with no more to say", () => {
        seedRandom(11);
        let now = 100_000;
        const helper = helperAt(HOME, {wanderRadius: 3}, now);
        const {surroundings, feet, said} = sceneOf(helper);
        answerWith(helper, surroundings, {kind: K.Avoid}, now);
        const began = now = live(helper, surroundings, now, 1);
        const seen: Vec3[] = [];
        now = liveWhile(helper, surroundings, now, secondsToGo(AVOID_KEEP, FOLLOW_SPEED), () => helper.path.length > 0,
            seen);
        expect(across(helper.at, ASKED_FROM)).toBeGreaterThanOrEqual(AVOID_KEEP);
        expect(longestStep(HOME, seen)).toBeCloseTo(FOLLOW_SPEED * FLUSH_SECONDS, 5);
        const stoodAt = {...helper.at};
        now = live(helper, surroundings, now, 5);
        expect(helper.at).toEqual(stoodAt);

        feet[ASKER] = {x: stoodAt.x + 0.5 * AVOID_DISTANCE, y: 0, z: stoodAt.z};
        now = live(helper, surroundings, now, 1 + secondsToGo(2 * AVOID_KEEP, FOLLOW_SPEED));
        expect(across(helper.at, feet[ASKER])).toBeGreaterThanOrEqual(AVOID_KEEP);
        expect(helper.path).toEqual([]);

        now = liveWhile(helper, surroundings, now, TASK_MS[K.Avoid] / BEAT_MS + 2,
            () => HelperBehaviorUtil.getTask(helper) != undefined);
        expect(HelperBehaviorUtil.getTask(helper)).toBeUndefined();
        expect(now - began).toBeGreaterThanOrEqual(TASK_MS[K.Avoid]);
        expect(now - began).toBeLessThan(TASK_MS[K.Avoid] + 2 * BEAT_MS);
        expect(said.map(({text}) => text)).toEqual([ANSWER]);
    });

    // (Its hops are over within the longest a hop may last.)
    it.skipIf(TASK_HOPS * HOP_MS >= TASK_MS[K.Hop])("hops where it stands, facing whoever asked, for as long as its "
        + "hops take, and is done", () => {
        seedRandom(12);
        let now = 100_000;
        const helper = helperAt(HOME, {wanderRadius: 3}, now);
        const {surroundings} = sceneOf(helper);
        answerWith(helper, surroundings, {kind: K.Hop}, now);
        now = live(helper, surroundings, now, 1);
        expect(helper.lift).toBe(0);
        // Each flush a moment of it, as a browser's are, with a beat each second.
        const flushMs = 50;
        const lifts: number[] = [];
        while (HelperBehaviorUtil.getTask(helper) != undefined && lifts.length * flushMs < 2 * TASK_HOPS * HOP_MS)
        {
            now += flushMs;
            HelperBehaviorUtil.act(helper, surroundings, flushMs / 1000, now);
            lifts.push(helper.lift);
            expect(HelperBehaviorUtil.getShownAt(helper)).toEqual({...HOME, y: HOME.y + helper.lift});
            if (lifts.length * flushMs % BEAT_MS == 0)
                HelperBehaviorUtil.beat(helper, surroundings, now, false);
        }
        expect(HelperBehaviorUtil.getTask(helper)).toBeUndefined();
        expect((lifts.length - 1) * flushMs).toBeGreaterThanOrEqual(TASK_HOPS * HOP_MS);
        expect((lifts.length - 1) * flushMs).toBeLessThan(TASK_HOPS * HOP_MS + flushMs);
        expect(Math.max(...lifts)).toBeLessThanOrEqual(HOP_HEIGHT + 1e-9);
        expect(Math.max(...lifts)).toBeGreaterThan(0.5 * HOP_HEIGHT);
        expect(Math.min(...lifts)).toBe(0);
        expect(helper.lift).toBe(0);
        expect(helper.at).toEqual(HOME);
        expect(faces(helper, ASKED_FROM)).toBe(true);
    });

    // (Whoever asked stands clear of where it runs, and of the space its ways keep from people; in the room.)
    const RUN_HOME: Vec3 = {x: 16, y: 0, z: 16};
    const RUN_ASKED_FROM: Vec3 = {x: RUN_HOME.x, y: 0, z: RUN_HOME.z - (RUN_RADIUS + PLANNED_SPACE + 1)};
    it.skipIf(RUN_ASKED_FROM.z < 1)("runs about from place to place near where it began, on its floor, at a run, until "
        + "it has long enough and the run it is on is done, with no more to say", () => {
        seedRandom(13);
        let now = 100_000;
        const helper = helperAt(RUN_HOME, {wanderRadius: 3}, now);
        const {surroundings, said} = sceneOf(helper, {[ASKER]: RUN_ASKED_FROM});
        answerWith(helper, surroundings, {kind: K.RunAbout}, now);
        const began = now = live(helper, surroundings, now, 1);
        const seen: Vec3[] = [];
        const ends: Vec3[] = [helper.path[helper.path.length - 1]];
        const longestRunMs = BEAT_MS * secondsToGo(3 * RUN_RADIUS, RUN_SPEED);
        while (HelperBehaviorUtil.getTask(helper) != undefined && now < began + TASK_MS[K.RunAbout] + longestRunMs)
        {
            for (let flush = 0; flush < 5; ++flush)
            {
                HelperBehaviorUtil.act(helper, surroundings, FLUSH_SECONDS, now += 1000 * FLUSH_SECONDS);
                seen.push({...helper.at});
                const end = helper.path[helper.path.length - 1];
                if (end != undefined && !HelperBehaviorUtil.isSamePlace(end, ends[ends.length - 1]))
                    ends.push(end);
            }
            HelperBehaviorUtil.beat(helper, surroundings, now, false);
        }
        expect(HelperBehaviorUtil.getTask(helper)).toBeUndefined();
        expect(now - began).toBeGreaterThanOrEqual(TASK_MS[K.RunAbout]);
        expect(ends.length).toBeGreaterThan(1);
        for (const end of ends)
            expect(across(end, RUN_HOME)).toBeLessThanOrEqual(RUN_RADIUS);
        // (A way between two places that near runs no farther off than either, east or south.)
        for (const at of seen)
        {
            expect(Math.max(Math.abs(at.x - RUN_HOME.x), Math.abs(at.z - RUN_HOME.z))).toBeLessThanOrEqual(RUN_RADIUS);
            expect(at.y).toBe(RUN_HOME.y);
        }
        expect(longestStep(RUN_HOME, seen)).toBeCloseTo(RUN_SPEED * FLUSH_SECONDS, 5);
        expect(said.map(({text}) => text)).toEqual([ANSWER]);
    });

    it("takes up nothing that would take it off its post if it never wanders, but a hop; nothing while an admin holds "
        + "it; and nothing it knows no way of", () => {
        const now = 100_000;
        const post = helperAt(HOME, {wanderRadius: 0}, now);
        const atPost = sceneOf(post);
        expect(HelperBehaviorUtil.walksOff(post)).toBe(false);
        for (const kind of [K.Go, K.Lead, K.Join, K.Follow, K.Avoid, K.RunAbout])
        {
            expect(answerWith(post, atPost.surroundings, {kind, at: FAR_EAST}, now)).toBe(false);
            expect(HelperBehaviorUtil.getTask(post)).toBeUndefined();
        }
        expect(answerWith(post, atPost.surroundings, {kind: K.Hop}, now)).toBe(true);
        expect(HelperBehaviorUtil.getTask(post)?.kind).toBe(K.Hop);

        const helper = helperAt(HOME, {wanderRadius: 3}, now);
        const {surroundings, hold} = sceneOf(helper);
        expect(HelperBehaviorUtil.walksOff(helper)).toBe(true);
        expect(answerWith(helper, surroundings, {kind: Math.max(...Object.values(K)) + 1, at: FAR_EAST}, now)).toBe(false);
        hold.held = true;
        for (const kind of Object.values(K).filter(kind => kind != K.Stop))
        {
            expect(answerWith(helper, surroundings, {kind, at: FAR_EAST}, now)).toBe(false);
            expect(HelperBehaviorUtil.getTask(helper)).toBeUndefined();
        }
    });

    it("gives up what an answer set it about for what another answer does, or for nothing", () => {
        seedRandom(14);
        let now = 100_000;
        const helper = helperAt(HOME, {wanderRadius: 3}, now);
        const {surroundings, said} = sceneOf(helper);
        answerWith(helper, surroundings, {kind: K.Go, at: {x: HOME.x + 24, y: 0, z: HOME.z}, remark: REMARK}, now);
        now = live(helper, surroundings, now, 3);
        expect(helper.path.length).toBeGreaterThan(0);
        // Another answer has it hop instead, where it has got to.
        expect(answerWith(helper, surroundings, {kind: K.Hop}, now)).toBe(true);
        expect(HelperBehaviorUtil.getTask(helper)?.kind).toBe(K.Hop);
        expect(helper.path).toEqual([]);
        const stoodAt = {...helper.at};
        now = live(helper, surroundings, now, 1);
        expect(helper.at).toEqual(stoodAt);
        // And one that has it stop leaves it about nothing, down on its floor.
        HelperBehaviorUtil.act(helper, surroundings, FLUSH_SECONDS / 2, now += 500 * FLUSH_SECONDS);
        expect(answerWith(helper, surroundings, {kind: K.Stop}, now)).toBe(true);
        expect(HelperBehaviorUtil.getTask(helper)).toBeUndefined();
        expect(helper.lift).toBe(0);
        live(helper, surroundings, now, secondsToSpeak() + Math.ceil(readingMs(ANSWER) / BEAT_MS));
        expect(said.some(({text}) => text == REMARK)).toBe(false);
    });

    it("gives it up when an admin holds it, when nobody is left in its room, and when whoever it leads, follows or "
        + "keeps from is gone; but goes on to a place while anyone else is there", () => {
        // About something, two seconds on, with someone else in its room too.
        const start = (kind: ChatTaskKind) => {
            seedRandom(15);
            const helper = helperAt(HOME, {wanderRadius: 3}, 100_000);
            const scene = sceneOf(helper, {[ASKER]: ASKED_FROM, bob: BOB});
            answerWith(helper, scene.surroundings, {kind, at: FAR_EAST, remark: REMARK}, 100_000);
            const now = live(helper, scene.surroundings, 100_000, 2);
            expect(HelperBehaviorUtil.getTask(helper)?.kind).toBe(kind);
            return {helper, ...scene, now};
        };
        const held = start(K.Go);
        held.hold.held = true;
        live(held.helper, held.surroundings, held.now, 1);
        expect(HelperBehaviorUtil.getTask(held.helper)).toBeUndefined();
        expect(held.helper.path).toEqual([]);

        const alone = start(K.Go);
        delete alone.feet[ASKER];
        delete alone.feet.bob;
        live(alone.helper, alone.surroundings, alone.now, 1);
        expect(HelperBehaviorUtil.getTask(alone.helper)).toBeUndefined();

        for (const kind of [K.Lead, K.Follow, K.Avoid])
        {
            const left = start(kind);
            delete left.feet[ASKER];
            live(left.helper, left.surroundings, left.now, 1);
            expect(HelperBehaviorUtil.getTask(left.helper)).toBeUndefined();
        }
        const going = start(K.Go);
        delete going.feet[ASKER];
        liveWhile(going.helper, going.surroundings, going.now, secondsToGo(across(HOME, FAR_EAST), WALK_SPEED)
            + secondsToSpeak(), () => going.helper.saying != REMARK);
        expect(going.said[going.said.length - 1].text).toBe(REMARK);
        expect(across(going.helper.at, FAR_EAST)).toBeLessThanOrEqual(VOXEL_CELL_SIZE);
    });

    it("stands by while it thinks of an answer to someone, or someone types it a line, and goes on with it after", () => {
        seedRandom(16);
        let now = 100_000;
        const helper = helperAt(HOME, {wanderRadius: 3}, now);
        const {surroundings} = sceneOf(helper, {[ASKER]: ASKED_FROM, bob: BOB});
        const place: Vec3 = {x: HOME.x + 24, y: 0, z: HOME.z};
        answerWith(helper, surroundings, {kind: K.Go, at: place, remark: REMARK}, now);
        now = live(helper, surroundings, now, 3);
        expect(across(helper.at, HOME)).toBeGreaterThan(0);

        HelperBehaviorUtil.startAnswering(helper, surroundings, "bob", now);
        let stoodAt = {...helper.at};
        now = live(helper, surroundings, now, 3);
        expect(helper.at).toEqual(stoodAt);
        expect(HelperBehaviorUtil.getTask(helper)?.kind).toBe(K.Go);
        HelperBehaviorUtil.stopAnswering(helper, surroundings);
        now = live(helper, surroundings, now, 2);
        expect(across(helper.at, stoodAt)).toBeGreaterThan(0);

        HelperBehaviorUtil.waitFor(helper, "bob", now);
        stoodAt = {...helper.at};
        for (let second = 0; second < 3; ++second)
        {
            now = live(helper, surroundings, now, 1);
            HelperBehaviorUtil.waitFor(helper, "bob", now);
        }
        expect(helper.at).toEqual(stoodAt);
        expect(HelperBehaviorUtil.getTask(helper)?.kind).toBe(K.Go);
        HelperBehaviorUtil.waitFor(helper, undefined, now);
        liveWhile(helper, surroundings, now, secondsToGo(across(HOME, place), WALK_SPEED) + secondsToSpeak(),
            () => helper.saying != REMARK);
        expect(helper.saying).toBe(REMARK);
        expect(across(helper.at, place)).toBeLessThanOrEqual(VOXEL_CELL_SIZE);
    });
});

describe("the face on a helper's screen", () => {
    const E = FaceExpressionEnumMap;
    const K = ChatTaskKindEnumMap;
    const HOME: Vec3 = {x: 2, y: 0, z: 16};
    const ASKER = "alice";
    // Whoever asked, a few steps north of home, beyond the space it keeps from people.
    const ASKED_FROM: Vec3 = {x: HOME.x, y: 0, z: HOME.z - (PERSONAL_SPACE + 1)};

    // Where it is played, with whoever asked there, and every face it is shown with, in turn.
    function sceneOf(helper: HelperBehavior, voxels: Voxel[] = openGrid(), objects: AddObjectSignal[] = []):
        {surroundings: HelperSurroundings, shown: FaceExpression[]}
    {
        const shown: FaceExpression[] = [];
        const middle = {x: ASKED_FROM.x, y: ASKED_FROM.y + 0.5 * PLAYER_HEIGHT, z: ASKED_FROM.z};
        const surroundings: HelperSurroundings = {...around(voxels, [ASKED_FROM], [], objects),
            getPerson: (userID: string) => (userID == ASKER) ? {...middle} : undefined,
            showFace: () => shown.push(helper.face)};
        return {surroundings, shown};
    }

    // A beat at each moment given, kept from wandering off.
    function beatAt(helper: HelperBehavior, surroundings: HelperSurroundings, ...moments: number[]): void
    {
        for (const now of moments)
            HelperBehaviorUtil.beat(helper, surroundings, now, true);
    }

    // Its answer to whoever asked, said with a face or none, and what it sets it about, if anything: whether it took
    // that up.
    function answerWith(helper: HelperBehavior, surroundings: HelperSurroundings, text: string,
        face: FaceExpression | undefined, kind: ChatTaskKind | undefined, now: number): boolean
    {
        HelperBehaviorUtil.startAnswering(helper, surroundings, ASKER, now);
        const taken = (kind == undefined) ? false : HelperBehaviorUtil.startTask(helper, surroundings,
            {kind, targetId: "", at: undefined, remark: ""}, ASKER, now);
        HelperBehaviorUtil.sayAnswer(helper, text, [ASKER], now, face);
        HelperBehaviorUtil.stopAnswering(helper, surroundings);
        return taken;
    }

    it("shows the face a line of its own is said with from when its bubble is up until a while after it has been read, "
        + "and none in particular then", () => {
        const helper = helperAt(HOME, {wanderRadius: 0});
        const {surroundings, shown} = sceneOf(helper);
        const now = 100_000;
        HelperBehaviorUtil.say(helper, "Hi Alice, welcome!", [ASKER], now, E.Happy);
        expect(helper.face).toBe(E.Neutral);
        beatAt(helper, surroundings, now);
        expect(helper.saying).toBe("Hi Alice, welcome!");
        expect(helper.face).toBe(E.Happy);
        const readAt = helper.nextBubbleAt;
        beatAt(helper, surroundings, readAt + FEELING_LINGER_MS - 1);
        expect(helper.face).toBe(E.Happy);
        beatAt(helper, surroundings, readAt + FEELING_LINGER_MS);
        expect(helper.face).toBe(E.Neutral);
        expect(shown).toEqual([E.Happy, E.Neutral]);
    });

    it("shows itself thinking of an answer, then the face the answer is said with; and an answer said with none shows "
        + "none", () => {
        const helper = helperAt(HOME, {wanderRadius: 0});
        const {surroundings, shown} = sceneOf(helper);
        let now = 100_000;
        answerWith(helper, surroundings, "Oh no, I'm sorry to hear that.", E.Sad, undefined, now);
        expect(helper.face).toBe(E.Thinking);
        beatAt(helper, surroundings, now);
        expect(helper.face).toBe(E.Sad);

        now = helper.nextBubbleAt;
        HelperBehaviorUtil.startAnswering(helper, surroundings, ASKER, now);
        expect(helper.face).toBe(E.Thinking);
        HelperBehaviorUtil.sayAnswer(helper, "The door is over there.", [ASKER], now);
        HelperBehaviorUtil.stopAnswering(helper, surroundings);
        beatAt(helper, surroundings, now);
        expect(helper.saying).toBe("The door is over there.");
        expect(helper.face).toBe(E.Neutral);
        expect(shown).toEqual([E.Thinking, E.Sad, E.Thinking, E.Neutral]);
    });

    it("keeps the face its answer is said with for as long as what that answer set it about, and is glad as it hops "
        + "with no face given", () => {
        const helper = helperAt(HOME, {wanderRadius: 10});
        const {surroundings} = sceneOf(helper);
        let now = 100_000;
        expect(answerWith(helper, surroundings, "Fine, I'll keep my distance.", E.Sad, K.Avoid, now)).toBe(true);
        beatAt(helper, surroundings, now);
        expect(helper.face).toBe(E.Sad);
        // Its words long read, while it still keeps away.
        now = helper.feeling!.until;
        beatAt(helper, surroundings, now);
        expect(HelperBehaviorUtil.getTask(helper)?.kind).toBe(K.Avoid);
        expect(helper.face).toBe(E.Sad);
        HelperBehaviorUtil.startTask(helper, surroundings, {kind: K.Stop, targetId: "", at: undefined, remark: ""},
            ASKER, now);
        beatAt(helper, surroundings, now);
        expect(helper.face).toBe(E.Neutral);

        now += 1000;
        expect(answerWith(helper, surroundings, "Hop hop!", undefined, K.Hop, now)).toBe(true);
        beatAt(helper, surroundings, now);
        expect(helper.saying).toBe("Hop hop!");
        expect(helper.face).toBe(E.Happy);
        HelperBehaviorUtil.startTask(helper, surroundings, {kind: K.Stop, targetId: "", at: undefined, remark: ""},
            ASKER, now);
        beatAt(helper, surroundings, now);
        expect(helper.face).toBe(E.Neutral);
    });

    it("says its remark on what it goes to look at with the face given, once it is there", () => {
        const helper = helperAt({x: 16, y: 0, z: 14}, {wanderRadius: 4, anchoredToHome: false});
        Object.assign(helper, {nextSightAt: 0, nextWanderAt: 0});
        const {surroundings} = sceneOf(helper, wallGrid(), [canvasAt(16)]);
        const remark = "What a lovely picture!";
        let now = 100_000;
        const [sight] = HelperBehaviorUtil.findSights(helper, surroundings);
        HelperBehaviorUtil.startSight(helper, surroundings, sight, remark, now, E.Loving);
        for (let second = 0; second < 30 && helper.saying != remark; ++second)
        {
            expect(helper.face).toBe(E.Neutral);
            now = live(helper, surroundings, now, 1);
        }
        expect(helper.saying).toBe(remark);
        expect(helper.face).toBe(E.Loving);
    });

    it("shows none in particular once it falls silent, whatever it showed", () => {
        const helper = helperAt(HOME, {wanderRadius: 0});
        const {surroundings, shown} = sceneOf(helper);
        HelperBehaviorUtil.say(helper, "Ha, good one!", [ASKER], 100_000, E.Laughing);
        beatAt(helper, surroundings, 100_000);
        HelperBehaviorUtil.fallSilent(helper, surroundings);
        expect(helper.face).toBe(E.Neutral);
        expect(shown).toEqual([E.Laughing, E.Neutral]);
    });
});
