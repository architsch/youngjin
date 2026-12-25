/** NPCs (characters an admin stands on a floor; see NpcObjectTypeConfig). */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { runScenario } from "../helpers/scenarioRunner";
import { EMPTY_HUB, EMPTY_REGULAR, userAtCenter } from "../helpers/scenarioPresets";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import ObjectCategoryConfigMap from "../../../src/shared/object/maps/objectCategoryConfigMap";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import NpcObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/npcObjectTypeConfig";
import BehaviorPrefs from "../../../src/shared/object/types/behaviorPrefs";
import BehaviorPrefsUtil, { DEFAULT_MIN_IDLE_TIME, DEFAULT_WANDER_RADIUS, LONGEST_IDLE_TIME, MAX_WANDER_RADIUS,
    SHORTEST_IDLE_TIME } from "../../../src/shared/object/util/behaviorPrefsUtil";
import ObjectGroup from "../../../src/shared/object/types/objectGroup";
import BufferState from "../../../src/shared/networking/types/bufferState";
import { writeLegacyObjectGroup } from "../helpers/legacyObjectGroup";
import RemoveObjectSignal from "../../../src/shared/object/types/removeObjectSignal";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import SetObjectTransformSignal from "../../../src/shared/object/types/setObjectTransformSignal";
import ObjectAttachmentUtil from "../../../src/shared/object/util/objectAttachmentUtil";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import QuarterTurnsUtil from "../../../src/shared/object/util/quarterTurnsUtil";
import Room from "../../../src/shared/room/types/room";
import RoomFile from "../../../src/shared/room/types/roomFile";
import { COLLISION_LAYER_HEIGHT, DIR_VEC_BY_NAME, NPC_DESC_MAX_LENGTH, OBJECT_NAME_MAX_LENGTH, STOREY_FLOOR_COLLISION_LAYER, UNIT_VEC3,
    VOXEL_CELL_SIZE } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import VoxelUpdateUtil from "../../../src/shared/voxel/util/voxelUpdateUtil";

const npcTypeIndex = ObjectTypeConfigMap.getIndexByType("Npc");

const ADMIN = new User("an-admin", "Admin", UserTypeEnumMap.Admin, "admin@test.com", "");
const MEMBER = new User("a-member", "Member", UserTypeEnumMap.Member, "member@test.com", "");
const GUEST = new User("a-guest", "Guest", UserTypeEnumMap.Guest, "guest@test.com", "");
// The owner of the regular fixture room.
const OWNER = new User("an-owner", "Owner", UserTypeEnumMap.Member, "owner@test.com", "", "", "regular");

// The step of the grid an attached object is placed on across its face: half a block (see ObjectAttachmentUtil).
const GRID_STEP = 0.5 * VOXEL_CELL_SIZE;

// The middle of a voxel well inside the room, and the voxel itself.
const SPOT = {x: 10.25, z: 10.25};
const SPOT_ROW = VoxelQueryUtil.getVoxelRowFromWorldZ(SPOT.z);
const SPOT_COL = VoxelQueryUtil.getVoxelColFromWorldX(SPOT.x);

// Standing at the spot, on a floor at the given height.
function makeNpcSignal(room: Room, sourceUser: User, floorY: number = 0, objectId: string = "an-npc",
    dir = DIR_VEC_BY_NAME["+y"]): AddObjectSignal
{
    return new AddObjectSignal(room.id, sourceUser.id, sourceUser.userName, npcTypeIndex, objectId,
        new ObjectTransform({x: SPOT.x, y: floorY, z: SPOT.z}, {...dir}, {...UNIT_VEC3}),
        {[ObjectMetadataKeyEnumMap.Label]: new EncodableByteString("Receptionist")});
}

