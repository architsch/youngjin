/** Fans (furniture anyone may install, as lamps are). */
import { describe, it, expect, beforeEach, vi } from "vitest";
import fc from "fast-check";
import { runScenario } from "../helpers/scenarioRunner";
import { EMPTY_HUB, EMPTY_REGULAR, userAtCenter } from "../helpers/scenarioPresets";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import ObjectMetadataEntryMap from "../../../src/shared/object/maps/objectMetadataEntryMap";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import ObjectScaleUtil from "../../../src/shared/object/util/objectScaleUtil";
import FanObjectTypeConfig, { FAN_COLOR_PALETTE_NAME,
    FAN_SETTINGS } from "../../../src/shared/object/types/objectTypeConfig/fanObjectTypeConfig";
import ColorUtil from "../../../src/shared/math/util/colorUtil";
import { PLAYER_HEIGHT, PLAYER_RADIUS_XZ } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import RemoveObjectSignal from "../../../src/shared/object/types/removeObjectSignal";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import SetObjectTransformSignal from "../../../src/shared/object/types/setObjectTransformSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import { ObjectMetadata } from "../../../src/shared/object/types/objectMetadata";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import Room from "../../../src/shared/room/types/room";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import Vec3 from "../../../src/shared/math/types/vec3";
import StringUtil from "../../../src/shared/math/util/stringUtil";
import PhysicsManager from "../../../src/shared/physics/physicsManager";
import PhysicsColliderStateUtil from "../../../src/shared/physics/util/physicsColliderStateUtil";
import VoxelUpdateUtil from "../../../src/shared/voxel/util/voxelUpdateUtil";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MAX, INITIAL_MULTI_PLAYER_ENTRANCE_POS, UNIT_VEC3,
    VOXEL_CELL_SIZE } from "../../../src/shared/system/sharedConstants";
// The fan's housing is decoded from its pre-encoded entry, which needs the part builders registered.
import "../../../src/shared/graphics/mesh/composition/instancedMeshCompositionBuilderMapDependencies";

const fanTypeIndex = ObjectTypeConfigMap.getIndexByType("Fan");
const playerTypeIndex = ObjectTypeConfigMap.getIndexByType("Player");
const FORCE = FanObjectTypeConfig.force;
const UTIL = FanObjectTypeConfig.util;
const FORCE_KEY = ObjectMetadataKeyEnumMap.ForceProperties;
const COLOR_KEY = ObjectMetadataKeyEnumMap.FanColor;
const WEAKEST = FAN_SETTINGS[0], STRONGEST = FAN_SETTINGS[FAN_SETTINGS.length - 1];
// What a fan that stores nothing reads as.
const DEFAULT = UTIL.getSetting({});
const NUM_FAN_COLORS = ColorUtil.getPaletteSize(FAN_COLOR_PALETTE_NAME);

type FanSetting = (typeof FAN_SETTINGS)[number];

function makeUser(id: string, userType: number): User
{
    return new User(id, `User_${id}`, userType, `${id}@test.com`, "");
}

const ADMIN = makeUser("an-admin", UserTypeEnumMap.Admin);
const MEMBER = makeUser("a-member", UserTypeEnumMap.Member);
const GUEST = makeUser("a-guest", UserTypeEnumMap.Guest);

// On the boundary wall, clear of the room's door, a block's height off the floor; on the room's floor; and on its
// ceiling.
const WALL_FACING: Vec3 = {x: 0, y: 0, z: -1};
const WALL_SPOT: Vec3 = {x: INITIAL_MULTI_PLAYER_ENTRANCE_POS.x - 5, y: 1.5, z: INITIAL_MULTI_PLAYER_ENTRANCE_POS.z};
const FLOOR_FACING: Vec3 = {x: 0, y: 1, z: 0};
const FLOOR_SPOT: Vec3 = {x: 8.5, y: 0, z: 8.5};
const CEILING_FACING: Vec3 = {x: 0, y: -1, z: 0};
const CEILING_SPOT: Vec3 = {x: 8.5, y: COLLISION_LAYER_MAX * COLLISION_LAYER_HEIGHT, z: 8.5};

const STANDING_Y = 0.5 * PLAYER_HEIGHT;

// A frame, and a step short enough that the speed a force adds over it, divided by it, is the force itself.
const FRAME = 1 / 60;
const AN_INSTANT = 0.00000001;

function windOf(setting: FanSetting): ObjectMetadata
{
    return {[FORCE_KEY]: new EncodableByteString(UTIL.encodeForceProperties(setting))};
}

