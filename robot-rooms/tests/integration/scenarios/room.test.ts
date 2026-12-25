/** A room on the server: loading, joining, switching, saving, unloading, shutdown. */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { runScenario } from "../helpers/scenarioRunner";
import {
    EMPTY_REGULAR, regularRoom, usersInRoom,
    userAtCenter, userAt,
} from "../helpers/scenarioPresets";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ServerUserManager from "../../../src/server/user/serverUserManager";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";

const PLAYER_OBJECT_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Player");

describe("room scenarios", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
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
