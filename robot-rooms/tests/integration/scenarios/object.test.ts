/** Moving a player, and the size a client may ask for an object (see @docs/networking/object_update.md). */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { runScenario } from "../helpers/scenarioRunner";
import { EMPTY_REGULAR, userAt } from "../helpers/scenarioPresets";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ServerObjectManager from "../../../src/server/object/serverObjectManager";
import SetObjectTransformSignal from "../../../src/shared/object/types/setObjectTransformSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import SpawnHotspotUtil from "../../../src/server/room/util/spawnHotspotUtil";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import { PLAYER_HEIGHT } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import { INITIAL_MULTI_PLAYER_ENTRANCE_POS, UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import CanvasObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/canvasObjectTypeConfig";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import Vec3 from "../../../src/shared/math/types/vec3";
import PhysicsManager from "../../../src/shared/physics/physicsManager";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import VoxelUpdateUtil from "../../../src/shared/voxel/util/voxelUpdateUtil";
import { NUM_VOXEL_COLS } from "../../../src/shared/system/sharedConstants";
import { getPendingSignals } from "../helpers/invariants";

// Players spawn behind the fixture room's only door; asked of the room (SpawnHotspotUtil is tested on its own).
function spawnPos(roomID: string): {x: number, z: number}
{
    const room = ServerRoomManager.roomRuntimeMemories[roomID].room;
    const {pos} = SpawnHotspotUtil.pickSpawnTransform(room, "");
    return {x: pos.x, z: pos.z};
}

const SPAWN_X = INITIAL_MULTI_PLAYER_ENTRANCE_POS.x;

// A standable point just inside the entrance, written out since actions are declared before the room exists.
const SPAWN_Z = INITIAL_MULTI_PLAYER_ENTRANCE_POS.z - 0.5;

