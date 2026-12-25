/**
 * Connecting, disconnecting and reconnecting. In Case A the new socket comes before the old one's end, in Case B after
 * it.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { runScenario } from "../helpers/scenarioRunner";
import { EMPTY_REGULAR, userAtCenter, namedUser, disconnectWithSave, parallel } from "../helpers/scenarioPresets";
import { checkCleanState } from "../helpers/invariants";
import ServerUserManager from "../../../src/server/user/serverUserManager";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import { OBJECT_MESSAGE_MAX_LENGTH } from "../../../src/shared/system/sharedConstants";

describe("connection scenarios", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("connecting a user registers them in ServerUserManager", async () => {
        await runScenario({
            name: "basic connect",
            rooms: [EMPTY_REGULAR],
            users: [userAtCenter()],
            assertions: ({ users }) => {
                expect(Object.keys(ServerUserManager.socketUserContexts)).toHaveLength(1);
                expect(ServerUserManager.socketUserContexts[users[0].user.id]).toBeDefined();
            },
        });
    });

    it("disconnect with saveState=true persists player metadata + lastRoomID", async () => {
        await runScenario({
            name: "disconnect saves metadata",
            rooms: [EMPTY_REGULAR],
            users: [namedUser("save-user", "regular")],
            actions: [
                { type: "sendMessage", userIndex: 0, message: "goodbye" },
                disconnectWithSave(0),
            ],
            skipInvariants: true,
            assertions: ({ harness }) => {
                // lastRoomID was written by changeUserRoom at join time and lives on DBUser.
                expect(harness.getStoredLastRoomID("save-user")).toBe("regular");
                // Player metadata is flushed on disconnect via savePlayerMetadata.
                expect(harness.savedPlayerMetadataRecords).toHaveLength(1);
                const saved = harness.savedPlayerMetadataRecords[0];
                expect(saved.userID).toBe("save-user");
                expect(saved.playerMetadata["0"]).toBe("goodbye");
            },
            skipCleanup: true,
        });
    });

    it("Case A: new socket before old disconnect preserves metadata", async () => {
        await runScenario({
            name: "reconnect case A",
            rooms: [EMPTY_REGULAR],
            users: [namedUser("case-a-user", "regular", { playerMetadata: { "0": "case-a-hello" } })],
            actions: [
                { type: "reconnectCaseA", userIndex: 0 },
            ],
            assertions: ({ users, harness }) => {
                expect(users[0].user.id).toBe("case-a-user");
                expect(Object.keys(ServerUserManager.socketUserContexts)).toHaveLength(1);
                // Metadata captured from the still-live player object should land on the new player.
                const metadata = harness.getPlayerMetadata("case-a-user");
                expect(metadata).toBeDefined();
                expect(metadata!["0"]).toBe("case-a-hello");
            },
        });
    });

    it("Case B: old disconnect before new socket preserves metadata", async () => {
        await runScenario({
            name: "reconnect case B",
            rooms: [EMPTY_REGULAR],
            users: [namedUser("case-b-user", "regular", { playerMetadata: { "0": "case-b-hello" } })],
            actions: [
                { type: "reconnectCaseB", userIndex: 0 },
            ],
            assertions: ({ users, harness }) => {
                expect(users[0].user.id).toBe("case-b-user");
                expect(Object.keys(ServerUserManager.socketUserContexts)).toHaveLength(1);
                // The disconnect ran first, but its snapshot is consumed on reconnect.
                const metadata = harness.getPlayerMetadata("case-b-user");
                expect(metadata).toBeDefined();
                expect(metadata!["0"]).toBe("case-b-hello");
            },
        });
    });

    it("a connection that ends while its join is under way leaves no player in the room", async () => {
        await runScenario({
            name: "disconnect during the join",
            rooms: [EMPTY_REGULAR],
            users: [userAtCenter()],
            actions: [
                // The join is still loading the room when the connection ends, so the release finds no room to leave.
                parallel([{ type: "joinRoom", userIndex: 0, roomID: "regular" }], [disconnectWithSave(0)]),
            ],
            // Nobody is left in a room, and the Regular room the join loaded is unloaded again.
            assertions: () => checkCleanState(),
            skipCleanup: true,
        });
    });

    it("a player's message is as long as the chat input takes, and no longer", async () => {
        const atLimit = "a".repeat(OBJECT_MESSAGE_MAX_LENGTH);
        await runScenario({
            name: "a player's message held to its length",
            rooms: [EMPTY_REGULAR],
            users: [userAtCenter("regular")],
            actions: [
                { type: "sendMessage", userIndex: 0, message: atLimit },
                { type: "sendMessage", userIndex: 0, message: `${atLimit}b` },
            ],
            assertions: ({ users, harness }) => {
                expect(harness.getPlayerObject(users[0].user.id)!.metadata[ObjectMetadataKeyEnumMap.SentMessage].str)
                    .toBe(atLimit);
            },
        });
    });
});
