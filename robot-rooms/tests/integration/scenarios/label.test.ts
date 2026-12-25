/** Labels (signs on a wall, placed and edited under the doors' rule). */
import { describe, it, expect, beforeEach, vi } from "vitest";
import fs from "fs";
import path from "path";
import fc from "fast-check";
import { runScenario } from "../helpers/scenarioRunner";
import { EMPTY_HUB, EMPTY_REGULAR, userAtCenter } from "../helpers/scenarioPresets";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ObjectCategoryConfigMap from "../../../src/shared/object/maps/objectCategoryConfigMap";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import LabelTextUtil from "../../../src/shared/object/util/labelTextUtil";
import ZoneRentStateUtil from "../../../src/shared/object/util/zoneRentStateUtil";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ObjectGroup from "../../../src/shared/object/types/objectGroup";
import RemoveObjectSignal from "../../../src/shared/object/types/removeObjectSignal";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import SetObjectTransformSignal from "../../../src/shared/object/types/setObjectTransformSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import BufferState from "../../../src/shared/networking/types/bufferState";
import { MAX_ENCODED_OBJECTS_BYTES } from "../../../src/shared/networking/util/encodingUtil";
import Room from "../../../src/shared/room/types/room";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import ColorUtil from "../../../src/shared/math/util/colorUtil";
import StringUtil from "../../../src/shared/math/util/stringUtil";
import CompositionMetadataUtil from "../../../src/shared/graphics/mesh/composition/util/compositionMetadataUtil";
import { getLooks } from "../helpers/composition";
import { useFixturePictures } from "../helpers/pictureFixture";
import ImageMapUtil from "../../../src/shared/graphics/image/util/imageMapUtil";
import BehaviorPrefsUtil from "../../../src/shared/object/util/behaviorPrefsUtil";
import { DOCUMENT_ID_MAX_LENGTH, INITIAL_MULTI_PLAYER_ENTRANCE_POS,
    LABEL_COLOR_PALETTE_NAME, MAX_HOME_RENT_DOLLARS, NPC_DESC_MAX_LENGTH, OBJECT_LABEL_MAX_LENGTH,
    OBJECT_MESSAGE_MAX_LENGTH, OBJECT_NAME_MAX_LENGTH, OBJECT_TAGS_MAX_LENGTH, OBJECT_USER_NAME_MAX_LENGTH,
    UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";

const labelTypeIndex = ObjectTypeConfigMap.getIndexByType("Label");

function makeUser(id: string, userType: number, ownedRoomID: string = ""): User
{
    return new User(id, `User_${id}`, userType, `${id}@test.com`, "", "", ownedRoomID);
}

const ADMIN = makeUser("an-admin", UserTypeEnumMap.Admin);
const MEMBER = makeUser("a-member", UserTypeEnumMap.Member);
const GUEST = makeUser("a-guest", UserTypeEnumMap.Guest);
// Ownership is the user naming the room as their own.
const OWNER = makeUser("an-owner", UserTypeEnumMap.Member, "regular");

// A label on the boundary wall, clear of the room's door.
function makeLabelSignal(room: Room, sourceUser: User, objectId: string = "new-label",
    colOffset: number = -5): AddObjectSignal
{
    return new AddObjectSignal(room.id, sourceUser.id, sourceUser.userName, labelTypeIndex, objectId,
        new ObjectTransform(
            {
                x: INITIAL_MULTI_PLAYER_ENTRANCE_POS.x + colOffset,
                y: 2.25,
                z: INITIAL_MULTI_PLAYER_ENTRANCE_POS.z,
            },
            {x: 0, y: 0, z: -1}, {...UNIT_VEC3}),
        {[ObjectMetadataKeyEnumMap.Label]: new EncodableByteString("Library")});
}

describe("label permissions", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("lets an admin put up a label in a hub, and nobody else", async () => {
        await runScenario({
            name: "putting up a label in a hub",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const canAdd = (user: User) =>
                    ObjectUpdateUtil.canAddObject(user, room, makeLabelSignal(room, user));

                expect(canAdd(ADMIN)).toBe(true);
                expect(canAdd(MEMBER)).toBe(false);
                expect(canAdd(GUEST)).toBe(false);
            },
        });
    });

    it("lets a regular room's owner put up a label there, and nobody else, not even an admin", async () => {
        // The doors' rule: the room's superuser only.
        await runScenario({
            name: "putting up a label in a regular room",
            rooms: [EMPTY_REGULAR],
            users: [userAtCenter("regular")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["regular"].room;
                const canAdd = (user: User) =>
                    ObjectUpdateUtil.canAddObject(user, room, makeLabelSignal(room, user));

                expect(canAdd(OWNER)).toBe(true);
                for (const user of [ADMIN, MEMBER, GUEST])
                    expect(canAdd(user)).toBe(false);
            },
        });
    });

    it("lets only an admin take a label down, move it, or rewrite it", async () => {
        await runScenario({
            name: "editing a hub's label",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const label = makeLabelSignal(room, ADMIN);
                room.objectGroup.addObject(label);

                const canRemove = (user: User) => ObjectUpdateUtil.canRemoveObject(user, room,
                    new RemoveObjectSignal(room.id, label.objectId));
                const canMove = (user: User) => ObjectUpdateUtil.canSetObjectTransform(user, room,
                    new SetObjectTransformSignal(room.id, label.objectId, label.transform, true));
                const canRewrite = (user: User) => ObjectUpdateUtil.canSetObjectMetadata(user, room,
                    new SetObjectMetadataSignal(room.id, label.objectId, ObjectMetadataKeyEnumMap.Label, "Gallery"));

                expect(canRemove(ADMIN)).toBe(true);
                expect(canMove(ADMIN)).toBe(true);
                expect(canRewrite(ADMIN)).toBe(true);
                for (const user of [MEMBER, GUEST])
                {
                    expect(canRemove(user)).toBe(false);
                    expect(canMove(user)).toBe(false);
                    expect(canRewrite(user)).toBe(false);
                }
            },
        });
    });

    it("answers only to its text, its lettering and its look", async () => {
        await runScenario({
            name: "label metadata whitelist",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const label = makeLabelSignal(room, ADMIN);
                room.objectGroup.addObject(label);
                const canSet = (key: number, value: string) => ObjectUpdateUtil.canSetObjectMetadata(ADMIN, room,
                    new SetObjectMetadataSignal(room.id, label.objectId, key, value));

                expect(canSet(ObjectMetadataKeyEnumMap.Label, "Gallery")).toBe(true);
                expect(canSet(ObjectMetadataKeyEnumMap.LabelColor, "3")).toBe(true);
                expect(canSet(ObjectMetadataKeyEnumMap.LabelFont, LabelTextUtil.encodeFont(false, 96))).toBe(true);
                expect(canSet(ObjectMetadataKeyEnumMap.InstancedMeshComposition, getLooks("Label")[0].stored)).toBe(true);
                // Only as one of its own looks.
                expect(canSet(ObjectMetadataKeyEnumMap.InstancedMeshComposition, getLooks("Canvas")[1].stored)).toBe(false);
                expect(canSet(ObjectMetadataKeyEnumMap.InstancedMeshComposition, "abc")).toBe(false);

                expect(canSet(ObjectMetadataKeyEnumMap.ImagePath, "some/image")).toBe(false);
                expect(canSet(ObjectMetadataKeyEnumMap.DestinationRoomId, "some-room")).toBe(false);
                expect(canSet(ObjectMetadataKeyEnumMap.LightProperties, "abc")).toBe(false);
            },
        });
    });
});

