/**
 * A rent kiosk in the browser (see @docs/gameplay/home.md). What the server makes of an asking is home.test.ts's, and
 * the wait for its answer shape-unlock.test.ts's.
 */
import { describe, it, expect, beforeEach, afterEach, vi, Mock } from "vitest";

// The lights the browser's light map was given, oldest first.
const lightsGiven = vi.hoisted(() => [] as {objectId: string, light: object}[]);

vi.mock("../../../src/client/app", () => ({ default: { getCurrentRoom: vi.fn(), getUser: vi.fn() } }));
vi.mock("../../../src/client/networking/client/socketsClient", () => ({
    default: { emitRentHomeSignal: vi.fn(), emitTerminateRentSignal: vi.fn() } }));
vi.mock("../../../src/client/graphics/graphicsManager", () => ({ default: { getLightBlockMap: () => ({
    addLightSource(objectId: string, light: object) { lightsGiven.push({objectId, light}); } }) } }));
// What a game object is put together from, which the tests of a kiosk's glow stand in for.
vi.mock("../../../src/client/object/factories/objectComponentFactory", () => ({ default: {} }));
vi.mock("../../../src/client/graphics/types/gizmo/objectSelection", () => ({ default: class {} }));

import App from "../../../src/client/app";
import ClientInventoryManager from "../../../src/client/inventory/clientInventoryManager";
import HomeRentUtil, { EXTEND_RENT_NOTE, KIOSK_BUTTON_ID_PREFIX, KIOSK_TERMINATE_BUTTON_ID_PREFIX } from "../../../src/client/inventory/util/homeRentUtil";
import PurchaseWaitUtil from "../../../src/client/inventory/util/purchaseWaitUtil";
import SocketsClient from "../../../src/client/networking/client/socketsClient";
import { dollarsInFlightObservable, dollarsSpentObservable, inventoryObservable, notificationMessageObservable,
    pendingPurchaseElementObservable, popupStateObservable } from "../../../src/client/system/clientObservables";
import ServerClockUtil from "../../../src/client/system/util/serverClockUtil";
import InventorySignal from "../../../src/shared/inventory/types/inventorySignal";
import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { HomeRentOutcomeEnumMap } from "../../../src/shared/object/types/homeRentOutcome";
import RentHomeResultSignal from "../../../src/shared/object/types/rentHomeResultSignal";
import RentHomeSignal from "../../../src/shared/object/types/rentHomeSignal";
import TerminateRentSignal from "../../../src/shared/object/types/terminateRentSignal";
import { HOME_SIGN_WORDS } from "../../../src/shared/object/util/homeUtil";
import Room from "../../../src/shared/room/types/room";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { DEFAULT_HOME_RENT_DOLLARS, HOME_RENT_EXTENSION_INTERVAL_MS, HOME_RENT_PERIOD_MS, HOUR_IN_MS } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import { addHomeZone, addKiosk, RENT_IS_EXTENDABLE } from "../helpers/home";
import { createTestRoom } from "../helpers/roomContent";

const FEE = DEFAULT_HOME_RENT_DOLLARS;
const DOLLAR = InventoryItemTypeEnumMap.Dollar;
const NOW = 1_700_000_000_000;
// When a rent begun now can first be extended, when it is halfway through, and when it is over.
const EXTENDABLE_FROM = NOW + HOME_RENT_EXTENSION_INTERVAL_MS;
const RENT_END = NOW + HOME_RENT_PERIOD_MS;

function makeUser(id: string, userType: number): User
{
    return new User(id, `User_${id}`, userType, `${id}@test.com`, "", "", "");
}

const MEMBER = makeUser("a-member", UserTypeEnumMap.Member);
const GUEST = makeUser("a-guest", UserTypeEnumMap.Guest);

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
    vi.restoreAllMocks();
});

// ─── The server's clock ─────────────────────────────────────────────────────

describe("the server's clock", () => {
    beforeEach(() => {
        vi.useFakeTimers({toFake: ["Date"]});
        vi.setSystemTime(NOW);
    });

    afterEach(() => {
        ServerClockUtil.sync(Date.now());
        vi.useRealTimers();
    });

    it("is told by the page's own, as far ahead or behind as the server last said, and runs on with it", () => {
        ServerClockUtil.sync(NOW + 3 * HOUR_IN_MS);
        expect(ServerClockUtil.now()).toBe(NOW + 3 * HOUR_IN_MS);
        vi.setSystemTime(NOW + 1000);
        expect(ServerClockUtil.now()).toBe(NOW + 3 * HOUR_IN_MS + 1000);

        ServerClockUtil.sync(NOW - HOUR_IN_MS);
        expect(ServerClockUtil.now()).toBe(NOW - HOUR_IN_MS);
    });
});

