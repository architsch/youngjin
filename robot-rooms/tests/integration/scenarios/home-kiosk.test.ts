/**
 * Integration tests: a rent kiosk in the browser (see @docs/gameplay/home.md) — what it says to whoever looks at it, laid
 * out on its board at any size (HomeKioskLayoutUtil); the server's clock, which a rent is counted down by
 * (ServerClockUtil); and the button it shows whoever comes near, and how a press of it asks (HomeRentUtil): what the
 * button offers at what price, and to whom, the popup it opens, what the kiosk offers, the one asking sent, and what the
 * answer does. What the server makes of an asking is home.test.ts's, and the wait for its answer shape-unlock.test.ts's.
 */
import { describe, it, expect, beforeEach, afterEach, vi, Mock } from "vitest";
import fc from "fast-check";

vi.mock("../../../src/client/app", () => ({ default: { getCurrentRoom: vi.fn(), getUser: vi.fn() } }));
vi.mock("../../../src/client/networking/client/socketsClient", () => ({ default: { emitRentHomeSignal: vi.fn() } }));

import App from "../../../src/client/app";
import ClientInventoryManager from "../../../src/client/inventory/clientInventoryManager";
import HomeRentUtil, { EXTEND_RENT_NOTE, KIOSK_BUTTON_ID_PREFIX } from "../../../src/client/inventory/util/homeRentUtil";
import PurchaseWaitUtil from "../../../src/client/inventory/util/purchaseWaitUtil";
import SocketsClient from "../../../src/client/networking/client/socketsClient";
import HomeKioskLayoutUtil, { GAP, MARGIN } from "../../../src/client/object/util/homeKioskLayoutUtil";
import LabelTextLayoutUtil from "../../../src/client/object/util/labelTextLayoutUtil";
import { dollarsInFlightObservable, dollarsSpentObservable, inventoryObservable, notificationMessageObservable,
    pendingPurchaseElementObservable, popupStateObservable } from "../../../src/client/system/clientObservables";
import ServerClockUtil from "../../../src/client/system/util/serverClockUtil";
import InventorySignal from "../../../src/shared/inventory/types/inventorySignal";
import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { HomeRentOutcomeEnumMap } from "../../../src/shared/object/types/homeRentOutcome";
import HomeStatus from "../../../src/shared/object/types/homeStatus";
import RentHomeResultSignal from "../../../src/shared/object/types/rentHomeResultSignal";
import RentHomeSignal from "../../../src/shared/object/types/rentHomeSignal";
import HomeUtil, { HOME_SIGN_WORDS } from "../../../src/shared/object/util/homeUtil";
import Room from "../../../src/shared/room/types/room";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { DEFAULT_HOME_RENT_DOLLARS, HOME_RENT_PERIOD_MS, HOUR_IN_MS } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import { addHomeZone, addKiosk } from "../helpers/home";
import { createTestRoom } from "../helpers/roomContent";

const FEE = DEFAULT_HOME_RENT_DOLLARS;
const DOLLAR = InventoryItemTypeEnumMap.Dollar;
const NOW = 1_700_000_000_000;
// The first moment of a rent at which extending it costs a dollar.
const A_DOLLAR_IN = Math.ceil(HOME_RENT_PERIOD_MS / FEE);

function makeUser(id: string, userType: number): User
{
    return new User(id, `User_${id}`, userType, `${id}@test.com`, "", "", "");
}

const MEMBER = makeUser("a-member", UserTypeEnumMap.Member);
const GUEST = makeUser("a-guest", UserTypeEnumMap.Guest);

const status = (state: Partial<HomeStatus> = {}): HomeStatus => ({zoneName: "Home 1", exists: true, monthlyFee: FEE,
    renterUserName: "", rentEndTime: 0, ...state});
// Rented by the member at NOW.
const THEIRS = status({renterUserName: MEMBER.userName, rentEndTime: NOW + HOME_RENT_PERIOD_MS});

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
    vi.restoreAllMocks();
});

// ─── What it says ───────────────────────────────────────────────────────────