describe("NPCs", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("are an admin's alone to lay, in a hub or in somebody's own room", async () => {
        await runScenario({
            name: "laying an NPC",
            rooms: [EMPTY_HUB, EMPTY_REGULAR],
            users: [userAtCenter("hub"), userAtCenter("regular")],
            assertions: () => {
                for (const roomID of ["hub", "regular"])
                {
                    const room = ServerRoomManager.roomRuntimeMemories[roomID].room;
                    const canAdd = (user: User) => ObjectUpdateUtil.canAddObject(user, room, makeNpcSignal(room, user));
                    expect(canAdd(ADMIN), roomID).toBe(true);
                    expect(canAdd(MEMBER), roomID).toBe(false);
                    expect(canAdd(GUEST), roomID).toBe(false);
                    expect(canAdd(OWNER), roomID).toBe(false);
                    // Nor under somebody else's name.
                    expect(ObjectUpdateUtil.canAddObject(ADMIN, room, makeNpcSignal(room, MEMBER)), roomID).toBe(false);
                }
            },
        });
    });

    it("stand on floors only: never on a wall or under a ceiling", async () => {
        await runScenario({
            name: "where an NPC faces",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                expect(ObjectAttachmentUtil.allowsFacing(npcTypeIndex, DIR_VEC_BY_NAME["+y"])).toBe(true);
                for (const facing of ["-y", "+x", "-x", "+z", "-z"])
                {
                    expect(ObjectAttachmentUtil.allowsFacing(npcTypeIndex, DIR_VEC_BY_NAME[facing]), facing).toBe(false);
                    expect(ObjectUpdateUtil.canAddObject(ADMIN, room,
                        makeNpcSignal(room, ADMIN, 0, "an-npc", DIR_VEC_BY_NAME[facing])), facing).toBe(false);
                }
            },
        });
    });

    const acceptsIn = (room: Room) => (user: User, obj: AddObjectSignal) => (tr: ObjectTransform) =>
        ObjectUpdateUtil.canSetObjectTransform(user, room, new SetObjectTransformSignal(room.id, obj.objectId, tr, true));

    it("step to the nearest floor that takes them as the block they stand on goes, for whoever may move them",
        async () => {
        await runScenario({
            name: "an NPC stepping aside",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const accepts = acceptsIn(room);
                // On the slab, with the block under its middle taken: beside it, on the same floor, as the server takes
                // the move and then the block.
                const upperFloorY = (STOREY_FLOOR_COLLISION_LAYER + 1) * COLLISION_LAYER_HEIGHT;
                const onSlab = makeNpcSignal(room, ADMIN, upperFloorY, "on-the-slab");
                expect(ObjectUpdateUtil.addObject(ADMIN, room, onSlab)).toBe(true);
                const underItsMiddle = VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(SPOT_ROW, SPOT_COL,
                    STOREY_FLOOR_COLLISION_LAYER);
                expect(ObjectAttachmentUtil.findSpotSteppingAside(room, onSlab, underItsMiddle, accepts(GUEST, onSlab)))
                    .toBeUndefined();
                const stepped = ObjectAttachmentUtil.findSpotSteppingAside(room, onSlab, underItsMiddle,
                    accepts(ADMIN, onSlab))!;
                expect(stepped.pos.y).toBe(upperFloorY);
                // The least step that takes a footprint as wide as an NPC's, from over a block's middle, off that block.
                expect(Math.hypot(stepped.pos.x - SPOT.x, stepped.pos.z - SPOT.z)).toBeCloseTo(3 * GRID_STEP, 6);
                expect(ObjectUpdateUtil.setObjectTransform(ADMIN, room,
                    new SetObjectTransformSignal(room.id, onSlab.objectId, stepped, true)).desyncDetected).toBe(false);
                expect(VoxelUpdateUtil.removeVoxelBlock(ADMIN, room.voxelGrid.voxels, underItsMiddle, room)).toBe(true);
            },
        });
    });

    it("take a short name, their looks and the way they face from an admin, and nothing from anybody else", async () => {
        await runScenario({
            name: "editing an NPC",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const npc = makeNpcSignal(room, ADMIN);
                expect(ObjectUpdateUtil.addObject(ADMIN, room, npc)).toBe(true);
                const canSet = (user: User, key: number, value: string) => ObjectUpdateUtil.canSetObjectMetadata(
                    user, room, new SetObjectMetadataSignal(room.id, npc.objectId, key, value));

                expect(canSet(ADMIN, ObjectMetadataKeyEnumMap.Label, "Guide")).toBe(true);
                expect(canSet(ADMIN, ObjectMetadataKeyEnumMap.Label, "g".repeat(OBJECT_NAME_MAX_LENGTH))).toBe(true);
                expect(canSet(ADMIN, ObjectMetadataKeyEnumMap.Label, "g".repeat(OBJECT_NAME_MAX_LENGTH + 1))).toBe(false);
                expect(canSet(ADMIN, ObjectMetadataKeyEnumMap.QuarterTurns, QuarterTurnsUtil.encode(1))).toBe(true);
                expect(canSet(ADMIN, ObjectMetadataKeyEnumMap.InstancedMeshComposition, "\"!!!\"!!!&&---\"")).toBe(true);
                for (const user of [MEMBER, GUEST])
                {
                    expect(canSet(user, ObjectMetadataKeyEnumMap.Label, "Guide")).toBe(false);
                    expect(canSet(user, ObjectMetadataKeyEnumMap.QuarterTurns, QuarterTurnsUtil.encode(1))).toBe(false);
                }
            },
        });
    });

    it("take how they are played from an admin alone, as the nearest it can be", async () => {
        await runScenario({
            name: "setting how an NPC is played",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const npc = makeNpcSignal(room, ADMIN);
                expect(ObjectUpdateUtil.addObject(ADMIN, room, npc)).toBe(true);
                const set = (user: User, value: string) => ObjectUpdateUtil.setObjectMetadata(user, room,
                    new SetObjectMetadataSignal(room.id, npc.objectId, ObjectMetadataKeyEnumMap.BehaviorPrefs, value));
                const stored = () => room.objectById[npc.objectId].metadata[ObjectMetadataKeyEnumMap.BehaviorPrefs]?.str;
                const prefs = () => BehaviorPrefsUtil.getObjectPrefs(room.objectById[npc.objectId]);
                const encode = (changed: Partial<BehaviorPrefs>) =>
                    BehaviorPrefsUtil.encode({...BehaviorPrefsUtil.decode(""), ...changed});

                // Until an admin says otherwise, a guide going a little way on its own floor now and then, and home
                // after each wander.
                expect(prefs()).toEqual({personality: "guide", wanderRadius: DEFAULT_WANDER_RADIUS, canClimb: false,
                    anchoredToHome: true, minIdleTime: DEFAULT_MIN_IDLE_TIME, maxIdleTime: LONGEST_IDLE_TIME,
                    description: ""});

                for (const user of [MEMBER, GUEST])
                {
                    expect(set(user, encode({personality: "jester"}))).toBe(false);
                    expect(set(user, encode({description: "The librarian"}))).toBe(false);
                }
                expect(stored()).toBeUndefined();

                const wanted: BehaviorPrefs = {personality: "storyteller", wanderRadius: MAX_WANDER_RADIUS, canClimb: true,
                    anchoredToHome: false, minIdleTime: SHORTEST_IDLE_TIME, maxIdleTime: 4,
                    description: "Representative of the Information Desk"};
                expect(set(ADMIN, encode(wanted))).toBe(true);
                expect(prefs()).toEqual(wanted);
                expect(stored()).toBe(encode(wanted));
                // What was stored before descriptions, the settings' characters alone, reads as the same with none.
                expect(BehaviorPrefsUtil.decode(encode(wanted).slice(0, 6))).toEqual({...wanted, description: ""});

                // Whatever else is given is kept as the nearest it can be.
                const unknownCharacter = String.fromCharCode(33 + 90) + encode({}).slice(1);
                const longest = "d".repeat(NPC_DESC_MAX_LENGTH);
                for (const [given, kept] of [[encode({wanderRadius: MAX_WANDER_RADIUS + 9}), {wanderRadius: MAX_WANDER_RADIUS}],
                    [unknownCharacter, {}], ["", {}], [`${encode({})}${longest}d`, {description: longest}]] as
                    [string, Partial<BehaviorPrefs>][])
                {
                    expect(set(ADMIN, given)).toBe(true);
                    expect(stored(), given).toBe(encode(kept));
                }
            },
        });
    });

    it("keep the wander radius and character they were played with before BehaviorPrefs, as rooms stored them", () => {
        // The keys a helper's settings were kept under: its wander radius as the number itself, and its character by id.
        const [legacyWanderRadius, legacyPersonality] = [19, 20];
        const stood = (objectTypeIndex: number, objectId: string, values: {[key: number]: string}) =>
            new AddObjectSignal("room", "admin", "Admin", objectTypeIndex, objectId,
                new ObjectTransform({x: 10, y: 0, z: 10}, {...DIR_VEC_BY_NAME["+y"]}, {...UNIT_VEC3}),
                Object.fromEntries(Object.entries(values).map(([key, value]) => [key, new EncodableByteString(value)])));
        const lampTypeIndex = ObjectTypeConfigMap.getIndexByType("Lamp");
        const view = new Uint8Array(16 * 1024);
        const writeState = new BufferState(view);
        writeLegacyObjectGroup(writeState, [
            stood(npcTypeIndex, "set", {[legacyWanderRadius]: "8", [legacyPersonality]: "jester"}),
            stood(npcTypeIndex, "idle", {[legacyPersonality]: "idle"}),
            stood(npcTypeIndex, "plain", {}),
            stood(npcTypeIndex, "odd", {[legacyWanderRadius]: "far", [legacyPersonality]: "pirate"}),
            stood(lampTypeIndex, "lamp", {[legacyWanderRadius]: "5"}),
        ], 8);

        const group = ObjectGroup.decodeWithParams(new BufferState(view.subarray(0, writeState.byteIndex)), "room") as
            ObjectGroup;
        expect(group.sourceFormatVersion).toBe(8);
        const prefsOf = (objectId: string) => BehaviorPrefsUtil.getObjectPrefs(group.objectById[objectId]);
        const defaults = BehaviorPrefsUtil.decode("");
        expect(prefsOf("set")).toEqual({...defaults, personality: "jester", wanderRadius: 8});
        expect(prefsOf("idle")).toEqual({...defaults, personality: "idle"});
        expect(prefsOf("odd")).toEqual(defaults);
        expect(group.objectById["plain"].metadata[ObjectMetadataKeyEnumMap.BehaviorPrefs]).toBeUndefined();
        expect(group.objectById["lamp"].metadata[ObjectMetadataKeyEnumMap.BehaviorPrefs]).toBeUndefined();
        for (const obj of Object.values(group.objectById))
        {
            expect(obj.metadata[legacyWanderRadius], obj.objectId).toBeUndefined();
            expect(obj.metadata[legacyPersonality], obj.objectId).toBeUndefined();
        }
    });

    it("are moved across floors and removed by an admin alone", async () => {
        await runScenario({
            name: "moving an NPC",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const npc = makeNpcSignal(room, ADMIN);
                expect(ObjectUpdateUtil.addObject(ADMIN, room, npc)).toBe(true);
                const moved = new ObjectTransform({x: SPOT.x + 2, y: 0, z: SPOT.z + 1}, DIR_VEC_BY_NAME["+y"], {...UNIT_VEC3});
                const canMove = (user: User, ignorePhysics: boolean) => ObjectUpdateUtil.canSetObjectTransform(user, room,
                    new SetObjectTransformSignal(room.id, npc.objectId, moved, ignorePhysics));
                const canRemove = (user: User) => ObjectUpdateUtil.canRemoveObject(user, room,
                    new RemoveObjectSignal(room.id, npc.objectId));

                expect(canMove(ADMIN, true)).toBe(true);
                expect(canMove(ADMIN, false)).toBe(false); // a placement, never a push
                expect(canMove(MEMBER, true)).toBe(false);
                expect(canRemove(ADMIN)).toBe(true);
                expect(canRemove(MEMBER)).toBe(false);
                expect(canRemove(GUEST)).toBe(false);
            },
        });
    });

    it("are kept with the room, and counted apart from its players", async () => {
        await runScenario({
            name: "an NPC in the room's content",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
                const numPlayers = room.objectGroup.getCategoryCount("Player");
                expect(numPlayers).toBeGreaterThan(0);
                expect(ObjectUpdateUtil.addObject(ADMIN, room, makeNpcSignal(room, ADMIN))).toBe(true);

                expect(NpcObjectTypeConfig.persistent).toBe(true);
                expect(room.dirty).toBe(true);
                expect(Object.keys(RoomFile.fromRoom(room).objectGroup.objectById)).toContain("an-npc");
                expect(room.objectGroup.getCategoryCount("Player")).toBe(numPlayers);
                expect(room.objectGroup.getCategoryCount("Npc")).toBe(1);
                expect(ObjectCategoryConfigMap.getMaxCountPerRoom("Npc")).toBeGreaterThan(0);
            },
        });
    });
});
