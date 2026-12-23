/**
 * Integration tests: a rent kiosk in the browser (see @docs/gameplay/home.md) — what it says to whoever looks at it, laid
 * out on its board at any size (HomeKioskLayoutUtil); the server's clock, which a rent is counted down by
 * (ServerClockUtil); and the words and buttons it shows whoever comes near, and how a press of one asks (HomeRentUtil):
 * when the renter's rent ends, what each button offers at what price, and to whom, the popup it opens or the extension it
 * asks for at once, what the kiosk offers, the one asking sent, and what the answer does. And the color it glows in and
 * lights the room with (ZoneRentGameObject), an admin's preview of either included. What the server makes of an asking is
 * home.test.ts's, and the wait for its answer shape-unlock.test.ts's.
 */
import { describe, it, expect, beforeEach, afterEach, vi, Mock } from "vitest";
import fc from "fast-check";
import * as THREE from "three";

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
import HomeRentUtil, { EXTEND_RENT_NOTE, KIOSK_BUTTON_ID_PREFIX, KIOSK_TERMINATE_BUTTON_ID_PREFIX,
    TERMINATION_UNAVAILABLE_MESSAGE } from "../../../src/client/inventory/util/homeRentUtil";
import PurchaseWaitUtil from "../../../src/client/inventory/util/purchaseWaitUtil";
import SocketsClient from "../../../src/client/networking/client/socketsClient";
import LabelText from "../../../src/client/object/components/labelText";
import LightSource from "../../../src/client/object/components/lightSource";
import ZoneRentGameObject from "../../../src/client/object/types/gameObject/zoneRentGameObject";
import SpeechBubbleButton from "../../../src/client/object/types/speechBubbleButton";
import HomeKioskLayoutUtil, { GAP, MARGIN } from "../../../src/client/object/util/homeKioskLayoutUtil";
import LabelTextLayoutUtil from "../../../src/client/object/util/labelTextLayoutUtil";
import { dollarsInFlightObservable, dollarsSpentObservable, inventoryObservable, notificationMessageObservable,
    pendingPurchaseElementObservable, popupStateObservable } from "../../../src/client/system/clientObservables";
