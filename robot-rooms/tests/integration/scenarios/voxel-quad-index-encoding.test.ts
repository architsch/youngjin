/**
 * QuadIndex encoding and range validation. Both failures are silent: an index too wide for its field is clamped, and an
 * out-of-range one resolves to another quad, so the wrong part of the room is edited and saved.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { runScenario } from "../helpers/scenarioRunner";
import { EMPTY_HUB, userAtCenter } from "../helpers/scenarioPresets";
import { createEditingUser } from "../helpers/mockUser";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import VoxelUpdateUtil from "../../../src/shared/voxel/util/voxelUpdateUtil";
import BufferState from "../../../src/shared/networking/types/bufferState";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import EncodableRaw4ByteNumber from "../../../src/shared/networking/types/encodableRaw4ByteNumber";
import AddVoxelBlockSignal from "../../../src/shared/voxel/types/update/addVoxelBlockSignal";
import RemoveVoxelBlockSignal from "../../../src/shared/voxel/types/update/removeVoxelBlockSignal";
import MoveVoxelBlockSignal from "../../../src/shared/voxel/types/update/moveVoxelBlockSignal";
import SetVoxelQuadTextureSignal from "../../../src/shared/voxel/types/update/setVoxelQuadTextureSignal";
import SignalTypeConfigMap from "../../../src/shared/networking/maps/signalTypeConfigMap";
import { COLLISION_LAYER_MIN, INITIAL_MULTI_PLAYER_ENTRANCE_POS, NUM_VOXEL_COLS, NUM_VOXEL_QUADS_PER_ROOM,
    NUM_VOXEL_ROWS } from "../../../src/shared/system/sharedConstants";

// The acting user (editing utilities require one).
const actingUser = createEditingUser();

const ROOM_ID = "quad-index-hub";
const SCRATCH_BUFFER_BYTES = 1024;

// Round-trips via a signal's own encode/decode on a private buffer, so a failed encode can't strand the
// shared buffer's reservation.
function roundTrip<T>(build: (quadIndex: number) => { encode: (b: BufferState) => void },
    decode: (b: BufferState) => T, quadIndex: number): T
{
    const view = new Uint8Array(SCRATCH_BUFFER_BYTES);
    const writeState = new BufferState(view);
    build(quadIndex).encode(writeState);
    expect(writeState.byteIndex).toBeLessThanOrEqual(SCRATCH_BUFFER_BYTES);
    return decode(new BufferState(view));
}

// Likely breakpoints: the range ends, the first index past the old two-byte field, and the entrance wall
// (in the room's last row).
function getInterestingQuadIndices(): number[]
{
    const entranceFirst = VoxelQueryUtil.getFirstVoxelQuadIndexInVoxel(
        NUM_VOXEL_ROWS - 1, VoxelQueryUtil.getVoxelColFromWorldX(INITIAL_MULTI_PLAYER_ENTRANCE_POS.x));
    const lastVoxelFirst = VoxelQueryUtil.getFirstVoxelQuadIndexInVoxel(
        NUM_VOXEL_ROWS - 1, NUM_VOXEL_COLS - 1);

    return [
        0,
        1,
        65535,
        65536,
        entranceFirst,
        lastVoxelFirst,
        NUM_VOXEL_QUADS_PER_ROOM - 1,
    ];
}

describe("voxel quadIndex encoding and validation", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("the room's quadIndex range fits the field the edit signals carry it in", () => {
        // Growing the room silently grows NUM_VOXEL_QUADS_PER_ROOM, and oversized indices are clamped, not
        // rejected; this fails first.
        expect(NUM_VOXEL_QUADS_PER_ROOM - 1).toBeLessThanOrEqual(EncodableRaw4ByteNumber.MAX_VALUE);
    });

    it("every edit signal carries the largest quadIndex the room can produce", () => {
        for (const quadIndex of getInterestingQuadIndices())
        {
            const added = roundTrip(
                (i) => new AddVoxelBlockSignal(ROOM_ID, i, [1, 2, 3, 4, 5, 6]),
                (b) => AddVoxelBlockSignal.decode(b) as AddVoxelBlockSignal, quadIndex);
            expect(added.quadIndex).toBe(quadIndex);
            expect(added.quadTextureIndicesWithinLayer).toEqual([1, 2, 3, 4, 5, 6]);

            const removed = roundTrip(
                (i) => new RemoveVoxelBlockSignal(ROOM_ID, i),
                (b) => RemoveVoxelBlockSignal.decode(b) as RemoveVoxelBlockSignal, quadIndex);
            expect(removed.quadIndex).toBe(quadIndex);

            // Offsets follow the index, so a mis-sized index field shifts them too; the whole signal is asserted.
            const moved = roundTrip(
                (i) => new MoveVoxelBlockSignal(ROOM_ID, i, -1, 2, -3),
                (b) => MoveVoxelBlockSignal.decode(b) as MoveVoxelBlockSignal, quadIndex);
            expect(moved.quadIndex).toBe(quadIndex);
            expect([moved.rowOffset, moved.colOffset, moved.collisionLayerOffset]).toEqual([-1, 2, -3]);

            const textured = roundTrip(
                (i) => new SetVoxelQuadTextureSignal(ROOM_ID, i, 42),
                (b) => SetVoxelQuadTextureSignal.decode(b) as SetVoxelQuadTextureSignal, quadIndex);
            expect(textured.quadIndex).toBe(quadIndex);
            expect(textured.textureIndex).toBe(42);

            expect(added.roomID).toBe(ROOM_ID);
        }
    });

    it("sends the block edits older clients know on the indices they know them by, as long as they were", () => {
        // An older bundle decodes these by the layouts it knows, so neither may grow without leaving its
        // index: an add kept its bytes (see above), and a move is its index and three offsets.
        expect(SignalTypeConfigMap.getIndexByType("addVoxelBlockSignal")).toBe(6);
        expect(SignalTypeConfigMap.getIndexByType("moveVoxelBlockSignal")).toBe(8);
        const quadIndex = VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(10, 10, COLLISION_LAYER_MIN);
        const headState = new BufferState(new Uint8Array(SCRATCH_BUFFER_BYTES));
        new EncodableByteString(ROOM_ID).encode(headState);
        new EncodableRaw4ByteNumber(quadIndex).encode(headState);
        const moveState = new BufferState(new Uint8Array(SCRATCH_BUFFER_BYTES));
        new MoveVoxelBlockSignal(ROOM_ID, quadIndex, 1, -1, 0).encode(moveState);
        expect(moveState.byteIndex).toBe(headState.byteIndex + 3); // one byte for each offset

        // The indices retired name no signal: the last of them was the one a block was reshaped by.
        expect(SignalTypeConfigMap.getConfigByIndex(11)).toBeUndefined();
        expect(SignalTypeConfigMap.getConfigByIndex(16)).toBeUndefined();
    });

    it("refuses every out-of-range quadIndex without touching the room", async () => {
        await runScenario({
            name: "out-of-range quadIndex",
            rooms: [{ ...EMPTY_HUB, id: ROOM_ID }],
            users: [userAtCenter(ROOM_ID)],
            actions: [],
            assertions: () => {
                const { room } = ServerRoomManager.roomRuntimeMemories[ROOM_ID];
                const { voxels } = room.voxelGrid;

                // Fractional indices matter too (they come from calculations, and quadIndex getters take remainders).
                const outOfRange = [NUM_VOXEL_QUADS_PER_ROOM, NUM_VOXEL_QUADS_PER_ROOM + 7, -1, 1.5, NaN];

                const masksBefore = voxels.map(voxel => voxel.blockLayerMask);
                room.dirty = false;

                for (const quadIndex of outOfRange)
                {
                    expect(VoxelUpdateUtil.canAddVoxelBlock(actingUser, room, quadIndex)).toBe(false);
                    expect(VoxelUpdateUtil.canRemoveVoxelBlock(actingUser, room, quadIndex)).toBe(false);
                    expect(VoxelUpdateUtil.canSetVoxelQuadTexture(actingUser, room, quadIndex)).toBe(false);
                    expect(VoxelUpdateUtil.canMoveVoxelBlock(actingUser, room, quadIndex, 0, 0, 1)).toBe(false);

                    expect(VoxelUpdateUtil.addVoxelBlock(actingUser, voxels, quadIndex, undefined, room)).toBe(false);
                    expect(VoxelUpdateUtil.removeVoxelBlock(actingUser, voxels, quadIndex, room)).toBe(false);
                    expect(VoxelUpdateUtil.setVoxelQuadTexture(actingUser, voxels, quadIndex, 3, room)).toBe(false);
                    expect(VoxelUpdateUtil.moveVoxelBlock(actingUser, voxels, quadIndex, 0, 0, 1, room)).toBe(false);
                }

                // A refused edit leaves no trace: no voxel moved, and the room isn't dirty.
                expect(voxels.map(voxel => voxel.blockLayerMask)).toEqual(masksBefore);
                expect(room.dirty).toBe(false);
            },
        });
    });

    it("refuses a move whose destination leaves the room", async () => {
        await runScenario({
            name: "move off the grid",
            rooms: [{ ...EMPTY_HUB, id: ROOM_ID }],
            users: [userAtCenter(ROOM_ID)],
            actions: [{ type: "addVoxel", userIndex: 0, row: 5, col: 5, layer: COLLISION_LAYER_MIN }],
            assertions: () => {
                const { room } = ServerRoomManager.roomRuntimeMemories[ROOM_ID];
                const { voxels } = room.voxelGrid;

                // A column offset off the grid's near edge: the destination is derived, so it's checked on its
                // own (a column of -1 would otherwise wrap to the far edge of the adjacent row).
                const quadIndex = VoxelQueryUtil.getVoxelQuadIndex(5, 5, "y", "-", COLLISION_LAYER_MIN);
                const source = VoxelQueryUtil.getVoxel(voxels, 5, 5)!;
                expect(VoxelQueryUtil.isVoxelBlockPresent(source, COLLISION_LAYER_MIN)).toBe(true);

                const masksBefore = voxels.map(voxel => voxel.blockLayerMask);
                expect(VoxelUpdateUtil.moveVoxelBlock(undefined, voxels, quadIndex, 0, -6, 0)).toBe(false);

                // The block stays, and the boundary cell it would have wrapped onto is unchanged.
                expect(VoxelQueryUtil.isVoxelBlockPresent(source, COLLISION_LAYER_MIN)).toBe(true);
                expect(voxels.map(voxel => voxel.blockLayerMask)).toEqual(masksBefore);
            },
        });
    });
});