describe("object scenarios", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("player can update own object transform", async () => {
        await runScenario({
            name: "update own transform",
            rooms: [EMPTY_REGULAR],
            users: [userAt(10, 10, "regular")],
            actions: [{ type: "moveObject", userIndex: 0, x: SPAWN_X, y: 0.5 * PLAYER_HEIGHT, z: SPAWN_Z - 2 }],
            assertions: ({ users, harness }) => {
                const obj = harness.getPlayerObject(users[0].user.id);
                expect(obj).toBeDefined();
                // Open floor, so the server accepts a position near the target.
                expect(obj!.transform.pos.x).toBeCloseTo(SPAWN_X, 0);
                expect(obj!.transform.pos.z).toBeCloseTo(SPAWN_Z - 2, 0);
            },
        });
    });

    it("player cannot move another player's object", async () => {
        await runScenario({
            name: "authority check",
            rooms: [EMPTY_REGULAR],
            users: [
                userAt(10, 10, "regular"),
                userAt(20, 20, "regular"),
            ],
            actions: [],
            assertions: ({ users, harness }) => {
                const u2Obj = harness.getPlayerObject(users[1].user.id)!;
                const roomID = ServerRoomManager.currentRoomIDByUserID[users[0].user.id];

                // Try to move user2's object as user1
                const signal = new SetObjectTransformSignal(
                    roomID, u2Obj.objectId,
                    new ObjectTransform({x: 15, y: 0, z: 15}, {x: 0, y: 0, z: 1}, {...UNIT_VEC3}),
                    false,
                );
                ServerObjectManager.onSetObjectTransformSignalReceived(users[0].socketUserContext, signal);

                // user2's position should be unchanged (still at the entrance)
                const obj2 = harness.getPlayerObject(users[1].user.id)!;
                expect(obj2.transform.pos.x).toBeCloseTo(SPAWN_X);
                expect(obj2.transform.pos.z).toBeCloseTo(spawnPos("regular").z);
            },
        });
    });

    it("holds a canvas to the sizes its type allows, whatever size is asked for", async () => {
        await runScenario({
            name: "hostile canvas scale",
            rooms: [EMPTY_REGULAR],
            users: [userAt(10, 10, "regular")],
            assertions: ({ users }) => {
                const user = users[0].user;
                const roomID = ServerRoomManager.currentRoomIDByUserID[user.id];
                const room = ServerRoomManager.roomRuntimeMemories[roomID].room;
                const scaling = CanvasObjectTypeConfig.scaling;

                // On the boundary wall, where a canvas has something to hang from, high enough that the largest
                // size clears the floor.
                const canvasTypeIndex = ObjectTypeConfigMap.getIndexByType("Canvas");
                const pos = {x: 16.5, y: 0.5 * scaling.maxScale.y, z: 1};
                const canvas = new AddObjectSignal(roomID, user.id, user.userName,
                    canvasTypeIndex, "sized-canvas",
                    new ObjectTransform({...pos}, {x: 0, y: 0, z: 1}, {...UNIT_VEC3}), {});
                expect(ObjectUpdateUtil.addObject(user, room, canvas)).toBe(true);

                const askFor = (scale: Vec3) => {
                    ServerObjectManager.onSetObjectTransformSignalReceived(users[0].socketUserContext,
                        new SetObjectTransformSignal(roomID, "sized-canvas",
                            new ObjectTransform({...pos}, {x: 0, y: 0, z: 1}, scale), true));
                    return room.objectById["sized-canvas"].transform.scale;
                };

                // Far past the limit, below it, and off the step grid.
                expect(askFor({x: 999, y: 999, z: 999}).x).toBe(scaling.maxScale.x);
                expect(askFor({x: 0.01, y: 0.01, z: 0.01}).x).toBe(scaling.minScale.x);
                expect(askFor({x: 1.7, y: 1.7, z: 1}).x).toBe(1.5);
                // Depth is the wall gap, and no request opens it up.
                expect(askFor({x: 2, y: 2, z: 9}).z).toBe(1);
            },
        });
    });

    it("a far position jump is accepted rather than force-resynced", async () => {
        await runScenario({
            name: "no distance-based desync",
            rooms: [EMPTY_REGULAR],
            users: [userAt(5, 5, "regular")],
            actions: [
                // Distance alone must not revert a move (latency makes long jumps routine).
                { type: "moveObject", userIndex: 0, x: SPAWN_X, y: 0, z: SPAWN_Z - 20 },
            ],
            assertions: ({ users, harness }) => {
                const obj = harness.getPlayerObject(users[0].user.id)!;
                // Only collisions constrain movement, and the path is clear.
                expect(obj.transform.pos.x).toBeCloseTo(SPAWN_X, 0);
                expect(obj.transform.pos.z).toBeCloseTo(SPAWN_Z - 20, 0);
            },
        });
    });

    it("a player who went round a wall between two reports is where their browser has them", async () => {
        await runScenario({
            name: "round a corner",
            rooms: [EMPTY_REGULAR],
            users: [userAt(10, 10, "regular")],
            actions: [],
            assertions: ({ users, harness }) => {
                const {voxels} = ServerRoomManager.roomRuntimeMemories["regular"].room.voxelGrid;
                const player = harness.getPlayerObject(users[0].user.id)!;
                const reported = {x: SPAWN_X, y: player.transform.pos.y, z: SPAWN_Z - 6};
                const wallRow = VoxelQueryUtil.getVoxelRowFromWorldZ(SPAWN_Z - 3);
                for (let col = 0; col < NUM_VOXEL_COLS; ++col)
                {
                    VoxelUpdateUtil.addVoxelBlock(undefined, voxels,
                        VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(wallRow, col, 2), [0, 0, 0, 0, 0, 0]);
                }
                users[0].socketUserContext.processAllPendingSignalsToUser();

                harness.updateObjectTransform(users[0],
                    new ObjectTransform({...reported}, {x: 0, y: 0, z: -1}, {...UNIT_VEC3}));

                expect(player.transform.pos).toEqual(reported);
                expect(PhysicsManager.physicsRooms["regular"].objectById[player.objectId].colliderState.hitbox.center)
                    .toEqual(reported);
                expect(getPendingSignals(users[0], "setObjectTransformSignal")).toEqual([]);
            },
        });
    });
});
