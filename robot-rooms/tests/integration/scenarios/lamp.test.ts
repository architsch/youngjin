/** Lamps (furniture anyone may install, under the same rules as pictures). */
import { describe, it, expect, beforeEach, vi } from "vitest";
import fc from "fast-check";
import { runScenario } from "../helpers/scenarioRunner";
import { EMPTY_HUB, userAtCenter } from "../helpers/scenarioPresets";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ObjectCategoryConfigMap from "../../../src/shared/object/maps/objectCategoryConfigMap";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import LampObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/lampObjectTypeConfig";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import RemoveObjectSignal from "../../../src/shared/object/types/removeObjectSignal";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import SetObjectTransformSignal from "../../../src/shared/object/types/setObjectTransformSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import Room from "../../../src/shared/room/types/room";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import ColorUtil from "../../../src/shared/math/util/colorUtil";
import { MAX_LAMP_INTENSITY, MAX_LAMP_RANGE, MIN_LAMP_INTENSITY, MIN_LAMP_RANGE }
    from "../../../src/shared/graphics/light/util/lampLightUtil";
import { INITIAL_MULTI_PLAYER_ENTRANCE_POS, LIGHT_COLOR_PALETTE_NAME, UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";

const lampTypeIndex = ObjectTypeConfigMap.getIndexByType("Lamp");
const MAX_LAMPS_PER_ROOM = ObjectCategoryConfigMap.getMaxCountPerRoom(LampObjectTypeConfig.category);

function makeUser(id: string, userType: number): User
{
    return new User(id, `User_${id}`, userType, `${id}@test.com`, "");
}

const ADMIN = makeUser("an-admin", UserTypeEnumMap.Admin);
const MEMBER = makeUser("a-member", UserTypeEnumMap.Member);
const GUEST = makeUser("a-guest", UserTypeEnumMap.Guest);

// A stretch of boundary wall the filled-in lamps never reach, so a cap refusal is the cap and not the
// wall (lamps written straight into the room get no collider to be refused by).
const CLEAR_COL_OFFSET = 5;

// A lamp on the boundary wall, clear of the room's door.
function makeLampSignal(room: Room, sourceUser: User, objectId: string = "new-lamp",
    colOffset: number = -5): AddObjectSignal
{
    return new AddObjectSignal(room.id, sourceUser.id, sourceUser.userName, lampTypeIndex, objectId,
        new ObjectTransform(
            {
                x: INITIAL_MULTI_PLAYER_ENTRANCE_POS.x + colOffset,
                y: 2.25,
                z: INITIAL_MULTI_PLAYER_ENTRANCE_POS.z,
            },
            {x: 0, y: 0, z: -1}, {...UNIT_VEC3}));
}

describe("lamp permissions", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("lets anybody install a lamp in a hub", async () => {
        await runScenario({
            name: "installing a lamp in a hub",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const canAdd = (user: User) =>
                    ObjectUpdateUtil.canAddObject(user, room, makeLampSignal(room, user));

                expect(canAdd(ADMIN)).toBe(true);
                expect(canAdd(MEMBER)).toBe(true);
                expect(canAdd(GUEST)).toBe(true);
            },
        });
    });

    it("refuses a lamp once the room holds as many as its mesh was sized for", async () => {
        await runScenario({
            name: "the lamp cap",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                for (let i = 0; i < MAX_LAMPS_PER_ROOM; ++i)
                    room.objectGroup.addObject(makeLampSignal(room, ADMIN, `lamp-${i}`, -5 - i));

                // The cap is not a privilege: an admin runs into it as surely as anybody else.
                for (const user of [MEMBER, ADMIN])
                {
                    expect(ObjectUpdateUtil.canAddObject(user, room,
                        makeLampSignal(room, user, "one-too-many", CLEAR_COL_OFFSET))).toBe(false);
                }
            },
        });
    });

    it("lets anybody take down, move, or re-light a lamp somebody else installed", async () => {
        await runScenario({
            name: "editing a lamp",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const lamp = makeLampSignal(room, ADMIN);
                room.objectGroup.addObject(lamp);

                for (const user of [ADMIN, MEMBER, GUEST])
                {
                    expect(ObjectUpdateUtil.canRemoveObject(user, room,
                        new RemoveObjectSignal(room.id, lamp.objectId))).toBe(true);
                    expect(ObjectUpdateUtil.canSetObjectTransform(user, room,
                        new SetObjectTransformSignal(room.id, lamp.objectId, lamp.transform, true))).toBe(true);
                    expect(ObjectUpdateUtil.canSetObjectMetadata(user, room,
                        new SetObjectMetadataSignal(room.id, lamp.objectId,
                            ObjectMetadataKeyEnumMap.LightProperties,
                            LampObjectTypeConfig.util.encodeLightProperties(3, 8, 9)))).toBe(true);
                }
            },
        });
    });

    it("refuses every metadata key but the light a lamp gives off", async () => {
        await runScenario({
            name: "metadata a lamp does not answer to",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const lamp = makeLampSignal(room, ADMIN);
                room.objectGroup.addObject(lamp);

                const canSet = (key: number, value: string) =>
                    ObjectUpdateUtil.canSetObjectMetadata(ADMIN, room,
                        new SetObjectMetadataSignal(room.id, lamp.objectId, key, value));

                expect(canSet(ObjectMetadataKeyEnumMap.LightProperties, "!!")).toBe(true);
                // Its look follows its size, so it has none of its own to set.
                expect(canSet(ObjectMetadataKeyEnumMap.InstancedMeshComposition, "!!")).toBe(false);
                expect(canSet(ObjectMetadataKeyEnumMap.Label, "Lamp")).toBe(false);
                expect(canSet(ObjectMetadataKeyEnumMap.ImagePath, "1/1")).toBe(false);
                expect(canSet(ObjectMetadataKeyEnumMap.DestinationRoomId, "hub")).toBe(false);
            },
        });
    });
});

