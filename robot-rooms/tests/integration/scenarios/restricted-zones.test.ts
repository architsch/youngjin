/** Restricted zones (see @docs/gameplay/restricted_zone.md). */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { runScenario } from "../helpers/scenarioRunner";
import { EMPTY_HUB, EMPTY_REGULAR, userAtCenter } from "../helpers/scenarioPresets";
import { getPendingSignals } from "../helpers/invariants";
import { ConnectedUser } from "../helpers/serverHarness";
import { addRestrictedZone, clearRestrictedZones, zoneTransform, NO_ONE,
    ZoneBlocks } from "../helpers/restrictedZone";

import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ServerObjectManager from "../../../src/server/object/serverObjectManager";
import ServerVoxelManager from "../../../src/server/voxel/serverVoxelManager";
import Room from "../../../src/shared/room/types/room";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import RemoveObjectSignal from "../../../src/shared/object/types/removeObjectSignal";
import SetObjectTransformSignal from "../../../src/shared/object/types/setObjectTransformSignal";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import VolumeObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/volumeObjectTypeConfig";
import { useFixturePictures } from "../helpers/pictureFixture";
import RestrictedZoneUtil from "../../../src/shared/voxel/util/restrictedZoneUtil";
import AddVoxelBlockSignal from "../../../src/shared/voxel/types/update/addVoxelBlockSignal";
import RemoveVoxelBlockSignal from "../../../src/shared/voxel/types/update/removeVoxelBlockSignal";
import SetVoxelQuadTextureSignal from "../../../src/shared/voxel/types/update/setVoxelQuadTextureSignal";
import MoveVoxelBlockSignal from "../../../src/shared/voxel/types/update/moveVoxelBlockSignal";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import { COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, MAX_ROOM_Y, NUM_VOXEL_COLS,
    UNIT_VEC3, ZONE_USER_NAME_FOR_NOBODY } from "../../../src/shared/system/sharedConstants";

// Clear of the boundary walls and the door's wall, from the room's floor to its ceiling. It counts voxels,
// and every side of it lies half a world unit off a whole one.
const ZONE: ZoneBlocks = {rowMin: 17, rowMax: 30, colMin: 17, colMax: 30};

// The same ground over part of the room's height only: clear of the floor, and well short of the slab.
const LOW_LAYER = COLLISION_LAYER_MIN + 1;
const HIGH_LAYER = COLLISION_LAYER_MIN + 4;
const PARTIAL_ZONE: ZoneBlocks = {...ZONE, collisionLayerMin: LOW_LAYER, collisionLayerMax: HIGH_LAYER};

// A voxel inside that zone, and one outside it, at a height the room is hollow at.
const INSIDE = {row: 20, col: 20};
const OUTSIDE = {row: 40, col: 40};
const LAYER = COLLISION_LAYER_MIN + 2;

const canvasTypeIndex = ObjectTypeConfigMap.getIndexByType("Canvas");
// Any painting in the picture map passes the canvas rule.
useFixturePictures();

function makeUser(id: string, userType: number, ownedRoomID: string = ""): User
{
    return new User(id, `User_${id}`, userType, `${id}@test.com`, "", "", ownedRoomID);
}

const ADMIN = makeUser("an-admin", UserTypeEnumMap.Admin);
const MEMBER = makeUser("a-member", UserTypeEnumMap.Member);
const FRIEND = makeUser("a-friend", UserTypeEnumMap.Member);
const GUEST = makeUser("a-guest", UserTypeEnumMap.Guest);
// Ownership is the user naming the room as their own.
const OWNER = makeUser("an-owner", UserTypeEnumMap.Member, "regular");

function getRoom(roomID: string): Room
{
    return ServerRoomManager.roomRuntimeMemories[roomID].room;
}

// Laid directly, in place of whatever zones the room held, each kept for nobody ("*"), which leaves it the
// superuser's alone; how a superuser draws them is tested at the bottom.
function drawZone(room: Room, ...zones: ZoneBlocks[]): void
{
    clearRestrictedZones(room);
    for (const zone of zones)
        addRestrictedZone(room, zone);
}

// Socket users arrive as guests; being an admin is a property of the user.
function becomeAdmin(ctx: ConnectedUser): void
{
    ctx.user.userType = UserTypeEnumMap.Admin;
}

function blockQuadIndex(row: number, col: number, layer: number = LAYER): number
{
    return VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(row, col, layer);
}

