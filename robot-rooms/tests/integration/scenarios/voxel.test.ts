/** Voxel operations, as the server takes or refuses them. */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { runScenario, VoxelPlacement } from "../helpers/scenarioRunner";
import { EMPTY_HUB, userAtCenter, usersInRoom } from "../helpers/scenarioPresets";
import { getPendingSignals } from "../helpers/invariants";
import { ConnectedUser } from "../helpers/serverHarness";
import { Action } from "../helpers/actions";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ServerVoxelManager from "../../../src/server/voxel/serverVoxelManager";
import AddVoxelBlockSignal from "../../../src/shared/voxel/types/update/addVoxelBlockSignal";
import RemoveVoxelBlockSignal from "../../../src/shared/voxel/types/update/removeVoxelBlockSignal";
import { addRestrictedZone } from "../helpers/restrictedZone";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import VoxelUpdateUtil from "../../../src/shared/voxel/util/voxelUpdateUtil";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import ObjectScaleUtil from "../../../src/shared/object/util/objectScaleUtil";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import RemoveObjectSignal from "../../../src/shared/object/types/removeObjectSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MAX, COLLISION_LAYER_MIN,
    GENERATED_WALL_THICKNESS, MAX_ENCODED_VOXEL_GRID_BYTES, INITIAL_MULTI_PLAYER_ENTRANCE_POS,
    NUM_COLLISION_LAYERS, NUM_VOXEL_COLS, NUM_VOXEL_QUADS_PER_COLLISION_LAYER,
    NUM_VOXEL_ROWS, UNIT_VEC3, VOXEL_CELL_SIZE } from "../../../src/shared/system/sharedConstants";
import DoorObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/doorObjectTypeConfig";
import Vec3 from "../../../src/shared/math/types/vec3";
import EncodingUtil from "../../../src/shared/networking/util/encodingUtil";
import BufferState from "../../../src/shared/networking/types/bufferState";
import VoxelGrid from "../../../src/shared/voxel/types/voxelGrid";

// Stacks blocks in a cell without validation (fixture building, not a user edit).
function fillColumn(voxelGrid: VoxelGrid, row: number, col: number,
    collisionLayerMin: number, collisionLayerMax: number, textures?: number[]): void
{
    for (let layer = collisionLayerMin; layer <= collisionLayerMax; ++layer)
    {
        VoxelUpdateUtil.addVoxelBlock(undefined, voxelGrid.voxels,
            VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(row, col, layer), textures);
    }
}

const VOXELS_PER_WORLD_UNIT = 1 / VOXEL_CELL_SIZE;

// The voxel rows (or columns) through a boundary wall's thickness, from the first of them.
function voxelsThroughWall(first: number): number[]
{
    return Array.from({length: GENERATED_WALL_THICKNESS}, (_, i) => first + i);
}

const ENTRANCE_WALL_Z = INITIAL_MULTI_PLAYER_ENTRANCE_POS.z;
const ENTRANCE_WALL_ROWS = voxelsThroughWall(VoxelQueryUtil.getVoxelRowFromWorldZ(ENTRANCE_WALL_Z));

// The voxel columns and layers of a wall that any part of something hung on it lies before, by its own
// place and size (it faces along z, so it reaches across x and up y).
function getWallBehind(objectTypeIndex: number, transform: ObjectTransform): {cols: number[], layers: number[]}
{
    const size = ObjectScaleUtil.getObjectSize(objectTypeIndex, transform.scale);
    const cols: number[] = [];
    for (let col = 0; col < NUM_VOXEL_COLS; ++col)
    {
        const distance = Math.abs(VoxelQueryUtil.getWorldXAtVoxelColCenter(col) - transform.pos.x);
        if (distance < 0.5 * (VOXEL_CELL_SIZE + size.x))
            cols.push(col);
    }
    const layers: number[] = [];
    for (let layer = COLLISION_LAYER_MIN; layer <= COLLISION_LAYER_MAX; ++layer)
    {
        const distance = Math.abs(VoxelQueryUtil.getWorldYAtVoxelCollisionLayerCenter(layer) - transform.pos.y);
        if (distance < 0.5 * (COLLISION_LAYER_HEIGHT + size.y))
            layers.push(layer);
    }
    return {cols, layers};
}

