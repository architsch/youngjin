/** What a room and its users keep across reconnects and an empty room. */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { runScenario } from "../helpers/scenarioRunner";
import { harness } from "../helpers/serverHarness";
import {
    regularRoom, hubRoom, namedUser, userAt, usersInRoom,
    buildColumn, disconnectWithSave,
    reconnectUser, walkAcross,
} from "../helpers/scenarioPresets";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";

describe("state persistence scenarios", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    // ─── Multiple reconnection cycles ──────────────────────────────────

    it("alternating Case A and B reconnects with observers", async () => {
        await runScenario({
            name: "alternating reconnect with observers",
            rooms: [regularRoom("alt-recon")],
            users: [
                namedUser("reconnector", "alt-recon"),
                userAt(20, 20, "alt-recon"),
            ],
            actions: [
                reconnectUser(0, "A"),
                reconnectUser(0, "B"),
                reconnectUser(0, "A"),
            ],
            skipInvariants: true,
            assertions: ({ users, harness }) => {
                expect(users[0].user.id).toBe("reconnector");
                // Observer should still be present
                const obs = harness.getPlayerObject(users[1].user.id);
                expect(obs).toBeDefined();
            },
        });
    });

    // ─── Voxel state persistence ───────────────────────────────────────

    it("voxel blocks persist when all users leave and one rejoins", async () => {
        await runScenario({
            name: "voxels persist across empty room",
            // Regular, since hubs stay loaded when empty and would never make the round trip.
            rooms: [regularRoom("voxel-persist")],
            users: [namedUser("builder", "voxel-persist")],
            actions: [
                ...buildColumn(0, 10, 10, 3),
                disconnectWithSave(0),
            ],
            skipInvariants: true,
            skipCleanup: true,
            assertions: () => {
                // The empty room is saved and released.
                expect(harness.isRoomLoaded("voxel-persist")).toBe(false);
            },
        });

        // Somebody arriving loads it again, with the column where the builder left it.
        const returning = harness.connectUser();
        await harness.joinRoom(returning, "voxel-persist");

        const roomMem = ServerRoomManager.roomRuntimeMemories["voxel-persist"];
        const voxel = VoxelQueryUtil.getVoxel(roomMem.room.voxelGrid.voxels, 10, 10)!;
        expect(VoxelQueryUtil.isVoxelBlockPresent(voxel, 0)).toBe(true);
        expect(VoxelQueryUtil.isVoxelBlockPresent(voxel, 2)).toBe(true);
    });

    // ─── Extended invariant coverage ───────────────────────────────────

    it("extended invariants hold after mixed operations", async () => {
        await runScenario({
            name: "extended invariants",
            rooms: [hubRoom("ext-inv")],
            users: usersInRoom(4, "ext-inv"),
            invariants: "extended",
            actions: [
                ...walkAcross(0, 2),
                ...buildColumn(1, 10, 10, 2),
                { type: "sendMessage", userIndex: 2, message: "testing" },
                { type: "moveObject", userIndex: 3, x: 15, y: 0, z: 15 },
            ],
        });
    });
});
