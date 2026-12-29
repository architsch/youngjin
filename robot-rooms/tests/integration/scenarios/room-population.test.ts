/** How full a room gets, and which room each way into the game leads to. */
import { describe, it, expect, beforeEach, beforeAll, afterAll, vi } from "vitest";
import http from "http";
import { AddressInfo } from "net";
import express from "express";
import { harness } from "../helpers/serverHarness";
import { getPendingSignals } from "../helpers/invariants";
import { createMockUser, MockUserOverrides } from "../helpers/mockUser";
import { FunnelMilestoneEnumMap } from "../../../src/server/analytics/types/funnelMilestone";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import RoomPickerUtil from "../../../src/server/room/util/roomPickerUtil";
import PageRouter from "../../../src/server/networking/router/ui/pageRouter";
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import UserContext from "../../../src/server/sockets/types/userContext";
import { NEWCOMER_HUB_SHARE } from "../../../src/server/system/serverConstants";
import NewcomerSplitUtil from "../../../src/server/user/util/newcomerSplitUtil";
import RequestRoomChangeSignal from "../../../src/shared/room/types/requestRoomChangeSignal";
import { RoomChangeRejectionReasonEnumMap } from "../../../src/shared/room/types/roomChangeRejectionReason";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import ObjectCategoryConfigMap from "../../../src/shared/object/maps/objectCategoryConfigMap";
import { ObjectCategoryEnumMap } from "../../../src/shared/object/types/objectCategory";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import {
    HUB_ROOM_ID_KEYWORD,
    ROOM_ALMOST_FULL_MARGIN,
    ROOM_EDITOR_SINGLE_PLAYER_MODE,
    ROOM_OVER_POPULATION_THRESHOLD,
    ROOM_UNDER_POPULATION_THRESHOLD,
    SANDBOX_SINGLE_PLAYER_MODE,
    TUTORIAL_SINGLE_PLAYER_MODE,
} from "../../../src/shared/system/sharedConstants";

const MAX_PLAYERS_PER_ROOM = ObjectCategoryConfigMap.getMaxCountPerRoom(ObjectCategoryEnumMap.Player);

/** Admission stops below the hard cap by a reserve margin, so in-flight joins can't exceed it. */
const ADMISSION_CAP = MAX_PLAYERS_PER_ROOM - ROOM_ALMOST_FULL_MARGIN;

/** How one hub starts out: its population, optionally with its place in the admins' order. */
type HubSetup = number | {population: number, initialJoinPriority: number};

/**
 * Seeds hubs and makes the balancer aware of them (as HubRoomUtil does at startup), with the given
 * populations. Only a hub with somebody in it is held in memory, which is what makes an unloaded hub
 * readable as an empty one.
 */
async function setUpHubs(setUpByHubID: {[hubID: string]: HubSetup}): Promise<void>
{
    for (const hubID of Object.keys(setUpByHubID))
    {
        const setUp = setUpByHubID[hubID];
        const population = (typeof setUp === "number") ? setUp : setUp.population;

        harness.seedHub(hubID, (typeof setUp === "number") ? undefined : setUp.initialJoinPriority);

        if (population > 0)
        {
            await harness.loadRoom(hubID);
            harness.setSyntheticRoomPopulation(hubID, population);
        }
    }
}

/** Seeds, preloads, and fills a non-hub room to the given population. */
async function setUpRoom(roomID: string, population: number): Promise<void>
{
    harness.seedRoom(roomID, RoomTypeEnumMap.Regular);
    await harness.loadRoom(roomID);
    harness.setSyntheticRoomPopulation(roomID, population);
}

function loadedHubIDs(): string[]
{
    return Object.entries(ServerRoomManager.roomRuntimeMemories)
        .filter(([, mem]) => mem.room.roomType === RoomTypeEnumMap.Hub)
        .map(([roomID]) => roomID);
}

