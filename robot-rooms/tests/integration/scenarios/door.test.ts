/** Doors (see @docs/geometry/door_design.md). */
import { describe, it, expect, beforeEach, vi } from "vitest";
import fc from "fast-check";
import { runScenario } from "../helpers/scenarioRunner";
import { EMPTY_HUB, EMPTY_REGULAR, hubRoom, userAtCenter } from "../helpers/scenarioPresets";
import { getLooks } from "../helpers/composition";
import { getPendingSignals } from "../helpers/invariants";
import type { ConnectedUser } from "../helpers/serverHarness";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ServerUserManager from "../../../src/server/user/serverUserManager";
import UserSessionUtil from "../../../src/server/user/util/userSessionUtil";
import SpawnHotspotUtil from "../../../src/server/room/util/spawnHotspotUtil";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import ObjectMetadataEntryMap from "../../../src/shared/object/maps/objectMetadataEntryMap";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import DoorObjectTypeConfig, { DOOR_USE_DISTANCE, ENTERING_SPEED, ENTRANCE_DIST_IN_FRONT_OF_DOOR,
    ENTRANCE_DOOR_OBJECT_ID, SPAWN_DIST_BEHIND_DOOR } from "../../../src/shared/object/types/objectTypeConfig/doorObjectTypeConfig";
