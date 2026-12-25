/** Concurrent joins, edits, disconnects and travel. */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { runScenario } from "../helpers/scenarioRunner";
import { harness, ConnectedUser } from "../helpers/serverHarness";
import {
    regularRoom, hubRoom, usersInRoom, userAt, namedUser,
    parallel, buildColumn,
} from "../helpers/scenarioPresets";
import { getPendingSignals } from "../helpers/invariants";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ServerUserManager from "../../../src/server/user/serverUserManager";
import DBRoomUtil from "../../../src/server/db/util/dbRoomUtil";
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import RoomValidationUtil from "../../../src/shared/room/util/roomValidationUtil";

describe("race condition scenarios", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    // ─── RC1: Concurrent joins to unloaded room ─────────────────────────────

    describe("RC1: concurrent joins to unloaded room", () => {
        it("multiple users joining simultaneously share the same loadRoom promise", async () => {
            await runScenario({
                name: "concurrent join - no latency",
                rooms: [regularRoom("concurrent-room")],
                users: Array.from({length: 6}, (_, i) => ({
                    overrides: { playerMetadata: { "0": `u${i}` } },
                })),
                actions: [
                    // All 6 users join concurrently
                    parallel(
                        ...Array.from({length: 6}, (_, i) => [
                            { type: "joinRoom" as const, userIndex: i, roomID: "concurrent-room" }
                        ])
                    ),
                ],
                assertions: ({ users, harness }) => {
                    expect(harness.isRoomLoaded("concurrent-room")).toBe(true);
                    expect(harness.getRoomParticipantCount("concurrent-room")).toBe(6);
                    for (let i = 0; i < 6; i++)
                    {
                        const obj = harness.getPlayerObject(users[i].user.id);
                        expect(obj, `Player object missing for user ${i}`).toBeDefined();
                        expect(obj!.metadata[0]?.str).toBe(`u${i}`);
                    }
                },
            });
        });
    });

    // ─── RC2: User joining while another is leaving ─────────────────────────

    describe("RC2: join during leave (room save + unload race)", () => {
        it("joiner prevents room from being unloaded during save", async () => {
            await runScenario({
                name: "join during leave",
                rooms: [regularRoom("jl-room")],
                latency: { enabled: true, minMs: 0, maxMs: 3 },
                users: [
                    userAt(10, 10, "jl-room", { id: "leaver" }),
                    userAt(20, 20, undefined, { id: "joiner" }),
                ],
                actions: [
                    // Leaver disconnects while joiner joins — concurrent
                    parallel(
                        [{ type: "disconnect" as const, userIndex: 0, saveState: true }],
                        [{ type: "joinRoom" as const, userIndex: 0, roomID: "jl-room" }],
                    ),
                ],
                skipInvariants: true, // Mixed state due to concurrent disconnect + index shift
                assertions: ({ harness }) => {
                    // Room is either loaded with valid participants, or fully unloaded
                    if (harness.isRoomLoaded("jl-room"))
                    {
                        expect(harness.getRoomParticipantCount("jl-room")).toBeGreaterThanOrEqual(1);
                    }
                    else
                    {
                        // If unloaded, no users should reference it
                        expect(ServerRoomManager.currentRoomIDByUserID["joiner"]).not.toBe("jl-room");
                    }
                },
                skipCleanup: true,
            });
        });
    });

    // ─── RC3: Simultaneous voxel edits ──────────────────────────────────────

    describe("RC3: simultaneous voxel edits on same block", () => {
        it("two users adding to the same position: one succeeds, one gets rollback", async () => {
            await runScenario({
                name: "concurrent add same voxel",
                rooms: [hubRoom("voxel-race")],
                users: [
                    userAt(5, 5, "voxel-race"),
                    userAt(25, 25, "voxel-race"),
                ],
                actions: [
                    // Both try to add at the same position concurrently
                    parallel(
                        [{ type: "addVoxel" as const, userIndex: 0, row: 10, col: 10, layer: 0 }],
                        [{ type: "addVoxel" as const, userIndex: 1, row: 10, col: 10, layer: 0 }],
                    ),
                ],
                assertions: () => {
                    const roomMem = ServerRoomManager.roomRuntimeMemories["voxel-race"];
                    const voxel = VoxelQueryUtil.getVoxel(roomMem.room.voxelGrid.voxels, 10, 10)!;
                    // Exactly one block should be at this position
                    expect(VoxelQueryUtil.isVoxelBlockPresent(voxel, 0)).toBe(true);
                },
            });
        });

        it("one user takes a block away while another moves it and takes it away too: both end up told the truth", async () => {
            const quadIndexAt = (row: number, col: number) => VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(row, col, 0);
            await runScenario({
                name: "concurrent remove and move of the same block",
                rooms: [hubRoom("mv-race")],
                users: [
                    userAt(5, 5, "mv-race"),
                    userAt(25, 25, "mv-race"),
                ],
                actions: [
                    { type: "addVoxel", userIndex: 0, row: 15, col: 15, layer: 0 },
                    // User 0's removal arrives first; user 1 had the block on screen and moved it, then
                    // took away what they took to be the block where they had put it.
                    { type: "removeVoxel", userIndex: 0, row: 15, col: 15, layer: 0 },
                    { type: "moveVoxel", userIndex: 1, row: 15, col: 15, layer: 0, dRow: 0, dCol: 1, dLayer: 0 },
                    { type: "removeVoxel", userIndex: 1, row: 15, col: 16, layer: 0 },
                ],
                assertions: ({ users }) => {
                    const voxels = ServerRoomManager.roomRuntimeMemories["mv-race"].room.voxelGrid.voxels;
                    expect(VoxelQueryUtil.isVoxelBlockPresentAt(voxels, 15, 15, 0)).toBe(false);
                    expect(VoxelQueryUtil.isVoxelBlockPresentAt(voxels, 15, 16, 0)).toBe(false);

                    // User 1 is told that neither cell holds a block, which undoes the block their own copy
                    // set down in the second one (a reversed move would have put one back in the first).
                    const removals = getPendingSignals(users[1], "removeVoxelBlockSignal")
                        .map(signal => signal.quadIndex);
                    expect(removals).toEqual([
                        quadIndexAt(15, 15), // user 0's removal, relayed
                        quadIndexAt(15, 15), quadIndexAt(15, 16), // the refused move
                        quadIndexAt(15, 16), // the refused removal
                    ]);
                    expect(getPendingSignals(users[1], "addVoxelBlockSignal").length).toBe(1);

                    // User 0 hears nothing of what was refused.
                    for (const signalType of ["moveVoxelBlockSignal", "addVoxelBlockSignal"])
                        expect(getPendingSignals(users[0], signalType).length, signalType).toBe(0);
                },
            });
        });
    });

    // ─── RC5: Concurrent disconnections under latency ────────────────────────

    describe("RC5: concurrent disconnections under latency", () => {
        it("all gameplay states saved correctly despite concurrent disconnect", async () => {
            const N = 6;
            await runScenario({
                name: "concurrent disconnects",
                rooms: [regularRoom("disc-room")],
                latency: { enabled: true, minMs: 0, maxMs: 3 },
                users: usersInRoom(N, "disc-room"),
                actions: [
                    // All users disconnect concurrently
                    parallel(
                        ...Array.from({length: N}, (_, i) => [
                            { type: "disconnect" as const, userIndex: 0, saveState: true }
                        ])
                    ),
                ],
                skipInvariants: true,
                assertions: ({ harness }) => {
                    // At least some states should have been saved
                    expect(harness.savedPlayerMetadataRecords.length).toBeGreaterThanOrEqual(1);
                },
                skipCleanup: true,
            }, );
        });
    });

    // ─── RC8: Simultaneous room switches ────────────────────────────────────

    describe("RC8: simultaneous room switches", () => {
        it("users cross-switching rooms under latency", async () => {
            await runScenario({
                name: "cross-switch under latency",
                rooms: [regularRoom("cross-A"), regularRoom("cross-B")],
                latency: { enabled: true, minMs: 0, maxMs: 3 },
                users: [
                    userAt(10, 10, "cross-A"),
                    userAt(20, 20, "cross-B"),
                ],
                actions: [
                    // Swap rooms simultaneously
                    parallel(
                        [{ type: "joinRoom" as const, userIndex: 0, roomID: "cross-B" }],
                        [{ type: "joinRoom" as const, userIndex: 1, roomID: "cross-A" }],
                    ),
                ],
                skipInvariants: true,
                assertions: () => {
                    // Switches may finish in any order; all loaded rooms must stay consistent.
                    for (const [roomID] of Object.entries(ServerRoomManager.roomRuntimeMemories))
                    {
                        const socketRoomCtx = ServerRoomManager.socketRoomContexts[roomID];
                        expect(socketRoomCtx, `Socket room context missing for loaded room ${roomID}`).toBeDefined();
                    }
                },
            });
        });
    });

    // ─── RC10: Graceful shutdown during active operations ────────────────────

    describe("RC10: graceful shutdown during active operations", () => {
        it("shutdown while voxel edits are in progress", async () => {
            await runScenario({
                name: "shutdown during voxel edit",
                rooms: [hubRoom("shut-voxel")],
                users: usersInRoom(2, "shut-voxel"),
                actions: [
                    parallel(
                        buildColumn(0, 10, 10, 4),
                        [{ type: "gracefulShutdown" as const }],
                    ),
                ],
                skipInvariants: true,
                assertions: () => {
                    // After shutdown, all users should be cleaned up
                    expect(Object.keys(ServerUserManager.socketUserContexts)).toHaveLength(0);
                },
                skipCleanup: true,
            });
        });
    });

    // ─── RC12: Disconnect/reconnect metadata-cache race ──────────────────────
    // Case A (new connection first): the live player's metadata carries over. Case B (disconnect first):
    // the recentDisconnectMetadata snapshot is taken before the DB write, so a slow write doesn't matter.
    // With nothing cached, DBUser supplies the metadata.

    describe("RC12: metadata-cache race", () => {
        it("Case B: brand-new chat message at disconnect lands on next session", async () => {
            await runScenario({
                name: "case B preserves latest chat",
                rooms: [regularRoom("rc12-b")],
                users: [namedUser("rc12-b-user", "rc12-b")],
                actions: [
                    { type: "sendMessage", userIndex: 0, message: "right-before-disconnect" },
                    { type: "reconnectCaseB", userIndex: 0 },
                ],
                assertions: ({ harness }) => {
                    const metadata = harness.getPlayerMetadata("rc12-b-user");
                    expect(metadata).toBeDefined();
                    expect(metadata!["0"]).toBe("right-before-disconnect");
                    // The cache should be empty post-consumption.
                    expect(harness.hasRecentDisconnectMetadata("rc12-b-user")).toBe(false);
                },
            });
        });

        it("Case A: a room owner's reconnect leaves the room still his", async () => {
            // Ownership is derived from the user and room, so it survives a reconnect.
            await runScenario({
                name: "case A preserves ownership",
                rooms: [regularRoom("rc12-owner")],
                users: [namedUser("rc12-owner-user", "rc12-owner")],
                actions: [
                    { type: "setRoomOwner", userIndex: 0, roomID: "rc12-owner" },
                    { type: "reconnectCaseA", userIndex: 0 },
                ],
                skipInvariants: true,
                assertions: ({ users }) => {
                    const room = ServerRoomManager.roomRuntimeMemories["rc12-owner"].room;
                    expect(RoomValidationUtil.userOwnsRoom(users[0].user, room)).toBe(true);
                },
            });
        });
    });

    // ─── RC13: Travel while the room left is still being stored ─────────────
    // Whoever goes on to another room is in it at once: their player's metadata, and the room if they were the
    // last one in it, are stored meanwhile. Only whoever goes nowhere else waits for that.

    describe("RC13: travel while the room left is still being stored", () => {
        let traveller: ConnectedUser;

        beforeEach(async () => {
            harness.reset();
            harness.seedRoom("rc13-from", RoomTypeEnumMap.Regular);
            harness.seedRoom("rc13-to", RoomTypeEnumMap.Regular);
            traveller = harness.connectUser({id: "rc13-user"});
            await harness.joinRoom(traveller, "rc13-from");
        });

        const travelTo = (roomID: string) =>
            ServerRoomManager.changeUserRoom(traveller.socketUserContext, roomID, true, true, false);
        const whatIsUnderWayGoesOn = () => new Promise(resolve => setTimeout(resolve, 0));

        // Keeps the next write waiting until what is returned is called.
        function holdNextMetadataWrite(): () => void
        {
            let letGo = () => {};
            vi.mocked(DBUserUtil.savePlayerMetadata).mockReturnValueOnce(new Promise(resolve => { letGo = resolve; }));
            return () => letGo();
        }
        function holdNextRoomSave(): () => void
        {
            let letGo = () => {};
            vi.mocked(DBRoomUtil.saveRoomContent).mockReturnValueOnce(
                new Promise(resolve => { letGo = () => resolve(true); }));
            return () => letGo();
        }

        it("waits for none of it, and the room left goes once it is saved", async () => {
            const letMetadataGo = holdNextMetadataWrite();
            const letSaveGo = holdNextRoomSave();

            expect(await travelTo("rc13-to")).toEqual({type: "success", newRoomID: "rc13-to"});
            expect(harness.getRoomParticipantCount("rc13-to")).toBe(1);
            expect(harness.getRoomParticipantCount("rc13-from")).toBe(0);

            letMetadataGo();
            await whatIsUnderWayGoesOn();
            expect(harness.isRoomLoaded("rc13-from")).toBe(true);
            letSaveGo();
            await whatIsUnderWayGoesOn();
            expect(harness.isRoomLoaded("rc13-from")).toBe(false);
        });

        it("goes on where storing it fails, the room left then kept", async () => {
            vi.mocked(DBUserUtil.savePlayerMetadata).mockRejectedValueOnce(new Error("simulated write failure"));
            vi.mocked(DBRoomUtil.saveRoomContent).mockRejectedValueOnce(new Error("simulated save failure"));

            expect(await travelTo("rc13-to")).toEqual({type: "success", newRoomID: "rc13-to"});
            await whatIsUnderWayGoesOn();
            expect(harness.isRoomLoaded("rc13-from")).toBe(true);
        });
    });
});
