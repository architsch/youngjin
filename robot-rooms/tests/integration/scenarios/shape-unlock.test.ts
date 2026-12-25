/** Buying a locked shape for one's character (see @docs/gameplay/inventory.md). */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

vi.mock("../../../src/client/networking/client/socketsClient", () => ({ default: { emitBuyItemSignal: vi.fn() } }));

import fc from "fast-check";
import { harness, ConnectedUser } from "../helpers/serverHarness";
import { getPendingSignals } from "../helpers/invariants";
import DBInventoryUtil from "../../../src/server/db/util/dbInventoryUtil";
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import DBUserVersionMigration from "../../../src/server/db/types/versionMigration/dbUserVersionMigration";
import UserSignalDispatchUtil from "../../../src/server/user/util/userSignalDispatchUtil";
import ClientInventoryManager from "../../../src/client/inventory/clientInventoryManager";
import PlayerShapeUnlockUtil from "../../../src/client/inventory/util/playerShapeUnlockUtil";
import { ANSWER_TIMEOUT_MS } from "../../../src/client/inventory/util/purchaseWaitUtil";
import SocketsClient from "../../../src/client/networking/client/socketsClient";
import { dollarsInFlightObservable, dollarsSpentObservable, inventoryObservable,
    notificationMessageObservable, pendingPurchaseElementObservable,
    screenCoachMarksObservable } from "../../../src/client/system/clientObservables";
import RefusalCoachMarkUtil from "../../../src/client/ui/util/refusalCoachMarkUtil";
import ScreenInputBlockUtil from "../../../src/client/ui/util/screenInputBlockUtil";
import PlayerCompositionConstants, { NUM_FREE_PLAYER_PART_TYPES } from "../../../src/shared/graphics/mesh/composition/types/compositionConstants/playerCompositionConstants";
import { getRandomFreeComposition } from "../../../src/shared/graphics/mesh/composition/types/compositionCodec/playerCompositionCodec";
import PlayerCompositionParams from "../../../src/shared/graphics/mesh/composition/types/compositionParams/playerCompositionParams";
import CompositionMetadataUtil from "../../../src/shared/graphics/mesh/composition/util/compositionMetadataUtil";
import BuyItemResultSignal from "../../../src/shared/inventory/types/buyItemResultSignal";
import BuyItemSignal from "../../../src/shared/inventory/types/buyItemSignal";
import InventorySignal from "../../../src/shared/inventory/types/inventorySignal";
import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import PlayerShapeItemUtil from "../../../src/shared/inventory/util/playerShapeItemUtil";
import EncodableData from "../../../src/shared/networking/types/encodableData";
import EncodingUtil from "../../../src/shared/networking/util/encodingUtil";
import SignalTypeConfigMap from "../../../src/shared/networking/maps/signalTypeConfigMap";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import PlayerObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import ColorUtil from "../../../src/shared/math/util/colorUtil";
import { PLAYER_SHAPE_PRICE_DOLLARS, UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";

const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const DOLLAR = InventoryItemTypeEnumMap.Dollar;
const PARTS = Object.keys(PlayerCompositionConstants.numTypes);
// The first of a head's shapes to be bought.
const HEAD_SHAPE = NUM_FREE_PLAYER_PART_TYPES;
const HEAD_ITEM = PlayerShapeItemUtil.getItemType("head", HEAD_SHAPE);
// Every shape for sale: each part's past its free ones.
const FOR_SALE = PARTS.flatMap(part => Array.from({length: PlayerCompositionConstants.numTypes[part] - NUM_FREE_PLAYER_PART_TYPES},
    (_, i) => PlayerShapeItemUtil.getItemType(part, NUM_FREE_PLAYER_PART_TYPES + i)));
const PLENTY = 3 * PLAYER_SHAPE_PRICE_DOLLARS;
const COMPOSER = PlayerObjectTypeConfig.components.spawnedByAny.instancedMeshComposer;

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    harness.reset();
    harness.seedHub(HUB_ID);
    vi.mocked(DBInventoryUtil.buyItem).mockClear();
});

afterEach(() => {
    vi.restoreAllMocks();
});

