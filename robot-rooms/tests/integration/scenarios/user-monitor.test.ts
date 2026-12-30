/** Who is told of everyone in the game (see UserMonitorServerUtil), and what an admin's page makes of it (see UserMonitorUtil). */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { harness, ConnectedUser } from "../helpers/serverHarness";
import { getPendingSignals } from "../helpers/invariants";
import { MockSocket } from "../helpers/mockSocket";

vi.mock("../../../src/client/app", () => ({default: {getUser: () => ({id: "admin"})}}));

import UserMonitorServerUtil from "../../../src/server/user/util/userMonitorServerUtil";
import { roomVisitorsObservable, userMonitorObservable } from "../../../src/client/system/clientObservables";
import UserMonitorUtil from "../../../src/client/system/util/userMonitorUtil";
import SignalTypeConfigMap from "../../../src/shared/networking/maps/signalTypeConfigMap";
import BufferState from "../../../src/shared/networking/types/bufferState";
import EncodableArray from "../../../src/shared/networking/types/encodableArray";
import EncodableRawByteNumber from "../../../src/shared/networking/types/encodableRawByteNumber";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import AdminPrefsUtil from "../../../src/shared/object/util/adminPrefsUtil";
import { TUTORIAL_SINGLE_PLAYER_MODE } from "../../../src/shared/system/sharedConstants";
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

// The lists waiting to go to a user, each as who is in it, and where.
function waitingFor(ctx: ConnectedUser): string[][]
{
    return getPendingSignals(ctx, "userMonitorSignal").map(signal => placesOf(signal.entries));
}

function placesOf(entries: UserMonitorEntry[]): string[]
{
    return entries.map(({userID, isAdmin, roomID}) => `${isAdmin ? "admin" : "user"} ${userID} in ${roomID}`);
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

        const visitor = await enter("visitor", Member, ROOM);
        expect(readLists(admin.socket)).toEqual([[admin, visitor].map(({user, socketUserContext}) => ({userID: user.id,
            userName: user.userName, isAdmin: user.userType == Admin, roomID: ROOM, roomDesc,
            enteredAt: socketUserContext.roomEnteredAt}))]);
    });
});

describe("what an admin's page makes of it", () => {
    it("tells of others coming and going while the admin is there, not of the admin's own coming and going", () => {
        const news: {joined: string[], left: string[]}[] = [];
        roomVisitorsObservable.addListener("test", visitors => { news.push(visitors); });
        const tell = (...entries: [userID: string, roomID: string, enteredAt: number][]) =>
            UserMonitorUtil.onUserMonitorSignalReceived(new UserMonitorSignal(entries.map(([userID, roomID, enteredAt]) =>
                ({userID, userName: userID, isAdmin: userID.startsWith("admin"), roomID, roomDesc: "", enteredAt}))));
        const listed = () => {
            const {thisRoom, otherRooms} = userMonitorObservable.peek();
            return [thisRoom, otherRooms].map(entries => entries.map(({userID}) => userID));
        };

        tell(["early", ROOM, 1], ["admin", ROOM, 2]);
        tell(["early", ROOM, 1], ["admin", ROOM, 2], ["late", ROOM, 3]);
        tell(["admin", ROOM, 2], ["late", ROOM, 3]);
        // Another admin coming and going, which is no news.
        tell(["admin", ROOM, 2], ["late", ROOM, 3], ["admin2", ROOM, 4]);
        expect(listed()).toEqual([["admin2", "late", "admin"], []]);
        tell(["admin", ROOM, 2], ["late", ROOM, 3]);
        // The admin on the way to another room, and there.
        tell(["admin", "", 2], ["late", ROOM, 3]);
        tell(["admin", OTHER_ROOM, 4], ["late", ROOM, 3], ["resident", OTHER_ROOM, 1]);
        expect(listed()).toEqual([["admin", "resident"], ["late"]]);
        // Each in a tutorial of their own.
        tell(["admin", TUTORIAL_SINGLE_PLAYER_MODE, 5], ["late", TUTORIAL_SINGLE_PLAYER_MODE, 6]);
        expect(listed()).toEqual([["admin"], ["late"]]);

        expect(news).toEqual([{joined: ["late"], left: []}, {joined: [], left: ["early"]}]);
    });
});
