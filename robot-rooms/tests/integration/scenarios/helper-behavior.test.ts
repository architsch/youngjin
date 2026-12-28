/**
 * How a helper wanders wherever it is played (HelperBehaviorUtil), driven directly over a grid built for each case,
 * with whoever plays it stood in for.
 */
import { describe, it, expect } from "vitest";
import { seedRandom } from "../helpers/randomDraws";
import HelperBehaviorUtil, { APPROACH_FROM, BUBBLE_CLEARED_AFTER_MS, BUBBLE_MS_PER_CHAR, BUBBLE_NOTICE_MS, HEARING_DISTANCE,
    KEPT_FROM_PERSON, LEAD_ARRIVALS,
    LEAD_RESUME_DISTANCE, LEAD_SPEED, LEAD_WAIT_DISTANCE,
    MIN_BUBBLE_MS, PERSONAL_SPACE, SAME_FLOOR_HEIGHT, STAY_AFTER_TALK_MS, TASK_QUIET_MS, TELL_CLOSED_LINES, TELL_LOST_LINES,
    TELL_NAME_SLOT, WALK_SPEED } from "../../../src/shared/object/util/helperBehaviorUtil";
import { TELL_MAX_WAY, TELL_NEAR_DISTANCE } from "../../../src/shared/object/util/chatTellUtil";
import ChatTask from "../../../src/shared/object/types/chatTask";
import { ChatTaskKind, ChatTaskKindEnumMap } from "../../../src/shared/object/types/chatTaskKind";
import BehaviorPrefsUtil from "../../../src/shared/object/util/behaviorPrefsUtil";
import BehaviorPrefs from "../../../src/shared/object/types/behaviorPrefs";
import HelperBehavior from "../../../src/shared/object/types/helperBehavior";
import HelperSurroundings from "../../../src/shared/object/types/helperSurroundings";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import { SpeakerActivity, SpeakerActivityEnumMap } from "../../../src/shared/object/types/speakerActivity";
import { PLAYER_HEIGHT,
    PLAYER_RADIUS_XZ } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import VoxelGrid from "../../../src/shared/voxel/types/voxelGrid";
import Voxel from "../../../src/shared/voxel/types/voxel";
import VoxelPathUtil from "../../../src/shared/voxel/util/voxelPathUtil";
import AdminPrefsUtil from "../../../src/shared/object/util/adminPrefsUtil";
import FacedPlayerUtil, { FACED_PLAYER_DEGREES,
    FACED_PLAYER_DISTANCE } from "../../../src/shared/object/util/facedPlayerUtil";
import NpcFacingUtil, { FACING_TIE_DEGREES, VIEW_DEGREES } from "../../../src/shared/object/util/npcFacingUtil";
import { PET_HITBOX_WIDTH } from "../../../src/shared/graphics/mesh/composition/types/compositionConstants/petCompositionConstants";
import Vec3 from "../../../src/shared/math/types/vec3";
import { MAX_ROOM_X, NUM_VOXEL_COLS,
    VOXEL_CELL_SIZE } from "../../../src/shared/system/sharedConstants";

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
        getPerson: () => undefined, getOnlookers: () => [], getOtherHelpers: () => others, hasLinesWaiting: () => false,
        isHeld: () => false, showAt: () => {}, showFacing: () => {}, showSaying: () => {}, showThinking: () => {}};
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
});

// How many degrees off the way someone faces a body this far from them, wide as a player or a pet, clearly isn't faced: even
// the nearest part of it is farther off than one as good as faced may be.
function getClearlyAside(distance: number): number
{
    const halfWidth = Math.max(PLAYER_RADIUS_XZ, 0.5 * PET_HITBOX_WIDTH);
    return Math.ceil(Math.asin(Math.min(1, halfWidth / distance)) * 180 / Math.PI + FACING_TIE_DEGREES) + 1;
}

// Whether it faces a place, as nearly as it is shown turned.
function faces(helper: HelperBehavior, feet: Vec3): boolean
{
    return Math.abs(NpcFacingUtil.getTurn(helper.facing,
        NpcFacingUtil.getDegrees({x: feet.x - helper.at.x, y: 0, z: feet.z - helper.at.z}))) < 2;
}