// The wall behind the entrance door a multiplayer room comes with (a bare one too; see
// buildBareMultiplayerRoomContent), through the boundary wall's whole thickness.
function getWallBehindEntranceDoor(): {rows: number[], cols: number[], layers: number[]}
{
    const door = DoorObjectTypeConfig.util.makeEntranceDoor("", INITIAL_MULTI_PLAYER_ENTRANCE_POS);
    return {
        rows: ENTRANCE_WALL_ROWS,
        ...getWallBehind(door.objectTypeIndex, door.transform),
    };
}

// The blocks of a wall one voxel thick standing on the room's floor along a row, to seed a room with.
function wallBlocks(row: number, colStart: number, numCols: number, numLayers: number,
    textures?: [number, number, number, number, number, number]): VoxelPlacement[]
{
    const blocks: VoxelPlacement[] = [];
    for (let col = colStart; col < colStart + numCols; ++col)
    {
        for (let layer = 0; layer < numLayers; ++layer)
            blocks.push({ row, col, layer, textures });
    }
    return blocks;
}

// The middle of the face such a wall turns towards -z.
function wallFaceCenter(row: number, colStart: number, numCols: number, numLayers: number): Vec3
{
    const first = VoxelQueryUtil.getVoxelBlockBox(row, colStart, 0);
    const last = VoxelQueryUtil.getVoxelBlockBox(row, colStart + numCols - 1, numLayers - 1);
    return {
        x: 0.5 * (first.center.x + last.center.x),
        y: 0.5 * (first.center.y + last.center.y),
        z: first.center.z - first.halfSize.z,
    };
}

describe("voxel scenarios", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("removes a voxel block", async () => {
        await runScenario({
            name: "remove voxel",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            actions: [
                { type: "addVoxel", userIndex: 0, row: 8, col: 8, layer: 0 },
                { type: "removeVoxel", userIndex: 0, row: 8, col: 8, layer: 0 },
            ],
            assertions: () => {
                const roomMem = ServerRoomManager.roomRuntimeMemories["hub"];
                const voxel = VoxelQueryUtil.getVoxel(roomMem.room.voxelGrid.voxels, 8, 8)!;
                expect(VoxelQueryUtil.isVoxelBlockPresent(voxel, 0)).toBe(false);
            },
        });
    });

    it("refuses to take down the wall a door is hanging on", async () => {
        // The entrance has no positional protection: a block can't be removed while something hangs on it,
        // and non-admins can't remove the door (see DoorObjectTypeConfig).
        const behindDoor = getWallBehindEntranceDoor();
        const [innerWallRow, outerWallRow] = behindDoor.rows;
        // The same wall just clear of the door on either side, which holds nothing up → editable, as a control.
        const plainCols = [behindDoor.cols[0] - 1, behindDoor.cols[behindDoor.cols.length - 1] + 1];
        // (Each column through the wall's whole thickness.)
        const removalOf = (cols: number[]): Action[] => behindDoor.rows.flatMap(row => cols.map(
            col => ({ type: "removeVoxel" as const, userIndex: 0, row, col, layer: 0 })));
        await runScenario({
            name: "the wall a door hangs on",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub")],
            actions: [...removalOf(behindDoor.cols), ...removalOf(plainCols)],
            assertions: () => {
                const voxels = ServerRoomManager.roomRuntimeMemories["hub"].room.voxelGrid.voxels;
                const stands = (row: number, col: number) =>
                    VoxelQueryUtil.isVoxelBlockPresent(VoxelQueryUtil.getVoxel(voxels, row, col)!, 0);
                expect(behindDoor.cols.length).toBeGreaterThan(0);
                for (const col of behindDoor.cols)
                {
                    expect(stands(innerWallRow, col),
                        `the wall the room's door hangs on was taken out at (${innerWallRow}, ${col})`).toBe(true);
                    // The blocks behind those hold nothing up either.
                    expect(stands(outerWallRow, col), `(${outerWallRow}, ${col})`).toBe(false);
                }
                for (const row of behindDoor.rows)
                {
                    for (const col of plainCols)
                        expect(stands(row, col), `(${row}, ${col})`).toBe(false);
                }
            },
        });
    });
});