function blockIsThere(room: Room, row: number, col: number, layer: number = LAYER): boolean
{
    const voxel = VoxelQueryUtil.getVoxel(room.voxelGrid.voxels, row, col)!;
    return VoxelQueryUtil.isVoxelBlockPresent(voxel, layer);
}

// The middle of a voxel in the world, at a height.
function voxelMiddle(row: number, col: number, y: number): {x: number, y: number, z: number}
{
    return {x: VoxelQueryUtil.getWorldXAtVoxelColCenter(col), y, z: VoxelQueryUtil.getWorldZAtVoxelRowCenter(row)};
}

// Over a voxel's middle. Only the collider's position matters, not whether a canvas could really hang there.
function makeCanvasSignal(room: Room, user: User, row: number, col: number,
    objectId: string = "a-canvas", y: number = 2): AddObjectSignal
{
    return new AddObjectSignal(room.id, user.id, user.userName, canvasTypeIndex, objectId,
        new ObjectTransform(voxelMiddle(row, col, y), {x: 0, y: 0, z: -1}, {...UNIT_VEC3}));
}

describe("restricted zones", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    // ─── Voxel blocks ───

    it("refuses an ordinary user's block inside a zone, and rolls his own copy back", async () => {
        await runScenario({
            name: "block added inside a zone",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: ({users}) => {
                const room = getRoom("hub");
                drawZone(room, ZONE);
                room.dirty = false;

                ServerVoxelManager.onAddVoxelBlockSignalReceived(users[0].socketUserContext,
                    new AddVoxelBlockSignal(room.id, blockQuadIndex(INSIDE.row, INSIDE.col),
                        [0, 0, 0, 0, 0, 0]));

                expect(blockIsThere(room, INSIDE.row, INSIDE.col)).toBe(false);
                expect(room.dirty).toBe(false);

                // The client applied the add optimistically, so it is sent the removal that undoes it.
                expect(getPendingSignals(users[0], "removeVoxelBlockSignal").length)
                    .toBeGreaterThanOrEqual(1);
            },
        });
    });

    it("refuses an ordinary user's removal inside a zone, and puts the block back", async () => {
        await runScenario({
            name: "block removed inside a zone",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: ({users}) => {
                const room = getRoom("hub");

                // A zone drawn over existing blocks doesn't remove them; it stops others touching them.
                ServerVoxelManager.onAddVoxelBlockSignalReceived(users[0].socketUserContext,
                    new AddVoxelBlockSignal(room.id, blockQuadIndex(INSIDE.row, INSIDE.col),
                        [0, 0, 0, 0, 0, 0]));
                expect(blockIsThere(room, INSIDE.row, INSIDE.col)).toBe(true);

                drawZone(room, ZONE);

                ServerVoxelManager.onRemoveVoxelBlockSignalReceived(users[0].socketUserContext,
                    new RemoveVoxelBlockSignal(room.id, blockQuadIndex(INSIDE.row, INSIDE.col)));

                expect(blockIsThere(room, INSIDE.row, INSIDE.col)).toBe(true);
                expect(getPendingSignals(users[0], "addVoxelBlockSignal").length)
                    .toBeGreaterThanOrEqual(1);
            },
        });
    });

    it("refuses an ordinary user's move within, out of or into a zone, and answers with the blocks as they are", async () => {
        await runScenario({
            name: "block moved inside a zone",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: ({users}) => {
                const room = getRoom("hub");
                const inside = blockQuadIndex(INSIDE.row, INSIDE.col);
                const outside = blockQuadIndex(OUTSIDE.row, OUTSIDE.col);
                for (const quadIndex of [inside, outside])
                {
                    ServerVoxelManager.onAddVoxelBlockSignalReceived(users[0].socketUserContext,
                        new AddVoxelBlockSignal(room.id, quadIndex, [0, 0, 0, 0, 0, 0]));
                }
                drawZone(room, PARTIAL_ZONE);
                room.dirty = false;
                // The first voxel row past the zone's far edge.
                const pastZoneRow = ZONE.rowMax + 1;

                // Moving a block within the zone, and moving it out sideways.
                ServerVoxelManager.onMoveVoxelBlockSignalReceived(users[0].socketUserContext,
                    new MoveVoxelBlockSignal(room.id, inside, 1, 0, 0));
                ServerVoxelManager.onMoveVoxelBlockSignalReceived(users[0].socketUserContext,
                    new MoveVoxelBlockSignal(room.id, inside, pastZoneRow - INSIDE.row, 0, 0));
                // Moving a block in from outside puts a block inside the zone just as adding one would.
                ServerVoxelManager.onMoveVoxelBlockSignalReceived(users[0].socketUserContext,
                    new MoveVoxelBlockSignal(room.id, outside, INSIDE.row + 1 - OUTSIDE.row,
                        INSIDE.col - OUTSIDE.col, 0));

                expect(blockIsThere(room, INSIDE.row, INSIDE.col)).toBe(true);
                expect(blockIsThere(room, OUTSIDE.row, OUTSIDE.col)).toBe(true);
                expect(blockIsThere(room, INSIDE.row + 1, INSIDE.col)).toBe(false);
                expect(blockIsThere(room, pastZoneRow, INSIDE.col)).toBe(false);
                expect(room.dirty).toBe(false);

                // Each refusal is answered with what its cells hold: the block where it was, and nothing
                // where it was sent.
                expect(getPendingSignals(users[0], "addVoxelBlockSignal").map(signal => signal.quadIndex))
                    .toEqual([inside, inside, outside]);
                expect(getPendingSignals(users[0], "removeVoxelBlockSignal").map(signal => signal.quadIndex))
                    .toEqual([blockQuadIndex(INSIDE.row + 1, INSIDE.col), blockQuadIndex(pastZoneRow, INSIDE.col),
                        blockQuadIndex(INSIDE.row + 1, INSIDE.col)]);
            },
        });
    });

    // ─── Voxel faces ───

    it("refuses a repaint inside a zone but leaves the zone's outward faces paintable", async () => {
        await runScenario({
            name: "repainting a zone",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: ({users}) => {
                const room = getRoom("hub");

                // A block on the zone's west edge: its outward face stays editable, its inward face is in the zone.
                const edge = {row: INSIDE.row, col: ZONE.colMin};
                ServerVoxelManager.onAddVoxelBlockSignalReceived(users[0].socketUserContext,
                    new AddVoxelBlockSignal(room.id, blockQuadIndex(edge.row, edge.col),
                        [0, 0, 0, 0, 0, 0]));
                drawZone(room, ZONE);

                const outward = VoxelQueryUtil.getVoxelQuadIndex(edge.row, edge.col, "x", "-", LAYER);
                const inward = VoxelQueryUtil.getVoxelQuadIndex(edge.row, edge.col, "x", "+", LAYER);

                ServerVoxelManager.onSetVoxelQuadTextureSignalReceived(users[0].socketUserContext,
                    new SetVoxelQuadTextureSignal(room.id, outward, 5));
                ServerVoxelManager.onSetVoxelQuadTextureSignalReceived(users[0].socketUserContext,
                    new SetVoxelQuadTextureSignal(room.id, inward, 5));

                expect(room.voxelQuads[outward] & 0b01111111).toBe(5);
                expect(room.voxelQuads[inward] & 0b01111111).not.toBe(5);
            },
        });
    });

    // ─── Whom a zone holds against ───

    it("counts the owner of a regular room, and the admin of a hub", async () => {
        await runScenario({
            name: "who a superuser is",
            rooms: [EMPTY_HUB, EMPTY_REGULAR],
            users: [userAtCenter("hub"), userAtCenter("regular")],
            assertions: () => {
                const hub = getRoom("hub");
                const regular = getRoom("regular");
                // True means "the zone blocks this user", so false means superuser.
                const blocked = (user: User, room: Room) =>
                    RestrictedZoneUtil.blocksVoxelBlockEdit(user, room, INSIDE.row, INSIDE.col, LAYER);

                // In a hub, which belongs to the game, only an admin is above the rule.
                drawZone(hub, ZONE);
                expect(blocked(ADMIN, hub)).toBe(false);
                expect(blocked(MEMBER, hub)).toBe(true);
                expect(blocked(OWNER, hub)).toBe(true);

                // In a Regular room only the owner is; an admin has no extra standing.
                drawZone(regular, ZONE);
                expect(blocked(OWNER, regular)).toBe(false);
                expect(blocked(MEMBER, regular)).toBe(true);
                expect(blocked(ADMIN, regular)).toBe(true);
            },
        });
    });

    it("lets the user it is kept for edit inside it, and nobody else but the superuser", async () => {
        await runScenario({
            name: "a zone kept for a user",
            rooms: [EMPTY_HUB, EMPTY_REGULAR],
            users: [userAtCenter("hub"), userAtCenter("regular")],
            assertions: () => {
                for (const [roomID, superuser] of [["hub", ADMIN], ["regular", OWNER]] as [string, User][])
                {
                    const room = getRoom(roomID);
                    clearRestrictedZones(room);
                    addRestrictedZone(room, ZONE, FRIEND.userName);
                    const canvas = makeCanvasSignal(room, FRIEND, INSIDE.row, INSIDE.col, `canvas-in-${roomID}`);
                    room.objectGroup.addObject(canvas);
                    const side = VoxelQueryUtil.getVoxelQuadIndex(INSIDE.row, INSIDE.col, "x", "+", LAYER);

                    const blockedAnywhere = (user: User) => [
                        RestrictedZoneUtil.blocksVoxelBlockEdit(user, room, INSIDE.row, INSIDE.col, LAYER),
                        RestrictedZoneUtil.blocksVoxelQuadEdit(user, room, side),
                        RestrictedZoneUtil.blocksObjectEdit(user, room, canvas.objectTypeIndex, canvas.transform),
                    ];
                    expect(blockedAnywhere(FRIEND), roomID).toEqual([false, false, false]);
                    expect(blockedAnywhere(superuser), roomID).toEqual([false, false, false]);
                    for (const user of [MEMBER, GUEST])
                        expect(blockedAnywhere(user), roomID).toEqual([true, true, true]);

                    // By the rules edits go through, too: the canvas is the friend's to take down.
                    expect(ObjectUpdateUtil.canRemoveObject(FRIEND, room, new RemoveObjectSignal(room.id, canvas.objectId)))
                        .toBe(true);
                    expect(ObjectUpdateUtil.canRemoveObject(MEMBER, room, new RemoveObjectSignal(room.id, canvas.objectId)))
                        .toBe(false);
                }
            },
        });
    });

    it("is kept from every user but the superuser where it names \"*\" in place of one, whatever anyone is called", async () => {
        await runScenario({
            name: "a zone kept for nobody",
            rooms: [EMPTY_HUB, EMPTY_REGULAR],
            users: [userAtCenter("hub"), userAtCenter("regular")],
            assertions: () => {
                // Somebody whose own name is the very thing the zone names.
                const namesake = new User("a-namesake", ZONE_USER_NAME_FOR_NOBODY, UserTypeEnumMap.Member, "", "");

                for (const [roomID, superuser] of [["hub", ADMIN], ["regular", OWNER]] as [string, User][])
                {
                    const room = getRoom(roomID);
                    clearRestrictedZones(room);
                    const zone = addRestrictedZone(room, ZONE, ZONE_USER_NAME_FOR_NOBODY);
                    const blocked = (user: User) =>
                        RestrictedZoneUtil.blocksVoxelBlockEdit(user, room, INSIDE.row, INSIDE.col, LAYER);

                    expect(RestrictedZoneUtil.isZone(zone), roomID).toBe(true);
                    expect(blocked(superuser), roomID).toBe(false);
                    for (const user of [MEMBER, FRIEND, GUEST, namesake])
                        expect(blocked(user), `${roomID}, ${user.userName}`).toBe(true);
                }
            },
        });
    });

    // ─── Objects ───

    it("refuses taking down, and dragging out of, a canvas standing in a zone", async () => {
        await runScenario({
            name: "canvas already inside a zone",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = getRoom("hub");

                const canvas = makeCanvasSignal(room, MEMBER, INSIDE.row, INSIDE.col);
                room.objectGroup.addObject(canvas);
                drawZone(room, ZONE);

                expect(ObjectUpdateUtil.canRemoveObject(MEMBER, room,
                    new RemoveObjectSignal(room.id, canvas.objectId))).toBe(false);

                // Dragging out of a zone is refused too, or removal could be done in two steps.
                expect(ObjectUpdateUtil.canSetObjectTransform(MEMBER, room,
                    new SetObjectTransformSignal(room.id, canvas.objectId,
                        new ObjectTransform(voxelMiddle(OUTSIDE.row, OUTSIDE.col, 2),
                            {x: 0, y: 0, z: -1}, {...UNIT_VEC3}), false))).toBe(false);
            },
        });
    });

    // ─── Drawing the zones themselves ───

    it("takes in the roof over it where it holds the ceiling's blocks, and not where it stops under them", async () => {
        await runScenario({
            name: "a canvas on the roof over a zone",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: () => {
                const room = getRoom("hub");
                const onRoof = new ObjectTransform(voxelMiddle(INSIDE.row, INSIDE.col, MAX_ROOM_Y), {x: 0, y: 1, z: 0},
                    {...UNIT_VEC3});
                const isRefused = () => RestrictedZoneUtil.blocksObjectEdit(MEMBER, room, canvasTypeIndex, onRoof);
                drawZone(room, ZONE);
                expect(isRefused()).toBe(true);
                drawZone(room, {...ZONE, collisionLayerMax: COLLISION_LAYER_MAX - 1});
                expect(isRefused()).toBe(false);
            },
        });
    });

    it("is drawn by a hub's admin as a volume kept for a user, which tells the room and leaves it to be saved", async () => {
        await runScenario({
            name: "admin draws a zone",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub"), userAtCenter("hub")],
            assertions: ({users}) => {
                const room = getRoom("hub");
                becomeAdmin(users[0]);
                const admin = users[0].user;
                const volume = new AddObjectSignal(room.id, admin.id, admin.userName,
                    ObjectTypeConfigMap.getIndexByType("Volume"), "a-volume", zoneTransform(ZONE));
                const add = () => ServerVoxelManager.onAddVoxelBlockSignalReceived(users[1].socketUserContext,
                    new AddVoxelBlockSignal(room.id, blockQuadIndex(INSIDE.row, INSIDE.col), [0, 0, 0, 0, 0, 0]));
                const remove = () => ServerVoxelManager.onRemoveVoxelBlockSignalReceived(users[1].socketUserContext,
                    new RemoveVoxelBlockSignal(room.id, blockQuadIndex(INSIDE.row, INSIDE.col)));

                // Laid, it restricts nobody yet.
                expect(ServerObjectManager.onAddObjectSignalReceived(users[0].socketUserContext, volume)).toBe(true);
                add();
                expect(blockIsThere(room, INSIDE.row, INSIDE.col)).toBe(true);

                // Kept for a user, it does.
                room.dirty = false;
                ServerObjectManager.onSetObjectMetadataSignalReceived(users[0].socketUserContext,
                    new SetObjectMetadataSignal(room.id, volume.objectId, ObjectMetadataKeyEnumMap.ZoneUserName, NO_ONE));
                expect(VolumeObjectTypeConfig.util.getZoneUserName(room.objectById[volume.objectId])).toBe(NO_ONE);
                expect(room.dirty).toBe(true);
                remove();
                expect(blockIsThere(room, INSIDE.row, INSIDE.col)).toBe(true);

                // Everybody else in the room is told, and the sender is not told twice.
                expect(getPendingSignals(users[1], "addObjectSignal").map(signal => signal.objectId)).toContain(volume.objectId);
                expect(getPendingSignals(users[1], "setObjectMetadataSignal").length).toBe(1);
                expect(getPendingSignals(users[0], "setObjectMetadataSignal").length).toBe(0);
            },
        });
    });

    it("carries a room's zones through a save and a reload", async () => {
        await runScenario({
            name: "zones survive storage",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            assertions: async () => {
                const room = getRoom("hub");
                clearRestrictedZones(room);
                addRestrictedZone(room, PARTIAL_ZONE, FRIEND.userName, "zone-a");
                addRestrictedZone(room, {rowMin: 20, rowMax: 20, colMin: 0, colMax: NUM_VOXEL_COLS - 1}, NO_ONE, "zone-b");
                const zonesOf = (zoned: Room) => Object.values(zoned.objectById).filter(RestrictedZoneUtil.isZone)
                    .map(zone => ({objectId: zone.objectId, userName: VolumeObjectTypeConfig.util.getZoneUserName(zone),
                        blocks: {...VolumeObjectTypeConfig.util.getRoomVolume(zone.transform)}}));
                expect(zonesOf(room)).toHaveLength(2);

                const dbRoomUtil = (await import("../../../src/server/db/util/dbRoomUtil")).default;
                expect(await dbRoomUtil.saveRoomContent(room)).toBe(true);

                const reloaded = await dbRoomUtil.getRoomContent(room.id);
                expect(zonesOf(reloaded!)).toEqual(zonesOf(room));
                // (A row the second zone, which is nobody's, doesn't cross.)
                expect(RestrictedZoneUtil.blocksVoxelBlockEdit(MEMBER, reloaded!, INSIDE.row + 1, INSIDE.col, LAYER)).toBe(true);
                expect(RestrictedZoneUtil.blocksVoxelBlockEdit(FRIEND, reloaded!, INSIDE.row + 1, INSIDE.col, LAYER)).toBe(false);
                expect(RestrictedZoneUtil.blocksVoxelBlockEdit(FRIEND, reloaded!, INSIDE.row, INSIDE.col, LAYER)).toBe(true);
            },
        });
    });
});
