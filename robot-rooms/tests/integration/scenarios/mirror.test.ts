/** Mirrors (an admin's alone; see MirrorObjectTypeConfig). */
import { describe, it, expect, beforeEach, vi } from "vitest";

// The composer's module chain reaches the renderer and the app, which a browser would have made.
vi.mock("../../../src/client/graphics/graphicsManager", () => ({ default: {} }));
vi.mock("../../../src/client/app", () => ({ default: { getCurrentRoom: vi.fn(), getUser: vi.fn() } }));
vi.mock("../../../src/client/object/clientObjectManager", () => ({ default: {} }));
// What a reflection is compiled against: the room alone will do, compiled at once unless a test holds it up.
const compiled = vi.hoisted(() => ({whenReady: async () => {}}));
vi.mock("../../../src/client/graphics/util/shaderPrecompileUtil", async () => {
    const THREE = await import("three");
    return { default: { getWarmupScene: async () => new THREE.Scene(), whenProgramsReady: () => compiled.whenReady() } };
});

import { runScenario } from "../helpers/scenarioRunner";
import { EMPTY_HUB, EMPTY_REGULAR, userAtCenter } from "../helpers/scenarioPresets";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ObjectCategoryConfigMap from "../../../src/shared/object/maps/objectCategoryConfigMap";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import MirrorObjectTypeConfig, { MIRROR_COLOR_PALETTE_NAME,
    NUM_MIRROR_OPACITY_STEPS } from "../../../src/shared/object/types/objectTypeConfig/mirrorObjectTypeConfig";
import ColorUtil from "../../../src/shared/math/util/colorUtil";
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
import PreEncodedCompositionIndexMap from "../../../src/shared/graphics/mesh/composition/maps/preEncodedCompositionIndexMap";
import CompositionMetadataUtil from "../../../src/shared/graphics/mesh/composition/util/compositionMetadataUtil";
import { INITIAL_MULTI_PLAYER_ENTRANCE_POS } from "../../../src/shared/system/sharedConstants";
// A mirror's frame is decoded from its pre-encoded entry, which needs the part builders registered.
import "../../../src/shared/graphics/mesh/composition/instancedMeshCompositionBuilderMapDependencies";

const mirrorTypeIndex = ObjectTypeConfigMap.getIndexByType("Mirror");
const canvasTypeIndex = ObjectTypeConfigMap.getIndexByType("Canvas");
const CODEC_VERSION = MirrorObjectTypeConfig.components.spawnedByAny.instancedMeshComposer.codecVersion;
const LOOK_KEY = ObjectMetadataKeyEnumMap.InstancedMeshComposition;
const SURFACE_KEY = ObjectMetadataKeyEnumMap.MirrorProperties;
const UTIL = MirrorObjectTypeConfig.util;
const MIRROR_LOOKS = PreEncodedCompositionIndexMap.Mirror ?? [];
const CANVAS_LOOKS = PreEncodedCompositionIndexMap.Canvas ?? [];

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

function lookOf(position: number): string
{
    return CompositionMetadataUtil.encodeIndexed(MIRROR_LOOKS[position], CODEC_VERSION);
}

function makeMirrorSignal(room: Room, sourceUser: User, objectId: string = "new-mirror", pos: Vec3 = WALL_SPOT,
    dir: Vec3 = WALL_FACING, metadata: ObjectMetadata = {[LOOK_KEY]: new EncodableByteString(lookOf(1))},
    scale: Vec3 = {x: 1, y: 1, z: 1}): AddObjectSignal
{
    return new AddObjectSignal(room.id, sourceUser.id, sourceUser.userName, mirrorTypeIndex, objectId,
        new ObjectTransform({...pos}, {...dir}, {...scale}), metadata);
}