describe("what a kiosk says", () => {
    const BOARD = {x: 1.4, y: 0.9};
    // A string's width at a font size of 1: any that grows with it will do.
    const measure = (str: string) => Array.from(str).reduce((width, char) => width + ((char == " ") ? 0.25 : 0.5), 0);
    const rows = (of: HomeStatus, user: User, now: number = NOW) =>
        HomeKioskLayoutUtil.layOut(of, user, now, BOARD, measure).map(block => block.text);

    it("offers a home nobody rents, to a guest as to anyone, in words alone", () => {
        for (const user of [MEMBER, GUEST])
            expect(rows(status(), user)).toEqual([HOME_SIGN_WORDS.forRent]);
    });

    it("names whoever rents a home that isn't the onlooker's", () => {
        const someones = status({renterUserName: "Somebody", rentEndTime: NOW + HOME_RENT_PERIOD_MS});
        for (const user of [MEMBER, GUEST])
            expect(rows(someones, user)).toEqual([HOME_SIGN_WORDS.homeOf, "Somebody"]);
    });

    it("tells its renter the home is theirs and how long for, down to the rent's last second", () => {
        for (const now of [NOW, NOW + A_DOLLAR_IN, THEIRS.rentEndTime - 1])
        {
            expect(rows(THEIRS, MEMBER, now)).toEqual([HOME_SIGN_WORDS.yourHome,
                `Rent ends in ${HomeUtil.describeDuration(THEIRS.rentEndTime - now)}`]);
        }
        expect(rows(THEIRS, MEMBER, THEIRS.rentEndTime - 1)[1]).toBe("Rent ends in 0 sec");
    });

    it("says it rents nothing out where the room has no zone of the home it names", () => {
        for (const user of [MEMBER, GUEST])
            expect(rows(status({exists: false}), user)).toEqual([HOME_SIGN_WORDS.notForRent]);
    });

    it("lays its rows out one under another inside its board with a margin to spare, each only as tall as its words, "
        + "close together in the board's middle, whatever size the board is and however long its renter's name", () => {
        const someones = (renterUserName: string) => status({renterUserName, rentEndTime: NOW + 1});
        const anyState = fc.constantFrom<[HomeStatus, number]>([status(), NOW], [status({exists: false}), NOW],
            [someones("Somebody"), NOW], [someones("Somebody With A Name Of Many Words"), NOW],
            [someones("Supercalifragilisticexpialidocious"), NOW], [THEIRS, NOW], [THEIRS, NOW + A_DOLLAR_IN]);
        // In hundredths, since the doubles fast-check draws crowd at their bounds.
        const anySide = fc.integer({min: 30, max: 400}).map(hundredths => hundredths / 100);
        fc.assert(fc.property(anyState, anySide, anySide, ([of, now], x, y) => {
            const blocks = HomeKioskLayoutUtil.layOut(of, MEMBER, now, {x, y}, measure);
            const margin = MARGIN * Math.min(x, y);
            const top = (i: number) => blocks[i].center.y + 0.5 * blocks[i].size.y;
            const bottom = (i: number) => blocks[i].center.y - 0.5 * blocks[i].size.y;
            expect(blocks.length).toBeGreaterThan(0);
            blocks.forEach(({text, center, size}, i) => {
                expect(Math.min(size.x, size.y)).toBeGreaterThan(0);
                expect(center.x).toBe(0);
                expect(0.5 * size.x).toBeLessThanOrEqual(0.5 * x - margin + 1e-9);
                // Its words, drawn as large as fit in it, take all its height.
                const {lines, fontSize} = LabelTextLayoutUtil.layOut(text, size.x, size.y, true, 0, measure);
                expect(lines.length * fontSize * LabelTextLayoutUtil.lineSpacing).toBeCloseTo(size.y, 9);
                if (i > 0)
                    expect(bottom(i - 1) - top(i)).toBeCloseTo(GAP * (y - 2 * margin), 9);
            });
            expect(top(0)).toBeLessThanOrEqual(0.5 * y - margin + 1e-9);
            expect(top(0) + bottom(blocks.length - 1)).toBeCloseTo(0, 9);
        }));
    });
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
    let spent: number[];
    let onRented: ReturnType<typeof vi.fn>;

    const actAs = (user: User) => (App.getUser as Mock).mockReturnValue(user);
    const hold = (dollars: number) => ClientInventoryManager.onInventorySignalReceived(new InventorySignal({[DOLLAR]: dollars}));
    const rent = (kiosk: AddObjectSignal, price: number) => HomeRentUtil.rent(kiosk.objectId, price, TILE, onRented as () => void);
    const answer = (kiosk: AddObjectSignal, outcome: number, dollars: number) =>
        HomeRentUtil.onRentHomeResultSignalReceived(new RentHomeResultSignal(kiosk.objectId, outcome, dollars));

    beforeEach(() => {
        vi.useFakeTimers({toFake: ["Date"]});
        vi.setSystemTime(NOW);
        ServerClockUtil.sync(NOW);

        room = createTestRoom(ROOM_ID, ROOM_ID, RoomTypeEnumMap.Hub);
        addHomeZone(room, "Home 1", {rowMin: 18, rowMax: 21, colMin: 18, colMax: 21});
        addHomeZone(room, "Home 2", {rowMin: 18, rowMax: 21, colMin: 26, colMax: 29});
        addHomeZone(room, "Home 3", {rowMin: 26, rowMax: 29, colMin: 18, colMax: 21});
        forRent = addKiosk(room, {zoneName: "Home 1"});
        theirs = addKiosk(room, {zoneName: "Home 2", renterUserName: MEMBER.userName, rentEndTime: NOW + HOME_RENT_PERIOD_MS});
        someones = addKiosk(room, {zoneName: "Home 3", renterUserName: "Somebody", rentEndTime: NOW + HOME_RENT_PERIOD_MS});
        (App.getCurrentRoom as Mock).mockReturnValue(room);
        actAs(MEMBER);

        sent = [];
        spent = [];
        onRented = vi.fn();
        vi.mocked(SocketsClient.emitRentHomeSignal).mockImplementation((signal: RentHomeSignal) => { sent.push(signal); });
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
        vi.useRealTimers();
    });

    describe("the button it shows whoever comes near", () => {
        it("rents a home nobody rents, for the whole fee, and pressed asks whether to", () => {
            const button = HomeRentUtil.getButton(forRent.objectId);
            expect(button).toEqual({id: `${KIOSK_BUTTON_ID_PREFIX}${forRent.objectId}`, label: HOME_SIGN_WORDS.rentButton,
                dollars: FEE, disabled: false, onClick: expect.any(Function)});
            button!.onClick();
            expect(popupStateObservable.peek()).toEqual({popupType: "rentHome", params: {objectId: forRent.objectId}});
            expect(sent).toEqual([]);
        });

        it("shows, but can't be pressed by, a member with fewer dollars than its price", () => {
            hold(FEE - 1);
            expect(HomeRentUtil.getButton(forRent.objectId)).toMatchObject({label: HOME_SIGN_WORDS.rentButton, dollars: FEE,
                disabled: true});
            hold(FEE);
            expect(HomeRentUtil.getButton(forRent.objectId)!.disabled).toBe(false);
        });

        it("can be pressed by a guest whatever they hold, who is then told to sign in", () => {
            actAs(GUEST);
            hold(0);
            const button = HomeRentUtil.getButton(forRent.objectId)!;
            expect(button.disabled).toBe(false);
            button.onClick();
            expect(popupStateObservable.peek()).toEqual({popupType: "signInNeeded",
                params: {message: "You must sign-in to rent a home"}});
        });

        it("extends its renter's rent only from the moment that costs a dollar, at the price by the server's clock", () => {
            expect(HomeRentUtil.getButton(theirs.objectId)).toBeUndefined();
            ServerClockUtil.sync(NOW + A_DOLLAR_IN - 1);
            expect(HomeRentUtil.getButton(theirs.objectId)).toBeUndefined();
            ServerClockUtil.sync(NOW + A_DOLLAR_IN);
            const price = HomeUtil.getPrice(FEE, NOW + HOME_RENT_PERIOD_MS, NOW + A_DOLLAR_IN);
            expect(HomeRentUtil.getButton(theirs.objectId)).toMatchObject({label: HOME_SIGN_WORDS.extendButton,
                dollars: price, disabled: false, note: EXTEND_RENT_NOTE});
            hold(price - 1);
            expect(HomeRentUtil.getButton(theirs.objectId)!.disabled).toBe(true);
        });

        it("is none at someone else's home, at a kiosk whose home the room has no zone of, nor at one that is gone", () => {
            const nowhere = addKiosk(room, {zoneName: "Home 9"});
            for (const user of [MEMBER, GUEST])
            {
                actAs(user);
                for (const objectId of [someones.objectId, nowhere.objectId, "nothing-by-this-id"])
                    expect(HomeRentUtil.getButton(objectId)).toBeUndefined();
            }
        });
    });

    describe("pressing its button", () => {
        it("is asked whether to rent, in a popup of that kiosk", () => {
            HomeRentUtil.open(forRent.objectId);
            expect(popupStateObservable.peek()).toEqual({popupType: "rentHome", params: {objectId: forRent.objectId}});
            expect(sent).toEqual([]);
        });

        it("is told to sign in, as a guest, with the way to", () => {
            actAs(GUEST);
            HomeRentUtil.open(forRent.objectId);
            expect(popupStateObservable.peek()).toEqual({popupType: "signInNeeded",
                params: {message: "You must sign-in to rent a home"}});
        });

        it("is told it can't be done in a single-player room, which no server holds, and asked nothing", () => {
            room.roomType = RoomTypeEnumMap.SinglePlayer;
            for (const user of [MEMBER, GUEST])
            {
                actAs(user);
                notificationMessageObservable.set(null);
                HomeRentUtil.open(forRent.objectId);
                expect(notificationMessageObservable.peek()).toEqual(expect.any(String));
                expect(popupStateObservable.peek()).toEqual({popupType: "none"});
            }
        });
    });

    describe("reading what it offers", () => {
        it("is offered a home nobody rents, at its whole fee for a whole period", () => {
            expect(HomeRentUtil.getOffer(forRent.objectId)).toEqual({offer: "rent", price: FEE, timeAdded: HOME_RENT_PERIOD_MS});
        });

        it("is offered an extension of its own rent by the server's clock, not the page's: from the moment that costs a "
            + "dollar, at the price and for the time HomeUtil gives", () => {
            expect(HomeRentUtil.getOffer(theirs.objectId)).toEqual({offer: "none", price: 0, timeAdded: 0});

            // The page's clock stands still, hours out; the server's has moved on.
            ServerClockUtil.sync(NOW + A_DOLLAR_IN - 1);
            expect(HomeRentUtil.getOffer(theirs.objectId).offer).toBe("none");
            ServerClockUtil.sync(NOW + A_DOLLAR_IN);
            const rentEndTime = NOW + HOME_RENT_PERIOD_MS;
            expect(HomeRentUtil.getOffer(theirs.objectId)).toEqual({offer: "extend",
                price: HomeUtil.getPrice(FEE, rentEndTime, NOW + A_DOLLAR_IN),
                timeAdded: HomeUtil.getTimeAdded(rentEndTime, NOW + A_DOLLAR_IN)});
            expect(HomeRentUtil.getOffer(theirs.objectId).price).toBeGreaterThanOrEqual(1);
        });

        it("is offered nothing at someone else's home, nor at a kiosk that is gone", () => {
            expect(HomeRentUtil.getOffer(someones.objectId).offer).toBe("none");
            expect(HomeRentUtil.getOffer("nothing-by-this-id")).toEqual({offer: "none", price: 0, timeAdded: 0});
            (App.getCurrentRoom as Mock).mockReturnValue(undefined);
            expect(HomeRentUtil.getOffer(forRent.objectId)).toEqual({offer: "none", price: 0, timeAdded: 0});
        });

        it("can afford what the dollars it is shown to hold cover", () => {
            hold(FEE);
            expect([HomeRentUtil.canAfford(FEE), HomeRentUtil.canAfford(FEE + 1), HomeRentUtil.canAfford(0)])
                .toEqual([true, false, true]);
        });
    });

    describe("taking the offer up", () => {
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

        it("asks nothing with fewer dollars than the price, nor in no room", () => {
            hold(FEE - 1);
            rent(forRent, FEE);
            hold(2 * FEE);
            (App.getCurrentRoom as Mock).mockReturnValue(undefined);
            rent(forRent, FEE);
            expect(sent).toEqual([]);
            expect(pendingPurchaseElementObservable.peek()).toBeNull();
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

        it("goes on without showing anything spent where the home was its own with nothing to extend", () => {
            rent(theirs, 0);
            answer(theirs, HomeRentOutcomeEnumMap.Rented, 0);
            expect(spent).toEqual([]);
            expect(onRented).toHaveBeenCalledTimes(1);
        });

        it("says why, each refusal in words of its own, spends nothing and lets the user try again", () => {
            const refusals = Object.values(HomeRentOutcomeEnumMap).filter(outcome => outcome != HomeRentOutcomeEnumMap.Rented);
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

        it("takes no answer for an asking it didn't make, nor one for another kiosk than it asked at", () => {
            answer(forRent, HomeRentOutcomeEnumMap.Rented, FEE);
            expect(spent).toEqual([]);

            rent(forRent, FEE);
            answer(theirs, HomeRentOutcomeEnumMap.Rented, FEE);
            expect(spent).toEqual([]);
            expect(onRented).not.toHaveBeenCalled();
            expect(pendingPurchaseElementObservable.peek()).toBe(TILE);

            answer(forRent, HomeRentOutcomeEnumMap.Rented, FEE);
            expect(spent).toEqual([FEE]);
            expect(onRented).toHaveBeenCalledTimes(1);
            // Answered once.
            answer(forRent, HomeRentOutcomeEnumMap.Rented, FEE);
            expect(spent).toEqual([FEE]);
            expect(onRented).toHaveBeenCalledTimes(1);
        });
    });
});
