/**
 * Users' budgets (see UserBudgetUtil, USER_BUDGETS), the same for a browser and an AI agent, through the dispatch they
 * share.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { harness, ConnectedUser } from "../helpers/serverHarness";
import { getPendingSignals } from "../helpers/invariants";
import UserSignalDispatchUtil from "../../../src/server/user/util/userSignalDispatchUtil";
import UserBudgetUtil from "../../../src/server/user/util/userBudgetUtil";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ServerUserManager from "../../../src/server/user/serverUserManager";
import { USER_BUDGETS } from "../../../src/server/system/serverConstants";
import EncodableData from "../../../src/shared/networking/types/encodableData";
import EncodingUtil from "../../../src/shared/networking/util/encodingUtil";
import AddVoxelBlockSignal from "../../../src/shared/voxel/types/update/addVoxelBlockSignal";
import RemoveVoxelBlockSignal from "../../../src/shared/voxel/types/update/removeVoxelBlockSignal";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import UserCommandSignal from "../../../src/shared/user/types/userCommandSignal";

const HUB_ID = "hubAAAAAAAAAAAAAAAAA";

async function joinHuman(userName: string): Promise<ConnectedUser>
{
    const human = harness.connectUser({id: `id-${userName}`, userName});
    await harness.joinRoom(human, HUB_ID);
    return human;
}

async function dispatchAs(user: ConnectedUser, signalType: string, signal: EncodableData): Promise<boolean>
{
    const bufferState = EncodingUtil.startEncoding();
    signal.encode(bufferState);
    return await UserSignalDispatchUtil.dispatch(user.socketUserContext, signalType, EncodingUtil.endEncoding(bufferState));
}

function blockAt(row: number, column: number, layer: number = 0): boolean
{
    return VoxelQueryUtil.isVoxelBlockPresentAt(ServerRoomManager.roomRuntimeMemories[HUB_ID].room.voxelGrid.voxels,
        row, column, layer);
}

// Spends whatever is left of the user's edit budget, with the clock standing still.
function spendEditBudget(user: ConnectedUser): void
{
    expect(UserBudgetUtil.trySpend(user.user.id, "edit", Math.floor(UserBudgetUtil.getLevel(user.user.id, "edit"))))
        .toBe(true);
}

// A block in the next cell of a stretch of the hub's lower floor.
async function placeBlock(user: ConnectedUser, index: number): Promise<boolean>
{
    return await dispatchAs(user, "addVoxelBlockSignal", new AddVoxelBlockSignal(HUB_ID,
        VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(5 + Math.floor(index / 50), 5 + index % 50, 0), [0, 0, 0, 0, 0, 0]));
}

async function say(user: ConnectedUser, text: string): Promise<boolean>
{
    return await dispatchAs(user, "setObjectMetadataSignal", new SetObjectMetadataSignal(HUB_ID,
        harness.getPlayerObjectId(user)!, ObjectMetadataKeyEnumMap.SentMessage, text));
}

// (Rounded up, as the clock keeps whole milliseconds.)
function wait(seconds: number): void
{
    vi.setSystemTime(Date.now() + Math.ceil(1000 * seconds));
}

describe("users' budgets", () => {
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

    it("refuses a user's edits past the edit budget, which the room never hears of, and lets them by as it fills again",
        async () => {
        const builder = await joinHuman("Builder");
        const watcher = await joinHuman("Watcher");
        const {capacity, refillPerSecond} = USER_BUDGETS.edit;

        for (let i = 0; i < capacity; ++i)
            expect(await placeBlock(builder, i), `edit ${i}`).toBe(true);
        expect(await placeBlock(builder, capacity)).toBe(false);
        expect(blockAt(5 + Math.floor(capacity / 50), 5 + capacity % 50)).toBe(false);
        expect(getPendingSignals(watcher, "addVoxelBlockSignal").length).toBe(capacity);
        // The builder's browser has put the block there already, so it is told the cell holds none.
        expect(getPendingSignals(builder, "removeVoxelBlockSignal").map(s => s.quadIndex)).toEqual([
            VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(5 + Math.floor(capacity / 50), 5 + capacity % 50, 0)]);

        // Another user's budget is their own.
        expect(await placeBlock(watcher, capacity + 1)).toBe(true);

        wait(1 / refillPerSecond);
        expect(await placeBlock(builder, capacity)).toBe(true);
        expect(await placeBlock(builder, capacity + 2)).toBe(false);
    });

    // Unanswered, the builder's room would lack the block the stored one keeps, and a block built there again would
    // be refused, its answer repainting the new block with this one's textures.
    it("answers a block's removal past the edit budget with the block as the room keeps it", async () => {
        const builder = await joinHuman("Builder");
        const watcher = await joinHuman("Watcher");
        const quadIndex = VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(5, 5, 0);
        expect(await dispatchAs(builder, "addVoxelBlockSignal",
            new AddVoxelBlockSignal(HUB_ID, quadIndex, [3, 3, 3, 3, 3, 3]))).toBe(true);
        spendEditBudget(builder);

        expect(await dispatchAs(builder, "removeVoxelBlockSignal", new RemoveVoxelBlockSignal(HUB_ID, quadIndex)))
            .toBe(false);
        expect(blockAt(5, 5)).toBe(true);
        expect(getPendingSignals(builder, "addVoxelBlockSignal").map(s => [s.quadIndex, s.quadTextureIndicesWithinLayer]))
            .toEqual([[quadIndex, [3, 3, 3, 3, 3, 3]]]);
        expect(getPendingSignals(watcher, "removeVoxelBlockSignal")).toEqual([]);
    });

    it("keeps speech apart from edits, each with a budget of its own", async () => {
        const talker = await joinHuman("Talker");
        const {capacity, refillPerSecond} = USER_BUDGETS.speech;

        for (let i = 0; i < capacity; ++i)
            expect(await say(talker, `line ${i}`), `line ${i}`).toBe(true);
        expect(await say(talker, "one too many")).toBe(false);
        expect(ServerUserManager.getPlayerObject(talker.user.id)!.metadata[ObjectMetadataKeyEnumMap.SentMessage].str)
            .toBe(`line ${capacity - 1}`);
        expect(await placeBlock(talker, 0)).toBe(true);

        wait(1 / refillPerSecond);
        expect(await say(talker, "and now")).toBe(true);
    });

    it("lets commands by however close together, until their budget is spent", async () => {
        const learner = await joinHuman("Learner");
        const command = () => dispatchAs(learner, "userCommandSignal", new UserCommandSignal("addFTUEElement A"));

        for (let i = 0; i < USER_BUDGETS.commands.capacity; ++i)
            expect(await command(), `command ${i}`).toBe(true);
        expect(await command()).toBe(false);
    });

    it("keeps a user's budgets across their connections", async () => {
        const builder = await joinHuman("Builder");
        for (let i = 0; i < USER_BUDGETS.edit.capacity; ++i)
            await placeBlock(builder, i);

        const again = harness.connectUser({id: builder.user.id, userName: builder.user.userName});
        await harness.joinRoom(again, HUB_ID);

        expect(UserBudgetUtil.getLevel(builder.user.id, "edit")).toBeLessThan(1);
        expect(await placeBlock(again, USER_BUDGETS.edit.capacity)).toBe(false);
    });
});