// (Each place lies this far inside or outside an edge, in whole degrees as facings are told.)
describe.skipIf(FACED_PLAYER_DISTANCE - 0.1 < PLAYER_RADIUS_XZ || FACED_PLAYER_DEGREES < 2 || FACED_PLAYER_DEGREES + 2 > 180)(
    "the player whom another faces, and so may be talking with", () => {
    const AT: Vec3 = {x: 16, y: 0.5 * PLAYER_HEIGHT, z: 16};
    const FACING_DEGREES = 70;
    const NEAR = FACED_PLAYER_DISTANCE - 0.1;

    function objectAt(objectId: string, type: string, pos: Vec3, ghostMode: boolean = false,
        activity: SpeakerActivity = SpeakerActivityEnumMap.None): AddObjectSignal
    {
        // A player's transform points behind it.
        const facing = NpcFacingUtil.getDir(FACING_DEGREES);
        return new AddObjectSignal("a-room", objectId, objectId, ObjectTypeConfigMap.getIndexByType(type), objectId,
            new ObjectTransform({...pos}, {x: -facing.x, y: 0, z: -facing.z}, {x: 1, y: 1, z: 1}),
            {[ObjectMetadataKeyEnumMap.AdminPrefs]: new EncodableByteString(AdminPrefsUtil.encode({ghostMode})),
                [ObjectMetadataKeyEnumMap.Activity]: new EncodableByteString(activity)});
    }

    // A place this far from the speaker, so many degrees clockwise off the way they face, and so much higher.
    function placeOff(distance: number, degrees: number, higher: number = 0): Vec3
    {
        const way = NpcFacingUtil.getDir(FACING_DEGREES + degrees);
        return {x: AT.x + distance * way.x, y: AT.y + higher, z: AT.z + distance * way.z};
    }

    function findAmong(...others: AddObjectSignal[]): string | undefined
    {
        const all = [objectAt("speaker", "Player", AT), ...others];
        return FacedPlayerUtil.find(Object.fromEntries(all.map(obj => [obj.objectId, obj])), "speaker")?.objectId;
    }

    it("is another player close by in front of them, a few steps up or down too", () => {
        for (const place of [placeOff(NEAR, 0), placeOff(NEAR, FACED_PLAYER_DEGREES - 2),
            placeOff(NEAR, -FACED_PLAYER_DEGREES + 2), placeOff(NEAR, 0, PLAYER_HEIGHT - 0.1),
            placeOff(NEAR, 0, 0.1 - PLAYER_HEIGHT)])
        {
            expect(findAmong(objectAt("other", "Player", place)), JSON.stringify(place)).toBe("other");
        }
    });

    it("is nobody farther off, off to their side, behind them, on another storey or standing where they stand, nor a "
        + "ghost or an NPC", () => {
        expect(findAmong()).toBeUndefined();
        for (const place of [placeOff(FACED_PLAYER_DISTANCE + 0.1, 0), placeOff(NEAR, FACED_PLAYER_DEGREES + 2),
            placeOff(NEAR, -FACED_PLAYER_DEGREES - 2), placeOff(NEAR, 180), placeOff(NEAR, 0, PLAYER_HEIGHT + 0.1), AT])
        {
            expect(findAmong(objectAt("other", "Player", place)), JSON.stringify(place)).toBeUndefined();
        }
        expect(findAmong(objectAt("ghost", "Player", placeOff(NEAR, 0), true))).toBeUndefined();
        expect(findAmong(objectAt("npc", "Npc", placeOff(NEAR, 0)))).toBeUndefined();
    });
});