import { PLAYER_HEIGHT } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import DoorEntranceUtil, { EXIT_REACH } from "../../../src/shared/object/util/doorEntranceUtil";
import RequestRoomChangeSignal from "../../../src/shared/room/types/requestRoomChangeSignal";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import RemoveObjectSignal from "../../../src/shared/object/types/removeObjectSignal";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import SetObjectTransformSignal from "../../../src/shared/object/types/setObjectTransformSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import { DoorTypeEnumMap } from "../../../src/shared/object/types/doorType";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import Room from "../../../src/shared/room/types/room";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import Vec3 from "../../../src/shared/math/types/vec3";
import { INITIAL_MULTI_PLAYER_ENTRANCE_POS, MAX_ROOM_X, MAX_ROOM_Z, MESSAGE_LINK_ADDRESS_MAX_LENGTH,
    SITE_URL, UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";

const doorTypeIndex = ObjectTypeConfigMap.getIndexByType("Door");
const DOOR_FOOTPRINT_HEIGHT =
    DoorObjectTypeConfig.components.spawnedByAny.collider.baseHitboxSize.sizeY;

function makeUser(id: string, userType: number, ownedRoomID: string = ""): User
{
    return new User(id, `User_${id}`, userType, `${id}@test.com`, "", "", ownedRoomID);
}

const ADMIN = makeUser("an-admin", UserTypeEnumMap.Admin);
const MEMBER = makeUser("a-member", UserTypeEnumMap.Member);
const GUEST = makeUser("a-guest", UserTypeEnumMap.Guest);
// Ownership is the user naming the room as their own.
const OWNER = makeUser("an-owner", UserTypeEnumMap.Member, "regular");

// A web page a door may lead out of the game to, as a browser writes its address.
const WEB_PAGE = `${SITE_URL}/library.html`;

// A door on the boundary wall, well clear of the room's existing one.
function makeDoorSignal(room: Room, sourceUser: User, objectId: string = "new-door"): AddObjectSignal
{
    return new AddObjectSignal(room.id, sourceUser.id, sourceUser.userName, doorTypeIndex, objectId,
        new ObjectTransform(
            {
                x: INITIAL_MULTI_PLAYER_ENTRANCE_POS.x - 5,
                y: 0.5 * DOOR_FOOTPRINT_HEIGHT,
                z: INITIAL_MULTI_PLAYER_ENTRANCE_POS.z,
            },
            {x: 0, y: 0, z: -1}, {...UNIT_VEC3}));
}

function getEntranceDoor(room: Room): AddObjectSignal
{
    const door = room.objectById[ENTRANCE_DOOR_OBJECT_ID];
    expect(door, "the room came out with no way in").toBeDefined();
    return door;
}

describe("door permissions", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("lets an admin hang a door in a hub, and nobody else", async () => {
        await runScenario({
            name: "hanging a door in a hub",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const canAdd = (user: User) => ObjectUpdateUtil.canAddObject(user, room, makeDoorSignal(room, user));

                expect(canAdd(ADMIN)).toBe(true);
                expect(canAdd(MEMBER)).toBe(false);
                expect(canAdd(GUEST)).toBe(false);
            },
        });
    });

    it("lets a regular room's owner hang a door there, and nobody else, not even an admin", async () => {
        await runScenario({
            name: "hanging a door in a regular room",
            rooms: [EMPTY_REGULAR],
            users: [userAtCenter("regular")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["regular"].room;
                const canAdd = (user: User) => ObjectUpdateUtil.canAddObject(user, room, makeDoorSignal(room, user));

                expect(canAdd(OWNER)).toBe(true);
                for (const user of [ADMIN, MEMBER, GUEST])
                    expect(canAdd(user)).toBe(false);
            },
        });
    });

    it("lets only an admin take a hub's door down, move it, or re-wire it", async () => {
        await runScenario({
            name: "editing a hub's door",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const door = getEntranceDoor(room);

                const canRemove = (user: User) => ObjectUpdateUtil.canRemoveObject(user, room, new RemoveObjectSignal(room.id, door.objectId));
                const canMove = (user: User) => ObjectUpdateUtil.canSetObjectTransform(user, room, new SetObjectTransformSignal(room.id,
                        door.objectId, door.transform, true));
                const canRename = (user: User) => ObjectUpdateUtil.canSetObjectMetadata(user, room, new SetObjectMetadataSignal(room.id,
                        door.objectId, ObjectMetadataKeyEnumMap.Label, "Library"));

                expect(canRemove(ADMIN)).toBe(true);
                expect(canMove(ADMIN)).toBe(true);
                expect(canRename(ADMIN)).toBe(true);

                for (const user of [MEMBER, GUEST])
                {
                    expect(canRemove(user)).toBe(false);
                    expect(canMove(user)).toBe(false);
                    expect(canRename(user)).toBe(false);
                }
            },
        });
    });

    it("answers only to the metadata a door has", async () => {
        await runScenario({
            name: "door metadata whitelist",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const door = getEntranceDoor(room);
                const canSet = (key: number, value: string) =>
                    ObjectUpdateUtil.canSetObjectMetadata(ADMIN, room,
                        new SetObjectMetadataSignal(room.id, door.objectId, key, value));

                expect(canSet(ObjectMetadataKeyEnumMap.Label, "Library")).toBe(true);
                expect(canSet(ObjectMetadataKeyEnumMap.LabelColor, "3")).toBe(true);
                expect(canSet(ObjectMetadataKeyEnumMap.DestinationRoomId, "some-room")).toBe(true);
                expect(canSet(ObjectMetadataKeyEnumMap.DestinationDoorLabel, "Back Door")).toBe(true);
                expect(canSet(ObjectMetadataKeyEnumMap.DestinationUrl, WEB_PAGE)).toBe(true);
                expect(canSet(ObjectMetadataKeyEnumMap.DoorType,
                    `${DoorTypeEnumMap.DefaultEntrance}`)).toBe(true);
                expect(canSet(ObjectMetadataKeyEnumMap.InstancedMeshComposition, getLooks("Door")[1].stored)).toBe(true);
                // Only as one of its own finishes.
                expect(canSet(ObjectMetadataKeyEnumMap.InstancedMeshComposition, "abc")).toBe(false);

                // A door displays no picture and says nothing, so neither key means anything on one.
                expect(canSet(ObjectMetadataKeyEnumMap.ImagePath, "some/image.webp")).toBe(false);
                expect(canSet(ObjectMetadataKeyEnumMap.SentMessage, "hello")).toBe(false);
            },
        });
    });

    it("lets only an admin lead a door out of the game, to a web page, and only where the door is theirs to edit", async () => {
        await runScenario({
            name: "a door's web page",
            rooms: [EMPTY_HUB, EMPTY_REGULAR],
            users: [userAtCenter("hub"), userAtCenter("regular")],
            assertions: () => {
                const hub = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const regular = ServerRoomManager.roomRuntimeMemories["regular"].room;
                const canSet = (user: User, room: Room, key: number, value: string) =>
                    ObjectUpdateUtil.canSetObjectMetadata(user, room,
                        new SetObjectMetadataSignal(room.id, getEntranceDoor(room).objectId, key, value));
                const canLeadOut = (user: User, room: Room) => canSet(user, room, ObjectMetadataKeyEnumMap.DestinationUrl, WEB_PAGE);

                expect(canLeadOut(ADMIN, hub)).toBe(true);
                for (const user of [MEMBER, GUEST])
                    expect(canLeadOut(user, hub)).toBe(false);

                // A room's owner wires its doors to rooms, but not out of the game; nor does an admin there, whose
                // room it isn't.
                expect(canSet(OWNER, regular, ObjectMetadataKeyEnumMap.DestinationRoomId, "some-room")).toBe(true);
                for (const user of [OWNER, ADMIN, MEMBER, GUEST])
                    expect(canLeadOut(user, regular)).toBe(false);

                // Nor does a door come with a web page its user couldn't give it.
                const withWebPage = (room: Room, user: User) => {
                    const door = makeDoorSignal(room, user);
                    door.metadata[ObjectMetadataKeyEnumMap.DestinationUrl] = new EncodableByteString(WEB_PAGE);
                    return door;
                };
                expect(ObjectUpdateUtil.canAddObject(OWNER, regular, makeDoorSignal(regular, OWNER))).toBe(true);
                expect(ObjectUpdateUtil.canAddObject(OWNER, regular, withWebPage(regular, OWNER))).toBe(false);
                expect(ObjectUpdateUtil.canAddObject(ADMIN, hub, withWebPage(hub, ADMIN))).toBe(true);
            },
        });
    });
});