/**
 * Block edits as the server takes them: one it accepts is told to the others in the room and never echoed
 * to its sender, and one it refuses is answered to its sender alone, with what the cell layers it touched
 * really hold.
 */
describe("block edits, relayed or refused", () => {
    const TEXTURES: [number, number, number, number, number, number] = [1, 2, 3, 4, 5, 6];
    const OTHER_TEXTURES: [number, number, number, number, number, number] = [7, 8, 9, 10, 11, 12];
    const ROW = 10;
    const COL = 10;

    const hub = () => ServerRoomManager.roomRuntimeMemories["hub"].room;
    const quadIndexAt = (row: number, col: number, layer: number = 0) =>
        VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(row, col, layer);
    const blockAt = (row: number, col: number, layer: number = 0) =>
        VoxelQueryUtil.isVoxelBlockPresentAt(hub().voxelGrid.voxels, row, col, layer);
    const texturesAt = (row: number, col: number, layer: number = 0) => {
        const first = quadIndexAt(row, col, layer);
        return Array.from(hub().voxelQuads.subarray(first, first + NUM_VOXEL_QUADS_PER_COLLISION_LAYER));
    };

    // What a user has been sent about blocks, in the terms of the three signals that say it.
    function blockSignalsSentTo(user: ConnectedUser): {[signalType: string]: any[]}
    {
        return {
            add: getPendingSignals(user, "addVoxelBlockSignal"),
            remove: getPendingSignals(user, "removeVoxelBlockSignal"),
            move: getPendingSignals(user, "moveVoxelBlockSignal"),
        };
    }

    // What a sender is answered with for one edit of theirs: the blocks they are told stand (each by its
    // cell layer and its textures) and the cell layers they are told stand empty. Nothing, if it was taken.
    function answerTo(sender: ConnectedUser, edit: () => void): {add: [number, number[]][], remove: number[]}
    {
        sender.socketUserContext.clearAllPendingSignalsToUser();
        edit();
        const answered = blockSignalsSentTo(sender);
        expect(answered.move).toEqual([]);
        return {
            add: answered.add.map(signal => [signal.quadIndex, signal.quadTextureIndicesWithinLayer]),
            remove: answered.remove.map(signal => signal.quadIndex),
        };
    }

    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("puts up a block with the textures asked for, and tells the others", async () => {
        await runScenario({
            name: "add a block",
            rooms: [EMPTY_HUB],
            users: usersInRoom(2, "hub"),
            actions: [
                { type: "addVoxel", userIndex: 0, row: ROW, col: COL, layer: 0, textures: TEXTURES },
                { type: "addVoxel", userIndex: 0, row: ROW, col: COL + 2, layer: 0, textures: OTHER_TEXTURES },
            ],
            assertions: ({ users }) => {
                expect(blockAt(ROW, COL)).toBe(true);
                expect(blockAt(ROW, COL + 2)).toBe(true);
                expect([texturesAt(ROW, COL), texturesAt(ROW, COL + 2)]).toEqual([TEXTURES, OTHER_TEXTURES]);
                expect(hub().dirty).toBe(true);

                const told = blockSignalsSentTo(users[1]);
                expect(told.add.map(signal => [signal.quadIndex, signal.quadTextureIndicesWithinLayer])).toEqual([
                    [quadIndexAt(ROW, COL), TEXTURES], [quadIndexAt(ROW, COL + 2), OTHER_TEXTURES]]);
                expect([told.remove, told.move]).toEqual([[], []]);

                // Accepted edits are never echoed to whoever made them.
                expect(blockSignalsSentTo(users[0])).toEqual({add: [], remove: [], move: []});
            },
        });
    });

    it("answers a refused add with what its cell holds", async () => {
        // A zone only the room's superuser builds in, and a voxel inside it.
        const ZONE = {rowMin: 16, rowMax: 17, colMin: 16, colMax: 17};
        const ZONED = {row: ZONE.rowMin, col: ZONE.colMin};
        await runScenario({
            name: "refused adds",
            rooms: [EMPTY_HUB],
            users: usersInRoom(2, "hub"),
            actions: [
                { type: "addVoxel", userIndex: 0, row: ROW, col: COL, layer: 0, textures: TEXTURES },
            ],
            assertions: ({ users }) => {
                const sender = users[0];
                const room = hub();
                room.dirty = false;
                const add = (row: number, col: number, textures: number[]) => answerTo(sender,
                    () => ServerVoxelManager.onAddVoxelBlockSignalReceived(sender.socketUserContext,
                        new AddVoxelBlockSignal(room.id, quadIndexAt(row, col), textures)));

                // A cell layer that holds a block takes no other: the sender is told of the one standing
                // there, which the one on their own screen takes its textures from.
                expect(add(ROW, COL, OTHER_TEXTURES)).toEqual({add: [[quadIndexAt(ROW, COL), TEXTURES]], remove: []});
                expect(texturesAt(ROW, COL)).toEqual(TEXTURES);

                // The sender put a block up on their own screen, so where there is none they are told so.
                addRestrictedZone(room, ZONE);
                expect(add(ZONED.row, ZONED.col, TEXTURES)).toEqual(
                    {add: [], remove: [quadIndexAt(ZONED.row, ZONED.col)]});
                expect(blockAt(ZONED.row, ZONED.col)).toBe(false);

                // Neither left the room to be saved, and the others heard of the first block going up alone.
                expect(room.dirty).toBe(false);
                const told = blockSignalsSentTo(users[1]);
                expect(told.add.length).toBe(1);
                expect([told.remove, told.move]).toEqual([[], []]);
            },
        });
    });

    it("moves a block with its textures, and tells the others", async () => {
        await runScenario({
            name: "move a block",
            rooms: [EMPTY_HUB],
            users: usersInRoom(2, "hub"),
            actions: [
                { type: "addVoxel", userIndex: 0, row: ROW, col: COL, layer: 0, textures: TEXTURES },
                { type: "moveVoxel", userIndex: 0, row: ROW, col: COL, layer: 0, dRow: 0, dCol: 1, dLayer: 0 },
                { type: "moveVoxel", userIndex: 0, row: ROW, col: COL + 1, layer: 0, dRow: 0, dCol: 1, dLayer: 1 },
            ],
            assertions: ({ users }) => {
                expect(blockAt(ROW, COL)).toBe(false);
                expect(blockAt(ROW, COL + 1)).toBe(false);
                expect(blockAt(ROW, COL + 2, 1)).toBe(true);

                // It took its textures along.
                expect(texturesAt(ROW, COL + 2, 1)).toEqual(TEXTURES);

                const told = blockSignalsSentTo(users[1]);
                expect(told.move.map(signal => [signal.quadIndex, signal.colOffset, signal.collisionLayerOffset]))
                    .toEqual([[quadIndexAt(ROW, COL), 1, 0], [quadIndexAt(ROW, COL + 1), 1, 1]]);
                expect(blockSignalsSentTo(users[0])).toEqual({add: [], remove: [], move: []});
            },
        });
    });

    it("answers a refused removal with what its cell holds, and takes a block once no canvas hangs on it", async () => {
        // A wall as wide and as tall as a canvas, with one covering the face that looks back towards the room.
        const WALL_ROW = 8;
        const WALL_COL = 8;
        const NUM_WALL_COLS = VOXELS_PER_WORLD_UNIT;
        const NUM_WALL_LAYERS = 2;
        const wall = wallBlocks(WALL_ROW, WALL_COL, NUM_WALL_COLS, NUM_WALL_LAYERS, TEXTURES);
        await runScenario({
            name: "removing a block that holds a canvas",
            rooms: [{ ...EMPTY_HUB, voxels: wall }],
            users: usersInRoom(2, "hub"),
            assertions: ({ users }) => {
                const sender = users[0];
                const room = hub();
                const canvas = new AddObjectSignal(room.id, sender.user.id, sender.user.userName,
                    ObjectTypeConfigMap.getIndexByType("Canvas"), "canvas-on-wall",
                    new ObjectTransform(wallFaceCenter(WALL_ROW, WALL_COL, NUM_WALL_COLS, NUM_WALL_LAYERS),
                        { x: 0, y: 0, z: -1 }, {...UNIT_VEC3}));
                expect(ObjectUpdateUtil.addObject(sender.user, room, canvas)).toBe(true);
                users[1].socketUserContext.clearAllPendingSignalsToUser();
                room.dirty = false;

                const remove = (row: number, col: number, layer: number) => answerTo(sender,
                    () => ServerVoxelManager.onRemoveVoxelBlockSignalReceived(sender.socketUserContext,
                        new RemoveVoxelBlockSignal(room.id, quadIndexAt(row, col, layer))));

                // Each block of the wall is part of what the canvas hangs on. The sender took it away on
                // their own screen, so they are told of it as it stands.
                for (const {row, col, layer} of wall)
                {
                    expect(remove(row, col, layer))
                        .toEqual({add: [[quadIndexAt(row, col, layer), TEXTURES]], remove: []});
                    expect(blockAt(row, col, layer)).toBe(true);
                }
                // Where no block stands there is none to take away, which is all there is to tell.
                expect(remove(ROW, COL, 0)).toEqual({add: [], remove: [quadIndexAt(ROW, COL)]});
                expect(room.dirty).toBe(false);
                expect(blockSignalsSentTo(users[1])).toEqual({add: [], remove: [], move: []});

                // With the canvas down, the wall is anybody's to take away.
                expect(ObjectUpdateUtil.removeObject(sender.user, room,
                    new RemoveObjectSignal(room.id, canvas.objectId))).toBe(true);
                room.dirty = false;
                for (const {row, col, layer} of wall)
                {
                    expect(remove(row, col, layer)).toEqual({add: [], remove: []});
                    expect(blockAt(row, col, layer)).toBe(false);
                }
                expect(room.dirty).toBe(true);
                const told = blockSignalsSentTo(users[1]);
                expect(told.remove.map(signal => signal.quadIndex))
                    .toEqual(wall.map(({row, col, layer}) => quadIndexAt(row, col, layer)));
                expect([told.add, told.move]).toEqual([[], []]);
            },
        });
    });
});

