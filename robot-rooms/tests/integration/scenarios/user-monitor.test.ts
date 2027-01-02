/**
 * Who is told of everyone in the game, and of what each did there of late (see UserMonitorServerUtil, VisitorLogUtil), and
 * what an admin's page makes of it (see UserMonitorUtil, UserMonitorTravelUtil).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { harness, ConnectedUser } from "../helpers/serverHarness";
import { getPendingSignals } from "../helpers/invariants";
import { MockSocket } from "../helpers/mockSocket";
import { createMockUser } from "../helpers/mockUser";

vi.mock("../../../src/client/app", () => ({default: {getUser: () => ({id: "admin"}), getCurrentRoom: () => undefined}}));
vi.mock("../../../src/client/networking/client/socketsClient", () => ({default: {requestRoomChange: vi.fn(() => true)}}));
vi.mock("../../../src/client/system/util/userMonitorSelectionUtil", () => ({default: {select: vi.fn(() => true)}}));

import HelperAgentUtil from "../../../src/server/agent/util/helperAgentUtil";
import ServerUserManager from "../../../src/server/user/serverUserManager";
import UserMonitorServerUtil from "../../../src/server/user/util/userMonitorServerUtil";
import UserSessionUtil from "../../../src/server/user/util/userSessionUtil";
import VisitorLogUtil from "../../../src/server/user/util/visitorLogUtil";
import SocketsClient from "../../../src/client/networking/client/socketsClient";
import { popupStateObservable, roomTravelObservable, roomVisitorsObservable,
    userMonitorObservable } from "../../../src/client/system/clientObservables";
import UserMonitorSelectionUtil from "../../../src/client/system/util/userMonitorSelectionUtil";
import UserMonitorTravelUtil from "../../../src/client/system/util/userMonitorTravelUtil";
import UserMonitorUtil from "../../../src/client/system/util/userMonitorUtil";
import SignalTypeConfigMap from "../../../src/shared/networking/maps/signalTypeConfigMap";
import BufferState from "../../../src/shared/networking/types/bufferState";
import EncodableArray from "../../../src/shared/networking/types/encodableArray";
import EncodableRawByteNumber from "../../../src/shared/networking/types/encodableRawByteNumber";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import AdminPrefsUtil from "../../../src/shared/object/util/adminPrefsUtil";
import { FACED_PLAYER_DISTANCE } from "../../../src/shared/object/util/facedPlayerUtil";
import RequestRoomChangeSignal from "../../../src/shared/room/types/requestRoomChangeSignal";
import { MAX_VISITORS_KEPT, TUTORIAL_SINGLE_PLAYER_MODE,
    VISITOR_KEPT_MS } from "../../../src/shared/system/sharedConstants";
import UserMonitorEntry from "../../../src/shared/user/types/userMonitorEntry";
import UserMonitorSignal from "../../../src/shared/user/types/userMonitorSignal";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";

const ROOM = "a-room";
const OTHER_ROOM = "another-room";
const {Admin, Member} = UserTypeEnumMap;

async function enter(id: string, userType: number, roomID: string,
    playerMetadata: {[key: string]: string} = {}): Promise<ConnectedUser>
{
    const ctx = harness.connectUser({id, userType, playerMetadata});
    await harness.joinRoom(ctx, roomID);
    return ctx;
}

// A member who joins the game as a browser's connection does.
async function arrive(id: string, roomID: string): Promise<ConnectedUser>
{
    const ctx = harness.connectUser({id, userType: Member});
    ServerUserManager.removeUser(id);
    await UserSessionUtil.admit(ctx.socketUserContext);
    await harness.joinRoom(ctx, roomID);
    return ctx;
}

// The lists waiting to go to a user, each as who is in it, and where.
function waitingFor(ctx: ConnectedUser): string[][]
{
    return getPendingSignals(ctx, "userMonitorSignal").map(signal => placesOf(signal.entries));
}

function placesOf(entries: UserMonitorEntry[]): string[]
{
    return entries.map(({userID, isAdmin, present, roomID}) =>
        `${isAdmin ? "admin" : "user"} ${userID} ${present ? `in ${roomID}` : "gone"}`);
}

// The lists a user's page has been sent, read as it reads them.
function readLists(socket: MockSocket): UserMonitorEntry[][]
{
    return socket.getEmittedSignalBatches().flatMap(batch => {
        const lists: UserMonitorEntry[][] = [];
        const bufferState = new BufferState(batch);
        while (bufferState.byteIndex < bufferState.view.byteLength)
        {
            const config = SignalTypeConfigMap.getConfigByIndex(
                (EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n);
            const signals = (EncodableArray.decodeWithParams(bufferState, config.decode, 65535) as EncodableArray).arr;
            lists.push(...signals.filter(signal => signal instanceof UserMonitorSignal).map(({entries}) => entries));
        }
        return lists;
    });
}

describe("who is told of everyone in the game", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
        harness.reset();
        harness.seedRoom(ROOM);
        harness.seedRoom(OTHER_ROOM);
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllEnvs();
    });

    it("only admins are, ghosts and those playing alone being among those they are told of", async () => {
        const member = await enter("member", Member, OTHER_ROOM);
        await enter("loner", Member, TUTORIAL_SINGLE_PLAYER_MODE);
        await enter("ghost", Admin, ROOM, {[ObjectMetadataKeyEnumMap.AdminPrefs]: AdminPrefsUtil.encode({ghostMode: true})});
        const admin = await enter("admin", Admin, ROOM);

        UserMonitorServerUtil.stepAll();
        expect(waitingFor(admin)).toEqual([[`user member in ${OTHER_ROOM}`, `user loner in ${TUTORIAL_SINGLE_PLAYER_MODE}`,
            `admin ghost in ${ROOM}`, `admin admin in ${ROOM}`]]);
        expect(waitingFor(member)).toEqual([]);
    });

    it("they are told again only of a change, or on a connection taken up again", async () => {
        const admin = await enter("admin", Admin, ROOM);
        UserMonitorServerUtil.stepAll();
        UserMonitorServerUtil.stepAll();
        expect(waitingFor(admin)).toHaveLength(1);

        const member = await enter("member", Member, OTHER_ROOM);
        UserMonitorServerUtil.stepAll();
        await harness.describeRoom(OTHER_ROOM, "Guest room");
        UserMonitorServerUtil.stepAll();
        await harness.disconnectUser(member);
        UserMonitorServerUtil.stepAll();
        expect(waitingFor(admin)).toHaveLength(4);

        // Which drops whatever was waiting.
        admin.socketUserContext.takeOver(new MockSocket(admin.user) as any);
        UserMonitorServerUtil.stepAll();
        expect(waitingFor(admin)).toEqual([[`admin admin in ${ROOM}`]]);
    });

    it("someone coming into an admin's room is sent at once, as the server has it", async () => {
        const roomDesc = "Main hub";
        await harness.describeRoom(ROOM, roomDesc);
        const admin = await enter("admin", Admin, ROOM);
        admin.socket.clearEmitted();

        const visitor = await arrive("visitor", ROOM);
        expect(readLists(admin.socket)).toEqual([[admin, visitor].map(({user, socketUserContext}) => ({userID: user.id,
            userName: user.userName, isAdmin: user.userType == Admin, present: true, roomID: ROOM, roomDesc,
            enteredAt: socketUserContext.roomEnteredAt, ...VisitorLogUtil.getTimes(user.id)}))]);
    });

    it("what someone did is logged, the latest first", async () => {
        await harness.describeRoom(ROOM, "Main hub");
        const visitor = await arrive("visitor", ROOM);
        await harness.joinRoom(visitor, OTHER_ROOM);
        const friend = await arrive("friend", OTHER_ROOM);
        // The friend right in front: a player's transform points behind it.
        const {objectId, transform: {pos, dir}} = harness.getPlayerObject("visitor")!;
        Object.assign(harness.getPlayerObject("friend")!.transform.pos,
            {x: pos.x - 0.5 * FACED_PLAYER_DISTANCE * dir.x, z: pos.z - 0.5 * FACED_PLAYER_DISTANCE * dir.z});
        HelperAgentUtil.hear("visitor",
            new SetObjectMetadataSignal(OTHER_ROOM, objectId, ObjectMetadataKeyEnumMap.SentMessage, "Hello!"));
        HelperAgentUtil.noteAnswerWords("visitor", {key: "pet-key", name: "Bolt", isPet: true}, "Beep!", OTHER_ROOM);
        await UserSessionUtil.release(visitor.socketUserContext);

        const [room, otherRoom] = [{id: ROOM, desc: "Main hub"}, {id: OTHER_ROOM, desc: ""}];
        expect(VisitorLogUtil.getLog("visitor", Date.now()).map(({at: _at, ...entry}) => entry)).toEqual([
            {kind: "exited"},
            {kind: "reply", text: "Beep!", speaker: {name: "Bolt", kind: "pet"}},
            {kind: "chat", text: "Hello!", recipients: [{name: friend.user.userName, kind: "player"}]},
            {kind: "roomChange", from: room, to: otherRoom},
            {kind: "joined", room},
        ]);
    });

    it("a fixed line a helper says for want of the model's is logged as one", async () => {
        vi.stubEnv("ANTHROPIC_API_KEY", "");
        const visitor = await arrive("visitor", TUTORIAL_SINGLE_PLAYER_MODE);
        HelperAgentUtil.hearAlone(visitor.socketUserContext, "Hi!");
        const {reply} = await HelperAgentUtil.answerAlone("visitor", {objectId: "npc", name: "Pip", personality: "guide"},
            "Hi!", {subjects: [], walksOff: false, doing: undefined});

        const pip = {name: "Pip", kind: "NPC"};
        expect(VisitorLogUtil.getLog("visitor", Date.now()).slice(0, 2)).toEqual([
            {at: expect.any(Number), kind: "standIn", text: reply, speaker: pip},
            {at: expect.any(Number), kind: "chat", text: "Hi!", recipients: [pip]},
        ]);
    });

    it("of more users than are kept, those who did something the longest ago go, log and all", () => {
        vi.useFakeTimers({toFake: ["Date"]});
        const [room, otherRoom] = [ROOM, OTHER_ROOM].map(id => ({id, desc: ""}));
        const join = (userID: string) => {
            vi.setSystemTime(Date.now() + 1);
            VisitorLogUtil.noteJoined(createMockUser({id: userID}).user);
            VisitorLogUtil.noteRoom(userID, room);
        };
        ["busy", "idle", "gone"].forEach(join);
        VisitorLogUtil.noteExited("gone");
        vi.setSystemTime(Date.now() + 1);
        VisitorLogUtil.noteRoom("busy", otherRoom);
        for (let i = 1; i < MAX_VISITORS_KEPT; ++i)
            join(`other${i}`);

        const logs = ["busy", "idle", "gone"].map(id => VisitorLogUtil.getLog(id, Date.now()).map(({kind}) => kind));
        expect(logs).toEqual([["roomChange", "joined"], [], []]);
        expect(VisitorLogUtil.getAbsent(Date.now())).toEqual([]);
        // Someone still in the game is logged again, from where they are, and their time there counted anew.
        VisitorLogUtil.noteRoom("idle", otherRoom);
        expect(VisitorLogUtil.getLog("idle", Date.now())).toEqual(
            [{at: Date.now(), kind: "roomChange", from: room, to: otherRoom}]);
        expect(VisitorLogUtil.getTimes("idle")).toEqual({lastActivityAt: Date.now(), spentMs: 0});
    });

    it("someone's time in the game adds up over their visits for as long as an admin's page lists them", async () => {
        vi.useFakeTimers({toFake: ["Date"]});
        userMonitorObservable.set({thisRoom: [], otherRooms: [], recentVisitors: []});
        const admin = await enter("admin", Admin, ROOM);
        // The visitor's, as the page has it once so much time has passed.
        const timeSpentAfter = (ms: number): number => {
            vi.setSystemTime(Date.now() + ms);
            VisitorLogUtil.forgetOld(Date.now());
            UserMonitorServerUtil.stepAll();
            getPendingSignals(admin, "userMonitorSignal").forEach(UserMonitorUtil.onUserMonitorSignalReceived);
            admin.socketUserContext.clearAllPendingSignalsToUser();
            const visitor = userMonitorObservable.peek().recentVisitors.find(({userID}) => userID == "visitor")!;
            return UserMonitorUtil.getTimeSpent(visitor, Date.now());
        };

        const first = await arrive("visitor", OTHER_ROOM);
        expect(timeSpentAfter(1)).toBe(1);
        await harness.joinRoom(first, TUTORIAL_SINGLE_PLAYER_MODE);
        expect(timeSpentAfter(1)).toBe(2);
        await UserSessionUtil.release(first.socketUserContext);
        expect(timeSpentAfter(1)).toBe(2);
        const second = await arrive("visitor", OTHER_ROOM);
        expect(timeSpentAfter(1)).toBe(3);
        await UserSessionUtil.release(second.socketUserContext);
        expect(timeSpentAfter(1)).toBe(3);
        // The server forgets them, and counts anew as they come back.
        expect(timeSpentAfter(VISITOR_KEPT_MS)).toBe(3);
        await arrive("visitor", OTHER_ROOM);
        expect(timeSpentAfter(1)).toBe(4);
    });

    it("someone who left is listed as gone until they are forgotten", async () => {
        vi.useFakeTimers({toFake: ["Date"]});
        const admin = await enter("admin", Admin, ROOM);
        const visitor = await arrive("visitor", OTHER_ROOM);
        await UserSessionUtil.release(visitor.socketUserContext);
        for (const ms of [0, VISITOR_KEPT_MS - 1, 1])
        {
            vi.setSystemTime(Date.now() + ms);
            VisitorLogUtil.forgetOld(Date.now());
            UserMonitorServerUtil.stepAll();
        }
        expect(waitingFor(admin)).toEqual([[`admin admin in ${ROOM}`, "user visitor gone"], [`admin admin in ${ROOM}`]]);
        expect(VisitorLogUtil.getLog("visitor", Date.now())).toEqual([]);
    });
});

describe("what an admin's page makes of it", () => {
    beforeEach(() => {
        userMonitorObservable.set({thisRoom: [], otherRooms: [], recentVisitors: []});
    });

    // Someone in no room has left the game, but for an admin, who is on the way to another. One who did nothing since they
    // came into their room is told without the time of it.
    function tell(...entries: [userID: string, roomID: string, enteredAt: number, lastActivityAt?: number][]): void
    {
        UserMonitorUtil.onUserMonitorSignalReceived(new UserMonitorSignal(
            entries.map(([userID, roomID, enteredAt, lastActivityAt = enteredAt]) => {
                const isAdmin = userID.startsWith("admin");
                return {userID, userName: userID, isAdmin, present: isAdmin || roomID != "", roomID, roomDesc: "",
                    enteredAt, lastActivityAt, spentMs: 0};
            })));
    }

    it("tells of others coming and going while the admin is there, not of the admin's own coming and going", () => {
        const news: {joined: string[], left: string[]}[] = [];
        roomVisitorsObservable.addListener("test", visitors => { news.push(visitors); });
        const listed = () => {
            const {thisRoom, otherRooms, recentVisitors} = userMonitorObservable.peek();
            return [thisRoom, otherRooms, recentVisitors].map(entries => entries.map(({userID}) => userID));
        };

        tell(["early", ROOM, 1], ["admin", ROOM, 2]);
        tell(["early", ROOM, 1], ["admin", ROOM, 2], ["late", ROOM, 3]);
        tell(["admin", ROOM, 2], ["late", ROOM, 3], ["early", "", 0, 4]);
        // Another admin coming and going, which is no news.
        tell(["admin", ROOM, 2], ["late", ROOM, 3], ["admin2", ROOM, 5], ["early", "", 0, 4]);
        expect(listed()).toEqual([["admin2", "late", "admin"], [], ["admin2", "early", "late", "admin"]]);
        // Those the server tells of no longer stay among the recent visitors.
        tell(["admin", ROOM, 2], ["late", ROOM, 3]);
        expect(listed()).toEqual([["late", "admin"], [], ["admin2", "early", "late", "admin"]]);
        // The admin on the way to another room, and there.
        tell(["admin", "", 2], ["late", ROOM, 3]);
        tell(["admin", OTHER_ROOM, 6], ["late", ROOM, 3], ["resident", OTHER_ROOM, 0, 7]);
        expect(listed()).toEqual([["admin", "resident"], ["late"], ["resident", "admin", "admin2", "early", "late"]]);
        // Each in a tutorial of their own.
        tell(["admin", TUTORIAL_SINGLE_PLAYER_MODE, 8], ["late", TUTORIAL_SINGLE_PLAYER_MODE, 9]);
        expect(listed()).toEqual([["admin"], ["late"], ["late", "admin", "resident", "admin2", "early"]]);

        expect(news).toEqual([{joined: ["late"], left: []}, {joined: [], left: ["early"]}]);
    });

    it("lists no more recent visitors than are kept, those who did something last", () => {
        const userIDs = Array.from({length: MAX_VISITORS_KEPT + 1}, (_, i) => `visitor${i}`);
        // Each told of alone, those before them being told of no longer.
        userIDs.forEach((userID, i) => tell([userID, "", 0, i + 1]));
        expect(userMonitorObservable.peek().recentVisitors.map(({userID}) => userID)).toEqual(userIDs.slice(1).reverse());
    });

    it("takes the admin to someone in another room, who is selected there", () => {
        tell(["admin", ROOM, 1], ["resident", OTHER_ROOM, 2]);
        UserMonitorTravelUtil.ask(userMonitorObservable.peek().otherRooms[0]);
        const popup = popupStateObservable.peek();
        if (popup.popupType != "confirm")
            throw new Error(`Not asked, but shown "${popup.popupType}"`);
        expect(SocketsClient.requestRoomChange).not.toHaveBeenCalled();

        popup.params.onConfirm();
        expect(SocketsClient.requestRoomChange).toHaveBeenCalledExactlyOnceWith(
            new RequestRoomChangeSignal(OTHER_ROOM, false));
        roomTravelObservable.set({kind: "leave", roomID: ROOM});
        expect(UserMonitorSelectionUtil.select).not.toHaveBeenCalled();
        // Any room after it is the admin's own going about.
        for (const roomID of [OTHER_ROOM, ROOM, OTHER_ROOM])
            roomTravelObservable.set({kind: "arrive", roomID});
        expect(UserMonitorSelectionUtil.select).toHaveBeenCalledExactlyOnceWith("resident");
    });
});
