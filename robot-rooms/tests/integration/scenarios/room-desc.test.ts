/** What an admin says a room is (RoomDescUtil). */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { harness } from "../helpers/serverHarness";
import { createTestRoom } from "../helpers/roomContent";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import DBRoomUtil from "../../../src/server/db/util/dbRoomUtil";
import { SAVE_INTERVAL_MS } from "../../../src/client/ui/util/deferredSave";
import { RoomMark } from "../../../src/shared/room/types/roomMark";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import RoomDescUtil, { ROOM_MARK_WORDS } from "../../../src/shared/room/util/roomDescUtil";

// The browser's side: the room it is in, what it sends, and what it tells its user.
const browser = vi.hoisted(() => ({
    room: undefined as {id: string, roomDesc: string} | undefined,
    sent: [] as {roomDesc: string, roomID: string}[],
    responseStatus: 200,
    notifications: [] as string[],
}));

vi.mock("../../../src/client/app", () => ({
    default: { getCurrentRoom: () => browser.room },
}));
vi.mock("../../../src/client/networking/client/roomAPIClient", () => ({
    default: {
        changeRoomDesc: async (roomDesc: string, roomID: string) => {
            browser.sent.push({roomDesc, roomID});
            return { status: browser.responseStatus, data: {} };
        },
    },
}));
vi.mock("../../../src/client/system/clientObservables", () => ({
    notificationMessageObservable: { set: (message: string) => browser.notifications.push(message) },
}));

const { default: RoomDescEditUtil } = await import("../../../src/client/ui/util/roomDescEditUtil");

const MARKS = Object.keys(ROOM_MARK_WORDS) as RoomMark[];

describe("what its description marks a room as", () => {
    it("is told by a mark's words, anywhere in it, in any case and spacing", () => {
        for (const mark of MARKS)
        {
            const words = ROOM_MARK_WORDS[mark];
            for (const roomDesc of [words, words.toUpperCase(), `The ${words}.`, `Built as a ${words} in spring`,
                words.replace(" ", "\n  ")])
            {
                expect(RoomDescUtil.getMark(roomDesc), roomDesc).toBe(mark);
            }
        }
    });
});

describe("an admin describing a room", () => {
    const HUB = "hub";
    const OWN_ROOM = "own-room";
    const WRITTEN = " A guest room,\nopen to all. ";
    const STORED = "A guest room, open to all.";

    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
        harness.reset();
        harness.seedHub(HUB);
        harness.seedRoom(OWN_ROOM, RoomTypeEnumMap.Regular);
    });

    const storedDescOf = async (roomID: string) => (await DBRoomUtil.getDBRoom(roomID))!.roomDesc;

    it("has it stored, and held by the room as it is played in, whose users are sent nothing of it", async () => {
        const visitor = harness.connectUser();
        await harness.joinRoom(visitor, HUB);
        visitor.socketUserContext.processAllPendingSignalsToUser();
        visitor.socket.clearEmitted();

        // The route reads the room anew, so what it describes is another copy of the one played in.
        expect(await ServerRoomManager.changeRoomDesc(createTestRoom(HUB, "", RoomTypeEnumMap.Hub), WRITTEN)).toBe(true);

        expect(await storedDescOf(HUB)).toBe(STORED);
        expect(ServerRoomManager.roomRuntimeMemories[HUB].room.roomDesc).toBe(STORED);
        visitor.socketUserContext.processAllPendingSignalsToUser();
        expect(visitor.socket.getEmittedSignalBatches()).toHaveLength(0);
    });

    it("has it known of a hub nobody is in, without loading it, and of no room that isn't a hub", async () => {
        expect(await harness.describeRoom(HUB, WRITTEN)).toBe(true);
        expect(await harness.describeRoom(OWN_ROOM, WRITTEN)).toBe(true);

        expect(harness.HubRoomUtil.roomDescByHubRoomID).toEqual({[HUB]: STORED});
        expect(await storedDescOf(OWN_ROOM)).toBe(STORED);
        expect(harness.isRoomLoaded(HUB)).toBe(false);
        expect(harness.isRoomLoaded(OWN_ROOM)).toBe(false);
    });

    it("leaves it as it was where it can't be stored", async () => {
        await harness.loadRoom(HUB);
        await harness.describeRoom(HUB, WRITTEN);
        vi.mocked(DBRoomUtil.changeRoomDesc).mockResolvedValueOnce(false);

        expect(await harness.describeRoom(HUB, "The main hub")).toBe(false);

        expect(ServerRoomManager.roomRuntimeMemories[HUB].room.roomDesc).toBe(STORED);
        expect(harness.HubRoomUtil.roomDescByHubRoomID[HUB]).toBe(STORED);
    });
});

describe("an admin typing a room's description", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        browser.room = {id: "room-1", roomDesc: "As it was"};
        browser.sent.length = 0;
        browser.notifications.length = 0;
        browser.responseStatus = 200;
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it("has it saved for the room it was written of, though they have gone to another", async () => {
        RoomDescEditUtil.setRoomDesc("The first room");
        browser.room = {id: "room-2", roomDesc: ""};
        expect(RoomDescEditUtil.getRoomDesc()).toBe("");
        RoomDescEditUtil.setRoomDesc("The second room");
        await vi.advanceTimersByTimeAsync(SAVE_INTERVAL_MS);

        expect(browser.sent).toEqual([{roomDesc: "The first room", roomID: "room-1"},
            {roomDesc: "The second room", roomID: "room-2"}]);
    });
});