describe("room population scenarios", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
        harness.reset();
    });

    // ─── Per-room player cap ────────────────────────────────────────────────

    it("a room fills up to its admission cap and turns further users away", async () => {
        harness.seedRoom("capped", RoomTypeEnumMap.Regular);
        await harness.fillRoomWithUsers("capped", ADMISSION_CAP);
        expect(harness.getRoomParticipantCount("capped")).toBe(ADMISSION_CAP);

        const latecomer = harness.connectUser();
        const result = await harness.joinRoom(latecomer, "capped");

        expect(result).toEqual({type: "rejected", reason: RoomChangeRejectionReasonEnumMap.RoomIsAlmostFull});
        expect(harness.getRoomParticipantCount("capped")).toBe(ADMISSION_CAP);
        expect(ServerRoomManager.currentRoomIDByUserID[latecomer.user.id]).toBeUndefined();
    });

    it("a room change refused for capacity leaves the user in the room they were already in", async () => {
        harness.seedRoom("home", RoomTypeEnumMap.Regular);
        await setUpRoom("packed", MAX_PLAYERS_PER_ROOM);

        const ctx = harness.connectUser();
        await harness.joinRoom(ctx, "home");
        const result = await harness.joinRoom(ctx, "packed");

        expect(result).toEqual({type: "rejected", reason: RoomChangeRejectionReasonEnumMap.RoomIsAlmostFull});
        expect(ServerRoomManager.currentRoomIDByUserID[ctx.user.id]).toBe("home");
        expect(harness.getRoomParticipantCount("home")).toBe(1);
    });

    it("a full destination re-routes the user to an available hub when fallback is allowed", async () => {
        await setUpHubs({"hub-a": 3});
        await setUpRoom("packed", MAX_PLAYERS_PER_ROOM);

        const ctx = harness.connectUser();
        const result = await harness.joinRoom(ctx, "packed", /*allowFallback*/ true);

        expect(result).toEqual({type: "success", newRoomID: "hub-a"});
        expect(ServerRoomManager.currentRoomIDByUserID[ctx.user.id]).toBe("hub-a");
        expect(harness.getRoomParticipantCount("packed")).toBe(MAX_PLAYERS_PER_ROOM);
    });

    it("a destination that no longer exists re-routes the user to a hub when fallback is allowed", async () => {
        await setUpHubs({"hub-a": 0});

        const ctx = harness.connectUser();
        const result = await harness.joinRoom(ctx, "deleted-room", /*allowFallback*/ true);

        expect(result).toEqual({type: "success", newRoomID: "hub-a"});
        expect(ServerRoomManager.currentRoomIDByUserID[ctx.user.id]).toBe("hub-a");
    });

    // ─── Telling the client about a refusal ─────────────────────────────────

    it("the client is told why its room change request was refused", async () => {
        harness.seedRoom("home", RoomTypeEnumMap.Regular);
        await setUpRoom("packed", MAX_PLAYERS_PER_ROOM);

        const ctx = harness.connectUser();
        await harness.joinRoom(ctx, "home");
        const roomChangedCountBefore = getPendingSignals(ctx, "roomChangedSignal").length;

        await ServerRoomManager.onRequestRoomChangeSignalReceived(ctx.socketUserContext,
            new RequestRoomChangeSignal("packed", /*allowFallback*/ false));

        const rejections = getPendingSignals(ctx, "roomChangeRejectedSignal");
        expect(rejections).toHaveLength(1);
        expect(rejections[0].reason).toBe(RoomChangeRejectionReasonEnumMap.RoomIsAlmostFull);
        // No room load was announced, and the user never left the room they were in.
        expect(getPendingSignals(ctx, "roomChangedSignal")).toHaveLength(roomChangedCountBefore);
        expect(ServerRoomManager.currentRoomIDByUserID[ctx.user.id]).toBe("home");
    });

    // ─── Hub picking ────────────────────────────────────────────────────────

    it("keeps filling one under-populated hub instead of spreading users across all of them", async () => {
        await setUpHubs({
            "hub-a": ROOM_UNDER_POPULATION_THRESHOLD - 1,
            "hub-b": 0,
            "hub-c": 0,
        });

        // The busiest hub still fills first; spreading users this early would leave every hub lonely.
        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("hub-a");
    });

    it("opens a new hub once every existing hub is over-populated", async () => {
        await setUpHubs({
            "hub-a": ROOM_OVER_POPULATION_THRESHOLD,
            "hub-b": ROOM_OVER_POPULATION_THRESHOLD + 5,
        });

        const pickedRoomID = await RoomPickerUtil.pickBestHubRoomID();

        expect(pickedRoomID).not.toBe("hub-a");
        expect(pickedRoomID).not.toBe("hub-b");
        expect(harness.isRoomLoaded(pickedRoomID)).toBe(true);
        expect(harness.getRoomParticipantCount(pickedRoomID)).toBe(0);
        expect(loadedHubIDs()).toHaveLength(3);
    });

    it("opens only one new hub when several users arrive at the same moment", async () => {
        await setUpHubs({"hub-a": ROOM_OVER_POPULATION_THRESHOLD});

        const pickedRoomIDs = await Promise.all(
            Array.from({length: 5}, () => RoomPickerUtil.pickBestHubRoomID()));

        expect(new Set(pickedRoomIDs).size).toBe(1);
        expect(loadedHubIDs()).toHaveLength(2);
    });

    // ─── The order admins fill hubs in ──────────────────────────────────────

    it("fills the hub its admins put first, not the one whose ID happens to sort first", async () => {
        await setUpHubs({
            "hub-a": {population: 0, initialJoinPriority: 7},
            "hub-b": {population: 0, initialJoinPriority: 2},
            "hub-c": {population: 0, initialJoinPriority: 4},
        });

        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("hub-b");
    });

    // ─── Hub residency ──────────────────────────────────────────────────────

    it("routes the reserved \"hub\" target through the hub balancer", async () => {
        await setUpHubs({
            "hub-a": ROOM_UNDER_POPULATION_THRESHOLD + 1,
            "hub-b": 0,
        });

        const ctx = harness.connectUser();
        ctx.socket.handshake.auth.targetRoomID = "hub";

        expect(await RoomPickerUtil.pickBestRoomID(ctx.socketUserContext, "appStart")).toBe("hub-b");
    });

    // ─── Where a user lands when the app starts ─────────────────────────────

    it("sends a returning user back to the room they were last in", async () => {
        harness.seedRoom("previous", RoomTypeEnumMap.Regular);
        await setUpHubs({"hub-a": 0});

        const ctx = harness.connectUser({lastRoomID: "previous"});
        const result = await harness.appStartJoin(ctx);

        expect(result).toEqual({type: "success", newRoomID: "previous"});
        expect(ServerRoomManager.currentRoomIDByUserID[ctx.user.id]).toBe("previous");
    });

    it("honours a room named in the connection URL over the user's last room", async () => {
        harness.seedRoom("from-url", RoomTypeEnumMap.Regular);
        harness.seedRoom("previous", RoomTypeEnumMap.Regular);
        await setUpHubs({"hub-a": 0});

        const ctx = harness.connectUser({lastRoomID: "previous"});
        ctx.socket.handshake.auth.targetRoomID = "from-url";
        const result = await harness.appStartJoin(ctx);

        expect(result).toEqual({type: "success", newRoomID: "from-url"});
    });

    it("sends a user who owes a single-player mode there first: the tutorial when no room is named, any other mode whatever else they have", async () => {
        harness.seedRoom("previous", RoomTypeEnumMap.Regular);
        await setUpHubs({"hub-a": 0});
        vi.mocked(DBUserUtil.setSinglePlayerMode).mockClear();

        const inTutorial = harness.connectUser({singlePlayerMode: TUTORIAL_SINGLE_PLAYER_MODE, lastRoomID: "previous"});
        const inSandbox = harness.connectUser({singlePlayerMode: SANDBOX_SINGLE_PLAYER_MODE, lastRoomID: "previous"});
        inSandbox.socket.handshake.auth.targetRoomID = "from-url";

        for (const [ctx, mode] of [[inTutorial, TUTORIAL_SINGLE_PLAYER_MODE], [inSandbox, SANDBOX_SINGLE_PLAYER_MODE]] as const)
        {
            // Single-player rooms register nobody and have no population rules.
            expect(await harness.appStartJoin(ctx)).toEqual({type: "success", newRoomID: mode});
            expect(ctx.user.singlePlayerMode).toBe(mode);
            expect(ServerRoomManager.currentRoomIDByUserID[ctx.user.id]).toBeUndefined();
        }
        expect(harness.isRoomLoaded(TUTORIAL_SINGLE_PLAYER_MODE)).toBe(false);
        expect(DBUserUtil.setSinglePlayerMode).not.toHaveBeenCalled();
    });

    it("skips a pending tutorial for good when the connection names a room, as a link someone was given does", async () => {
        harness.seedRoom("from-url", RoomTypeEnumMap.Regular);
        harness.seedRoom("previous", RoomTypeEnumMap.Regular);
        await setUpHubs({"hub-a": 0});
        vi.mocked(DBUserUtil.setSinglePlayerMode).mockClear();

        const ctx = harness.connectUser({singlePlayerMode: TUTORIAL_SINGLE_PLAYER_MODE, lastRoomID: "previous"});
        ctx.socket.handshake.auth.targetRoomID = "from-url";
        const result = await harness.appStartJoin(ctx);

        expect(result).toEqual({type: "success", newRoomID: "from-url"});
        expect(ctx.user.singlePlayerMode).toBe("");
        expect(vi.mocked(DBUserUtil.setSinglePlayerMode).mock.calls).toEqual([[ctx.user.id, ""]]);

        // Not owed on the next connection either, whatever it names.
        ctx.socket.handshake.auth.targetRoomID = undefined;
        expect(await RoomPickerUtil.pickBestRoomID(ctx.socketUserContext, "appStart")).not.toBe(TUTORIAL_SINGLE_PLAYER_MODE);
    });

    it.skipIf(NEWCOMER_HUB_SHARE <= 0 || NEWCOMER_HUB_SHARE >= 1)("starts a newcomer in the tutorial or in a hub by their id alone, and nobody else by it", async () => {
        await setUpHubs({"hub-a": 0});
        const startOf = (overrides: MockUserOverrides, visit: Partial<UserContext> = {}) => NewcomerSplitUtil.getStart({
            user: createMockUser({singlePlayerMode: TUTORIAL_SINGLE_PLAYER_MODE, ...overrides}).user,
            funnel: "", loginCount: 0, ...visit} as UserContext);
        const ids = Array.from({length: 1000}, (_, i) => `newcomer-${i}`);
        const [idToTutorial, idToHub] = ["tutorial", "hub"].map(start => ids.find(id => startOf({id}) == start)!);

        for (const [id, newRoomID] of [[idToTutorial, TUTORIAL_SINGLE_PLAYER_MODE], [idToHub, "hub-a"]])
        {
            const ctx = harness.connectUser({id, singlePlayerMode: TUTORIAL_SINGLE_PLAYER_MODE});
            expect(await harness.appStartJoin(ctx)).toEqual({type: "success", newRoomID});
        }
        expect([startOf({id: idToHub, userType: UserTypeEnumMap.Member}), startOf({id: idToHub, lastRoomID: "previous"}),
            startOf({id: idToHub}, {loginCount: 1}), startOf({id: idToHub}, {funnel: FunnelMilestoneEnumMap.TutorialDone})])
            .toEqual([undefined, undefined, undefined, undefined]);
    });

    // ─── The page's address ─────────────────────────────────────────────────

    describe("the page's address", () => {
        let server: http.Server;
        let base: string;

        beforeAll(async () => {
            const app = express();
            app.set("view engine", "ejs");
            app.use("/", PageRouter);
            server = await new Promise<http.Server>(resolve => {
                const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
            });
            base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
        });

        afterAll(async () => {
            server.closeAllConnections();
            await new Promise<void>(resolve => server.close(() => resolve()));
        });

        // A self-declared bot is served the page and made no guest (see BotDetectionUtil), so it gets no client
        // environment either: what the page was told its address names shows in its preview card's address.
        function fetchPage(path: string): Promise<Response>
        {
            return fetch(`${base}${path}`, {headers: {"user-agent": "page-address-test-bot"}});
        }

        it("serves the game for a room's id and for the hub keyword, as the room its address names", async () => {
            for (const roomID of ["A".repeat(20), HUB_ROOM_ID_KEYWORD])
            {
                const response = await fetchPage(`/${roomID}`);
                expect(response.status, roomID).toBe(200);
                const cardAddress = /<meta property="og:url" content="([^"]*)"/.exec(await response.text())?.[1];
                expect(cardAddress?.endsWith(`/${roomID}`), `${roomID}: ${cardAddress}`).toBe(true);
            }
        });

        it("turns any other path away as no page", async () => {
            for (const path of ["/favicon.ico", `/${HUB_ROOM_ID_KEYWORD}s`, `/${HUB_ROOM_ID_KEYWORD.toUpperCase()}`,
                `/${"A".repeat(21)}`])
            {
                expect((await fetchPage(path)).status, path).toBe(404);
            }
        });
    });

    it("leaves an admin whose client is still in the room editor there, in no room of the server's", async () => {
        harness.seedRoom("from-url", RoomTypeEnumMap.Regular);
        harness.seedRoom("previous", RoomTypeEnumMap.Regular);
        await setUpHubs({"hub-a": 0});

        // The connection came back to a client that never left the editor, which says so (see SocketsClient).
        const ctx = harness.connectUser({userType: UserTypeEnumMap.Admin, singlePlayerMode: "tutorial",
            lastRoomID: "previous"});
        ctx.socket.handshake.auth.targetRoomID = "from-url";
        ctx.socket.handshake.auth.roomEditorOpen = true;
        const result = await harness.appStartJoin(ctx);

        expect(result).toEqual({type: "success", newRoomID: ROOM_EDITOR_SINGLE_PLAYER_MODE});
        expect(ctx.socketUserContext.isInSinglePlayerRoom).toBe(true);
        expect(ServerRoomManager.currentRoomIDByUserID[ctx.user.id]).toBeUndefined();
        for (const roomID of ["from-url", "previous", "hub-a"])
            expect(harness.isRoomLoaded(roomID), roomID).toBe(false);
    });

    // ─── Page refresh and server restart ────────────────────────────────────

    it("gives a refreshing user their slot back in a room that is otherwise full", async () => {
        await setUpRoom("packed", ADMISSION_CAP - 1);
        await setUpHubs({"hub-a": 0});

        const ctx = harness.connectUser();
        await harness.joinRoom(ctx, "packed");
        expect(harness.getRoomParticipantCount("packed")).toBe(ADMISSION_CAP);

        // A refresh evicts the old socket first, so the user's slot is free again.
        const newCtx = await harness.reconnectCaseA(ctx);
        const result = await harness.appStartJoin(newCtx);

        expect(result).toEqual({type: "success", newRoomID: "packed"});
        expect(harness.getRoomParticipantCount("packed")).toBe(ADMISSION_CAP);
    });

    it("returns each user to their own room after a restart, not to a common one", async () => {
        harness.seedRoom("room-x", RoomTypeEnumMap.Regular);
        harness.seedRoom("room-y", RoomTypeEnumMap.Regular);
        await setUpHubs({"hub-a": 0});

        const inX = harness.connectUser();
        const inY = harness.connectUser();
        const inHub = harness.connectUser();
        await harness.joinRoom(inX, "room-x");
        await harness.joinRoom(inY, "room-y");
        await harness.joinRoom(inHub, "hub-a");

        await harness.gracefulShutdown();

        const backInX = harness.reconnectUser(inX);
        const backInY = harness.reconnectUser(inY);
        const backInHub = harness.reconnectUser(inHub);
        await Promise.all([backInX, backInY, backInHub].map(ctx => harness.appStartJoin(ctx)));

        expect(ServerRoomManager.currentRoomIDByUserID[backInX.user.id]).toBe("room-x");
        expect(ServerRoomManager.currentRoomIDByUserID[backInY.user.id]).toBe("room-y");
        expect(ServerRoomManager.currentRoomIDByUserID[backInHub.user.id]).toBe("hub-a");
    });
});