describe("what a door makes of the values it is handed", () => {
    it("keeps the web page a door leads to as a browser writes its address, and anything else as none", () => {
        const preprocess = (value: string) => ObjectMetadataEntryMap.preprocess(
            ObjectMetadataKeyEnumMap.DestinationUrl, value);

        expect(preprocess(WEB_PAGE)).toBe(WEB_PAGE);
        expect(preprocess("  HTTPS://ThingsPool.net/library.html  ")).toBe(WEB_PAGE);
        expect(preprocess("http://example.com")).toBe("http://example.com/");
        expect(preprocess("www.example.com/a page")).toBe("https://www.example.com/a%20page");

        // Only a page on the web: no other scheme, no address without a site, none that carries a sign-in.
        for (const other of ["", "   ", "library.html", "/library.html", "thingspool.net", "javascript:alert(1)",
            "data:text/html,hello", "ftp://example.com/file", "mailto:someone@example.com", "https://",
            "https://someone:secret@example.com/"])
        {
            expect(preprocess(other), other).toBe("");
        }

        // As long as a link's address may be (see MessageLinkUtil), and no longer.
        const root = "https://example.com/";
        const longest = root + "a".repeat(MESSAGE_LINK_ADDRESS_MAX_LENGTH - root.length);
        expect(preprocess(longest)).toBe(longest);
        expect(preprocess(`${longest}a`)).toBe("");

        // Stored again, it stays as it is.
        for (const address of [WEB_PAGE, "www.example.com/a page", longest])
            expect(preprocess(preprocess(address))).toBe(preprocess(address));
    });
});

/**
 * Arrival spawn: the named door, else any entrance door, else any door, else the room itself.
 */
