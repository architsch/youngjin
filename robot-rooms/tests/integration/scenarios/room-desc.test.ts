/**
 * Integration tests: what an admin says a room is (RoomDescUtil) — the text as it is stored, what its words mark the room
 * as, a room described while it is played in or not (ServerRoomManager.changeRoomDesc), every hub's description known as
 * the server starts (HubRoomUtil), and the admin's own typing on its way there (RoomDescEditUtil). What helpers and pets
 * make of it is in chat-scene.test.ts and helper.test.ts, its route in room-api.test.ts, and its place in a room file in
 * room-file.test.ts.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fc from "fast-check";
import { harness } from "../helpers/serverHarness";
import { createTestRoom } from "../helpers/roomContent";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import DBRoomUtil from "../../../src/server/db/util/dbRoomUtil";
import { SAVE_INTERVAL_MS } from "../../../src/client/ui/util/deferredSave";
import { RoomMark } from "../../../src/shared/room/types/roomMark";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import RoomDescUtil, { ROOM_MARK_WORDS } from "../../../src/shared/room/util/roomDescUtil";
import { ROOM_DESC_MAX_LENGTH } from "../../../src/shared/system/sharedConstants";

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

describe("a room's description as it is stored", () => {
    it("is one line, without space around it or twice in a row", () => {
        expect(RoomDescUtil.canonicalize("  A maze,\r\n\n built \t for\u0000fun. \n")).toBe("A maze, built for fun.");
        expect(RoomDescUtil.canonicalize(" \n\t ")).toBe("");
        expect(RoomDescUtil.canonicalize("")).toBe("");
    });

    it("is cut at its longest, between characters", () => {
        const longest = "🤖".repeat(ROOM_DESC_MAX_LENGTH);
        expect(RoomDescUtil.canonicalize(longest)).toBe(longest);
        expect(RoomDescUtil.canonicalize(`${longest}🤖`)).toBe(longest);
    });

    it("stays as it is when stored again, whatever was written", () => {
        const anyText = fc.string({unit: "grapheme", maxLength: 2 * ROOM_DESC_MAX_LENGTH});
        const spacedText = fc.array(fc.constantFrom(" ", "\n", "\t", "a", "🤖"), {maxLength: 2 * ROOM_DESC_MAX_LENGTH})
            .map(parts => parts.join(""));
        fc.assert(fc.property(fc.oneof(anyText, spacedText), text => {
            const stored = RoomDescUtil.canonicalize(text);
            expect(RoomDescUtil.canonicalize(stored)).toBe(stored);
            expect(Array.from(stored).length).toBeLessThanOrEqual(ROOM_DESC_MAX_LENGTH);
            expect(stored).not.toMatch(/[\n\r\t]| {2}|^ | $/);
        }));
    });
});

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

    it("is nothing without them", () => {
        for (const roomDesc of ["", "A maze with a prize at its end", "A room for every guest", "The hub by the main road"])
            expect(RoomDescUtil.getMark(roomDesc), roomDesc).toBeUndefined();
    });

    it("is the one it names first, of both", () => {
        const {mainHub, guestRoom} = ROOM_MARK_WORDS;
        expect(RoomDescUtil.getMark(`The ${mainHub}, with a door to each ${guestRoom}`)).toBe("mainHub");
        expect(RoomDescUtil.getMark(`A ${guestRoom}, off the ${mainHub}`)).toBe("guestRoom");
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

    it("can take it away again", async () => {
        await harness.describeRoom(HUB, WRITTEN);
        await harness.describeRoom(HUB, "");

        expect(await storedDescOf(HUB)).toBe("");
        expect(harness.HubRoomUtil.roomDescByHubRoomID[HUB]).toBe("");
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

describe("the hubs' descriptions as the server starts", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
        harness.reset();
    });

    it("are known for each, none of them loaded", async () => {
        const descs = {hubA: "The main hub", hubB: "A guest room", hubC: ""};
        for (const hubID of Object.keys(descs))
            harness.seedRoom(hubID, RoomTypeEnumMap.Hub);
        harness.seedRoom("own-room", RoomTypeEnumMap.Regular);
        for (const [roomID, roomDesc] of Object.entries({...descs, "own-room": "Mine"}))
            await DBRoomUtil.changeRoomDesc(createTestRoom(roomID, "", RoomTypeEnumMap.Hub), roomDesc);

        await harness.HubRoomUtil.setupHubs();

        expect(harness.HubRoomUtil.roomDescByHubRoomID).toEqual(descs);
        expect(Object.keys(descs).some(hubID => harness.isRoomLoaded(hubID))).toBe(false);
    });

    it("hold nothing of the first hub there is, which nobody has described", async () => {
        await harness.HubRoomUtil.setupHubs();

        expect(Object.values(harness.HubRoomUtil.roomDescByHubRoomID)).toEqual([""]);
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

    it("has the room in the browser hold each change at once, and the server sent the last of them", async () => {
        expect(RoomDescEditUtil.getRoomDesc()).toBe("As it was");

        RoomDescEditUtil.setRoomDesc("A guest ");
        expect(RoomDescEditUtil.getRoomDesc()).toBe("A guest");
        RoomDescEditUtil.setRoomDesc("A guest room ");
        expect(browser.sent).toEqual([]);
        await vi.advanceTimersByTimeAsync(SAVE_INTERVAL_MS);

        expect(browser.room?.roomDesc).toBe("A guest room");
        expect(browser.sent).toEqual([{roomDesc: "A guest room", roomID: "room-1"}]);
        expect(browser.notifications).toEqual([]);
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

    it("is told when it couldn't be saved", async () => {
        browser.responseStatus = 500;
        RoomDescEditUtil.setRoomDesc("A guest room");
        await vi.advanceTimersByTimeAsync(SAVE_INTERVAL_MS);

        expect(browser.notifications).toHaveLength(1);
    });

    it("does nothing in no room at all", async () => {
        browser.room = undefined;
        expect(RoomDescEditUtil.getRoomDesc()).toBe("");
        RoomDescEditUtil.setRoomDesc("Nowhere");
        await vi.advanceTimersByTimeAsync(SAVE_INTERVAL_MS);

        expect(browser.sent).toEqual([]);
    });
});