// ─── Asking ─────────────────────────────────────────────────────────────────

describe("a browser at a kiosk", () => {
    const ROOM_ID = "kiosk-room";
    const TILE = "rentHomeButton";
    let room: Room;
    let forRent: AddObjectSignal;
    let theirs: AddObjectSignal;
    let someones: AddObjectSignal;
    let sent: RentHomeSignal[];
    let terminations: TerminateRentSignal[];
    let spent: number[];
    let onRented: ReturnType<typeof vi.fn>;
    let onExtended: ReturnType<typeof vi.fn>;

    const actAs = (user: User) => (App.getUser as Mock).mockReturnValue(user);
    const hold = (dollars: number) => ClientInventoryManager.onInventorySignalReceived(new InventorySignal({[DOLLAR]: dollars}));
    const rent = (kiosk: AddObjectSignal, price: number) => HomeRentUtil.rent(kiosk.objectId, price, TILE, onRented as () => void);
    const answer = (kiosk: AddObjectSignal, outcome: number, dollars: number) =>
        HomeRentUtil.onRentHomeResultSignalReceived(new RentHomeResultSignal(kiosk.objectId, outcome, dollars));
    const getButtons = (objectId: string) => HomeRentUtil.getButtons(objectId, onExtended as () => void);

    beforeEach(() => {
        vi.useFakeTimers({toFake: ["Date"]});
        vi.setSystemTime(NOW);
        ServerClockUtil.sync(NOW);

        room = createTestRoom(ROOM_ID, ROOM_ID, RoomTypeEnumMap.Hub);
        addHomeZone(room, "Home 1", {rowMin: 18, rowMax: 21, colMin: 18, colMax: 21});
        addHomeZone(room, "Home 2", {rowMin: 18, rowMax: 21, colMin: 26, colMax: 29});
        addHomeZone(room, "Home 3", {rowMin: 26, rowMax: 29, colMin: 18, colMax: 21});
        forRent = addKiosk(room, {zoneName: "Home 1"});
        theirs = addKiosk(room, {zoneName: "Home 2", renterUserName: MEMBER.userName, rentEndTime: RENT_END});
        someones = addKiosk(room, {zoneName: "Home 3", renterUserName: "Somebody", rentEndTime: RENT_END});
        (App.getCurrentRoom as Mock).mockReturnValue(room);
        actAs(MEMBER);

        sent = [];
        terminations = [];
        spent = [];
        onRented = vi.fn();
        onExtended = vi.fn();
        vi.mocked(SocketsClient.emitRentHomeSignal).mockImplementation((signal: RentHomeSignal) => { sent.push(signal); });
        vi.mocked(SocketsClient.emitTerminateRentSignal).mockImplementation(
            (signal: TerminateRentSignal) => { terminations.push(signal); });
        dollarsSpentObservable.addListener("test", dollars => { spent.push(dollars); });
        hold(2 * FEE);
        popupStateObservable.set({popupType: "none"});
        notificationMessageObservable.set(null);
    });

    afterEach(() => {
        PurchaseWaitUtil.stop();
        // An answer of an earlier test leaves nothing to find.
        for (const kiosk of [forRent, theirs, someones])
            answer(kiosk, HomeRentOutcomeEnumMap.Failed, 0);
        dollarsSpentObservable.removeListener("test");
        inventoryObservable.set({});
        dollarsInFlightObservable.set(0);
        vi.mocked(SocketsClient.emitRentHomeSignal).mockReset();
        vi.mocked(SocketsClient.emitTerminateRentSignal).mockReset();
        vi.useRealTimers();
    });

    describe("the buttons it shows whoever comes near", () => {
        it("rent a home nobody rents, for the whole fee, and pressed ask whether to", () => {
            const buttons = getButtons(forRent.objectId);
            expect(buttons).toEqual([{id: `${KIOSK_BUTTON_ID_PREFIX}${forRent.objectId}`,
                label: HOME_SIGN_WORDS.rentButton, dollars: FEE, disabled: false, onClick: expect.any(Function)}]);
            buttons[0].onClick();
            expect(popupStateObservable.peek()).toEqual({popupType: "rentHome", params: {objectId: forRent.objectId}});
            expect(sent).toEqual([]);
        });

        it("show, but can't be pressed by, a member with fewer dollars than its price", () => {
            hold(FEE - 1);
            expect(getButtons(forRent.objectId)).toMatchObject([{label: HOME_SIGN_WORDS.rentButton, dollars: FEE,
                disabled: true}]);
            hold(FEE);
            expect(getButtons(forRent.objectId)[0].disabled).toBe(false);
        });

        it("can be pressed by a guest whatever they hold, who is then told to sign in", () => {
            actAs(GUEST);
            hold(0);
            const [button] = getButtons(forRent.objectId);
            expect(button.disabled).toBe(false);
            button.onClick();
            expect(popupStateObservable.peek()).toEqual({popupType: "signInNeeded",
                params: {message: "You must sign-in to rent a home"}});
        });

        it.skipIf(!RENT_IS_EXTENDABLE)("end their renter's rent, or extend it, whatever they hold and with no dollars told of "
            + "on either: the one that extends it always shows, but can be pressed, and has a note, only while the rent can "
            + "be extended; pressed, the one that ends it asks whether to", () => {
            hold(0);
            const terminateButton = {id: `${KIOSK_TERMINATE_BUTTON_ID_PREFIX}${theirs.objectId}`,
                label: HOME_SIGN_WORDS.terminateButton, disabled: false, onClick: expect.any(Function)};
            const extendButton = {id: `${KIOSK_BUTTON_ID_PREFIX}${theirs.objectId}`, label: HOME_SIGN_WORDS.extendButton,
                onClick: expect.any(Function)};
            for (const [now, extendable] of [[EXTENDABLE_FROM - 1, false], [EXTENDABLE_FROM, true], [RENT_END - 1, true],
                [RENT_END, false]] as [number, boolean][])
            {
                ServerClockUtil.sync(now);
                expect(getButtons(theirs.objectId)).toEqual([terminateButton,
                    {...extendButton, disabled: !extendable, note: extendable ? EXTEND_RENT_NOTE : undefined}]);
            }
            getButtons(theirs.objectId)[0].onClick();
            expect(popupStateObservable.peek()).toEqual({popupType: "terminateRent", params: {objectId: theirs.objectId}});
            expect(terminations).toEqual([]);
        });

        it("are none at someone else's home, at a kiosk whose home the room has no zone of, nor at one that is gone", () => {
            const nowhere = addKiosk(room, {zoneName: "Home 9"});
            for (const user of [MEMBER, GUEST])
            {
                actAs(user);
                for (const objectId of [someones.objectId, nowhere.objectId, "nothing-by-this-id"])
                {
                    expect(getButtons(objectId)).toEqual([]);
                    expect(HomeRentUtil.isRenter(objectId)).toBe(false);
                }
            }
            actAs(GUEST);
            expect(getButtons(theirs.objectId)).toEqual([]);
        });
    });

    describe("renting the home", () => {
        it("asks the server once, with its room, the kiosk and the price it was shown, however often it is pressed "
            + "meanwhile, and shows the wait on what was pressed", () => {
            rent(forRent, FEE);
            rent(forRent, FEE);
            rent(theirs, 1);
            expect(sent.map(signal => ({...signal}))).toEqual([{roomID: ROOM_ID, objectId: forRent.objectId, dollars: FEE}]);
            expect(pendingPurchaseElementObservable.peek()).toBe(TILE);
            expect(onRented).not.toHaveBeenCalled();
            expect(spent).toEqual([]);
        });

        it("shows what was spent, and goes on, once the server says it is rented", () => {
            rent(forRent, FEE);
            answer(forRent, HomeRentOutcomeEnumMap.Rented, FEE - 1);
            expect(spent).toEqual([FEE - 1]);
            expect(onRented).toHaveBeenCalledTimes(1);
            expect(pendingPurchaseElementObservable.peek()).toBeNull();
            expect(notificationMessageObservable.peek()).toBeNull();

            // And may ask again.
            rent(forRent, FEE);
            expect(sent).toHaveLength(2);
        });

        it("says why, each refusal in words of its own, spends nothing and lets the user try again", () => {
            const {Rented, Terminated} = HomeRentOutcomeEnumMap;
            const refusals = Object.values(HomeRentOutcomeEnumMap).filter(outcome => outcome != Rented
                && outcome != Terminated);
            const said: string[] = [];
            for (const outcome of refusals)
            {
                notificationMessageObservable.set(null);
                rent(forRent, FEE);
                answer(forRent, outcome, 0);
                expect(notificationMessageObservable.peek()).toEqual(expect.any(String));
                said.push(notificationMessageObservable.peek()!);
                expect(pendingPurchaseElementObservable.peek()).toBeNull();
            }
            expect(sent).toHaveLength(refusals.length);
            expect(new Set(said).size).toBe(refusals.length);
            expect(said.every(message => message.length > 0)).toBe(true);
            expect(onRented).not.toHaveBeenCalled();
            expect(spent).toEqual([]);
        });
    });
});