function makeFanSignal(room: Room, sourceUser: User, objectId: string = "new-fan", pos: Vec3 = WALL_SPOT,
    dir: Vec3 = WALL_FACING, metadata: ObjectMetadata = {}): AddObjectSignal
{
    return new AddObjectSignal(room.id, sourceUser.id, sourceUser.userName, fanTypeIndex, objectId,
        new ObjectTransform({...pos}, {...dir}, {...UNIT_VEC3}), metadata);
}

function still(): Vec3
{
    return {x: 0, y: 0, z: 0};
}

function standingAt(pos: Vec3): ObjectTransform
{
    return new ObjectTransform({...pos}, {x: 0, y: 0, z: 1}, {...UNIT_VEC3});
}

// A real player collider carrying nothing, put down wherever a test wants it (its middle at pos).
function putBody(room: Room, objectId: string, pos: Vec3): void
{
    if (PhysicsManager.hasObject(room.id, objectId))
        PhysicsManager.removeObject(room.id, objectId);
    PhysicsManager.addObject(room.id, objectId, playerTypeIndex,
        PhysicsColliderStateUtil.getObjectColliderState(playerTypeIndex, standingAt(pos))!);
}

// How the room's forces change, in a second, the velocity a body there carries: one at rest, or one already rising
// so fast, on which gravity's pull shows as well.
function accelerationOn(room: Room, pos: Vec3, rising: number = 0): Vec3
{
    putBody(room, "body", pos);
    PhysicsManager.physicsRooms[room.id].objectById["body"].carriedVelocity = {x: 0, y: rising, z: 0};
    const carried = PhysicsManager.applyForces(room.id, "body", still(), AN_INSTANT);
    return {x: carried.x / AN_INSTANT, y: (carried.y - rising) / AN_INSTANT, z: carried.z / AN_INSTANT};
}

// How hard the room's fans push a body at rest there along the wall fan's facing (out of the wall).
function pushOutOfWall(room: Room, pos: Vec3): number
{
    return 0 - accelerationOn(room, pos).z;
}

// Standing in front of the wall fan, the near side of the body so far from the fan's face.
function inFrontOfWallFan(distance: number, sideways: number = 0, y: number = STANDING_Y): Vec3
{
    return {x: WALL_SPOT.x + sideways, y, z: WALL_SPOT.z - distance - PLAYER_RADIUS_XZ};
}

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("fan permissions", () => {
    it("lets anybody install a fan, in a hub or in somebody else's room", async () => {
        await runScenario({
            name: "installing a fan",
            rooms: [EMPTY_HUB, EMPTY_REGULAR],
            users: [userAtCenter("hub"), userAtCenter("regular")],
            assertions: () => {
                for (const roomId of ["hub", "regular"])
                {
                    const room = ServerRoomManager.roomRuntimeMemories[roomId].room;
                    for (const user of [ADMIN, MEMBER, GUEST])
                    {
                        expect(ObjectUpdateUtil.canAddObject(user, room, makeFanSignal(room, user)),
                            `${user.userName} in the ${roomId}`).toBe(true);
                    }
                    // Under somebody else's name, nobody does.
                    expect(ObjectUpdateUtil.canAddObject(MEMBER, room, makeFanSignal(room, GUEST))).toBe(false);
                }
            },
        });
    });

    it("goes on a wall, a floor or a ceiling, always one world unit square", async () => {
        await runScenario({
            name: "a fan on every kind of face",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const spots: [string, Vec3, Vec3][] = [["wall", WALL_SPOT, WALL_FACING],
                    ["floor", FLOOR_SPOT, FLOOR_FACING], ["ceiling", CEILING_SPOT, CEILING_FACING]];
                for (const [name, pos, dir] of spots)
                {
                    const signal = makeFanSignal(room, MEMBER, `fan-on-the-${name}`, pos, dir);
                    // Whatever size it is asked at, it is the one it has.
                    signal.transform.scale = {x: 3, y: 0.5, z: 2};
                    expect(ObjectUpdateUtil.addObject(MEMBER, room, signal), name).toBe(true);
                    expect(ObjectScaleUtil.getObjectSize(fanTypeIndex, room.objectById[signal.objectId].transform.scale))
                        .toMatchObject({x: 1, y: 1});
                }

                // In mid-air it has nothing to be mounted on.
                expect(ObjectUpdateUtil.canAddObject(MEMBER, room, makeFanSignal(room, MEMBER, "floating",
                    {x: 8.5, y: 2, z: 8.5}, FLOOR_FACING))).toBe(false);
            },
        });
    });

    it("lets anybody change its wind and its color, and nothing else about it", async () => {
        await runScenario({
            name: "editing a fan",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                expect(ObjectUpdateUtil.addObject(MEMBER, room, makeFanSignal(room, MEMBER, "fan"))).toBe(true);
                const canSet = (key: number, value: string) => ObjectUpdateUtil.canSetObjectMetadata(GUEST, room,
                    new SetObjectMetadataSignal(room.id, "fan", key, value));

                expect(canSet(FORCE_KEY, UTIL.encodeForceProperties(STRONGEST))).toBe(true);
                expect(canSet(COLOR_KEY, UTIL.encodeColor(NUM_FAN_COLORS - 1))).toBe(true);
                for (const key of [ObjectMetadataKeyEnumMap.InstancedMeshComposition, ObjectMetadataKeyEnumMap.ImagePath,
                    ObjectMetadataKeyEnumMap.LightProperties, ObjectMetadataKeyEnumMap.Label])
                {
                    expect(canSet(key, "!!"), `key ${key}`).toBe(false);
                }

                // Each stored as what it reads as, whatever was sent, and neither touching the other.
                for (const key of [FORCE_KEY, COLOR_KEY])
                {
                    expect(ObjectUpdateUtil.setObjectMetadata(GUEST, room,
                        new SetObjectMetadataSignal(room.id, "fan", key, "~~~~")), `key ${key}`).toBe(true);
                }
                const stored = room.objectById["fan"].metadata;
                expect(stored[FORCE_KEY].str).toBe(UTIL.encodeForceProperties(STRONGEST));
                expect(stored[COLOR_KEY].str).toBe(UTIL.encodeColor(NUM_FAN_COLORS - 1));
                expect(ObjectUpdateUtil.canRemoveObject(GUEST, room, new RemoveObjectSignal(room.id, "fan"))).toBe(true);
            },
        });
    });
});