async function arrive(userName: string, inventory: {[itemType: string]: number} = {}): Promise<ConnectedUser>
{
    const user = harness.connectUser({id: `id-${userName}`, userName});
    await harness.joinRoom(user, HUB_ID);
    Object.assign(user.socketUserContext.inventory, inventory);
    (await DBUserUtil.findUserById(user.user.id))!.inventory = {...inventory};
    return user;
}

async function storedInventory(user: ConnectedUser): Promise<{[itemType: string]: number}>
{
    return (await DBUserUtil.findUserById(user.user.id))!.inventory;
}

async function dispatchAs(user: ConnectedUser, signalType: string, signal: EncodableData): Promise<boolean>
{
    const bufferState = EncodingUtil.startEncoding();
    signal.encode(bufferState);
    return await UserSignalDispatchUtil.dispatch(user.socketUserContext, signalType, EncodingUtil.endEncoding(bufferState));
}

async function buy(user: ConnectedUser, itemType: string): Promise<boolean[]>
{
    delete user.socketUserContext.signalThrottleTimestamps.buyItemSignal;
    await dispatchAs(user, "buyItemSignal", new BuyItemSignal(itemType));
    return getPendingSignals(user, "buyItemResultSignal").map((signal: BuyItemResultSignal) => {
        expect(signal.itemType).toBe(itemType);
        return signal.bought;
    });
}

function roomOf(user: ConnectedUser)
{
    return ServerRoomManager.roomRuntimeMemories[ServerRoomManager.currentRoomIDByUserID[user.user.id]].room;
}

function playerOf(user: ConnectedUser): AddObjectSignal
{
    return Object.values(roomOf(user).objectById).find(obj => obj.sourceUserID == user.user.id
        && obj.objectTypeIndex == ObjectTypeConfigMap.getIndexByType("Player"))!;
}

function lookWith(types: Partial<PlayerCompositionParams["types"]>, color: number = 0): string
{
    const params = getRandomFreeComposition(1).params as PlayerCompositionParams;
    params.types = {...params.types, head: 0, ear: 0, hat: 0, torso: 0, arm: 0, bottom: 0, ...types};
    params.colors.head = ColorUtil.paletteIndexToRGB("Player", color);
    return CompositionMetadataUtil.encode(COMPOSER.codecType, COMPOSER.codecVersion, params);
}

async function setLook(user: ConnectedUser, look: string): Promise<void>
{
    await dispatchAs(user, "setObjectMetadataSignal", new SetObjectMetadataSignal(roomOf(user).id, playerOf(user).objectId,
        ObjectMetadataKeyEnumMap.InstancedMeshComposition, look));
}

function worn(user: ConnectedUser): string | undefined
{
    return playerOf(user).metadata[ObjectMetadataKeyEnumMap.InstancedMeshComposition]?.str;
}

describe("what is for sale", () => {
    it("is every part's shapes past its free ones, and nothing else, at one price", () => {
        for (const part of PARTS)
        {
            for (let shape = 0; shape < PlayerCompositionConstants.numTypes[part]; ++shape)
            {
                const itemType = PlayerShapeItemUtil.getItemType(part, shape);
                expect(PlayerShapeItemUtil.getPrice(itemType), itemType)
                    .toBe(shape < NUM_FREE_PLAYER_PART_TYPES ? undefined : PLAYER_SHAPE_PRICE_DOLLARS);
                expect(PlayerShapeItemUtil.isLocked({}, part, shape), itemType)
                    .toBe(shape >= NUM_FREE_PLAYER_PART_TYPES);
            }
        }
        expect(PlayerShapeItemUtil.getPrice(DOLLAR)).toBeUndefined();
        expect(PlayerShapeItemUtil.getPrice(`shape_head_${PlayerCompositionConstants.numTypes.head}`)).toBeUndefined();
        expect(PlayerShapeItemUtil.getPrice("shape_tail_3")).toBeUndefined();
        expect(PlayerShapeItemUtil.getPrice("__proto__")).toBeUndefined();
    });
});