function getHub(): Room
{
    return ServerRoomManager.roomRuntimeMemories["hub"].room;
}

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("mirror permissions", () => {
    it("are an admin's alone to lay, in a hub or in somebody else's room", async () => {
        await runScenario({
            name: "laying a mirror",
            rooms: [EMPTY_HUB, EMPTY_REGULAR],
            users: [userAtCenter("hub"), userAtCenter("regular")],
            assertions: () => {
                for (const roomId of ["hub", "regular"])
                {
                    const room = ServerRoomManager.roomRuntimeMemories[roomId].room;
                    expect(ObjectUpdateUtil.canAddObject(ADMIN, room, makeMirrorSignal(room, ADMIN)), roomId).toBe(true);
                    for (const user of [MEMBER, GUEST])
                    {
                        expect(ObjectUpdateUtil.canAddObject(user, room, makeMirrorSignal(room, user)),
                            `${user.userName} in the ${roomId}`).toBe(false);
                    }
                    // Under somebody else's name, not even an admin.
                    expect(ObjectUpdateUtil.canAddObject(ADMIN, room, makeMirrorSignal(room, MEMBER))).toBe(false);
                }
            },
        });
    });

    it("are an admin's alone to move, resize, reframe and remove, as placements only", async () => {
        await runScenario({
            name: "editing a mirror",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = getHub();
                expect(ObjectUpdateUtil.addObject(ADMIN, room, makeMirrorSignal(room, ADMIN, "mirror"))).toBe(true);

                const moved = (ignorePhysics: boolean) => new SetObjectTransformSignal(room.id, "mirror",
                    new ObjectTransform({...WALL_SPOT, x: WALL_SPOT.x - 2}, {...WALL_FACING}, {x: 1, y: 1, z: 1}),
                    ignorePhysics);
                const resized = new SetObjectTransformSignal(room.id, "mirror",
                    new ObjectTransform({...WALL_SPOT}, {...WALL_FACING}, {x: 2, y: 1, z: 1}), true);
                const reframed = new SetObjectMetadataSignal(room.id, "mirror", LOOK_KEY, lookOf(5));
                const recolored = new SetObjectMetadataSignal(room.id, "mirror", SURFACE_KEY,
                    UTIL.encodeMirrorProperties(13, 4));
                const removed = new RemoveObjectSignal(room.id, "mirror");
                for (const user of [MEMBER, GUEST])
                {
                    expect(ObjectUpdateUtil.canSetObjectTransform(user, room, moved(true)), user.userName).toBe(false);
                    expect(ObjectUpdateUtil.canSetObjectTransform(user, room, resized), user.userName).toBe(false);
                    expect(ObjectUpdateUtil.canSetObjectMetadata(user, room, reframed), user.userName).toBe(false);
                    expect(ObjectUpdateUtil.canSetObjectMetadata(user, room, recolored), user.userName).toBe(false);
                    expect(ObjectUpdateUtil.canRemoveObject(user, room, removed), user.userName).toBe(false);
                }
                expect(ObjectUpdateUtil.setObjectMetadata(ADMIN, room, recolored)).toBe(true);
                expect(UTIL.getColorIndex(room.objectById["mirror"])).toBe(13);
                expect(UTIL.getOpacityStep(room.objectById["mirror"])).toBe(4);

                expect(ObjectUpdateUtil.canSetObjectTransform(ADMIN, room, moved(false))).toBe(false);
                expect(ObjectUpdateUtil.canSetObjectTransform(ADMIN, room, moved(true))).toBe(true);
                expect(ObjectUpdateUtil.setObjectTransform(ADMIN, room, resized).transform.scale)
                    .toMatchObject({x: 2, y: 1});
                expect(ObjectUpdateUtil.setObjectMetadata(ADMIN, room, reframed)).toBe(true);
                expect(room.objectById["mirror"].metadata[LOOK_KEY].str).toBe(lookOf(5));
                expect(ObjectUpdateUtil.canRemoveObject(ADMIN, room, removed)).toBe(true);
            },
        });
    });

    it("wear only a mirror's own looks, and take nothing of an admin's but a look and a surface", async () => {
        await runScenario({
            name: "what a mirror takes",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = getHub();
                expect(ObjectUpdateUtil.addObject(ADMIN, room, makeMirrorSignal(room, ADMIN, "mirror"))).toBe(true);
                const canSet = (key: number, value: string) => ObjectUpdateUtil.canSetObjectMetadata(ADMIN, room,
                    new SetObjectMetadataSignal(room.id, "mirror", key, value));

                for (let position = 0; position < MIRROR_LOOKS.length; ++position)
                    expect(canSet(LOOK_KEY, lookOf(position)), `look ${position}`).toBe(true);
                // A canvas's look of the same frame is a canvas's, not a mirror's.
                expect(canSet(LOOK_KEY, CompositionMetadataUtil.encodeIndexed(CANVAS_LOOKS[1], CODEC_VERSION)))
                    .toBe(false);
                expect(canSet(SURFACE_KEY, UTIL.encodeMirrorProperties(0, NUM_MIRROR_OPACITY_STEPS - 1))).toBe(true);
                for (const key of [ObjectMetadataKeyEnumMap.ImagePath, ObjectMetadataKeyEnumMap.QuarterTurns,
                    ObjectMetadataKeyEnumMap.Label, ObjectMetadataKeyEnumMap.LightProperties])
                {
                    expect(canSet(key, "!!"), `key ${key}`).toBe(false);
                }

                // Nor is one laid in another type's look.
                expect(ObjectUpdateUtil.canAddObject(ADMIN, room, makeMirrorSignal(room, ADMIN, "another", undefined,
                    undefined, {[LOOK_KEY]: new EncodableByteString(
                        CompositionMetadataUtil.encodeIndexed(CANVAS_LOOKS[1], CODEC_VERSION))}))).toBe(false);
            },
        });
    });
});