describe("whom a line is for, of a helper and a pet before whoever says it", () => {
    const FACING_DEGREES = 90;
    const FEET: Vec3 = {x: 16, y: 0, z: 16};
    const NEAR = 0.5 * HEARING_DISTANCE;
    const FAR = 0.9 * HEARING_DISTANCE;
    const ASIDE = getClearlyAside(NEAR);
    const OUT_OF_VIEW = VIEW_DEGREES + 2;

    const middleOf = (feet: Vec3): Vec3 => ({...feet, y: feet.y + 0.5 * PLAYER_HEIGHT});

    // How far off each stands, and how many degrees clockwise off the way faced.
    type Place = [distance: number, degrees: number];
    const AHEAD: Place = [NEAR, 0];
    const FARTHER: Place = [FAR, 0];
    const LEFT: Place = [NEAR, -ASIDE];
    const RIGHT: Place = [NEAR, ASIDE];
    const SCENES: {[about: string]: {helper: Place, pet: Place, heardBy: string[]}} = {
        "a pet in front of a helper": {pet: AHEAD, helper: FARTHER, heardBy: ["helper", "pet"]},
        "a pet right behind a helper": {helper: AHEAD, pet: FARTHER, heardBy: ["helper", "pet"]},
        "a pet ahead, a helper aside": {pet: AHEAD, helper: LEFT, heardBy: ["helper", "pet"]},
        "a helper ahead, a pet aside": {helper: AHEAD, pet: RIGHT, heardBy: ["helper"]},
        "a pet ahead, a helper out of view": {pet: AHEAD, helper: [NEAR, OUT_OF_VIEW], heardBy: ["pet"]},
    };

    const placeAt = ([distance, degrees]: Place): Vec3 => {
        const way = NpcFacingUtil.getDir(FACING_DEGREES + degrees);
        return {x: FEET.x + distance * way.x, y: FEET.y, z: FEET.z + distance * way.z};
    };
    const isInMiddle = (place: Place): boolean =>
        NpcFacingUtil.isCentered(FEET, NpcFacingUtil.getDir(FACING_DEGREES), placeAt(place), VIEW_DEGREES);

    it.skipIf(ASIDE > VIEW_DEGREES || OUT_OF_VIEW > 180)("is the helper they face, whatever pet is more in front of them, "
        + "and the pet they face, unless they face that helper clearly more directly", () => {
        for (const [about, {helper, pet, heardBy}] of Object.entries(SCENES))
        {
            const picked = HelperBehaviorUtil.pickListener([helperAt(placeAt(helper), {})], "hello", middleOf(FEET),
                NpcFacingUtil.getDir(FACING_DEGREES), VIEW_DEGREES, {named: undefined, hearing: [{objectId: "pet", name: "",
                    at: placeAt(pet)}], waiting: undefined}, undefined);
            expect([...(picked.helper == undefined) ? [] : ["helper"], ...(picked.pet == undefined) ? [] : ["pet"]], about)
                .toEqual(heardBy);
        }
    });

    // As far off the way faced as one still in view may be.
    const AT_EDGE: Place = [NEAR, VIEW_DEGREES - 1];
    it.skipIf(!isInMiddle(LEFT) || isInMiddle(AT_EDGE) || AT_EDGE[1] < ASIDE)("is the helper and the pet they are talking "
        + "with, whichever others step in front of them, until they turn away from those", () => {
        for (const [place, heardBy] of [[LEFT, "mine"], [AT_EDGE, "other"]] as [Place, string][])
        {
            const helpers = [{...helperAt(placeAt(AHEAD), {}), objectId: "other-helper"},
                {...helperAt(placeAt(place), {}), objectId: "mine-helper"}];
            const hearing = [{objectId: "other-pet", name: "", at: placeAt(AHEAD)},
                {objectId: "mine-pet", name: "", at: placeAt(place)}];
            const {helper, pet} = HelperBehaviorUtil.pickListener(helpers, "hello", middleOf(FEET),
                NpcFacingUtil.getDir(FACING_DEGREES), VIEW_DEGREES, {named: undefined, hearing, waiting: undefined},
                {objectIds: ["mine-helper", "mine-pet"], at: 0});
            expect([helper?.objectId, pet?.objectId]).toEqual([`${heardBy}-helper`, `${heardBy}-pet`]);
        }
    });
});

