/** Going into and out of rooms, one's own and others'. */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { runScenario } from "../helpers/scenarioRunner";
import {
    regularRoom, userAt, setOwner,
} from "../helpers/scenarioPresets";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import RoomValidationUtil from "../../../src/shared/room/util/roomValidationUtil";

describe("room ownership scenarios", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    // ─── Scenario 3: User entering/exiting their own room ────────────

    it("owner enters their own room and owns it", async () => {
        await runScenario({
            name: "owner enters own room",
            rooms: [regularRoom("my-room")],
            users: [userAt(16, 16, "my-room", { id: "owner-1" })],
            actions: [
                setOwner(0, "my-room"),
            ],
            assertions: ({ users, harness }) => {
                // Owner should be in the room
                expect(ServerRoomManager.currentRoomIDByUserID["owner-1"]).toBe("my-room");
                expect(harness.getRoomParticipantCount("my-room")).toBe(1);
                // And the room answers to him
                const room = ServerRoomManager.roomRuntimeMemories["my-room"].room;
                expect(RoomValidationUtil.userOwnsRoom(users[0].user, room)).toBe(true);
            },
        });
    });

    // ─── Scenario 2: User entering/exiting another user's room ───────

    it("visitor enters another user's room, which stays its owner's", async () => {
        await runScenario({
            name: "visitor enters another's room",
            rooms: [regularRoom("other-room")],
            users: [
                userAt(16, 16, "other-room", { id: "room-owner" }),
                userAt(20, 20, "other-room", { id: "visitor-1" }),
            ],
            actions: [
                setOwner(0, "other-room"),
            ],
            assertions: ({ users, harness }) => {
                // Both users should be in the room
                expect(harness.getRoomParticipantCount("other-room")).toBe(2);
                const room = ServerRoomManager.roomRuntimeMemories["other-room"].room;
                expect(RoomValidationUtil.userOwnsRoom(users[0].user, room)).toBe(true);
                expect(RoomValidationUtil.userOwnsRoom(users[1].user, room)).toBe(false);
            },
        });
    });

    // ─── Scenario 12: User moving from one room to another ──────────

    it("user moves from one regular room to another regular room", async () => {
        await runScenario({
            name: "move between regular rooms",
            rooms: [regularRoom("room-A"), regularRoom("room-B")],
            users: [
                userAt(10, 10, "room-A", { id: "mover" }),
                userAt(20, 20, "room-B", { id: "stayer" }),
            ],
            actions: [
                // Mover starts in room-A, then switches to room-B
                { type: "moveObject", userIndex: 0, x: 15, y: 0, z: 15 },
                { type: "joinRoom", userIndex: 0, roomID: "room-B" },
            ],
            skipInvariants: true,
            assertions: ({ harness }) => {
                // Mover should be in room-B
                expect(ServerRoomManager.currentRoomIDByUserID["mover"]).toBe("room-B");
                // room-A should be unloaded (no participants)
                expect(harness.isRoomLoaded("room-A")).toBe(false);
                // room-B should have both users
                expect(harness.getRoomParticipantCount("room-B")).toBe(2);
            },
        });
    });
});