describe("a fan's setting", () => {
    it("comes back exactly as it was set", () => {
        for (const setting of FAN_SETTINGS)
            expect(UTIL.getSetting(windOf(setting))).toBe(setting);
    });

    it("reads as one of its settings whatever is stored, and is stored as it reads", () => {
        fc.assert(fc.property(fc.string({maxLength: 6}), (raw) => {
            const canonical = ObjectMetadataEntryMap.preprocess(FORCE_KEY, raw);
            const setting = UTIL.getSetting({[FORCE_KEY]: new EncodableByteString(canonical)});
            expect(FAN_SETTINGS).toContain(setting);
            expect(canonical).toBe(UTIL.encodeForceProperties(setting));
            expect(ObjectMetadataEntryMap.preprocess(FORCE_KEY, canonical)).toBe(canonical);
        }));

        // A fan that stores nothing is an ordinary one.
        expect(UTIL.getSetting({[FORCE_KEY]: new EncodableByteString(UTIL.getDefaultForceProperties())}))
            .toBe(DEFAULT);

        // Any other strength stored is the setting whose strength is nearest it (the weaker of two as near), and
        // nothing after it counts.
        const storing = (...numbers: number[]) => UTIL.getSetting({[FORCE_KEY]: new EncodableByteString(
            numbers.map(StringUtil.convertRawNumberToVisibleASCII).join(""))});
        const midway = (weaker: FanSetting, stronger: FanSetting) =>
            Math.floor(0.5 * (weaker.strength + stronger.strength));
        expect(storing(0)).toBe(WEAKEST);
        expect(storing(1)).toBe(WEAKEST);
        expect(storing(midway(WEAKEST, FAN_SETTINGS[1]))).toBe(WEAKEST);
        expect(storing(midway(FAN_SETTINGS[1], STRONGEST))).toBe(FAN_SETTINGS[1]);
        expect(storing(STRONGEST.strength + 1)).toBe(STRONGEST);
        expect(storing(93)).toBe(STRONGEST);
        expect(storing(WEAKEST.strength, STRONGEST.strength)).toBe(WEAKEST);
        expect(storing(STRONGEST.strength, WEAKEST.strength)).toBe(STRONGEST);
    });
});