describe("spending dollars on a shape", () => {
    it("takes its price and gives it, and answers after telling what they now hold", async () => {
        const user = await arrive("Buyer", {[DOLLAR]: PLAYER_SHAPE_PRICE_DOLLARS + 2});

        expect(await buy(user, HEAD_ITEM)).toEqual([true]);

        expect(user.socketUserContext.inventory).toEqual({[DOLLAR]: 2, [HEAD_ITEM]: 1});
        expect(await storedInventory(user)).toEqual({[DOLLAR]: 2, [HEAD_ITEM]: 1});
        expect(getPendingSignals(user, "inventorySignal").pop().inventory).toEqual({[DOLLAR]: 2, [HEAD_ITEM]: 1});
        const runs: {typeIndex: number}[] = (user.socketUserContext as any).pendingSignalsToUser.runs;
        const order = runs.map(run => run.typeIndex);
        expect(order.lastIndexOf(SignalTypeConfigMap.getIndexByType("inventorySignal")))
            .toBeLessThan(order.lastIndexOf(SignalTypeConfigMap.getIndexByType("buyItemResultSignal")));
    });

    it("refuses someone a dollar short, without troubling the row", async () => {
        const user = await arrive("Short", {[DOLLAR]: PLAYER_SHAPE_PRICE_DOLLARS - 1});
        expect(await buy(user, HEAD_ITEM)).toEqual([false]);
        expect(DBInventoryUtil.buyItem).not.toHaveBeenCalled();
        expect(user.socketUserContext.inventory).toEqual({[DOLLAR]: PLAYER_SHAPE_PRICE_DOLLARS - 1});
    });

    it("sells nothing that isn't for sale, and never touches what they hold of it", async () => {
        const user = await arrive("Tricky", {[DOLLAR]: PLENTY});
        for (const itemType of [DOLLAR, PlayerShapeItemUtil.getItemType("head", 0),
            `shape_head_${PlayerCompositionConstants.numTypes.head}`, "shape_tail_3", "__proto__", "constructor", "inventory", ""])
        {
            await dispatchAs(user, "buyItemSignal", new BuyItemSignal(itemType));
            delete user.socketUserContext.signalThrottleTimestamps.buyItemSignal;
        }
        expect(DBInventoryUtil.buyItem).not.toHaveBeenCalled();
        expect(user.socketUserContext.inventory).toEqual({[DOLLAR]: PLENTY});
        expect(getPendingSignals(user, "buyItemResultSignal").every((signal: BuyItemResultSignal) => !signal.bought)).toBe(true);
    });

    it("charges nothing for a shape already held, and says they have it, so that a repeated request is harmless", async () => {
        const user = await arrive("Twice", {[DOLLAR]: 3 * PLAYER_SHAPE_PRICE_DOLLARS});
        await buy(user, HEAD_ITEM);
        expect(await buy(user, HEAD_ITEM)).toEqual([true, true]);
        expect(DBInventoryUtil.buyItem).toHaveBeenCalledTimes(1);
        expect(user.socketUserContext.inventory[DOLLAR]).toBe(2 * PLAYER_SHAPE_PRICE_DOLLARS);
    });

    it("goes by the row when it refuses, and gives nothing", async () => {
        const user = await arrive("Unlucky", {[DOLLAR]: PLENTY});
        vi.mocked(DBInventoryUtil.buyItem).mockResolvedValueOnce("refused");
        expect(await buy(user, HEAD_ITEM)).toEqual([false]);
        expect(user.socketUserContext.inventory).toEqual({[DOLLAR]: PLENTY});
        expect(getPendingSignals(user, "inventorySignal").pop().inventory).toEqual({[DOLLAR]: PLENTY});
    });

    it("never takes more than they have, however requests for different shapes cross", async () => {
        // Up to enough for a few of what is asked for, but not all.
        await fc.assert(fc.asyncProperty(fc.integer({min: 0, max: Math.floor(4.5 * PLAYER_SHAPE_PRICE_DOLLARS)}),
            fc.uniqueArray(fc.integer({min: 0, max: FOR_SALE.length - 1}), {minLength: 1, maxLength: 8}),
            async (dollars, picks) => {
            harness.reset();
            harness.seedHub(HUB_ID);
            const user = await arrive("Crossing", {[DOLLAR]: dollars});
            const itemTypes = picks.map(pick => FOR_SALE[pick]);

            await Promise.all(itemTypes.map(itemType => {
                delete user.socketUserContext.signalThrottleTimestamps.buyItemSignal;
                return dispatchAs(user, "buyItemSignal", new BuyItemSignal(itemType));
            }));

            const {inventory} = user.socketUserContext;
            const numBought = itemTypes.filter(itemType => inventory[itemType] > 0).length;
            expect(inventory[DOLLAR]).toBe(dollars - numBought * PLAYER_SHAPE_PRICE_DOLLARS);
            expect(inventory[DOLLAR]).toBeGreaterThanOrEqual(0);
            expect(await storedInventory(user)).toEqual(inventory);
        }), {numRuns: 40});
    });
});

