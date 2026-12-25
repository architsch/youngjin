/** A player showing the room what its user is busy with, by its Activity metadata (see @docs/gameplay/chat.md). */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";

vi.mock("../../../src/client/app", () => ({ default: { getCurrentRoom: vi.fn(), getWatchedUserID: vi.fn() } }));
vi.mock("../../../src/client/object/clientObjectManager", () => ({
    default: { getMyPlayer: vi.fn(), setObjectMetadata: vi.fn() },
}));
vi.mock("../../../src/client/networking/client/socketsClient", () => ({
    default: { emitSetObjectMetadataSignal: vi.fn(), isConnected: vi.fn() },
}));

import { harness, ConnectedUser } from "../helpers/serverHarness";
import { getPendingSignals } from "../helpers/invariants";
import App from "../../../src/client/app";
import ClientObjectManager from "../../../src/client/object/clientObjectManager";
import SocketsClient from "../../../src/client/networking/client/socketsClient";
import { chatTypingObservable, gameModeObservable, webPageOpenObservable } from "../../../src/client/system/clientObservables";
import PlayerActivityUtil from "../../../src/client/object/util/playerActivityUtil";
import UserSignalDispatchUtil from "../../../src/server/user/util/userSignalDispatchUtil";
import UserBudgetUtil from "../../../src/server/user/util/userBudgetUtil";
import ServerAnalyticsManager from "../../../src/server/analytics/serverAnalyticsManager";
import { FunnelMilestoneEnumMap } from "../../../src/server/analytics/types/funnelMilestone";
import { USER_BUDGETS } from "../../../src/server/system/serverConstants";
import EncodingUtil from "../../../src/shared/networking/util/encodingUtil";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import { SpeakerActivityEnumMap } from "../../../src/shared/object/types/speakerActivity";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import Room from "../../../src/shared/room/types/room";
import { UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";

const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const ACTIVITY = ObjectMetadataKeyEnumMap.Activity;
const {None, Typing, Editing, Reading} = SpeakerActivityEnumMap;

async function joinHuman(userName: string): Promise<ConnectedUser>
{
    const human = harness.connectUser({id: `id-${userName}`, userName});
    await harness.joinRoom(human, HUB_ID);
    return human;
}

// The signal a browser sends as what its user is busy with changes, through the dispatch, onto a player (the sender's own
// by default).
async function sendActivity(user: ConnectedUser, value: string, onPlayerOf: ConnectedUser = user): Promise<boolean>
{
    const bufferState = EncodingUtil.startEncoding();
    new SetObjectMetadataSignal(HUB_ID, harness.getPlayerObjectId(onPlayerOf)!, ACTIVITY, value).encode(bufferState);
    return await UserSignalDispatchUtil.dispatch(user.socketUserContext, "setObjectMetadataSignal",
        EncodingUtil.endEncoding(bufferState));
}

function activityOf(user: ConnectedUser): string | undefined
{
    return harness.getPlayerObject(user.user.id)?.metadata[ACTIVITY]?.str;
}

// The values the room has been sent for a user's player, in order.
function activitySentTo(watcher: ConnectedUser, about: ConnectedUser): string[]
{
    const objectId = harness.getPlayerObjectId(about);
    return getPendingSignals(watcher, "setObjectMetadataSignal")
        .filter((signal: SetObjectMetadataSignal) => signal.objectId == objectId && signal.metadataKey == ACTIVITY)
        .map((signal: SetObjectMetadataSignal) => signal.metadataValue);
}

describe("a player shown busy", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
        // Only the clock: promises and the harness's own timers run as usual.
        vi.useFakeTimers({toFake: ["Date"]});
        harness.reset();
        harness.seedHub(HUB_ID);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    // ─── Who sets it ───────────────────────────────────────────────────

    it("is set by a user on their own player and passed on to the rest of the room", async () => {
        const editor = await joinHuman("Editor");
        const watcher = await joinHuman("Watcher");

        expect(await sendActivity(editor, Editing)).toBe(true);
        expect(activityOf(editor)).toBe(Editing);
        expect(await sendActivity(editor, Reading)).toBe(true);
        expect(activityOf(editor)).toBe(Reading);
        expect(await sendActivity(editor, None)).toBe(true);
        expect(activityOf(editor)).toBe(None);

        expect(activitySentTo(watcher, editor)).toEqual([Editing, Reading, None]);
        // The sender's browser has it already.
        expect(activitySentTo(editor, editor)).toEqual([]);
    });

    it("can't be set on someone else's player, whose sender is put right", async () => {
        const editor = await joinHuman("Editor");
        const other = await joinHuman("Other");

        await sendActivity(other, Reading, editor);
        expect(activityOf(editor)).toBeUndefined();
        expect(activitySentTo(other, editor)).toEqual([None]);
    });

    // ─── Never kept ────────────────────────────────────────────────────

    it("isn't saved with the user's player metadata on leaving, unlike what they said", async () => {
        const editor = await joinHuman("Editor");
        harness.sendObjectMessage(editor, "brb");
        await sendActivity(editor, Reading);

        await harness.disconnectUser(editor, true);
        const stored = harness.getStoredPlayerMetadata(editor.user.id);
        expect(stored?.[String(ObjectMetadataKeyEnumMap.SentMessage)]).toBe("brb");
        expect(stored?.[String(ACTIVITY)]).toBeUndefined();
    });

    // ─── Budget ────────────────────────────────────────────────────────

    it("is paid for from a budget of its own, past which a change is dropped unheard, and is never an edit",
        async () => {
        const editor = await joinHuman("Editor");
        const watcher = await joinHuman("Watcher");
        const milestones = vi.spyOn(ServerAnalyticsManager, "recordMilestone");
        const {capacity, refillPerSecond} = USER_BUDGETS.activityChanges;

        for (let i = 0; i < capacity; ++i)
            expect(await sendActivity(editor, (i % 2 == 0) ? Typing : None), `change ${i}`).toBe(true);
        const lastKept = ((capacity - 1) % 2 == 0) ? Typing : None;
        const next = (lastKept == Typing) ? None : Typing;
        expect(await sendActivity(editor, next)).toBe(false);
        expect(activityOf(editor)).toBe(lastKept);
        expect(activitySentTo(watcher, editor)).toHaveLength(capacity);

        expect(UserBudgetUtil.getLevel(editor.user.id, "edit")).toBe(USER_BUDGETS.edit.capacity);
        expect(UserBudgetUtil.getLevel(editor.user.id, "speech")).toBe(USER_BUDGETS.speech.capacity);
        expect(milestones.mock.calls.some(call => call[1] == FunnelMilestoneEnumMap.Built)).toBe(false);

        vi.setSystemTime(Date.now() + 1000 / refillPerSecond);
        expect(await sendActivity(editor, next)).toBe(true);
        expect(activityOf(editor)).toBe(next);
    });

    // ─── The user's own browser ────────────────────────────────────────

    describe("in the user's browser (see PlayerActivityUtil)", () => {
        const page = {visibilityState: "visible", visibilityListeners: [] as (() => void)[],
            addEventListener: (_type: string, listener: () => void) => { page.visibilityListeners.push(listener); }};
        let player: {params: AddObjectSignal};

        function enterRoom(roomType: number): void
        {
            vi.mocked(App.getCurrentRoom).mockReturnValue({id: HUB_ID, roomType} as Room);
            player = {params: new AddObjectSignal(HUB_ID, "id-Me", "Me", ObjectTypeConfigMap.getIndexByType("Player"),
                "player-1", new ObjectTransform({x: 8, y: 1.25, z: 8}, {x: 0, y: 0, z: 1}, {...UNIT_VEC3}), {})};
        }

        // Installed once and for all, as a page does.
        beforeAll(() => {
            vi.stubGlobal("document", page);
            vi.mocked(App.getWatchedUserID).mockReturnValue("");
            PlayerActivityUtil.install();
        });

        afterAll(() => {
            vi.unstubAllGlobals();
        });

        beforeEach(() => {
            page.visibilityState = "visible";
            gameModeObservable.set("play");
            chatTypingObservable.set(false);
            webPageOpenObservable.set(false);
            vi.mocked(ClientObjectManager.getMyPlayer).mockImplementation(() => player as any);
            vi.mocked(ClientObjectManager.setObjectMetadata).mockImplementation((objectId, key, value) => {
                player.params.metadata[key] = new EncodableByteString(value);
                return true;
            });
            vi.mocked(ClientObjectManager.setObjectMetadata).mockClear();
            vi.mocked(SocketsClient.emitSetObjectMetadataSignal).mockClear();
            vi.mocked(SocketsClient.isConnected).mockReturnValue(true);
        });

        it("sets it on the user's player as edit mode starts and clears it as the mode ends, telling the server",
            () => {
            enterRoom(RoomTypeEnumMap.Hub);

            gameModeObservable.set("edit");
            expect(player.params.metadata[ACTIVITY]?.str).toBe(Editing);
            gameModeObservable.set("play");
            expect(player.params.metadata[ACTIVITY]?.str).toBe(None);

            expect(vi.mocked(SocketsClient.emitSetObjectMetadataSignal).mock.calls.map(([signal]) =>
                [signal.roomID, signal.objectId, signal.metadataKey, signal.metadataValue])).toEqual([
                [HUB_ID, "player-1", ACTIVITY, Editing],
                [HUB_ID, "player-1", ACTIVITY, None],
            ]);
        });
    });
});