describe("what a lamp gives off", () => {
    const intensities = fc.integer({min: MIN_LAMP_INTENSITY, max: MAX_LAMP_INTENSITY});
    const ranges = fc.integer({min: MIN_LAMP_RANGE, max: MAX_LAMP_RANGE});
    const colorIndices = fc.integer({min: 0,
        max: ColorUtil.getPaletteSize(LIGHT_COLOR_PALETTE_NAME) - 1});

    function lampWith(lightProperties: string): AddObjectSignal
    {
        return new AddObjectSignal("room", "user", "User", lampTypeIndex, "lamp",
            new ObjectTransform({x: 1, y: 1, z: 1}, {x: 0, y: 0, z: -1}, {...UNIT_VEC3}),
            {[ObjectMetadataKeyEnumMap.LightProperties]: new EncodableByteString(lightProperties)});
    }

    it("comes back exactly as it was set", () => {
        fc.assert(fc.property(colorIndices, intensities, ranges,
            (colorIndex, intensity, range) => {
                const lamp = lampWith(LampObjectTypeConfig.util.encodeLightProperties(
                    colorIndex, intensity, range));
                expect(LampObjectTypeConfig.util.getColorIndex(lamp)).toBe(colorIndex);
                expect(LampObjectTypeConfig.util.getIntensity(lamp)).toBe(intensity);
                expect(LampObjectTypeConfig.util.getRange(lamp)).toBe(range);
            }));
    });

    it("reads a lamp stored by a version that knew fewer settings", () => {
        // Missing trailing chars fall back to defaults, so a short string is never dark or zero-range.
        const colorOnly = LampObjectTypeConfig.util.getDefaultLightProperties().substring(0, 1);
        const lamp = lampWith(colorOnly);
        expect(LampObjectTypeConfig.util.getIntensity(lamp)).toBe(
            LampObjectTypeConfig.util.getIntensity(lampWith("")));
        expect(LampObjectTypeConfig.util.getRange(lamp)).toBe(
            LampObjectTypeConfig.util.getRange(lampWith("")));
    });
});