describe("helpers with words of theirs up", () => {
    const HOME: Vec3 = {x: 16, y: 0, z: 16};
    // What a newcomer is told, bubble by bubble: the last stays up longer than it stays put after a talk.
    const WORDS = ["Hi Alice, welcome to Robot Rooms!", "Have a look around. ".repeat(
        1 + Math.ceil(Math.max(0, STAY_AFTER_TALK_MS - BUBBLE_CLEARED_AFTER_MS) / (20 * BUBBLE_MS_PER_CHAR)))];

    // Where it is played, with Alice alone there, wherever she has gone.
    function withAlice(alice: {at: Vec3}): HelperSurroundings
    {
        const middle = () => ({x: alice.at.x, y: alice.at.y + 0.5 * PLAYER_HEIGHT, z: alice.at.z});
        return {...around(openGrid()), getPeople: () => [middle()],
            getPerson: (userID: string) => (userID == "alice") ? middle() : undefined};
    }

    // Lives on for as long as its words are up, which it stands still for, facing her; the moment they are down.
    function standWhileUp(helper: HelperBehavior, surroundings: HelperSurroundings, alice: {at: Vec3}, from: number,
        about: string): number
    {
        const stoodAt = {...helper.at};
        let now = from;
        while (helper.saying.length > 0)
        {
            const seen: Vec3[] = [];
            now = live(helper, surroundings, now, 1, seen);
            expect(seen.every(at => HelperBehaviorUtil.isSamePlace(at, stoodAt)), `${about}: still`).toBe(true);
            expect(faces(helper, alice.at), `${about}: facing her`).toBe(true);
        }
        return now;
    }

    it("stands where it is for as long as they are up, wherever it was going or due to go, facing whom they are for "
        + "wherever they go, and goes on once they are down", () => {
        const scenes: {[about: string]: (surroundings: HelperSurroundings) => HelperBehavior} = {
            "on its way somewhere": surroundings => {
                const helper = helperAt(HOME, {wanderRadius: 15});
                wanderNow(helper, surroundings, 0);
                HelperBehaviorUtil.act(helper, surroundings, 0.2, 0);
                expect(helper.path.length).toBeGreaterThan(0);
                return helper;
            },
            "due to head home": () => headingHome(HOME, {x: HOME.x + 5, y: 0, z: HOME.z}, {wanderRadius: 15}),
            "due to wander off": () => {
                const helper = helperAt(HOME, {wanderRadius: 15});
                helper.nextWanderAt = 0;
                return helper;
            },
        };
        seedRandom(5);
        for (const [about, set] of Object.entries(scenes))
        {
            const alice = {at: {x: HOME.x, y: 0, z: HOME.z + PERSONAL_SPACE + 1}};
            const surroundings = withAlice(alice);
            const helper = set(surroundings);
            for (const words of WORDS)
                HelperBehaviorUtil.say(helper, words, ["alice"], 0);
            HelperBehaviorUtil.beat(helper, surroundings, 0, false);
            expect(helper.saying, about).toBe(WORDS[0]);
            const stoodAt = {...helper.at};
            // She walks off out of its earshot as it speaks.
            alice.at = {x: HOME.x - HEARING_DISTANCE - 2, y: 0, z: HOME.z + 2};
            const now = standWhileUp(helper, surroundings, alice, 0, about);

            const after: Vec3[] = [];
            live(helper, surroundings, now, Math.ceil(STAY_AFTER_TALK_MS / 1000) + 2, after);
            expect(after.some(at => !HelperBehaviorUtil.isSamePlace(at, stoodAt)), `${about}: gone on`).toBe(true);
        }
    });

    it("comes up to someone it answers from farther off before it says its answer, and says it standing there", () => {
        const from = Math.max(APPROACH_FROM, KEPT_FROM_PERSON) + 3;
        const alice = {at: {x: HOME.x, y: 0, z: HOME.z + from}};
        const surroundings = withAlice(alice);
        const helper = helperAt(HOME, {wanderRadius: from});
        HelperBehaviorUtil.startAnswering(helper, surroundings, "alice", 0);
        HelperBehaviorUtil.meet(helper, surroundings, "alice", 0);
        HelperBehaviorUtil.sayAnswer(helper, "Hello, here I am!", ["alice"], 0);
        HelperBehaviorUtil.stopAnswering(helper, surroundings);
        expect(helper.path.length).toBeGreaterThan(0);

        let now = 0;
        for (let second = 0; second < Math.ceil(from / WALK_SPEED) + 2 && helper.saying.length == 0; ++second)
            now = live(helper, surroundings, now, 1);
        expect(helper.saying).toBe("Hello, here I am!");
        expect(across(helper.at, alice.at)).toBeLessThanOrEqual(KEPT_FROM_PERSON + 2 * VOXEL_CELL_SIZE);
        standWhileUp(helper, surroundings, alice, now, "answering");
    });
});