import ServerClockUtil from "../../../src/client/system/util/serverClockUtil";
import InventorySignal from "../../../src/shared/inventory/types/inventorySignal";
import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import ColorUtil from "../../../src/shared/math/util/colorUtil";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { HomeRentOutcomeEnumMap } from "../../../src/shared/object/types/homeRentOutcome";
import HomeStatus from "../../../src/shared/object/types/homeStatus";
import { ObjectMetadataKey, ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ZoneRentObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/zoneRentObjectTypeConfig";
import RentHomeResultSignal from "../../../src/shared/object/types/rentHomeResultSignal";
import RentHomeSignal from "../../../src/shared/object/types/rentHomeSignal";
import TerminateRentSignal from "../../../src/shared/object/types/terminateRentSignal";
import HomeUtil, { HOME_SIGN_WORDS } from "../../../src/shared/object/util/homeUtil";
import ZoneRentStateUtil from "../../../src/shared/object/util/zoneRentStateUtil";
import Room from "../../../src/shared/room/types/room";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { DEFAULT_HOME_RENT_DOLLARS, HOME_RENT_EXTENSION_INTERVAL_MS, HOME_RENT_PERIOD_MS, HOUR_IN_MS,
    INSTANCED_EMISSIVE_MATERIAL_ID, LIGHT_COLOR_PALETTE_NAME } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import { addHomeZone, addKiosk, RENT_IS_EXTENDABLE } from "../helpers/home";
import { createTestRoom } from "../helpers/roomContent";

const FEE = DEFAULT_HOME_RENT_DOLLARS;
const DOLLAR = InventoryItemTypeEnumMap.Dollar;
const NOW = 1_700_000_000_000;
// When a rent begun now can first be extended, when it is halfway through, and when it is over.
const EXTENDABLE_FROM = NOW + HOME_RENT_EXTENSION_INTERVAL_MS;
const HALFWAY = NOW + Math.ceil(HOME_RENT_PERIOD_MS / 2);
const RENT_END = NOW + HOME_RENT_PERIOD_MS;

function makeUser(id: string, userType: number): User
{
    return new User(id, `User_${id}`, userType, `${id}@test.com`, "", "", "");
}

const MEMBER = makeUser("a-member", UserTypeEnumMap.Member);
const GUEST = makeUser("a-guest", UserTypeEnumMap.Guest);

const status = (state: Partial<HomeStatus> = {}): HomeStatus => ({zoneName: "Home 1", exists: true, monthlyFee: FEE,
    renterUserName: "", rentEndTime: 0, ...state});
// Rented by the member at NOW.
const THEIRS = status({renterUserName: MEMBER.userName, rentEndTime: RENT_END});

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
    const rows = (of: HomeStatus) => HomeKioskLayoutUtil.layOut(of, BOARD, measure).map(block => block.text);

    it("offers a home nobody rents, in words alone", () => {
        expect(rows(status())).toEqual([HOME_SIGN_WORDS.forRent]);
    });

    it("names whoever rents a home, the same whoever looks at it, its renter too (whose bubble says when the rent "
        + "ends)", () => {
        expect(rows(status({renterUserName: "Somebody", rentEndTime: NOW + HOME_RENT_PERIOD_MS})))
            .toEqual([HOME_SIGN_WORDS.homeOf, "Somebody"]);
        expect(rows(THEIRS)).toEqual([HOME_SIGN_WORDS.homeOf, MEMBER.userName]);
    });

    it("says it rents nothing out where the room has no zone of the home it names", () => {
        expect(rows(status({exists: false}))).toEqual([HOME_SIGN_WORDS.notForRent]);
    });

    it("lays its rows out one under another inside its board with a margin to spare, each only as tall as its words, "
        + "close together in the board's middle, whatever size the board is and however long its renter's name", () => {
        const someones = (renterUserName: string) => status({renterUserName, rentEndTime: NOW + 1});
        const anyState = fc.constantFrom<HomeStatus>(status(), status({exists: false}), someones("Somebody"),
            someones("Somebody With A Name Of Many Words"), someones("Supercalifragilisticexpialidocious"), THEIRS);
        // In hundredths, since the doubles fast-check draws crowd at their bounds.
        const anySide = fc.integer({min: 30, max: 400}).map(hundredths => hundredths / 100);
        fc.assert(fc.property(anyState, anySide, anySide, (of, x, y) => {
            const blocks = HomeKioskLayoutUtil.layOut(of, {x, y}, measure);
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

    describe("the color it glows in, and lights the room with", () => {
        const {instancedMeshComposer: composerConfig, lightSource: lightConfig}
            = ZoneRentObjectTypeConfig.components.spawnedByAny;
        const COLORS = ObjectMetadataKeyEnumMap.ZoneRentColors;
        // Positions in the light palette, one for each way a home may stand.
        const VACANT = 0;
        const RENTED = ColorUtil.getPaletteSize(LIGHT_COLOR_PALETTE_NAME) - 1;

        // A kiosk as this browser has it, with its real light, and what draws its board and says its words stood in for.
        async function spawn(params: AddObjectSignal)
        {
            const board = composerConfig.generateDefaultParts(params);
            const glows = board.parts.filter(part => part.materialId == INSTANCED_EMISSIVE_MATERIAL_ID);
            const count = {redraws: 0};
            const kiosk = Object.assign(Object.create(ZoneRentGameObject.prototype), {params, components: {},
                spawnFinished: true, secondsUntilReading: 0, labelText: {setBlocks() {}},
                speechBubble: {showWords() {}, setButtons() {}}, instancedMeshComposer: {getParams: () => board.params,
                    getParts: () => board.parts, redrawParts() { ++count.redraws; }}}) as ZoneRentGameObject;
            const lightSource = new LightSource(kiosk, lightConfig);
            Object.assign(kiosk, {lightSource});

            const tell = (key: ObjectMetadataKey, value: string) => {
                params.metadata[key] = new EncodableByteString(value);
                kiosk.onSetMetadata(key, value);
            };
            const tellColors = (vacant: number, rented: number) =>
                tell(COLORS, ZoneRentObjectTypeConfig.util.encodeColors(vacant, rented));
            const expectColor = (colorIndex: number) => {
                kiosk.update(0);
                const color = ColorUtil.paletteIndexToRGB(LIGHT_COLOR_PALETTE_NAME, colorIndex);
                expect(glows.map(glow => glow.color)).toEqual([color]);

                const {r, g, b} = new THREE.Color(ColorUtil.rgbToHex(color));
                const {intensity, range} = lightConfig.getLight(params);
                expect(lightsGiven.filter(({objectId}) => objectId == params.objectId).pop()!.light)
                    .toMatchObject({colorR: r * intensity, colorG: g * intensity, colorB: b * intensity, range});
            };
            tellColors(VACANT, RENTED);
            composerConfig.deriveParts(params, board.parts);
            await lightSource.onSpawn();
            return {kiosk, count, tell, tellColors, expectColor};
        }

        beforeEach(() => {
            lightsGiven.length = 0;
            vi.spyOn(LabelText, "measureWidth").mockImplementation(str => str.length);
        });

        it("is the one for whether anybody rents its home, by whichever of the home's kiosks keeps the rent", async () => {
            const besideSomeones = addKiosk(room, {zoneName: "Home 3"});
            const ofNoHome = addKiosk(room, {zoneName: "No such home"});
            for (const [params, colorIndex] of [[forRent, VACANT], [theirs, RENTED], [someones, RENTED],
                [besideSomeones, RENTED], [ofNoHome, VACANT]] as [AddObjectSignal, number][])
            {
                (await spawn(params)).expectColor(colorIndex);
            }
        });

        it("changes as its home is rented and as its colors are set, and is drawn and lit anew only then", async () => {
            const {kiosk, count, tell, tellColors, expectColor} = await spawn(forRent);
            expectColor(VACANT);
            tell(ObjectMetadataKeyEnumMap.ZoneRent, ZoneRentStateUtil.encode({zoneName: "Home 1", monthlyFee: FEE,
                renterUserName: "Somebody", rentEndTime: RENT_END}));
            expectColor(RENTED);
            tellColors(RENTED, VACANT);
            expectColor(VACANT);

            const [numRedraws, numLights] = [count.redraws, lightsGiven.length];
            kiosk.update(Infinity); // However long it waits between two readings of its home.
            expect([count.redraws, lightsGiven.length]).toEqual([numRedraws, numLights]);
        });

        it("is either, as an admin tries it on their own screen alone, until they let it go", async () => {
            for (const [params, rented] of [[forRent, false], [someones, true]] as [AddObjectSignal, boolean][])
            {
                const {kiosk, tellColors, expectColor} = await spawn(params);
                const storedValues = () => Object.entries(params.metadata).map(([key, value]) => [key, value.str]);
                const stored = storedValues();
                for (const previewed of [!rented, rented, !rented])
                {
                    kiosk.previewGlow(previewed);
                    expectColor(previewed ? RENTED : VACANT);
                }
                expect(storedValues()).toEqual(stored);

                // The color being chosen shows as it is picked.
                tellColors(RENTED, VACANT);
                expectColor(rented ? RENTED : VACANT);

                kiosk.previewGlow(undefined);
                expectColor(rented ? VACANT : RENTED);
            }
            expect([sent, terminations]).toEqual([[], []]);
        });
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

    describe("the words it shows whoever comes near", () => {
        it("tell its renter, with the button that ends the rent, and whether or not it can be extended yet, how long their "
            + "rent has left by the server's clock, down to the rent's last second", () => {
            for (const now of [NOW, HALFWAY, RENT_END - 1])
            {
                ServerClockUtil.sync(now);
                expect(HomeRentUtil.getWords(theirs.objectId))
                    .toBe(`Rent ends in ${HomeUtil.describeDuration(RENT_END - now)}`);
                expect(getButtons(theirs.objectId)[0].label).toBe(HOME_SIGN_WORDS.terminateButton);
            }
            expect(HomeRentUtil.getWords(theirs.objectId)).toBe("Rent ends in 0 sec");
        });

        it("are none for anyone else, nor at a home for rent, at one the room has no zone of, or at a kiosk that is gone",
            () => {
            const nowhere = addKiosk(room, {zoneName: "Home 9"});
            for (const user of [MEMBER, GUEST, makeUser("another-member", UserTypeEnumMap.Member)])
            {
                actAs(user);
                for (const objectId of [forRent.objectId, someones.objectId, nowhere.objectId, "nothing-by-this-id"])
                    expect(HomeRentUtil.getWords(objectId)).toBe("");
                if (user != MEMBER)
                    expect(HomeRentUtil.getWords(theirs.objectId)).toBe("");
            }
        });
    });

    describe("pressing the button that rents", () => {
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
        it("is offered a home nobody rents, at its fee", () => {
            expect(HomeRentUtil.getOffer(forRent.objectId)).toEqual({offer: "rent", price: FEE});
        });

        it.skipIf(!RENT_IS_EXTENDABLE)("is offered an extension of its own rent, for nothing, from when it can first be "
            + "extended until it is over, by the server's clock, not the page's", () => {
            // The page's clock stands still, as the server's moves on.
            for (const [now, offer] of [[EXTENDABLE_FROM - 1, "none"], [EXTENDABLE_FROM, "extend"],
                [RENT_END - 1, "extend"], [RENT_END, "none"]] as [number, string][])
            {
                ServerClockUtil.sync(now);
                expect(HomeRentUtil.getOffer(theirs.objectId)).toEqual({offer, price: 0});
            }
        });

        it("is offered nothing at someone else's home, nor at a kiosk that is gone", () => {
            expect(HomeRentUtil.getOffer(someones.objectId).offer).toBe("none");
            expect(HomeRentUtil.getOffer("nothing-by-this-id")).toEqual({offer: "none", price: 0});
            (App.getCurrentRoom as Mock).mockReturnValue(undefined);
            expect(HomeRentUtil.getOffer(forRent.objectId)).toEqual({offer: "none", price: 0});
        });

        it("can afford what the dollars it is shown to hold cover", () => {
            hold(FEE);
            expect([HomeRentUtil.canAfford(FEE), HomeRentUtil.canAfford(FEE + 1), HomeRentUtil.canAfford(0)])
                .toEqual([true, false, true]);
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

    describe.skipIf(!RENT_IS_EXTENDABLE)("extending the rent", () => {
        const getExtendButton = () => getButtons(theirs.objectId)[1];

        beforeEach(() => {
            ServerClockUtil.sync(EXTENDABLE_FROM);
        });

        it("asks the server at once, for nothing, however often its button is pressed meanwhile, and shows the wait on that "
            + "button", () => {
            const button = getExtendButton();
            button.onClick();
            button.onClick();
            rent(forRent, FEE);
            expect(sent.map(signal => ({...signal}))).toEqual([{roomID: ROOM_ID, objectId: theirs.objectId, dollars: 0}]);
            expect(popupStateObservable.peek()).toEqual({popupType: "none"});
            expect(pendingPurchaseElementObservable.peek()).toBe(button.id);
        });

        it("asks nothing before the rent can be extended", () => {
            ServerClockUtil.sync(EXTENDABLE_FROM - 1);
            getExtendButton().onClick();
            expect(sent).toEqual([]);
            expect(pendingPurchaseElementObservable.peek()).toBeNull();
        });

        it("has the kiosk's bubble come up anew once the server says it is extended, as an answer to the user does, and not "
            + "before, with nothing shown as spent, though its button can't be pressed any more by then", () => {
            vi.spyOn(LabelText, "measureWidth").mockImplementation(str => str.length);
            let buttons: SpeechBubbleButton[] = [];
            const effects: string[] = [];
            const kiosk = Object.assign(Object.create(ZoneRentGameObject.prototype), {params: theirs, spawnFinished: true,
                components: {}, secondsUntilReading: 0, labelText: {setBlocks() {}}, getInnerSize: () => ({x: 1, y: 1}),
                glow() {},
                speechBubble: {showWords() {}, setButtons(shown: SpeechBubbleButton[]) { buttons = shown; },
                    playLineEffect(effect: string) { effects.push(effect); }}}) as ZoneRentGameObject;
            kiosk.onPlayerProximityStart();
            kiosk.update(0);

            buttons[1].onClick();
            const extended = ZoneRentStateUtil.encode({...ZoneRentStateUtil.getObjectState(theirs),
                rentEndTime: EXTENDABLE_FROM + HOME_RENT_PERIOD_MS});
            theirs.metadata[ObjectMetadataKeyEnumMap.ZoneRent] = new EncodableByteString(extended);
            kiosk.onSetMetadata(ObjectMetadataKeyEnumMap.ZoneRent, extended);
            kiosk.update(0);
            expect(buttons.map(({disabled}) => disabled)).toEqual([false, true]);
            expect(effects).toEqual([]);
            answer(theirs, HomeRentOutcomeEnumMap.Rented, 0);
            expect(effects).toEqual(["pop"]);
            expect(spent).toEqual([]);
            expect(pendingPurchaseElementObservable.peek()).toBeNull();
            expect(notificationMessageObservable.peek()).toBeNull();
        });

        it("says why it was refused, in words of its own where the rent has just run out and where it couldn't be written, "
            + "and lets the user try again", () => {
            const {Unavailable, PriceChanged, Failed} = HomeRentOutcomeEnumMap;
            const said = [Unavailable, PriceChanged, Failed].map(outcome => {
                notificationMessageObservable.set(null);
                getExtendButton().onClick();
                answer(theirs, outcome, 0);
                expect(pendingPurchaseElementObservable.peek()).toBeNull();
                return notificationMessageObservable.peek();
            });
            expect(said).toEqual([expect.any(String), said[0], expect.any(String)]);
            expect(said[2]).not.toBe(said[0]);
            expect(sent).toHaveLength(said.length);
            expect(onExtended).not.toHaveBeenCalled();
        });
    });

    describe("ending the rent", () => {
        const ENDING_TILE = "terminateRentButton";
        let onTerminated: ReturnType<typeof vi.fn>;
        const terminate = (kiosk: AddObjectSignal) =>
            HomeRentUtil.terminate(kiosk.objectId, ENDING_TILE, onTerminated as () => void);

        beforeEach(() => {
            onTerminated = vi.fn();
        });

        it("asks the server once, with its room and the kiosk, however often it is pressed meanwhile, and shows the "
            + "wait on what was pressed", () => {
            terminate(theirs);
            terminate(theirs);
            rent(forRent, FEE);
            expect(terminations.map(signal => ({...signal}))).toEqual([{roomID: ROOM_ID, objectId: theirs.objectId}]);
            expect(sent).toEqual([]);
            expect(pendingPurchaseElementObservable.peek()).toBe(ENDING_TILE);
            expect(onTerminated).not.toHaveBeenCalled();
        });

        it("asks nothing at a home that isn't the user's, nor in no room", () => {
            terminate(forRent);
            terminate(someones);
            (App.getCurrentRoom as Mock).mockReturnValue(undefined);
            terminate(theirs);
            expect(terminations).toEqual([]);
            expect(pendingPurchaseElementObservable.peek()).toBeNull();
        });

        it("goes on, with nothing shown as spent, once the server says the rent has ended", () => {
            terminate(theirs);
            answer(theirs, HomeRentOutcomeEnumMap.Terminated, 0);
            expect(spent).toEqual([]);
            expect(onTerminated).toHaveBeenCalledTimes(1);
            expect(pendingPurchaseElementObservable.peek()).toBeNull();
            expect(notificationMessageObservable.peek()).toBeNull();
        });

        it("says why it was refused, each time in words of its own, and lets the user try again", () => {
            const {Unavailable, Failed} = HomeRentOutcomeEnumMap;
            const said: string[] = [];
            for (const outcome of [Unavailable, Failed])
            {
                notificationMessageObservable.set(null);
                terminate(theirs);
                answer(theirs, outcome, 0);
                said.push(notificationMessageObservable.peek()!);
                expect(pendingPurchaseElementObservable.peek()).toBeNull();
            }
            expect(said[0]).toBe(TERMINATION_UNAVAILABLE_MESSAGE);
            expect(new Set(said).size).toBe(2);
            expect(said.every(message => message.length > 0)).toBe(true);
            expect(terminations).toHaveLength(2);
            expect(onTerminated).not.toHaveBeenCalled();
        });
    });
});