describe("a look its wearer doesn't hold", () => {
    it("is refused for a locked shape, told to nobody, and put back for the one who sent it", async () => {
        const user = await arrive("Cheat", {[DOLLAR]: PLENTY});
        const onlooker = await arrive("Onlooker");
        const onlookerSignals = getPendingSignals(onlooker, "setObjectMetadataSignal").length;
        await setLook(user, lookWith({head: 1}));
        const look = worn(user);

        await setLook(user, lookWith({head: HEAD_SHAPE}));

        expect(worn(user)).toBe(look);
        expect(getPendingSignals(user, "setObjectMetadataSignal").pop().metadataValue).toBe(look);
        expect(getPendingSignals(onlooker, "setObjectMetadataSignal")).toHaveLength(onlookerSignals + 1);
    });

    it("goes through once the shape is bought, for everyone to see, and lasts", async () => {
        const user = await arrive("Honest", {[DOLLAR]: PLAYER_SHAPE_PRICE_DOLLARS});
        const onlooker = await arrive("Onlooker");
        await buy(user, HEAD_ITEM);

        await setLook(user, lookWith({head: HEAD_SHAPE}));

        expect(worn(user)).toBe(lookWith({head: HEAD_SHAPE}));
        expect(getPendingSignals(onlooker, "setObjectMetadataSignal").pop().metadataValue).toBe(lookWith({head: HEAD_SHAPE}));
    });
});

describe("the looks characters start with", () => {
    it("wear nothing a new user would have to buy, however they are seeded", () => {
        fc.assert(fc.property(fc.string({minLength: 1, maxLength: 24}), userID => {
            const obj = new AddObjectSignal("room", userID, userID, ObjectTypeConfigMap.getIndexByType("Player"), userID,
                {pos: {x: 0, y: 0, z: 0}, dir: {x: 0, y: 0, z: 1}, scale: UNIT_VEC3} as any, {});
            const {params} = PlayerObjectTypeConfig.components.spawnedByAny.instancedMeshComposer.generateDefaultParts(obj);
            for (const part of PARTS)
                expect((params.types as any)[part]).toBeLessThan(NUM_FREE_PLAYER_PART_TYPES);
        }), {numRuns: 300});
    });
});

describe("a saved look from before shapes were bought", () => {
    const toV7 = DBUserVersionMigration[6];

    it("keeps its locked shapes for nothing, each one held", async () => {
        const [first, second, third] = [0, 1, 2].map(shape => NUM_FREE_PLAYER_PART_TYPES + shape);
        const look = lookWith({head: second, hat: first, bottom: third, arm: NUM_FREE_PLAYER_PART_TYPES - 1});
        const migrated = await toV7({lastLoginAt: 5, playerMetadata: {[ObjectMetadataKeyEnumMap.InstancedMeshComposition]: look}});
        expect(migrated.inventory).toEqual({[PlayerShapeItemUtil.getItemType("head", second)]: 1,
            [PlayerShapeItemUtil.getItemType("hat", first)]: 1, [PlayerShapeItemUtil.getItemType("bottom", third)]: 1});
    });
});