describe("helpers about what an answer of theirs set them on", () => {
    const K = ChatTaskKindEnumMap;
    const ASKER = "alice";
    const HOME: Vec3 = {x: 2, y: 0, z: 16};
    // Whoever asked, a few steps north of home, just outside the space kept from people: nowhere it goes from home in
    // these scenes, east or south, brings it nearer them.
    const ASKED_FROM: Vec3 = {x: HOME.x, y: 0, z: HOME.z - (PERSONAL_SPACE + 1)};
    const FAR_EAST: Vec3 = {x: HOME.x + 12, y: 0, z: HOME.z};
    const ANSWER = "Sure, I can do that!";
    const REMARK = "Here it is!";
    const BEAT_MS = 1000;
    // Somewhere to lead someone from home: so far east that, with them left behind, it stops for them well short of it.
    const LEAD_TO: Vec3 = {x: HOME.x + Math.ceil((LEAD_WAIT_DISTANCE + 4 * LEAD_SPEED) / VOXEL_CELL_SIZE) * VOXEL_CELL_SIZE
        + 2, y: 0, z: HOME.z};
    // (It sets off before it stops for them, and the place is in the room.)
    const CANNOT_LEAD = across(HOME, ASKED_FROM) > LEAD_WAIT_DISTANCE || LEAD_TO.x > MAX_ROOM_X - 1;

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

    it("sets off once its answer is up, to a place however far from home, and says its word there", () => {
        seedRandom(3);
        let now = 100_000;
        const helper = helperAt(HOME, {wanderRadius: 3}, now);
        const {surroundings, said} = sceneOf(helper);
        expect(answerWith(helper, surroundings, {kind: K.Go, at: FAR_EAST, remark: REMARK}, now)).toBe(true);
        HelperBehaviorUtil.beat(helper, surroundings, now, false);
        expect(helper.saying).toBe(ANSWER);
        expect(helper.path.length).toBeGreaterThan(0);

        const seen: Vec3[] = [];
        now = liveWhile(helper, surroundings, now, secondsToGo(across(HOME, FAR_EAST), WALK_SPEED),
            () => helper.path.length > 0, seen);
        expect(across(helper.at, FAR_EAST)).toBeLessThanOrEqual(VOXEL_CELL_SIZE);
        // There, its word after a moment, to whoever asked.
        now = liveWhile(helper, surroundings, now, secondsToSpeak(), () => helper.saying != REMARK);
        expect(said[said.length - 1]).toEqual({text: REMARK, at: helper.at});
        expect(across(helper.at, FAR_EAST)).toBeLessThanOrEqual(VOXEL_CELL_SIZE);
        expect(helper.talkingWith).toEqual([ASKER]);
    });

    const BROUGHT = "Alice asks if you would race her.";
    const BACK = "A race? Count me in!";
    // Another helper a few steps east of home, and someone as near with blocks all round them: no way leads to them.
    const HOST_AT: Vec3 = {x: HOME.x + 6, y: 0, z: HOME.z};
    const WALLED_IN: Vec3 = {x: HOME.x + 4, y: 0, z: HOME.z};

    it.skipIf(across(HOME, HOST_AT) >= TELL_MAX_WAY)("goes to tell another helper what it was sent with, which that one "
        + "answers as the reply wrote, once it has been read", () => {
        seedRandom(4);
        let now = 100_000;
        const helper = helperAt(HOME, {wanderRadius: 3}, now);
        const host = helperAt(HOST_AT, {}, now);
        const {surroundings, said} = sceneOf(helper, undefined, undefined, [host]);
        const hosted = sceneOf(host, undefined, undefined, [helper]);
        answerWith(helper, surroundings, {kind: K.Tell, targetId: host.objectId, at: {...HOST_AT}, remark: BROUGHT,
            told: {name: "Mira", answer: BACK}}, now);
        now = liveWhile(helper, surroundings, now, secondsToGo(across(HOME, HOST_AT), WALK_SPEED) + secondsToSpeak(),
            () => helper.saying != BROUGHT);
        expect(said[said.length - 1]?.text).toBe(BROUGHT);
        expect(across(helper.at, HOST_AT)).toBeLessThan(across(HOME, HOST_AT));

        const addressed = HelperBehaviorUtil.takeAddressed(helper)!;
        expect(addressed).toMatchObject({objectId: host.objectId, brought: BROUGHT, answer: BACK});
        HelperBehaviorUtil.answerVisitor(host, hosted.surroundings, helper.at, addressed.answer, addressed.readAt, now);
        const answeredAt = liveWhile(host, hosted.surroundings, now, secondsToSpeak(), () => host.saying != BACK);
        expect(hosted.said.map(({text}) => text)).toEqual([BACK]);
        expect(answeredAt).toBeGreaterThanOrEqual(addressed.readAt);
    });

    it.skipIf(across(HOME, WALLED_IN) > TELL_NEAR_DISTANCE)("says that it can't reach someone near whom no way leads to, "
        + "and that it doesn't know where someone is who is not there", () => {
        seedRandom(5);
        const voxels = openGrid();
        const [row, col] = [WALLED_IN.z / VOXEL_CELL_SIZE, WALLED_IN.x / VOXEL_CELL_SIZE];
        fill(voxels, [row - 3, row + 2], [col - 3, col + 2], [0, 6]);
        for (let inside = row - 2; inside <= row + 1; ++inside)
            voxels.slice(inside * NUM_VOXEL_COLS + col - 2, inside * NUM_VOXEL_COLS + col + 2).forEach(voxel => voxel.blockLayerMask = 0);
        const bo = new AddObjectSignal("room", "bo", "Bo", ObjectTypeConfigMap.getIndexByType("Player"), "bo-player",
            new ObjectTransform({...WALLED_IN, y: 0.5 * PLAYER_HEIGHT}, {x: 0, y: 0, z: 1}, {x: 1, y: 1, z: 1}));
        for (const [targetId, lines] of [["bo-player", TELL_CLOSED_LINES], ["", TELL_LOST_LINES]] as const)
        {
            const now = 100_000;
            const helper = helperAt(HOME, {wanderRadius: 3}, now);
            const {surroundings, said} = sceneOf(helper, {[ASKER]: ASKED_FROM, bo: WALLED_IN}, voxels, [], [bo]);
            answerWith(helper, surroundings, {kind: K.Tell, targetId, remark: BROUGHT, told: {name: "Bo", answer: BACK}}, now);
            liveWhile(helper, surroundings, now, 2 * secondsToSpeak(), () => said.length < 2);
            expect(lines.map(line => line.replace(TELL_NAME_SLOT, "Bo")), targetId).toContain(said[1]?.text);
        }
    });

    it.skipIf(CANNOT_LEAD)("leads whoever asked to a place, waiting while they are far behind, and tells them once they "
        + "are there", () => {
        seedRandom(6);
        let now = 100_000;
        const helper = helperAt(HOME, {wanderRadius: 3}, now);
        const {surroundings, feet} = sceneOf(helper);
        answerWith(helper, surroundings, {kind: K.Lead, at: LEAD_TO}, now);
        now = live(helper, surroundings, now, 1);
        now = liveWhile(helper, surroundings, now, secondsToGo(LEAD_WAIT_DISTANCE, LEAD_SPEED),
            () => helper.path.length > 0, []);
        expect(across(helper.at, ASKED_FROM)).toBeGreaterThan(LEAD_WAIT_DISTANCE);
        expect(LEAD_ARRIVALS).not.toContain(helper.saying);

        // They come up behind it, and keep up from there on.
        const behind = 0.9 * Math.min(LEAD_RESUME_DISTANCE, LEAD_WAIT_DISTANCE);
        const seconds = 2 * secondsToGo(across(helper.at, LEAD_TO), LEAD_SPEED) + secondsToSpeak();
        for (let second = 0; second < seconds && !LEAD_ARRIVALS.includes(helper.saying); ++second)
        {
            feet[ASKER] = {x: helper.at.x - behind, y: 0, z: helper.at.z};
            now = live(helper, surroundings, now, 1);
        }
        expect(LEAD_ARRIVALS).toContain(helper.saying);
        expect(across(helper.at, LEAD_TO)).toBeLessThanOrEqual(VOXEL_CELL_SIZE);
    });
});