describe("a fan's push", () => {
    const PUSH = FORCE.getAcceleration(windOf(DEFAULT), WALL_FACING);

    function addWallFan(room: Room, objectId: string = "wall-fan", setting: FanSetting = DEFAULT): void
    {
        expect(ObjectUpdateUtil.addObject(MEMBER, room, makeFanSignal(room, MEMBER, objectId, WALL_SPOT, WALL_FACING,
            windOf(setting)))).toBe(true);
    }

    function setWind(room: Room, objectId: string, setting: FanSetting): void
    {
        expect(ObjectUpdateUtil.setObjectMetadata(GUEST, room, new SetObjectMetadataSignal(room.id, objectId, FORCE_KEY,
            UTIL.encodeForceProperties(setting)))).toBe(true);
    }

    // How hard the wall fan itself pushes, that far down its stream, at a setting.
    function pushAt(setting: FanSetting, distance: number): number
    {
        return FORCE.getAcceleration(windOf(setting), WALL_FACING) * (1 - distance / setting.range);
    }

    it("speeds a body up along its facing, as hard at its face as its strength makes it", async () => {
        await runScenario({
            name: "pushed by a wall fan",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const atTheFace = inFrontOfWallFan(0);
                // Before there is a fan, nothing moves a body at rest, or changes how one moves.
                expect(accelerationOn(room, atTheFace)).toEqual({x: 0, y: 0, z: 0});
                expect(PhysicsManager.applyForces(room.id, "body", {x: 1, y: -2, z: 4}, FRAME)).toEqual({x: 1, y: -2, z: 4});
                addWallFan(room);

                const push = accelerationOn(room, atTheFace);
                expect(push.x).toBeCloseTo(0, 6);
                expect(push.y).toBeCloseTo(0, 6);
                expect(push.z).toBeCloseTo(-PUSH, 3);
            },
        });
    });

    it("is stopped by blocks laid across it", async () => {
        await runScenario({
            name: "blocks in a wall fan's stream",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                addWallFan(room, "wall-fan", STRONGEST);
                const blockDistance = 4;
                const behind = inFrontOfWallFan(blockDistance + VOXEL_CELL_SIZE + 0.05);
                expect(pushOutOfWall(room, behind)).toBeGreaterThan(0);

                // The fan's square covers two cells across, its middle where they meet, and two layers up.
                const row = VoxelQueryUtil.getVoxelRowFromWorldZ(WALL_SPOT.z - blockDistance - 0.5 * VOXEL_CELL_SIZE);
                for (const x of [WALL_SPOT.x - 0.25, WALL_SPOT.x + 0.25])
                {
                    for (const y of [WALL_SPOT.y - 0.25, WALL_SPOT.y + 0.25])
                    {
                        expect(VoxelUpdateUtil.addVoxelBlock(undefined, room.voxelGrid.voxels, VoxelQueryUtil.getVoxelQuadIndex(
                            row, VoxelQueryUtil.getVoxelColFromWorldX(x), "x", "+",
                            VoxelQueryUtil.getVoxelCollisionLayerFromWorldY(y)))).toBe(true);
                    }
                }
                expect(pushOutOfWall(room, behind)).toBe(0);
            },
        });
    });

    it("is read from the room as it stands: a new setting, a move and a removal take effect at once", async () => {
        await runScenario({
            name: "editing a fan that pushes",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                addWallFan(room);
                const farOutDistance = DEFAULT.range + 1;
                const here = inFrontOfWallFan(0), farOut = inFrontOfWallFan(farOutDistance), aside = inFrontOfWallFan(0, -3);
                const pushOn = (pos: Vec3) => pushOutOfWall(room, pos);
                expect(pushOn(here)).toBeCloseTo(PUSH, 3);
                expect(pushOn(farOut)).toBe(0);
                expect(pushOn(aside)).toBe(0);

                // The strongest and the longest wind in its place: harder here, and now felt out there.
                setWind(room, "wall-fan", STRONGEST);
                expect(pushOn(here) / pushAt(STRONGEST, 0)).toBeCloseTo(1, 5);
                expect(pushOn(farOut) / pushAt(STRONGEST, farOutDistance)).toBeCloseTo(1, 5);

                // Moved three units along its wall, it takes its stream with it.
                ObjectUpdateUtil.setObjectTransform(GUEST, room, new SetObjectTransformSignal(room.id, "wall-fan",
                    new ObjectTransform({...WALL_SPOT, x: WALL_SPOT.x - 3}, {...WALL_FACING}, {...UNIT_VEC3}), true));
                expect(pushOn(here)).toBe(0);
                expect(pushOn(aside) / pushAt(STRONGEST, 0)).toBeCloseTo(1, 5);

                expect(ObjectUpdateUtil.removeObject(GUEST, room, new RemoveObjectSignal(room.id, "wall-fan"))).toBe(true);
                expect(pushOn(aside)).toBe(0);
                expect(PhysicsManager.physicsRooms[room.id].forceEmitterIds.size).toBe(0);
            },
        });
    });
});