describe("a label's lettering", () => {
    const fontSizes = LabelTextUtil.fontSizes;
    const withFont = (font?: string) => new AddObjectSignal("room", "user", "User", labelTypeIndex, "label",
        new ObjectTransform({x: 1, y: 1, z: 1}, {x: 0, y: 0, z: -1}, {...UNIT_VEC3}),
        font == undefined ? {} : {[ObjectMetadataKeyEnumMap.LabelFont]: new EncodableByteString(font)});

    it("comes back exactly as it was set, on any size the stepper offers", () => {
        fc.assert(fc.property(fc.boolean(), fc.constantFrom(...fontSizes), (autoSize, fontSize) => {
            expect(LabelTextUtil.getFont(withFont(LabelTextUtil.encodeFont(autoSize, fontSize))))
                .toEqual({autoSize, fontSize});
        }));
    });
});

describe("a room full of the longest text", () => {
    // Four bytes each in UTF-8, the most a character can take.
    const longest = (numCharacters: number) => "😀".repeat(numCharacters);
    // So each type that shows pictures has one on offer, whichever of the shipped ones are enabled.
    useFixturePictures();

    it("fits the encoding buffer with every category at its cap", () => {
        // Any path the manifest has given, since a stored canvas or prop keeps naming a disabled image.
        const manifest = JSON.parse(fs.readFileSync(path.join(__dirname,
            "../../../../public/app/assets/pictures/manifest.json"), "utf8")) as {images: {path: string}[]};
        const longestImagePath = manifest.images.map(image => image.path).reduce((a, b) => (a.length >= b.length) ? a : b);
        // Every string as long as it can be stored (compositions as their codec writes them).
        const longestMetadata: {[key: number]: string} = {
            [ObjectMetadataKeyEnumMap.SentMessage]: longest(OBJECT_MESSAGE_MAX_LENGTH),
            [ObjectMetadataKeyEnumMap.ImagePath]: longestImagePath,
            [ObjectMetadataKeyEnumMap.Label]: longest(OBJECT_LABEL_MAX_LENGTH),
            [ObjectMetadataKeyEnumMap.LabelColor]: `${ColorUtil.getPaletteSize(LABEL_COLOR_PALETTE_NAME) - 1}`,
            [ObjectMetadataKeyEnumMap.LabelFont]: LabelTextUtil.encodeFont(false,
                LabelTextUtil.fontSizes[LabelTextUtil.fontSizes.length - 1]),
            // Room ids are ASCII document ids.
            [ObjectMetadataKeyEnumMap.DestinationRoomId]: "r".repeat(DOCUMENT_ID_MAX_LENGTH),
            [ObjectMetadataKeyEnumMap.DestinationDoorLabel]: longest(OBJECT_LABEL_MAX_LENGTH),
            [ObjectMetadataKeyEnumMap.DoorType]: "0",
            [ObjectMetadataKeyEnumMap.LightProperties]: "~~~",
            [ObjectMetadataKeyEnumMap.ZoneUserName]: longest(OBJECT_USER_NAME_MAX_LENGTH),
            [ObjectMetadataKeyEnumMap.BehaviorPrefs]: BehaviorPrefsUtil.encode({...BehaviorPrefsUtil.decode(""),
                description: longest(NPC_DESC_MAX_LENGTH)}),
            // A kiosk of a home with the longest name, at the highest fee, rented by the longest name until the last
            // moment there is.
            [ObjectMetadataKeyEnumMap.ZoneRent]: ZoneRentStateUtil.encode({zoneName: longest(OBJECT_NAME_MAX_LENGTH),
                monthlyFee: MAX_HOME_RENT_DOLLARS, renterUserName: longest(OBJECT_USER_NAME_MAX_LENGTH),
                rentEndTime: Number.MAX_SAFE_INTEGER}),
        };
        // As long as tags and a name may be (see ObjectTagUtil, LabelTextUtil.isShortName).
        const longestTags = "t".repeat(OBJECT_TAGS_MAX_LENGTH);
        const longestName = longest(OBJECT_NAME_MAX_LENGTH);
        // Asked of an admin in a hub, who may write the most, of an object not yet in it, which may come with anything.
        const hub = {roomType: RoomTypeEnumMap.Hub, objectById: {}} as Room;
        const canHoldValue = (config: ReturnType<typeof ObjectTypeConfigMap.getConfigByIndex>, key: number,
            value: string) => {
            const obj = new AddObjectSignal("room", ADMIN.id, ADMIN.userName, 0, "x",
                new ObjectTransform({...UNIT_VEC3}, {x: 0, y: 0, z: -1}, {...UNIT_VEC3}));
            return config.canUserSetObjectMetadata(ADMIN, hub, obj, new SetObjectMetadataSignal("room", "x", key, value));
        };
        // A type that shows any of the pictures stands for one showing the longest path (of either subfolder).
        const canHold = (config: ReturnType<typeof ObjectTypeConfigMap.getConfigByIndex>, key: number) =>
            (key == ObjectMetadataKeyEnumMap.ImagePath)
                ? ImageMapUtil.getImageMap("PictureImageMap").getImageMetadataList().some(image =>
                    canHoldValue(config, key, image.path))
                : canHoldValue(config, key, longestMetadata[key]);

        const objects: AddObjectSignal[] = [];
        for (const config of ObjectTypeConfigMap.getAllConfigs())
        {
            const cap = ObjectCategoryConfigMap.getConfig(config.category).maxCountPerRoom;
            if (cap == undefined)
                continue;
            const objectTypeIndex = ObjectTypeConfigMap.getIndexByType(config.objectType);
            for (let i = 0; i < cap; ++i)
            {
                // Players each have their own owner, with a name as long as a name can be.
                const owner = `${config.objectType}-owner-${i}`;
                const obj = new AddObjectSignal("room", owner, "n".repeat(16), objectTypeIndex,
                    StringUtil.getHashCode(`${config.objectType}/${i}`).toString(36),
                    new ObjectTransform({x: 1, y: 1, z: 1}, {x: 0, y: 0, z: -1}, {...UNIT_VEC3}));
                for (const key of Object.keys(longestMetadata).map(Number))
                {
                    if (config.objectType == "Player" ? key == ObjectMetadataKeyEnumMap.SentMessage : canHold(config, key))
                        obj.metadata[key] = new EncodableByteString(longestMetadata[key]);
                }
                // Tags are an admin's to give to an object of any type, and a name to one with no text to show.
                obj.metadata[ObjectMetadataKeyEnumMap.Tags] = new EncodableByteString(longestTags);
                if (obj.metadata[ObjectMetadataKeyEnumMap.Label] == undefined
                    && canHoldValue(config, ObjectMetadataKeyEnumMap.Label, longestName))
                {
                    obj.metadata[ObjectMetadataKeyEnumMap.Label] = new EncodableByteString(longestName);
                }
                const composer = config.components.spawnedByAny?.instancedMeshComposer;
                if (composer)
                {
                    obj.metadata[ObjectMetadataKeyEnumMap.InstancedMeshComposition] = new EncodableByteString(
                        CompositionMetadataUtil.encode(composer.codecType, composer.codecVersion,
                            composer.generateDefaultParts(obj).params));
                }
                objects.push(obj);
            }
        }

        // Measured in a buffer with room to spare, since writes past a typed array's end are dropped.
        const bufferState = new BufferState(new Uint8Array(4 * MAX_ENCODED_OBJECTS_BYTES));
        new ObjectGroup(objects).encodeWithParams(bufferState, {});
        expect(bufferState.byteIndex).toBeLessThanOrEqual(MAX_ENCODED_OBJECTS_BYTES);
    });
});