describe("the mirrors a room holds", () => {
    it("are as many at most as their cap, whoever asks, and another goes up once one is gone", async () => {
        const cap = ObjectCategoryConfigMap.getMaxCountPerRoom(MirrorObjectTypeConfig.category);
        // Along the wall, apart from one another.
        const spotAt = (i: number) => ({...WALL_SPOT, x: WALL_SPOT.x - 3 * i});

        await runScenario({
            name: "the mirror cap",
            rooms: [EMPTY_HUB, EMPTY_REGULAR],
            users: [userAtCenter("hub"), userAtCenter("regular")],
            assertions: () => {
                const room = getHub();
                for (let i = 0; i < cap; ++i)
                {
                    expect(ObjectUpdateUtil.addObject(ADMIN, room, makeMirrorSignal(room, ADMIN, `mirror-${i}`, spotAt(i))))
                        .toBe(true);
                }
                expect(ObjectUpdateUtil.canAddObject(ADMIN, room, makeMirrorSignal(room, ADMIN, "one-more", spotAt(cap))))
                    .toBe(false);

                // The cap is the mirrors' own: a canvas still goes up beside them, and another room takes a mirror.
                expect(ObjectUpdateUtil.canAddObject(ADMIN, room, new AddObjectSignal(room.id, ADMIN.id,
                    ADMIN.userName, canvasTypeIndex, "a-canvas", new ObjectTransform(spotAt(cap),
                        {...WALL_FACING}, {x: 1, y: 1, z: 1})))).toBe(true);
                const regular = ServerRoomManager.roomRuntimeMemories["regular"].room;
                expect(ObjectUpdateUtil.canAddObject(ADMIN, regular, makeMirrorSignal(regular, ADMIN))).toBe(true);

                expect(ObjectUpdateUtil.removeObject(ADMIN, room, new RemoveObjectSignal(room.id, "mirror-0"))).toBe(true);
                expect(ObjectUpdateUtil.canAddObject(ADMIN, room, makeMirrorSignal(room, ADMIN, "one-more", spotAt(cap))))
                    .toBe(true);
            },
        });
    });
});

describe("a mirror's surface", () => {
    const mirrorWith = (mirrorProperties?: string) => new AddObjectSignal("room", "admin", "Admin", mirrorTypeIndex,
        "mirror", new ObjectTransform({...WALL_SPOT}, {...WALL_FACING}, {x: 1, y: 1, z: 1}),
        mirrorProperties == undefined ? {} : {[SURFACE_KEY]: new EncodableByteString(mirrorProperties)});

    it("is any color of the full spectrum, its own copy, and an opacity in steps of "
        + `${100 / (NUM_MIRROR_OPACITY_STEPS - 1)}%, coming back exactly as set`, () => {
        const numColors = ColorUtil.getPaletteSize(MIRROR_COLOR_PALETTE_NAME);
        expect(numColors).toBe(ColorUtil.getPaletteSize("Player"));
        // Stored as one character for the color, then one for the opacity, which never trade places.
        expect(UTIL.encodeMirrorProperties(5, 3)).toBe("&$");
        expect(UTIL.getDefaultMirrorProperties()).toBe("#!");
        for (let colorIndex = 0; colorIndex < numColors; ++colorIndex)
        {
            for (let step = 0; step < NUM_MIRROR_OPACITY_STEPS; ++step)
            {
                const mirror = mirrorWith(UTIL.encodeMirrorProperties(colorIndex, step));
                expect(UTIL.getColorIndex(mirror)).toBe(colorIndex);
                expect(UTIL.getOpacityStep(mirror)).toBe(step);
                expect(UTIL.getOpacity(mirror)).toBeCloseTo(step / (NUM_MIRROR_OPACITY_STEPS - 1), 12);
            }
        }
    });
});

