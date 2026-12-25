/**
 * A player's message clearing itself once it has been up for PLAYER_MESSAGE_EXPIRATION_MS (see
 * PlayerMessageExpiryUtil), through the dispatch browsers and agents share.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { harness, ConnectedUser } from "../helpers/serverHarness";
import { getPendingSignals } from "../helpers/invariants";
import UserSignalDispatchUtil from "../../../src/server/user/util/userSignalDispatchUtil";
import PlayerMessageExpiryUtil from "../../../src/server/user/util/playerMessageExpiryUtil";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import EncodingUtil from "../../../src/shared/networking/util/encodingUtil";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import { PLAYER_MESSAGE_EXPIRATION_MS } from "../../../src/shared/system/sharedConstants";

const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const SENT_MESSAGE = ObjectMetadataKeyEnumMap.SentMessage;

async function joinHuman(userName: string, playerMetadata: {[key: string]: string} = {}): Promise<ConnectedUser>
{
    const human = harness.connectUser({id: `id-${userName}`, userName, playerMetadata});
    await harness.joinRoom(human, HUB_ID);
    return human;
}

// A line as a browser sends it, through the dispatch ("" clears the bubble).
async function say(user: ConnectedUser, text: string): Promise<boolean>
{
    const bufferState = EncodingUtil.startEncoding();
    new SetObjectMetadataSignal(ServerRoomManager.currentRoomIDByUserID[user.user.id], harness.getPlayerObjectId(user)!,
        SENT_MESSAGE, text).encode(bufferState);
    return await UserSignalDispatchUtil.dispatch(user.socketUserContext, "setObjectMetadataSignal",
        EncodingUtil.endEncoding(bufferState));
}

function messageOf(user: ConnectedUser): string | undefined
{
    return harness.getPlayerObject(user.user.id)?.metadata[SENT_MESSAGE]?.str;
}

// What a browser has been sent of a player's message, in order.
function messagesSentTo(watcher: ConnectedUser, playerObjectId: string): string[]
{
    return getPendingSignals(watcher, "setObjectMetadataSignal")
        .filter((signal: SetObjectMetadataSignal) => signal.objectId == playerObjectId && signal.metadataKey == SENT_MESSAGE)
        .map((signal: SetObjectMetadataSignal) => signal.metadataValue);
}

// The clock moved on, then a flush, as SocketsServer's interval makes them.
function wait(ms: number): void
{
    vi.setSystemTime(Date.now() + ms);
    PlayerMessageExpiryUtil.expireAll();
}

describe("a player's message clearing itself", () => {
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

    it("is cleared for the rest of the room once its time is up, and not before", async () => {
        const speaker = await joinHuman("Speaker");
        const watcher = await joinHuman("Watcher");
        const speakerPlayerId = harness.getPlayerObjectId(speaker)!;
        expect(await say(speaker, "hello")).toBe(true);

        wait(PLAYER_MESSAGE_EXPIRATION_MS - 1);
        expect(messageOf(speaker)).toBe("hello");
        wait(1);
        expect(messageOf(speaker)).toBe("");

        expect(messagesSentTo(watcher, speakerPlayerId)).toEqual(["hello", ""]);
        // The speaker's browser clears it for itself (see Chat), so that a line said just then is never cleared with it.
        expect(messagesSentTo(speaker, speakerPlayerId)).toEqual([]);
    });

    it("starts its time again with each new line, the same words said again included", async () => {
        const speaker = await joinHuman("Speaker");
        await say(speaker, "one");
        wait(PLAYER_MESSAGE_EXPIRATION_MS / 2);
        await say(speaker, "two");
        wait(PLAYER_MESSAGE_EXPIRATION_MS / 2);
        expect(messageOf(speaker)).toBe("two");

        await say(speaker, "two");
        wait(PLAYER_MESSAGE_EXPIRATION_MS - 1);
        expect(messageOf(speaker)).toBe("two");
        wait(1);
        expect(messageOf(speaker)).toBe("");
    });

    it("clears nothing for a player who has left, and forgets it", async () => {
        const speaker = await joinHuman("Speaker");
        const watcher = await joinHuman("Watcher");
        const speakerPlayerId = harness.getPlayerObjectId(speaker)!;
        await say(speaker, "bye");
        await harness.disconnectUser(speaker);

        wait(PLAYER_MESSAGE_EXPIRATION_MS);
        expect(messagesSentTo(watcher, speakerPlayerId)).toEqual(["bye"]);
        expect(PlayerMessageExpiryUtil.expiresAtByUserID.size).toBe(0);
    });
});