/**
 * The room encodes into one reusable buffer, and typed arrays silently ignore out-of-bounds writes, so an
 * undersized buffer would truncate a full room. Tested with a fully solid room (the costliest to write).
 */
describe("the encoded voxel grid", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
    });

    function buildRoomFilledSolid(): VoxelGrid
    {
        const voxelGrid = VoxelGrid.createBaseGrid();
        const textures = [1, 2, 3, 4, 5, 6];
        for (let row = 0; row < NUM_VOXEL_ROWS; ++row)
        {
            for (let col = 0; col < NUM_VOXEL_COLS; ++col)
                fillColumn(voxelGrid, row, col, COLLISION_LAYER_MIN, COLLISION_LAYER_MAX, textures);
        }
        return voxelGrid;
    }

    it("survives being written and read back when the room is filled solid", () => {
        const voxelGrid = buildRoomFilledSolid();
        for (const voxel of voxelGrid.voxels)
            expect(voxel.blockLayerMask).toBe((1 << NUM_COLLISION_LAYERS) - 1);

        const bufferState = EncodingUtil.startEncoding();
        voxelGrid.encode(bufferState);
        const bytes = new Uint8Array(EncodingUtil.endEncoding(bufferState));

        // Nothing was dropped on the way out...
        expect(bytes.length).toBeLessThanOrEqual(MAX_ENCODED_VOXEL_GRID_BYTES);

        // ...and the room that comes back is the room that went in.
        const reloaded = VoxelGrid.decode(new BufferState(bytes)) as VoxelGrid;
        expect(reloaded.voxels.length).toBe(NUM_VOXEL_ROWS * NUM_VOXEL_COLS);
        expect(reloaded.voxels.map(v => v.blockLayerMask))
            .toEqual(voxelGrid.voxels.map(v => v.blockLayerMask));
        expect(Array.from(reloaded.quadsMem.quads)).toEqual(Array.from(voxelGrid.quadsMem.quads));
    });

    it("refuses an encoding that overflowed the buffer rather than handing back a short one", () => {
        // What would otherwise be saved over a real room, or sent to a client as the whole of one.
        const bufferState = EncodingUtil.startEncoding();
        bufferState.byteIndex = bufferState.view.length + 1;
        expect(() => EncodingUtil.endEncoding(bufferState)).toThrow(/overflowed/);

        // And the buffer is left free, so one overflow does not wedge every encoding after it.
        const next = EncodingUtil.startEncoding();
        expect(EncodingUtil.endEncoding(next).byteLength).toBe(0);
    });
});