describe("choosing where a player arrives", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    // Another door on the entrance's wall, at the given x.
    function addDoor(room: Room, objectId: string, x: number, label: string, doorType: number)
    {
        const door = DoorObjectTypeConfig.util.makeEntranceDoor(room.id, {...INITIAL_MULTI_PLAYER_ENTRANCE_POS, x});
        door.objectId = objectId;
        door.metadata[ObjectMetadataKeyEnumMap.Label] = new EncodableByteString(label);
        door.metadata[ObjectMetadataKeyEnumMap.DoorType] = new EncodableByteString(`${doorType}`);
        room.objectGroup.addObject(door);
        return door;
    }

    it("puts him behind the door he was sent to, wherever that door is", async () => {
        await runScenario({
            name: "named destination door",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const named = addDoor(room, "side-door", 6.5, "Side Door",
                    DoorTypeEnumMap.CustomEntrance);

                const {pos, dir} = SpawnHotspotUtil.pickSpawnTransform(room, "Side Door");

                // Behind the door (inside its wall), on its floor, facing into the room; the entrance
                // stride carries the player through.
                expect(pos.x).toBeCloseTo(named.transform.pos.x, 3);
                expect(pos.z).toBeCloseTo(named.transform.pos.z + SPAWN_DIST_BEHIND_DOOR, 3);
                expect(dir.z).toBeCloseTo(1, 3);
            },
        });
    });

    it("falls back on the middle of the room when it holds no door at all", async () => {
        await runScenario({
            name: "no doors",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                for (const objectId of Object.keys(room.objectById))
                {
                    if (room.objectById[objectId].objectTypeIndex === doorTypeIndex)
                        room.objectGroup.removeObject(objectId);
                }

                const {pos} = SpawnHotspotUtil.pickSpawnTransform(room, "");
                expect(pos.x).toBeCloseTo(0.5 * MAX_ROOM_X, 3);
                expect(pos.z).toBeCloseTo(0.5 * MAX_ROOM_Z, 3);
            },
        });
    });
});

/**
 * Leaving through a door: the others are told which door a player went through, to see their body walk into it, the walk
 * out of it reversed. A player who goes any other way, or from out of the door's reach, is told of with no door.
 */
