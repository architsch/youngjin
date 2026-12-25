/** Who hears a signal, and in what order. */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { runScenario } from "../helpers/scenarioRunner";
import { ConnectedUser } from "../helpers/serverHarness";
import { getPendingSignals } from "../helpers/invariants";
import {
    EMPTY_REGULAR, hubRoom, usersInRoom, userAt,
} from "../helpers/scenarioPresets";
import SetObjectTransformSignal from "../../../src/shared/object/types/setObjectTransformSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import SignalTypeConfigMap from "../../../src/shared/networking/maps/signalTypeConfigMap";
import BufferState from "../../../src/shared/networking/types/bufferState";
import EncodableArray from "../../../src/shared/networking/types/encodableArray";
import EncodableRawByteNumber from "../../../src/shared/networking/types/encodableRawByteNumber";

describe("signal emission scenarios", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("object transform multicast reaches all except sender", async () => {
        await runScenario({
            name: "transform multicast",
            rooms: [EMPTY_REGULAR],
            users: usersInRoom(3, "regular"),
            actions: [
                { type: "moveObject", userIndex: 0, x: 17, y: 0, z: 17 },
            ],
            assertions: ({ users }) => {
                // Users 1 and 2 should have received the transform signal
                const u1Signals = getPendingSignals(users[1], "setObjectTransformSignal");
                const u2Signals = getPendingSignals(users[2], "setObjectTransformSignal");
                // At least one pending signal for observers (the spawn may add more).
                expect(u1Signals.length).toBeGreaterThanOrEqual(1);
                expect(u2Signals.length).toBeGreaterThanOrEqual(1);
            },
        });
    });

    it("relays the edits of one batch in the order they were made, whatever their kinds", async () => {
        await runScenario({
            name: "batch order across signal types",
            rooms: [hubRoom("order-hub")],
            users: usersInRoom(2, "order-hub"),
            actions: [
                // A block put up, taken down and put up again, as an edit undone and redone sends it: told the
                // other way round, the last two would leave the others without the block.
                { type: "addVoxel", userIndex: 0, row: 10, col: 10, layer: 0 },
                { type: "removeVoxel", userIndex: 0, row: 10, col: 10, layer: 0 },
                { type: "addVoxel", userIndex: 0, row: 10, col: 10, layer: 0 },
                { type: "setVoxelTexture", userIndex: 0, row: 10, col: 10, layer: 0, quadOffset: 1, textureIndex: 5 },
                { type: "removeVoxel", userIndex: 0, row: 10, col: 10, layer: 0 },
            ],
            assertions: ({ users }) => {
                // The other user's next batch, read as their client reads it.
                users[1].socket.clearEmitted();
                users[1].socketUserContext.processAllPendingSignalsToUser();
                const batches = users[1].socket.getEmittedSignalBatches();
                expect(batches).toHaveLength(1);

                const voxelEdits: string[] = [];
                const bufferState = new BufferState(batches[0]);
                while (bufferState.byteIndex < bufferState.view.byteLength)
                {
                    const config = SignalTypeConfigMap.getConfigByIndex(
                        (EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n);
                    const signals = (EncodableArray.decodeWithParams(bufferState, config.decode, 65535) as EncodableArray).arr;
                    for (const _signal of signals)
                    {
                        if (config.signalType.includes("Voxel"))
                            voxelEdits.push(config.signalType);
                    }
                }
                expect(voxelEdits).toEqual(["addVoxelBlockSignal", "removeVoxelBlockSignal", "addVoxelBlockSignal",
                    "setVoxelQuadTextureSignal", "removeVoxelBlockSignal"]);

                // Sent, so nothing of it is left for the batch after.
                expect(getPendingSignals(users[1], "addVoxelBlockSignal")).toEqual([]);
            },
        });
    });

    describe("a long batch is sent deflated", () => {
        // The batch that carries so many transform signals and nothing else, as the server encodes it. The
        // last one's id can be padded, a byte a character, to bring the batch to an exact length.
        const transformSignals = (count: number, padding: number = 0): SetObjectTransformSignal[] =>
            Array.from({length: count}, (_, i) => new SetObjectTransformSignal("deflate-hub",
                `object-${i}` + ((i == count - 1) ? "x".repeat(padding) : ""),
                new ObjectTransform({x: 1 + i % 30, y: 0, z: 2}, {x: 0, y: 0, z: 1}, {x: 1, y: 1, z: 1}), false));
        // How the one batch a user is sent for these signals went out.
        const sendBatch = (user: ConnectedUser, count: number, padding: number = 0)
            : {event: string, sent: Uint8Array, read: Uint8Array} => {
            user.socketUserContext.clearAllPendingSignalsToUser();
            for (const signal of transformSignals(count, padding))
                user.socketUserContext.addPendingSignalToUser("setObjectTransformSignal", signal);
            user.socket.clearEmitted();
            user.socketUserContext.processAllPendingSignalsToUser();
            expect(user.socket.emitted).toHaveLength(1);
            return {event: user.socket.emitted[0].event, sent: new Uint8Array(user.socket.emitted[0].data),
                read: user.socket.getEmittedSignalBatches()[0]};
        };

        it("and a client reads the same signals out of it", async () => {
            await runScenario({
                name: "deflated batch contents",
                rooms: [hubRoom("deflate-hub")],
                users: usersInRoom(1, "deflate-hub"),
                actions: [],
                assertions: ({ users }) => {
                    const sent = transformSignals(60);
                    const {event, read} = sendBatch(users[0], sent.length);
                    expect(event).toBe("deflatedSignalBatch");

                    const bufferState = new BufferState(read);
                    expect((EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n)
                        .toBe(SignalTypeConfigMap.getIndexByType("setObjectTransformSignal"));
                    const received = (EncodableArray.decodeWithParams(bufferState, SetObjectTransformSignal.decode, 65535) as EncodableArray)
                        .arr as SetObjectTransformSignal[];
                    expect(bufferState.byteIndex).toBe(read.length);
                    expect(received.map(signal => signal.objectId)).toEqual(sent.map(signal => signal.objectId));
                    expect(received.map(signal => Math.round(signal.transform.pos.x)))
                        .toEqual(sent.map(signal => signal.transform.pos.x));
                },
            });
        });
    });

    it("no signal leaks to users in other rooms", async () => {
        await runScenario({
            name: "no cross-room leaks",
            rooms: [hubRoom("room-A"), hubRoom("room-B")],
            users: [
                userAt(10, 10, "room-A"),
                userAt(20, 20, "room-B"),
            ],
            actions: [
                { type: "addVoxel", userIndex: 0, row: 10, col: 10, layer: 0 },
            ],
            assertions: ({ users }) => {
                // User in room-B should have no voxel signals
                const u1Signals = getPendingSignals(users[1], "addVoxelBlockSignal");
                expect(u1Signals.length).toBe(0);
            },
        });
    });

    it("desync transform signal reaches ALL participants including sender", async () => {
        await runScenario({
            name: "desync broadcast to all",
            rooms: [EMPTY_REGULAR],
            users: [
                userAt(5, 5, "regular"),
                userAt(20, 20, "regular"),
            ],
            actions: [
                // Trigger a desync by moving an object the sender has no authority over
                { type: "moveObject", userIndex: 0, targetUserIndex: 1, x: 25, y: 0, z: 25 },
            ],
            assertions: ({ users }) => {
                // Desync broadcasts to everyone, sender included.
                const u0Signals = getPendingSignals(users[0], "setObjectTransformSignal");
                const u1Signals = getPendingSignals(users[1], "setObjectTransformSignal");
                expect(u0Signals.length, "sender should receive desync correction").toBeGreaterThanOrEqual(1);
                expect(u1Signals.length, "observer should receive desync correction").toBeGreaterThanOrEqual(1);
                // The correction is server-authoritative, so it overrides client physics instead of being re-simulated.
                const correction = u0Signals[u0Signals.length - 1];
                expect(correction.ignorePhysics, "correction must be authoritative").toBe(true);
            },
        });
    });
});
