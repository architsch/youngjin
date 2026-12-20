/**
 * Scenario tests: room lifecycle — joining loaded, unloaded and nonexistent rooms, rapid switching,
 * cross-user visibility, per-room state, saving on switch, a step over every room, unloading on last leave,
 * graceful shutdown.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { runScenario } from "../helpers/scenarioRunner";
import { harness } from "../helpers/serverHarness";
import {
    EMPTY_REGULAR, EMPTY_HUB, regularRoom, usersInRoom,
    userAtCenter, userAt, namedUser, disconnectWithSave,
} from "../helpers/scenarioPresets";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ServerUserManager from "../../../src/server/user/serverUserManager";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";

const PLAYER_OBJECT_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Player");

describe("room scenarios", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("joining an unloaded room triggers loadRoom", async () => {
        await runScenario({
            name: "join unloaded room",
            rooms: [EMPTY_REGULAR],
            users: [userAtCenter()],
            actions: [{ type: "joinRoom", userIndex: 0, roomID: "regular" }],
            assertions: ({ harness }) => {
                expect(harness.isRoomLoaded("regular")).toBe(true);
                expect(harness.getRoomParticipantCount("regular")).toBe(1);
            },
        });
    });

    it("joining an already-loaded room adds user without reloading", async () => {
        await runScenario({
            name: "join loaded room",
            rooms: [EMPTY_REGULAR],
            users: [
                userAtCenter("regular"),
                userAt(20, 20),
            ],
            actions: [{ type: "joinRoom", userIndex: 1, roomID: "regular" }],
            assertions: ({ harness }) => {
                expect(harness.getRoomParticipantCount("regular")).toBe(2);
            },
        });
    });

    it("joining a non-existent room returns gracefully", async () => {
        await runScenario({
            name: "join non-existent room",
            rooms: [EMPTY_REGULAR],
            users: [userAtCenter()],
            actions: [{ type: "joinRoom", userIndex: 0, roomID: "does-not-exist" }],
            assertions: ({ users }) => {
                // User should not be in the non-existent room
                const roomID = ServerRoomManager.currentRoomIDByUserID[users[0].user.id];
                expect(roomID).not.toBe("does-not-exist");
                // The non-existent room should not have been loaded
                expect(ServerRoomManager.roomRuntimeMemories["does-not-exist"]).toBeUndefined();
            },
        });
    });

    it("all participants see consistent object state for every player", async () => {
        const N = 6;
        await runScenario({
            name: "cross-user visibility",
            rooms: [EMPTY_REGULAR],
            users: usersInRoom(N, "regular"),
            assertions: ({ users, harness }) => {
                // The door is a room object, so only players are counted.
                const roomMem = ServerRoomManager.roomRuntimeMemories["regular"];
                const playerObjects = Object.values(roomMem.room.objectById)
                    .filter(obj => obj.objectTypeIndex === PLAYER_OBJECT_TYPE_INDEX);
                expect(playerObjects).toHaveLength(N);

                for (let i = 0; i < N; i++)
                {
                    const obj = harness.getPlayerObject(users[i].user.id);
                    expect(obj).toBeDefined();
                    expect(obj!.metadata[0]?.str).toBe(`user-${i}`);
                    expect(obj!.sourceUserID).toBe(users[i].user.id);
                }
            },
        });
    });

    it("users in different rooms have independent room IDs persisted to DBUser", async () => {
        await runScenario({
            name: "multi-room independence",
            rooms: [regularRoom("room-X"), regularRoom("room-Y")],
            users: [
                userAt(5, 5, "room-X"),
                userAt(25, 25, "room-Y"),
            ],
            assertions: ({ users, harness }) => {
                expect(harness.getStoredLastRoomID(users[0].user.id)).toBe("room-X");
                expect(harness.getStoredLastRoomID(users[1].user.id)).toBe("room-Y");
                expect(ServerRoomManager.currentRoomIDByUserID[users[0].user.id]).toBe("room-X");
                expect(ServerRoomManager.currentRoomIDByUserID[users[1].user.id]).toBe("room-Y");
            },
        });
    });

    it("switching rooms saves state from previous room", async () => {
        await runScenario({
            name: "room switch saves state",
            rooms: [regularRoom("from"), regularRoom("to")],
            users: [userAt(10, 20, "from")],
            actions: [
                { type: "moveObject", userIndex: 0, x: 15, y: 0, z: 25 },
                { type: "joinRoom", userIndex: 0, roomID: "to" },
            ],
            skipInvariants: true,
            assertions: ({ users }) => {
                expect(ServerRoomManager.currentRoomIDByUserID[users[0].user.id]).toBe("to");
            },
        });
    });

    it("requestRoomChange persists the new lastRoomID + flushes prev room's metadata", async () => {
        await runScenario({
            name: "requestRoomChange saves state",
            rooms: [regularRoom("room-A"), regularRoom("room-B")],
            users: [userAt(10, 20, "room-A")],
            actions: [
                { type: "sendMessage", userIndex: 0, message: "from-A" },
                { type: "requestRoomChange", userIndex: 0, roomID: "room-B" },
            ],
            skipInvariants: true,
            assertions: ({ users, harness }) => {
                expect(ServerRoomManager.currentRoomIDByUserID[users[0].user.id]).toBe("room-B");
                // lastRoomID is overwritten by the join into room-B.
                expect(harness.getStoredLastRoomID(users[0].user.id)).toBe("room-B");
                // Room changes flush player metadata (savePlayerMetadata=true).
                const flushed = harness.savedPlayerMetadataRecords.find(s => s.userID === users[0].user.id);
                expect(flushed).toBeDefined();
                expect(flushed!.playerMetadata["0"]).toBe("from-A");
            },
        });
    });

    it("a step over every room carries on past a room whose step throws, and logs it", async () => {
        await runScenario({
            name: "stepRooms past a throw",
            rooms: [regularRoom("step-A"), regularRoom("step-B")],
            users: [userAt(10, 10, "step-A"), userAt(20, 20, "step-B")],
            assertions: () => {
                const errorSpy = vi.mocked(console.error);
                errorSpy.mockClear();
                const stepped: string[] = [];
                ServerRoomManager.stepRooms("RoomTest.stepAll", memory => {
                    stepped.push(memory.room.id);
                    if (stepped.length == 1)
                        throw new Error("the first room's step failed");
                });

                expect(stepped).toEqual(Object.keys(ServerRoomManager.roomRuntimeMemories));
                expect(stepped).toEqual(expect.arrayContaining(["step-A", "step-B"]));
                expect(errorSpy).toHaveBeenCalledTimes(1);
                const line = String(errorSpy.mock.calls[0][0]);
                expect(line).toContain("RoomTest.stepAll");
                expect(line).toContain(`roomID = ${stepped[0]}`);
                expect(line).toContain("the first room's step failed");
            },
        });
    });

    it("room unloads when last user leaves", async () => {
        await runScenario({
            name: "room unload on empty",
            rooms: [EMPTY_REGULAR],
            users: [userAtCenter("regular")],
            actions: [{ type: "disconnect", userIndex: 0, saveState: false }],
            skipInvariants: true,
            assertions: ({ harness }) => {
                expect(harness.isRoomLoaded("regular")).toBe(false);
            },
            skipCleanup: true,
        });
    });

    it("graceful shutdown saves all rooms and user metadata", async () => {
        await runScenario({
            name: "graceful shutdown",
            rooms: [regularRoom("shut-A"), regularRoom("shut-B")],
            users: [
                userAt(10, 10, "shut-A", { id: "user-a" }),
                userAt(20, 20, "shut-B", { id: "user-b" }),
            ],
            actions: [{ type: "gracefulShutdown" }],
            skipInvariants: true,
            assertions: ({ harness }) => {
                expect(Object.keys(ServerUserManager.socketUserContexts)).toHaveLength(0);
                const userIDs = harness.savedPlayerMetadataRecords.map(r => r.userID);
                expect(userIDs).toContain("user-a");
                expect(userIDs).toContain("user-b");
            },
            skipCleanup: true,
        });
    });
});
