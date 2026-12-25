/** Object tags (see ObjectTagUtil). */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { runScenario } from "../helpers/scenarioRunner";
import { EMPTY_HUB, userAtCenter } from "../helpers/scenarioPresets";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ObjectMetadataEntryMap from "../../../src/shared/object/maps/objectMetadataEntryMap";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import { ENTRANCE_DOOR_OBJECT_ID } from "../../../src/shared/object/types/objectTypeConfig/doorObjectTypeConfig";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import ObjectTagUtil from "../../../src/shared/object/util/objectTagUtil";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import Room from "../../../src/shared/room/types/room";
import { INITIAL_MULTI_PLAYER_ENTRANCE_POS, UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";

const lampTypeIndex = ObjectTypeConfigMap.getIndexByType("Lamp");

const ADMIN = new User("an-admin", "Admin", UserTypeEnumMap.Admin, "admin@test.com", "");
const MEMBER = new User("a-member", "Member", UserTypeEnumMap.Member, "member@test.com", "");
const GUEST = new User("a-guest", "Guest", UserTypeEnumMap.Guest, "guest@test.com", "");

const preprocess = (rawTags: string) => ObjectMetadataEntryMap.preprocess(ObjectMetadataKeyEnumMap.Tags, rawTags);

// A lamp on the boundary wall, clear of the room's door.
function addLamp(room: Room, objectId: string, colOffset: number): AddObjectSignal
{
    const lamp = new AddObjectSignal(room.id, MEMBER.id, MEMBER.userName, lampTypeIndex, objectId,
        new ObjectTransform({x: INITIAL_MULTI_PLAYER_ENTRANCE_POS.x + colOffset, y: 2.25,
            z: INITIAL_MULTI_PLAYER_ENTRANCE_POS.z}, {x: 0, y: 0, z: -1}, {...UNIT_VEC3}));
    expect(ObjectUpdateUtil.addObject(MEMBER, room, lamp)).toBe(true);
    return lamp;
}

function canTag(user: User, room: Room, objectId: string): boolean
{
    return ObjectUpdateUtil.canSetObjectMetadata(user, room,
        new SetObjectMetadataSignal(room.id, objectId, ObjectMetadataKeyEnumMap.Tags, "marked"));
}

describe("a tags string", () => {
    it("is stored as its tags alone: trimmed of everything a tag isn't made of, without empty ones or repeats", () => {
        expect(preprocess("npc")).toBe("npc");
        expect(preprocess(" npc ,  exit ")).toBe("npc,exit");
        expect(preprocess("npc,,exit,")).toBe("npc,exit");
        expect(preprocess("npc,exit,npc")).toBe("npc,exit");
        expect(preprocess("wall 1, way-out, north_door")).toBe("wall1,way-out,north_door");
        expect(preprocess("näme!, 😀, <b>")).toBe("nme,b");
        expect(preprocess("")).toBe("");
        expect(preprocess(" , ,")).toBe("");
    });
});

describe("tagging an object", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("is an admin's to do, to an object of any type, and nobody else's", async () => {
        await runScenario({
            name: "tags in a hub",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                addLamp(room, "a-lamp", -5);

                // A lamp's own rule lets its light be set and nothing else; a door's is its superuser's.
                for (const objectId of ["a-lamp", ENTRANCE_DOOR_OBJECT_ID])
                {
                    expect(canTag(ADMIN, room, objectId), objectId).toBe(true);
                    expect(canTag(MEMBER, room, objectId), objectId).toBe(false);
                    expect(canTag(GUEST, room, objectId), objectId).toBe(false);
                }
            },
        });
    });

    it("stores the tags tidied, and finds the first object carrying one", async () => {
        await runScenario({
            name: "finding by tag",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const first = addLamp(room, "first-lamp", -5);
                const second = addLamp(room, "second-lamp", 5);
                const tag = (objectId: string, tags: string) => ObjectUpdateUtil.setObjectMetadata(ADMIN, room,
                    new SetObjectMetadataSignal(room.id, objectId, ObjectMetadataKeyEnumMap.Tags, tags));

                expect(ObjectTagUtil.findObject(room, "start")).toBeUndefined();
                expect(tag("first-lamp", " start , light")).toBe(true);
                expect(tag("second-lamp", "light")).toBe(true);

                expect(first.metadata[ObjectMetadataKeyEnumMap.Tags].str).toBe("start,light");
                expect(ObjectTagUtil.getTags(first)).toEqual(["start", "light"]);
                expect(ObjectTagUtil.hasTag(second, "light")).toBe(true);
                expect(ObjectTagUtil.hasTag(second, "start")).toBe(false);

                expect(ObjectTagUtil.findObject(room, "start")).toBe(first);
                expect(ObjectTagUtil.findObject(room, "light")).toBe(first);
                expect(ObjectTagUtil.findObject(room, "nothing")).toBeUndefined();
            },
        });
    });
});