describe("a browser buying a shape", () => {
    let sent: BuyItemSignal[];
    let spent: number[];
    let onUnlocked: ReturnType<typeof vi.fn>;
    const TILE = "partShape_head.3";
    const TOO_FEW_DOLLARS_MESSAGE = `You need $${PLAYER_SHAPE_PRICE_DOLLARS}\nto unlock this.`;
    const holdOneDollarShort = () => ClientInventoryManager.onInventorySignalReceived(
        new InventorySignal({[DOLLAR]: PLAYER_SHAPE_PRICE_DOLLARS - 1}));
    const unlockHead = () => PlayerShapeUnlockUtil.unlock("head", HEAD_SHAPE, TILE, onUnlocked as () => void);
    const marks = () => screenCoachMarksObservable.peek();

    beforeEach(() => {
        sent = [];
        spent = [];
        onUnlocked = vi.fn();
        vi.spyOn(SocketsClient, "emitBuyItemSignal").mockImplementation((signal: BuyItemSignal) => { sent.push(signal); });
        dollarsSpentObservable.addListener("test", dollars => { spent.push(dollars); });
        ClientInventoryManager.onInventorySignalReceived(new InventorySignal({[DOLLAR]: PLENTY}));
        // A failed answer of an earlier test leaves nothing to find.
        PlayerShapeUnlockUtil.onBuyItemResultSignalReceived(new BuyItemResultSignal(HEAD_ITEM, false));
        notificationMessageObservable.set(null);
        RefusalCoachMarkUtil.hide();
    });

    afterEach(() => {
        dollarsSpentObservable.removeListener("test");
        inventoryObservable.set({});
        dollarsInFlightObservable.set(0);
        RefusalCoachMarkUtil.hide();
        vi.useRealTimers();
    });

    function answer(bought: boolean, inventory: {[itemType: string]: number}): void
    {
        ClientInventoryManager.onInventorySignalReceived(new InventorySignal(inventory));
        PlayerShapeUnlockUtil.onBuyItemResultSignalReceived(new BuyItemResultSignal(HEAD_ITEM, bought));
    }

    it("shows a shape locked until the server has given it", () => {
        expect(PlayerShapeUnlockUtil.isLocked("head", HEAD_SHAPE)).toBe(true);
        unlockHead();
        expect(PlayerShapeUnlockUtil.isLocked("head", HEAD_SHAPE)).toBe(true);
        expect(onUnlocked).not.toHaveBeenCalled();
        expect(spent).toEqual([]);

        answer(true, {[DOLLAR]: PLENTY - PLAYER_SHAPE_PRICE_DOLLARS, [HEAD_ITEM]: 1});

        expect(PlayerShapeUnlockUtil.isLocked("head", HEAD_SHAPE)).toBe(false);
        expect(ClientInventoryManager.getDollarsShown()).toBe(PLENTY - PLAYER_SHAPE_PRICE_DOLLARS);
        expect(onUnlocked).toHaveBeenCalledTimes(1);
        expect(spent).toEqual([PLAYER_SHAPE_PRICE_DOLLARS]);
    });

    it("doesn't ask with fewer dollars than it costs, and says so over what was clicked, with an x", () => {
        holdOneDollarShort();
        unlockHead();
        expect(sent).toEqual([]);
        expect(marks()).toHaveLength(1);
        expect(marks()[0]).toMatchObject({targetElementId: TILE, text: TOO_FEW_DOLLARS_MESSAGE, refusal: true});
        expect(marks()[0].onDismiss).toBeDefined();
        expect(notificationMessageObservable.peek()).toBeNull();
    });

    describe("while it waits for the answer", () => {
        let endHold: ReturnType<typeof vi.fn>;

        beforeEach(() => {
            endHold = vi.fn();
            vi.spyOn(ScreenInputBlockUtil, "hold").mockReturnValue(endHold as () => void);
        });

        it("gives up when no answer comes in time, and still takes one that comes later", () => {
            vi.useFakeTimers();
            unlockHead();
            vi.advanceTimersByTime(ANSWER_TIMEOUT_MS - 1);
            expect(endHold).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1);
            expect(endHold).toHaveBeenCalledTimes(1);
            expect(pendingPurchaseElementObservable.peek()).toBeNull();

            answer(true, {[DOLLAR]: PLENTY - PLAYER_SHAPE_PRICE_DOLLARS, [HEAD_ITEM]: 1});
            expect(onUnlocked).toHaveBeenCalledTimes(1);
            expect(endHold).toHaveBeenCalledTimes(1);
        });
    });
});

