/**
 * Scenario tests: room population — admission cap refusals (the user stays put and is signalled), hub
 * fallback when full, hub picking across population bands, opening exactly one hub when all are
 * over-populated, and every entry route (app start, leaving single-player, refresh, server restart).
 */
import { describe, it, expect, beforeEach, beforeAll, afterAll, vi } from "vitest";
import http from "http";
import { AddressInfo } from "net";
import express from "express";
import { harness } from "../helpers/serverHarness";
import { getPendingSignals } from "../helpers/invariants";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import RoomPickerUtil from "../../../src/server/room/util/roomPickerUtil";
import PageRouter from "../../../src/server/networking/router/ui/pageRouter";
import DBRoomUtil from "../../../src/server/db/util/dbRoomUtil";
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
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

    it("a user re-entering the room they already occupy is not blocked by their own slot", async () => {
        await setUpRoom("packed", ADMISSION_CAP - 1);

        const ctx = harness.connectUser();
        await harness.joinRoom(ctx, "packed"); // the room now sits at the admission cap, with this user inside
        expect(harness.getRoomParticipantCount("packed")).toBe(ADMISSION_CAP);

        const result = await harness.joinRoom(ctx, "packed");

        expect(result).toEqual({type: "success", newRoomID: "packed"});
        expect(harness.getRoomParticipantCount("packed")).toBe(ADMISSION_CAP);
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

    it("a destination that could not be resolved at all is refused rather than left roomless", async () => {
        // An empty pick means no room can take the user, not the "no room" request a disconnect makes.
        const ctx = harness.connectUser();
        const result = await ServerRoomManager.changeUserRoom(ctx.socketUserContext, "",
            /*prevRoomShouldExist*/ false, /*savePlayerMetadata*/ false, /*allowFallback*/ false);

        expect(result).toEqual({type: "rejected", reason: RoomChangeRejectionReasonEnumMap.RoomUnavailable});
        expect(ServerRoomManager.currentRoomIDByUserID[ctx.user.id]).toBeUndefined();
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

    it("a room change request for a room that does not exist is refused as unavailable", async () => {
        harness.seedRoom("home", RoomTypeEnumMap.Regular);

        const ctx = harness.connectUser();
        await harness.joinRoom(ctx, "home");

        await ServerRoomManager.onRequestRoomChangeSignalReceived(ctx.socketUserContext,
            new RequestRoomChangeSignal("no-such-room", /*allowFallback*/ false));

        const rejections = getPendingSignals(ctx, "roomChangeRejectedSignal");
        expect(rejections).toHaveLength(1);
        expect(rejections[0].reason).toBe(RoomChangeRejectionReasonEnumMap.RoomUnavailable);
    });

    it("a successful room change sends no rejection signal", async () => {
        harness.seedRoom("home", RoomTypeEnumMap.Regular);
        harness.seedRoom("elsewhere", RoomTypeEnumMap.Regular);

        const ctx = harness.connectUser();
        await harness.joinRoom(ctx, "home");

        await ServerRoomManager.onRequestRoomChangeSignalReceived(ctx.socketUserContext,
            new RequestRoomChangeSignal("elsewhere", /*allowFallback*/ false));

        expect(getPendingSignals(ctx, "roomChangeRejectedSignal")).toHaveLength(0);
        expect(ServerRoomManager.currentRoomIDByUserID[ctx.user.id]).toBe("elsewhere");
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

    it("moves on to the next hub once the current one is no longer under-populated", async () => {
        await setUpHubs({"hub-a": ROOM_UNDER_POPULATION_THRESHOLD, "hub-b": 0});

        // Sitting exactly at the threshold still counts as under-populated.
        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("hub-a");

        harness.setSyntheticRoomPopulation("hub-a", ROOM_UNDER_POPULATION_THRESHOLD + 1);
        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("hub-b");
    });

    it("distributes users evenly once every hub is medium-populated", async () => {
        await setUpHubs({
            "hub-a": ROOM_OVER_POPULATION_THRESHOLD - 1,
            "hub-b": ROOM_UNDER_POPULATION_THRESHOLD + 6,
            "hub-c": ROOM_UNDER_POPULATION_THRESHOLD + 1,
        });

        // No hub is under-populated any more, so the emptiest one wins regardless of its ID.
        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("hub-c");
    });

    it("never routes a user into a hub that is already almost full", async () => {
        await setUpHubs({
            "hub-a": MAX_PLAYERS_PER_ROOM,
            "hub-b": ROOM_UNDER_POPULATION_THRESHOLD + 1,
        });

        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("hub-b");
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

    it("falls back to an over-populated hub when a new one cannot be opened", async () => {
        await setUpHubs({
            "hub-a": ROOM_OVER_POPULATION_THRESHOLD,
            "hub-b": ROOM_OVER_POPULATION_THRESHOLD + 2,
        });
        vi.mocked(DBRoomUtil.createRoom).mockResolvedValueOnce({success: false, data: []});

        // Being crowded beats having nowhere to go, so the emptier of the two still takes them.
        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("hub-a");
    });

    it("picks nothing when every hub is capped and no new one can be opened", async () => {
        await setUpHubs({"hub-a": MAX_PLAYERS_PER_ROOM});
        vi.mocked(DBRoomUtil.createRoom).mockResolvedValueOnce({success: false, data: []});

        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("");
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

    it("moves down the admins' order as each hub fills past being under-populated", async () => {
        await setUpHubs({
            "hub-a": {population: 0, initialJoinPriority: 9},
            "hub-b": {population: 0, initialJoinPriority: 0},
        });

        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("hub-b");

        await harness.loadRoom("hub-b");
        harness.setSyntheticRoomPopulation("hub-b", ROOM_UNDER_POPULATION_THRESHOLD + 1);
        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("hub-a");
    });

    it("settles ties in the order by room ID, so the same hub is picked every time", async () => {
        await setUpHubs({
            "hub-b": {population: 0, initialJoinPriority: 3},
            "hub-a": {population: 0, initialJoinPriority: 3},
        });

        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("hub-a");
    });

    it("leaves a hub its admins put last out of the running while any other is under-populated", async () => {
        await setUpHubs({
            "hub-quiet": {population: 0, initialJoinPriority: 9},
            "hub-busy": {population: ROOM_UNDER_POPULATION_THRESHOLD - 1, initialJoinPriority: 1},
        });

        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("hub-busy");
    });

    it("spreads users by population rather than by the order once every hub is medium", async () => {
        // The order says which hub fills first, not which crowd to add to; balancing takes over here.
        await setUpHubs({
            "hub-first": {population: ROOM_OVER_POPULATION_THRESHOLD - 1, initialJoinPriority: 0},
            "hub-last": {population: ROOM_UNDER_POPULATION_THRESHOLD + 1, initialJoinPriority: 9},
        });

        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("hub-last");
    });

    it("gives a hub nobody has ordered a place in the middle, so it can be promoted or demoted", async () => {
        await setUpHubs({
            "hub-unordered": 0,
            "hub-promoted": {population: 0, initialJoinPriority: 0},
        });
        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("hub-promoted");

        harness.reset();
        await setUpHubs({
            "hub-unordered": 0,
            "hub-demoted": {population: 0, initialJoinPriority: 9},
        });
        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("hub-unordered");
    });

    it("re-orders a hub the moment an admin changes its setting, without it being loaded", async () => {
        await setUpHubs({
            "hub-a": {population: 0, initialJoinPriority: 1},
            "hub-b": {population: 0, initialJoinPriority: 5},
        });
        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("hub-a");

        // Nobody is in either hub, so neither is in memory — the balancer reads the change anyway.
        expect(harness.isRoomLoaded("hub-b")).toBe(false);
        await harness.changeHubInitialJoinPriority("hub-b", 0);

        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("hub-b");
    });

    // ─── Hub residency ──────────────────────────────────────────────────────

    it("reads a hub nobody is in as empty without holding it in memory", async () => {
        await setUpHubs({"hub-a": 0});

        expect(harness.isRoomLoaded("hub-a")).toBe(false);
        expect(RoomPickerUtil.getRoomPopulationByID("hub-a")).toBe(0);
        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("hub-a");
    });

    it("keeps a hub loaded once its last visitor leaves", async () => {
        await setUpHubs({"hub-a": 0});

        const ctx = harness.connectUser();
        await harness.joinRoom(ctx, "hub-a");
        expect(harness.isRoomLoaded("hub-a")).toBe(true);

        await harness.disconnectUser(ctx);

        expect(harness.isRoomLoaded("hub-a")).toBe(true);
        expect(RoomPickerUtil.getRoomPopulationByID("hub-a")).toBe(0);
        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("hub-a");
    });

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

    it("re-routes a returning user to a hub when their last room has filled up", async () => {
        await setUpRoom("previous", ADMISSION_CAP);
        await setUpHubs({"hub-a": 0});

        const ctx = harness.connectUser({lastRoomID: "previous"});
        const result = await harness.appStartJoin(ctx);

        // The user didn't name this room, so rerouting beats refusing, with nothing to report.
        expect(result).toEqual({type: "success", newRoomID: "hub-a"});
        expect(getPendingSignals(ctx, "roomChangeRejectedSignal")).toHaveLength(0);
    });

    it("re-routes a returning user to a hub when their last room no longer exists", async () => {
        await setUpHubs({"hub-a": 0});

        const ctx = harness.connectUser({lastRoomID: "deleted-room"});
        const result = await harness.appStartJoin(ctx);

        expect(result).toEqual({type: "success", newRoomID: "hub-a"});
    });

    it("sends a first-time user to the hub the balancer picks", async () => {
        await setUpHubs({
            "hub-a": ROOM_UNDER_POPULATION_THRESHOLD - 1,
            "hub-b": 0,
        });

        const ctx = harness.connectUser();
        const result = await harness.appStartJoin(ctx);

        expect(result).toEqual({type: "success", newRoomID: "hub-a"});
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

    // A write drops the user's row from the cache, where the join finds it (see DBCacheUtil).
    it("stores the tutorial's end only once they are in the room named, and has them wait for none of it", async () => {
        harness.seedRoom("from-url", RoomTypeEnumMap.Regular);
        const ctx = harness.connectUser({singlePlayerMode: TUTORIAL_SINGLE_PLAYER_MODE});
        ctx.socket.handshake.auth.targetRoomID = "from-url";
        const roomsWhenStored: (string | undefined)[] = [];
        vi.mocked(DBUserUtil.setSinglePlayerMode).mockImplementationOnce(userID => {
            roomsWhenStored.push(ServerRoomManager.currentRoomIDByUserID[userID]);
            return new Promise<never>(() => {});
        });

        expect(await harness.appStartJoin(ctx)).toEqual({type: "success", newRoomID: "from-url"});
        expect(roomsWhenStored).toEqual(["from-url"]);
    });

    it("takes a newcomer whose address names the hub keyword to the hub the balancer picks, the tutorial skipped", async () => {
        await setUpHubs({
            "hub-a": ROOM_UNDER_POPULATION_THRESHOLD + 1,
            "hub-b": 0,
        });

        const ctx = harness.connectUser({singlePlayerMode: TUTORIAL_SINGLE_PLAYER_MODE});
        ctx.socket.handshake.auth.targetRoomID = HUB_ROOM_ID_KEYWORD;
        const result = await harness.appStartJoin(ctx);

        expect(result).toEqual({type: "success", newRoomID: "hub-b"});
        expect(ctx.user.singlePlayerMode).toBe("");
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

    it("routes anyone else who says they are in the room editor, and an admin who doesn't, as it would have", async () => {
        harness.seedRoom("previous", RoomTypeEnumMap.Regular);
        await setUpHubs({"hub-a": 0});

        const routedAsUsual = async (userType: number, roomEditorOpen: boolean | undefined) => {
            const ctx = harness.connectUser({userType, lastRoomID: "previous"});
            ctx.socket.handshake.auth.roomEditorOpen = roomEditorOpen;

            expect(await harness.appStartJoin(ctx)).toEqual({type: "success", newRoomID: "previous"});
            expect(ctx.socketUserContext.isInSinglePlayerRoom).toBe(false);
        };
        await routedAsUsual(UserTypeEnumMap.Member, true);
        await routedAsUsual(UserTypeEnumMap.Guest, true);
        await routedAsUsual(UserTypeEnumMap.Admin, false);
        await routedAsUsual(UserTypeEnumMap.Admin, undefined);
    });

    it("takes a client's word for the room editor only as its connection is made", async () => {
        // Asked later for any room at all, the server is being asked to take the user out of the editor.
        harness.seedRoom("previous", RoomTypeEnumMap.Regular);
        const ctx = harness.connectUser({userType: UserTypeEnumMap.Admin, lastRoomID: "previous"});
        ctx.socket.handshake.auth.roomEditorOpen = true;

        expect(await RoomPickerUtil.pickBestRoomID(ctx.socketUserContext, "appStart"))
            .toBe(ROOM_EDITOR_SINGLE_PLAYER_MODE);
        expect(await RoomPickerUtil.pickBestRoomID(ctx.socketUserContext, "requestFromUser")).toBe("previous");
    });

    it("tells a connecting user when no room at all can take them", async () => {
        // No hub exists or can be opened; the user must be told (their client sits behind a loading indicator).
        vi.mocked(DBRoomUtil.createRoom).mockResolvedValueOnce({success: false, data: []});

        const ctx = harness.connectUser();
        const result = await harness.appStartJoin(ctx);

        expect(result).toEqual({type: "rejected", reason: RoomChangeRejectionReasonEnumMap.RoomUnavailable});
        expect(getPendingSignals(ctx, "roomChangeRejectedSignal")).toHaveLength(1);
    });

    // ─── Leaving single-player mode (tutorial door / skip) ──────────────────

    it("routes a user leaving single-player mode through the picker", async () => {
        await setUpHubs({"hub-a": 0});

        const ctx = harness.connectUser({singlePlayerMode: "tutorial"});
        await harness.appStartJoin(ctx);

        // An unnamed destination is the client asking the server to choose — not a refusal.
        await ServerRoomManager.onRequestRoomChangeSignalReceived(ctx.socketUserContext,
            new RequestRoomChangeSignal("", /*allowFallback*/ true));

        expect(ServerRoomManager.currentRoomIDByUserID[ctx.user.id]).toBe("hub-a");
        expect(getPendingSignals(ctx, "roomChangeRejectedSignal")).toHaveLength(0);
    });

    it("routes a door wired to the hub keyword through the hub balancer", async () => {
        // The tutorial's door names the hubs keyword (no room has that name), so it must reach the balancer.
        await setUpHubs({
            "hub-a": ROOM_UNDER_POPULATION_THRESHOLD + 1,
            "hub-b": 0,
        });

        const ctx = harness.connectUser({singlePlayerMode: "tutorial"});
        await harness.appStartJoin(ctx);

        await ServerRoomManager.onRequestRoomChangeSignalReceived(ctx.socketUserContext,
            new RequestRoomChangeSignal(HUB_ROOM_ID_KEYWORD, /*allowFallback*/ false));

        expect(ServerRoomManager.currentRoomIDByUserID[ctx.user.id]).toBe("hub-b");
        expect(getPendingSignals(ctx, "roomChangeRejectedSignal")).toHaveLength(0);
    });

    it("takes a user leaving through the hub keyword to a hub rather than the room in his URL", async () => {
        // The keyword always means a hub, even for a user who named a room, so doors and URLs agree.
        harness.seedRoom("asked-for", RoomTypeEnumMap.Regular);
        await setUpHubs({"hub-a": 0});

        const ctx = harness.connectUser({singlePlayerMode: "tutorial"});
        ctx.socket.handshake.auth.targetRoomID = "asked-for";
        await harness.appStartJoin(ctx);

        await ServerRoomManager.onRequestRoomChangeSignalReceived(ctx.socketUserContext,
            new RequestRoomChangeSignal(HUB_ROOM_ID_KEYWORD, /*allowFallback*/ false));

        expect(ServerRoomManager.currentRoomIDByUserID[ctx.user.id]).toBe("hub-a");
    });

    it("re-routes a user leaving single-player mode when the room they came for is full", async () => {
        await setUpRoom("previous", ADMISSION_CAP);
        await setUpHubs({"hub-a": 0});

        const ctx = harness.connectUser({singlePlayerMode: "tutorial", lastRoomID: "previous"});
        await harness.appStartJoin(ctx);

        await ServerRoomManager.onRequestRoomChangeSignalReceived(ctx.socketUserContext,
            new RequestRoomChangeSignal("", /*allowFallback*/ true));

        expect(ServerRoomManager.currentRoomIDByUserID[ctx.user.id]).toBe("hub-a");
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

    it("re-routes a refreshing user whose slot was taken while they were away", async () => {
        await setUpRoom("packed", ADMISSION_CAP - 1);
        await setUpHubs({"hub-a": 0});

        const ctx = harness.connectUser();
        await harness.joinRoom(ctx, "packed");

        const newCtx = await harness.reconnectCaseB(ctx);
        harness.setSyntheticRoomPopulation("packed", ADMISSION_CAP); // somebody else took the free slot
        const result = await harness.appStartJoin(newCtx);

        expect(result).toEqual({type: "success", newRoomID: "hub-a"});
    });

    it("lets everyone back into their room after a server restart", async () => {
        harness.seedRoom("shared", RoomTypeEnumMap.Regular);
        await setUpHubs({"hub-a": 0});
        const contexts = await harness.fillRoomWithUsers("shared", 5);

        await harness.gracefulShutdown();
        expect(harness.isRoomLoaded("shared")).toBe(false);

        // Everyone comes back at once, the way a redeploy makes every client reload together.
        const newContexts = contexts.map(ctx => harness.reconnectUser(ctx));
        await Promise.all(newContexts.map(ctx => harness.appStartJoin(ctx)));

        expect(harness.getRoomParticipantCount("shared")).toBe(5);
        for (const ctx of newContexts)
            expect(ServerRoomManager.currentRoomIDByUserID[ctx.user.id]).toBe("shared");
    });

    it("records where every user was before the shutdown finishes", async () => {
        harness.seedRoom("shared", RoomTypeEnumMap.Regular);
        const contexts = await harness.fillRoomWithUsers("shared", 3);

        await harness.gracefulShutdown();

        // Returning users are routed by persisted state, which a shutdown must not lose.
        for (const ctx of contexts)
            expect(harness.getStoredLastRoomID(ctx.user.id)).toBe("shared");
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

    it("returns a hub visitor to the same hub rather than re-balancing them", async () => {
        // Both hubs are empty, so balancing would pick hub-a; the remembered room must win.
        await setUpHubs({"hub-a": 0, "hub-b": 0});

        const ctx = harness.connectUser();
        await harness.joinRoom(ctx, "hub-b");

        await harness.gracefulShutdown();
        expect(await RoomPickerUtil.pickBestHubRoomID()).toBe("hub-a");

        const newCtx = harness.reconnectUser(ctx);
        const result = await harness.appStartJoin(newCtx);

        expect(result).toEqual({type: "success", newRoomID: "hub-b"});
    });

    it("takes a user who was mid-tutorial at shutdown back into the tutorial", async () => {
        await setUpHubs({"hub-a": 0});

        const ctx = harness.connectUser({singlePlayerMode: "tutorial"});
        await harness.appStartJoin(ctx);
        expect(ServerRoomManager.currentRoomIDByUserID[ctx.user.id]).toBeUndefined();

        // A single-player user holds no room, so the shutdown has nothing to take from them.
        await harness.gracefulShutdown();

        const newCtx = harness.reconnectUser(ctx);
        const result = await harness.appStartJoin(newCtx);

        expect(result).toEqual({type: "success", newRoomID: "tutorial"});
    });
});
