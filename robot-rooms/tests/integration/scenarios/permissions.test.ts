/**
 * Anyone may edit voxels, in a Hub and in somebody else's Regular room alike: ownership must never become a condition
 * (owners protect areas via restricted zones; see restricted-zones.test.ts).
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { runScenario } from "../helpers/scenarioRunner";
import { regularRoom, hubRoom, userAt, setOwner } from "../helpers/scenarioPresets";
import { getPendingSignals } from "../helpers/invariants";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import { Action } from "../helpers/actions";

const ROOM_ID = "perm-room";
// Top-face offset: always visible (hidden faces refuse retexturing whoever asks).
const TOP_FACE_OFFSET = VoxelQueryUtil.getVoxelQuadIndex(10, 10, "y", "+", 0) -
    VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(10, 10, 0);

describe("permission scenarios", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it.each([
        {where: "a Hub", room: hubRoom(ROOM_ID), before: [] as Action[]},
        {where: "somebody else's Regular room", room: regularRoom(ROOM_ID), before: [setOwner(0, ROOM_ID)]},
    ])("a visitor can perform every voxel operation in $where", async ({room, before}) => {
        await runScenario({
            name: "every voxel operation by a visitor",
            rooms: [room],
            users: [userAt(16, 16, ROOM_ID, { id: "the-owner" }), userAt(20, 20, ROOM_ID, { id: "the-visitor" })],
            actions: [
                ...before,
                { type: "addVoxel", userIndex: 1, row: 10, col: 10, layer: 0 },
                { type: "setVoxelTexture", userIndex: 1, row: 10, col: 10, layer: 0, quadOffset: TOP_FACE_OFFSET,
                    textureIndex: 3 },
                { type: "addVoxel", userIndex: 1, row: 11, col: 11, layer: 0 },
                { type: "moveVoxel", userIndex: 1, row: 11, col: 11, layer: 0, dRow: 1, dCol: 0, dLayer: 0 },
                { type: "removeVoxel", userIndex: 1, row: 10, col: 10, layer: 0 },
            ],
            assertions: ({ users }) => {
                // Accepted edits aren't echoed to their sender, so any signal back is a correction.
                for (const rollbackSignal of ["removeVoxelBlockSignal", "addVoxelBlockSignal", "setVoxelQuadTextureSignal"])
                    expect(getPendingSignals(users[1], rollbackSignal).length, rollbackSignal).toBe(0);

                const voxels = ServerRoomManager.roomRuntimeMemories[ROOM_ID].room.voxelGrid.voxels;
                const stands = (row: number, col: number) => VoxelQueryUtil.isVoxelBlockPresentAt(voxels, row, col, 0);
                expect([stands(10, 10), stands(11, 11), stands(12, 11)]).toEqual([false, false, true]);
            },
        });
    });
});