describe("leaving through a door", () => {
    const OTHER_HUB = "other-hub";

    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    // Where the middle of a body is that stands `ahead` in front of the door's face and `aside` along it.
    function inFrontOf(door: AddObjectSignal, ahead: number, aside: number = 0): Vec3
    {
        const {pos, dir} = door.transform;
        return {x: pos.x + dir.x * ahead - dir.z * aside, y: DoorObjectTypeConfig.util.getFloorY(door) + 0.5 * PLAYER_HEIGHT,
            z: pos.z + dir.z * ahead + dir.x * aside};
    }

    // Where the room has the user's player.
    function standAt(ctx: ConnectedUser, pos: Vec3): void
    {
        Object.assign(ServerUserManager.getPlayerObject(ctx.user.id)!.transform.pos, pos);
    }

    function goThrough(ctx: ConnectedUser, exitDoorId: string): Promise<void>
    {
        return ServerRoomManager.onRequestRoomChangeSignalReceived(ctx.socketUserContext,
            new RequestRoomChangeSignal(OTHER_HUB, false, "", exitDoorId));
    }

    // The door a user was told a player left by, as they were told of its removal.
    function exitDoorToldTo(ctx: ConnectedUser, playerId: string): string | undefined
    {
        return getPendingSignals(ctx, "removeObjectSignal")
            .find((signal: RemoveObjectSignal) => signal.objectId == playerId)?.exitDoorId;
    }

    it("tells the others the door a player went through, from anywhere within its reach", async () => {
        await runScenario({
            name: "leaving by a door",
            rooms: [EMPTY_HUB, hubRoom(OTHER_HUB)],
            users: [userAtCenter("hub"), userAtCenter("hub"), userAtCenter("hub")],
            assertions: async ({ users }) => {
                const [stayer, ...leavers] = users;
                const door = getEntranceDoor(ServerRoomManager.roomRuntimeMemories["hub"].room);
                // As far as the door is used from, and to one side at the edge of where the room may last have had them.
                const diagonal = (EXIT_REACH - 0.01) / Math.SQRT2;
                const spots = [inFrontOf(door, DOOR_USE_DISTANCE), inFrontOf(door, diagonal, diagonal)];

                for (const [i, leaver] of leavers.entries())
                {
                    const playerId = ServerUserManager.getPlayerObject(leaver.user.id)!.objectId;
                    standAt(leaver, spots[i]);
                    await goThrough(leaver, door.objectId);

                    expect(ServerRoomManager.currentRoomIDByUserID[leaver.user.id]).toBe(OTHER_HUB);
                    expect(exitDoorToldTo(stayer, playerId), JSON.stringify(spots[i])).toBe(door.objectId);
                }
            },
        });
    });

    it("takes a player out of the game by a door to a web page, whatever room they ask for, telling the others the door " +
        "as any other's; the end of their connection then finds them gone", async () => {
        await runScenario({
            name: "leaving the game by a door",
            rooms: [EMPTY_HUB, hubRoom(OTHER_HUB)],
            users: [userAtCenter("hub"), userAtCenter("hub"), userAtCenter("hub")],
            assertions: async ({ users }) => {
                const [stayer, near, far] = users;
                const door = getEntranceDoor(ServerRoomManager.roomRuntimeMemories["hub"].room);
                door.metadata[ObjectMetadataKeyEnumMap.DestinationUrl] = new EncodableByteString(WEB_PAGE);
                const playerIds = users.map(ctx => ServerUserManager.getPlayerObject(ctx.user.id)!.objectId);
                standAt(near, inFrontOf(door, 1));
                standAt(far, inFrontOf(door, EXIT_REACH + 0.01));

                for (const ctx of [near, far])
                {
                    await goThrough(ctx, door.objectId);
                    // In no room, though still connected while their page goes.
                    expect(ServerRoomManager.currentRoomIDByUserID[ctx.user.id], ctx.user.userName).toBeUndefined();
                    expect(ServerUserManager.hasUser(ctx.user.id), ctx.user.userName).toBe(true);
                }
                expect(exitDoorToldTo(stayer, playerIds[1])).toBe(door.objectId);
                expect(exitDoorToldTo(stayer, playerIds[2])).toBe("");

                vi.mocked(console.error).mockClear();
                for (const ctx of [near, far])
                    await UserSessionUtil.release(ctx.socketUserContext);
                for (const i of [1, 2])
                {
                    expect(getPendingSignals(stayer, "removeObjectSignal")
                        .filter((signal: RemoveObjectSignal) => signal.objectId == playerIds[i])).toHaveLength(1);
                }
                expect(console.error).not.toHaveBeenCalled();
            },
        });
    });

    it("walks a body onto the line arrivals walk out along, no nearer the door than it was, and in to where they start",
        async () => {
        await runScenario({
            name: "the walk into a door",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const door = getEntranceDoor(room);
                const {pos: face, dir} = door.transform;
                const start = DoorEntranceUtil.getArrivalTransform(room, door).pos;
                const ahead = (pos: Vec3) => (pos.x - face.x) * dir.x + (pos.z - face.z) * dir.z;
                const aside = (pos: Vec3) => (pos.z - face.z) * dir.x - (pos.x - face.x) * dir.z;

                // Tenths of a unit, from touching the wall to the edge of the door's reach.
                fc.assert(fc.property(fc.integer({min: 4, max: 35}), fc.integer({min: -35, max: 35}), (tenthsAhead, tenthsAside) => {
                    const from = inFrontOf(door, tenthsAhead / 10, tenthsAside / 10);
                    const walk = DoorEntranceUtil.getWalkIn(door, from);

                    expect(walk.map(({speed}) => speed)).toEqual([ENTERING_SPEED, ENTERING_SPEED]);
                    const [onLine, end] = walk.map(({pos}) => pos);
                    expect(aside(onLine)).toBeCloseTo(0, 6);
                    expect(ahead(onLine)).toBeCloseTo(Math.min(tenthsAhead / 10, ENTRANCE_DIST_IN_FRONT_OF_DOOR), 6);
                    expect(onLine.y).toBeCloseTo(start.y, 6);
                    for (const axis of ["x", "y", "z"] as const)
                        expect(end[axis]).toBeCloseTo(start[axis], 6);
                }));
            },
        });
    });
});
