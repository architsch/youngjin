/**
 * Integration tests: homes (see @docs/gameplay/home.md) — a room's restricted zones of one name, rented at a kiosk for
 * dollars. What a rent and its extension cost, and what ending it early pays back; what a kiosk keeps, and who may set
 * which part of it; renting, extending and ending early through the real signal dispatch, with every refusal, and no
 * round of them that pays; the one home a user rents at a time; a rent's end; the
 * kiosks of one home, taken down, put back and renamed; what the renter's row puts right as they come in; and what a room
 * file keeps. That the dollars and the home are written as one is the DB suite's, what a kiosk shows and how a browser
 * asks is home-kiosk.test.ts's, and what agents, helpers and pets are told of homes is their own suites'.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fc from "fast-check";
import { harness, ConnectedUser } from "../helpers/serverHarness";
import { getPendingSignals } from "../helpers/invariants";
import { addHomeZone, addKiosk, makeKiosk } from "../helpers/home";
import { getLooks } from "../helpers/composition";
import { ZoneBlocks } from "../helpers/restrictedZone";
import DBHomeRentUtil from "../../../src/server/db/util/dbHomeRentUtil";
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import ServerObjectManager from "../../../src/server/object/serverObjectManager";
import HomeRentServerUtil, { SHOWN_PRICE_MAX_AGE_MS } from "../../../src/server/object/util/homeRentServerUtil";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import UserSignalDispatchUtil from "../../../src/server/user/util/userSignalDispatchUtil";
import ServerVoxelManager from "../../../src/server/voxel/serverVoxelManager";
import FramedPanelCompositionConstants from "../../../src/shared/graphics/mesh/composition/types/compositionConstants/framedPanelCompositionConstants";
import CompositionMetadataUtil from "../../../src/shared/graphics/mesh/composition/util/compositionMetadataUtil";
import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import SignalTypeConfigMap from "../../../src/shared/networking/maps/signalTypeConfigMap";
import BufferState from "../../../src/shared/networking/types/bufferState";
import EncodableData from "../../../src/shared/networking/types/encodableData";
import EncodingUtil from "../../../src/shared/networking/util/encodingUtil";
import ObjectCategoryConfigMap from "../../../src/shared/object/maps/objectCategoryConfigMap";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { HomeRentOutcome, HomeRentOutcomeEnumMap } from "../../../src/shared/object/types/homeRentOutcome";
import HomeStatus from "../../../src/shared/object/types/homeStatus";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ZoneRentObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/zoneRentObjectTypeConfig";
import RemoveObjectSignal from "../../../src/shared/object/types/removeObjectSignal";
import RentHomeResultSignal from "../../../src/shared/object/types/rentHomeResultSignal";
import RentHomeSignal from "../../../src/shared/object/types/rentHomeSignal";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import SetObjectTransformSignal from "../../../src/shared/object/types/setObjectTransformSignal";
import TerminateRentSignal from "../../../src/shared/object/types/terminateRentSignal";
import ZoneRentState from "../../../src/shared/object/types/zoneRentState";
import HomeUtil from "../../../src/shared/object/util/homeUtil";
import ObjectScaleUtil from "../../../src/shared/object/util/objectScaleUtil";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import ZoneRentStateUtil from "../../../src/shared/object/util/zoneRentStateUtil";
import Room from "../../../src/shared/room/types/room";
import RoomFile from "../../../src/shared/room/types/roomFile";
import { COLLISION_LAYER_MIN, DAY_IN_MS, DEFAULT_HOME_RENT_DOLLARS, HOME_RENT_PERIOD_MS, HOUR_IN_MS,
    INITIAL_MULTI_PLAYER_ENTRANCE_POS, MAX_HOME_RENT_DOLLARS, MIN_HOME_RENT_DOLLARS, MINUTE_IN_MS, OBJECT_NAME_MAX_LENGTH,
    OBJECT_USER_NAME_MAX_LENGTH } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import AddVoxelBlockSignal from "../../../src/shared/voxel/types/update/addVoxelBlockSignal";
import RemoveVoxelBlockSignal from "../../../src/shared/voxel/types/update/removeVoxelBlockSignal";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";

const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const OTHER_HUB_ID = "hubBBBBBBBBBBBBBBBBB";
const DOLLAR = InventoryItemTypeEnumMap.Dollar;
const ZONE_RENT = ObjectMetadataKeyEnumMap.ZoneRent;
// What a kiosk asks unless it is told otherwise.
const FEE = DEFAULT_HOME_RENT_DOLLARS;
const {Rented, Unavailable, RentsAnother, TooFewDollars, PriceChanged, Failed, Terminated} = HomeRentOutcomeEnumMap;
// What a user's row says of a home once they rent none.
const NO_HOME_RENT = {roomID: "", zoneName: "", rentEndTime: 0};

// Two homes clear of the boundary walls, the first of them two zones that don't touch, with a block inside each zone
// and one in no zone, at a height the room is hollow at.
const HOME_1A: ZoneBlocks = {rowMin: 18, rowMax: 21, colMin: 18, colMax: 21};
const HOME_1B: ZoneBlocks = {rowMin: 26, rowMax: 29, colMin: 18, colMax: 21};
const HOME_2: ZoneBlocks = {rowMin: 18, rowMax: 21, colMin: 26, colMax: 29};
const IN_HOME_1A = {row: 19, col: 19};
const IN_HOME_1B = {row: 27, col: 19};
const IN_HOME_2 = {row: 19, col: 27};
const IN_NO_HOME = {row: 40, col: 40};
const LAYER = COLLISION_LAYER_MIN + 2;

const kioskTypeIndex = ObjectTypeConfigMap.getIndexByType(ZoneRentObjectTypeConfig.objectType);

function makeUser(id: string, userType: number): User
{
    return new User(id, `User_${id}`, userType, `${id}@test.com`, "", "", "");
}

const ADMIN = makeUser("an-admin", UserTypeEnumMap.Admin);
const MEMBER = makeUser("a-member", UserTypeEnumMap.Member);
const AGENT = makeUser("an-agent", UserTypeEnumMap.Agent);
const GUEST = makeUser("a-guest", UserTypeEnumMap.Guest);

// The hub, with "Home 1" (two zones) and "Home 2", each for rent at a kiosk of its own.
let hub: Room;
let kiosk1: AddObjectSignal;
let kiosk2: AddObjectSignal;

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.useFakeTimers({toFake: ["Date"]});
    harness.reset();
    hub = harness.seedHub(HUB_ID);
    addHomeZone(hub, "Home 1", HOME_1A);
    addHomeZone(hub, "Home 1", HOME_1B);
    addHomeZone(hub, "Home 2", HOME_2);
    kiosk1 = addKiosk(hub, {zoneName: "Home 1"});
    kiosk2 = addKiosk(hub, {zoneName: "Home 2"});
    vi.mocked(DBHomeRentUtil.saveRent).mockClear();
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

// A member, unless told otherwise, who comes into a room holding so many dollars.
async function arrive(userName: string, dollars: number = 0, userType: number = UserTypeEnumMap.Member,
    roomID: string = HUB_ID): Promise<ConnectedUser>
{
    const user = harness.connectUser({id: `id-${userName}`, userName, userType});
    await harness.joinRoom(user, roomID);
    await giveDollars(user, dollars);
    return user;
}

async function giveDollars(user: ConnectedUser, dollars: number): Promise<void>
{
    user.socketUserContext.inventory[DOLLAR] = dollarsOf(user) + dollars;
    (await DBUserUtil.findUserById(user.user.id))!.inventory = {...user.socketUserContext.inventory};
}

function dollarsOf(user: ConnectedUser): number
{
    return user.socketUserContext.inventory[DOLLAR] ?? 0;
}

async function dispatchAs(user: ConnectedUser, signalType: string, signal: EncodableData): Promise<boolean>
{
    const bufferState = EncodingUtil.startEncoding();
    signal.encode(bufferState);
    return await UserSignalDispatchUtil.dispatch(user.socketUserContext, signalType, EncodingUtil.endEncoding(bufferState));
}

// A user's asking at a kiosk, at the price they were shown, as their browser sends it: the server's answer.
function ask(user: ConnectedUser, kioskId: string, dollars: number, roomID: string = HUB_ID):
    Promise<{outcome: HomeRentOutcome, dollars: number}>
{
    return answerTo(user, "rentHomeSignal", new RentHomeSignal(roomID, kioskId, dollars));
}

// A user's asking to end their rent at a kiosk, as their browser sends it: the server's answer.
function askToEnd(user: ConnectedUser, kioskId: string, roomID: string = HUB_ID):
    Promise<{outcome: HomeRentOutcome, dollars: number}>
{
    return answerTo(user, "terminateRentSignal", new TerminateRentSignal(roomID, kioskId));
}

async function answerTo(user: ConnectedUser, signalType: string, signal: RentHomeSignal | TerminateRentSignal):
    Promise<{outcome: HomeRentOutcome, dollars: number}>
{
    delete user.socketUserContext.signalThrottleTimestamps[signalType];
    const numAnswersBefore = getPendingSignals(user, "rentHomeResultSignal").length;
    await dispatchAs(user, signalType, signal);
    const answers = getPendingSignals(user, "rentHomeResultSignal") as RentHomeResultSignal[];
    expect(answers).toHaveLength(numAnswersBefore + 1);
    const answer = answers[answers.length - 1];
    expect(answer.objectId).toBe(signal.objectId);
    return {outcome: answer.outcome, dollars: answer.dollars};
}

// What the renter is shown a kiosk's offer costs now.
function priceShown(kiosk: AddObjectSignal): number
{
    const {monthlyFee, rentEndTime} = HomeUtil.getStatus(hub, kiosk);
    return HomeUtil.getPrice(monthlyFee, rentEndTime, Date.now());
}

function blockIsThere(room: Room, {row, col}: {row: number, col: number}): boolean
{
    return VoxelQueryUtil.isVoxelBlockPresent(VoxelQueryUtil.getVoxel(room.voxelGrid.voxels, row, col)!, LAYER);
}

// Has a user place a block, as their browser would. Whether the server let it stand.
function placeBlock(user: ConnectedUser, room: Room, cell: {row: number, col: number}): boolean
{
    ServerVoxelManager.onAddVoxelBlockSignalReceived(user.socketUserContext, new AddVoxelBlockSignal(room.id,
        VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(cell.row, cell.col, LAYER), [0, 0, 0, 0, 0, 0]));
    return blockIsThere(room, cell);
}

// Has a user take a block away. Whether the server let it go.
function removeBlock(user: ConnectedUser, room: Room, cell: {row: number, col: number}): boolean
{
    ServerVoxelManager.onRemoveVoxelBlockSignalReceived(user.socketUserContext, new RemoveVoxelBlockSignal(room.id,
        VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(cell.row, cell.col, LAYER)));
    return !blockIsThere(room, cell);
}

// Whether the server lets a user build there, asked with a block that is taken away again.
function mayBuild(user: ConnectedUser, room: Room, cell: {row: number, col: number}): boolean
{
    return placeBlock(user, room, cell) && removeBlock(user, room, cell);
}

// A kiosk on the boundary wall, clear of the room's door, as an admin's browser would send it.
function makeWallKiosk(admin: User, state: Partial<ZoneRentState> = {}, objectId?: string): AddObjectSignal
{
    return makeKiosk(HUB_ID, state, {objectId, sourceUserID: admin.id, sourceUserName: admin.userName,
        pos: {x: INITIAL_MULTI_PLAYER_ENTRANCE_POS.x - 5, y: 2.25, z: INITIAL_MULTI_PLAYER_ENTRANCE_POS.z},
        dir: {x: 0, y: 0, z: -1}});
}

function takeDown(admin: ConnectedUser, kiosk: AddObjectSignal): boolean
{
    return ServerObjectManager.onRemoveObjectSignalReceived(admin.socketUserContext,
        new RemoveObjectSignal(HUB_ID, kiosk.objectId));
}

// The terms as the stored text holds them (see ZoneRentStateUtil), with a fee no admin's browser would send.
function rawTerms(zoneName: string, fee: number): string
{
    return [`${fee}`, zoneName].join("\n");
}

function setTerms(admin: ConnectedUser, kiosk: AddObjectSignal, value: string): boolean
{
    return ServerObjectManager.onSetObjectMetadataSignalReceived(admin.socketUserContext,
        new SetObjectMetadataSignal(HUB_ID, kiosk.objectId, ZONE_RENT, value));
}

// What a kiosk keeps of the rent, and what its home goes by.
const rentKeptBy = (kiosk: AddObjectSignal) => {
    const {renterUserName, rentEndTime} = ZoneRentStateUtil.getObjectState(kiosk);
    return {renterUserName, rentEndTime};
};
const rentOf = (room: Room, kiosk: AddObjectSignal) => {
    const {renterUserName, rentEndTime} = HomeUtil.getStatus(room, kiosk);
    return {renterUserName, rentEndTime};
};
const NO_RENT = {renterUserName: "", rentEndTime: 0};
// The same, as a kiosk's whole state holds it.
const NO_PAID_RENT = {...NO_RENT, paidFee: 0};

// ─── The price ──────────────────────────────────────────────────────────────

describe("what a rent costs", () => {
    const anyFee = fc.integer({min: MIN_HOME_RENT_DOLLARS, max: MAX_HOME_RENT_DOLLARS});
    const anyMoment = fc.integer({min: HOME_RENT_PERIOD_MS, max: 4_000_000_000_000});
    const anyPartOfThePeriod = fc.integer({min: 0, max: HOME_RENT_PERIOD_MS});

    it("is the whole monthly fee, for a whole period, where nobody rents the home or its rent is over", () => {
        fc.assert(fc.property(anyFee, anyMoment, anyPartOfThePeriod, (fee, now, ago) => {
            for (const rentEndTime of [0, now - ago])
            {
                expect(HomeUtil.getTimeAdded(rentEndTime, now)).toBe(HOME_RENT_PERIOD_MS);
                expect(HomeUtil.getPrice(fee, rentEndTime, now)).toBe(fee);
            }
        }));
    });

    it("is, for a rent under way, the share of the fee that the time gone by makes up of the period, in whole dollars, "
        + "for a rent that then ends a whole period from now", () => {
        fc.assert(fc.property(anyFee, anyMoment, anyPartOfThePeriod, (fee, rentedAt, gone) => {
            const rentEndTime = rentedAt + HOME_RENT_PERIOD_MS;
            const now = rentedAt + gone;
            const timeAdded = HomeUtil.getTimeAdded(rentEndTime, now);
            expect(timeAdded).toBe(gone);
            expect(rentEndTime + timeAdded).toBe(now + HOME_RENT_PERIOD_MS);

            // The whole dollars in fee x gone / period, told without a division.
            const price = HomeUtil.getPrice(fee, rentEndTime, now);
            expect(Number.isInteger(price)).toBe(true);
            expect(price * HOME_RENT_PERIOD_MS).toBeLessThanOrEqual(fee * gone);
            expect((price + 1) * HOME_RENT_PERIOD_MS).toBeGreaterThan(fee * gone);
        }));
    });

    it("pays back, for a rent ended early, the share of the fee it was paid at that the time left makes up of the "
        + "period, in whole dollars: less than that fee once any of the period has gone by, and nothing once it is over",
        () => {
        fc.assert(fc.property(anyFee, anyMoment, anyPartOfThePeriod, (paidFee, now, left) => {
            // The whole dollars in fee x left / period, told without a division.
            const refund = HomeUtil.getRefund(paidFee, now + left, now);
            expect(Number.isInteger(refund)).toBe(true);
            expect(refund * HOME_RENT_PERIOD_MS).toBeLessThanOrEqual(paidFee * left);
            expect((refund + 1) * HOME_RENT_PERIOD_MS).toBeGreaterThan(paidFee * left);
            if (left < HOME_RENT_PERIOD_MS)
                expect(refund).toBeLessThan(paidFee);
            expect(HomeUtil.getRefund(paidFee, now - left, now)).toBe(0);
        }));
    });

    it("comes to a third of the fee, a third of the period in, for a third of the period more", () => {
        const rentedAt = 1_000_000_000_000;
        const aThird = Math.ceil(HOME_RENT_PERIOD_MS / 3);
        expect(HomeUtil.getTimeAdded(rentedAt + HOME_RENT_PERIOD_MS, rentedAt + aThird)).toBe(aThird);
        expect(HomeUtil.getPrice(30, rentedAt + HOME_RENT_PERIOD_MS, rentedAt + aThird)).toBe(10);
    });

    it("is offered to anyone for a home nobody rents, to its renter alone as an extension from the moment that costs a "
        + "dollar, and to nobody for a home the room has no zone of", () => {
        const now = 1_000_000_000_000;
        const status = (state: Partial<HomeStatus>): HomeStatus => ({zoneName: "Home 1", exists: true, monthlyFee: FEE,
            renterUserName: "", rentEndTime: 0, paidFee: 0, ...state});
        for (const user of [MEMBER, AGENT, GUEST, ADMIN])
        {
            expect(HomeUtil.getOffer(status({}), user, now)).toBe("rent");
            expect(HomeUtil.getOffer(status({exists: false}), user, now)).toBe("none");
            expect(HomeUtil.getOffer(status({renterUserName: "Somebody", rentEndTime: now + 1}), user, now)).toBe("none");
        }

        // Rented just now by this member.
        const theirs = status({renterUserName: MEMBER.userName, rentEndTime: now + HOME_RENT_PERIOD_MS});
        const aDollarIn = Math.ceil(HOME_RENT_PERIOD_MS / FEE);
        expect(HomeUtil.getOffer(theirs, MEMBER, now)).toBe("none");
        expect(HomeUtil.getOffer(theirs, MEMBER, now + aDollarIn - 1)).toBe("none");
        expect(HomeUtil.getOffer(theirs, MEMBER, now + aDollarIn)).toBe("extend");
        expect(HomeUtil.getOffer(theirs, ADMIN, now + aDollarIn)).toBe("none");
        expect(HomeUtil.getOffer({...theirs, exists: false}, MEMBER, now + aDollarIn)).toBe("none");
    });

    it("has its times told in the largest unit they fill, to the nearest whole one", () => {
        expect(HomeUtil.describeDuration(3 * DAY_IN_MS + 5 * HOUR_IN_MS)).toBe("3 days");
        expect(HomeUtil.describeDuration(3 * DAY_IN_MS + 12 * HOUR_IN_MS)).toBe("4 days");
        // An instant into a week paid for, it is still a week.
        expect(HomeUtil.describeDuration(7 * DAY_IN_MS - 1)).toBe("7 days");
        expect(HomeUtil.describeDuration(DAY_IN_MS + 11 * HOUR_IN_MS)).toBe("1 day");
        expect(HomeUtil.describeDuration(DAY_IN_MS)).toBe("1 day");
        // The unit is the largest it fills, however nearly it fills the next.
        expect(HomeUtil.describeDuration(DAY_IN_MS - 1)).toBe("24 hours");
        expect(HomeUtil.describeDuration(2 * HOUR_IN_MS + 29 * MINUTE_IN_MS)).toBe("2 hours");
        expect(HomeUtil.describeDuration(HOUR_IN_MS)).toBe("1 hour");
        expect(HomeUtil.describeDuration(HOUR_IN_MS - 1)).toBe("60 min");
        expect(HomeUtil.describeDuration(MINUTE_IN_MS)).toBe("1 min");
        expect(HomeUtil.describeDuration(MINUTE_IN_MS - 1)).toBe("60 sec");
        expect(HomeUtil.describeDuration(1499)).toBe("1 sec");
        expect(HomeUtil.describeDuration(499)).toBe("0 sec");
        expect(HomeUtil.describeDuration(-DAY_IN_MS)).toBe("0 sec");
    });
});

// ─── What a kiosk keeps ─────────────────────────────────────────────────────

describe("what a kiosk keeps", () => {
    const anyState = fc.record({
        zoneName: fc.string({maxLength: OBJECT_NAME_MAX_LENGTH}),
        monthlyFee: fc.integer({min: MIN_HOME_RENT_DOLLARS, max: MAX_HOME_RENT_DOLLARS}),
        renterUserName: fc.string({minLength: 1, maxLength: OBJECT_USER_NAME_MAX_LENGTH}),
        rentEndTime: fc.integer({min: 1, max: Number.MAX_SAFE_INTEGER}),
        paidFee: fc.integer({min: MIN_HOME_RENT_DOLLARS, max: MAX_HOME_RENT_DOLLARS}),
    }).map(state => ZoneRentStateUtil.decode(ZoneRentStateUtil.encode(state)));

    it("reads any text at all as a kiosk's: a fee an admin may ask, a home's name of one line, and a renter only "
        + "together with the time their rent ends and a fee it was paid at that an admin may ask", () => {
        const anyText = fc.oneof(fc.string(), fc.array(fc.oneof(fc.string(), fc.integer().map(String), fc.double().map(String)),
            {maxLength: 6}).map(lines => lines.join("\n")));
        fc.assert(fc.property(anyText, (text) => {
            const {zoneName, monthlyFee, renterUserName, rentEndTime, paidFee} = ZoneRentStateUtil.decode(text);
            for (const fee of renterUserName.length > 0 ? [monthlyFee, paidFee] : [monthlyFee])
            {
                expect(Number.isInteger(fee)).toBe(true);
                expect(fee).toBeGreaterThanOrEqual(MIN_HOME_RENT_DOLLARS);
                expect(fee).toBeLessThanOrEqual(MAX_HOME_RENT_DOLLARS);
            }
            expect(zoneName).toBe(zoneName.trim());
            expect(zoneName).not.toMatch(/\n/);
            expect([...zoneName].length).toBeLessThanOrEqual(OBJECT_NAME_MAX_LENGTH);
            expect(renterUserName.length > 0).toBe(rentEndTime > 0);
            expect(rentEndTime).toBeGreaterThanOrEqual(0);
            if (renterUserName.length == 0)
                expect(paidFee).toBe(0);
        }));
        expect(ZoneRentStateUtil.decode("")).toEqual({zoneName: "", monthlyFee: DEFAULT_HOME_RENT_DOLLARS, ...NO_PAID_RENT});
    });

    it("takes a rent stored without the fee it was paid at as paid at the fee the kiosk asks", () => {
        const fee = MAX_HOME_RENT_DOLLARS;
        const rentEndTime = Date.now() + HOME_RENT_PERIOD_MS;
        const withoutPaidFee = [`${fee}`, "Home 1", `${rentEndTime}`, MEMBER.userName].join("\n");
        expect(ZoneRentStateUtil.decode(withoutPaidFee)).toEqual({zoneName: "Home 1", monthlyFee: fee,
            renterUserName: MEMBER.userName, rentEndTime, paidFee: fee});
    });

    it("reads back what was written of it", () => {
        fc.assert(fc.property(anyState, (state) => {
            expect(ZoneRentStateUtil.decode(ZoneRentStateUtil.encode(state))).toEqual(state);
        }));
    });

    it("holds a fee to what an admin may ask, in whole dollars, any fraction dropped", () => {
        expect(ZoneRentStateUtil.toMonthlyFee(MAX_HOME_RENT_DOLLARS + 1)).toBe(MAX_HOME_RENT_DOLLARS);
        expect(ZoneRentStateUtil.toMonthlyFee(MIN_HOME_RENT_DOLLARS - 1)).toBe(MIN_HOME_RENT_DOLLARS);
        expect(ZoneRentStateUtil.toMonthlyFee(-MAX_HOME_RENT_DOLLARS)).toBe(MIN_HOME_RENT_DOLLARS);
        expect(ZoneRentStateUtil.toMonthlyFee(MIN_HOME_RENT_DOLLARS + 0.9)).toBe(MIN_HOME_RENT_DOLLARS);
        expect(ZoneRentStateUtil.toMonthlyFee(Infinity)).toBe(MAX_HOME_RENT_DOLLARS);
        expect(ZoneRentStateUtil.toMonthlyFee(NaN)).toBe(DEFAULT_HOME_RENT_DOLLARS);
        fc.assert(fc.property(fc.double({noNaN: true}), (dollars) => {
            const fee = ZoneRentStateUtil.toMonthlyFee(dollars);
            expect(Number.isInteger(fee)).toBe(true);
            expect(fee).toBeGreaterThanOrEqual(MIN_HOME_RENT_DOLLARS);
            expect(fee).toBeLessThanOrEqual(MAX_HOME_RENT_DOLLARS);
        }));
    });

    it("names its home without the blanks around the name", () => {
        expect(ZoneRentStateUtil.decode(ZoneRentStateUtil.encodeTerms("  Home 1 \t", FEE)).zoneName).toBe("Home 1");
        expect(ZoneRentStateUtil.decode(rawTerms("  Home 1  ", FEE)).zoneName).toBe("Home 1");
    });

    it("takes its terms and its rent apart: either set alone leaves the other as it was, and both come with a kiosk "
        + "that is new", () => {
        fc.assert(fc.property(anyState, anyState, (current, given) => {
            const stored = ZoneRentStateUtil.encode(current);
            const termsAlone = ZoneRentStateUtil.encodeTerms(given.zoneName, given.monthlyFee);
            const rentAlone = ZoneRentStateUtil.encodeRent(given.renterUserName, given.rentEndTime, given.paidFee);
            expect(ZoneRentStateUtil.isTerms(termsAlone)).toBe(true);
            expect(ZoneRentStateUtil.isTerms(rentAlone)).toBe(false);
            expect(ZoneRentStateUtil.isTerms(stored)).toBe(false);

            expect(ZoneRentStateUtil.decode(ZoneRentStateUtil.merge(termsAlone, stored))).toEqual(
                {...current, zoneName: given.zoneName, monthlyFee: given.monthlyFee});
            expect(ZoneRentStateUtil.decode(ZoneRentStateUtil.merge(rentAlone, stored))).toEqual(
                {...current, renterUserName: given.renterUserName, rentEndTime: given.rentEndTime, paidFee: given.paidFee});
            expect(ZoneRentStateUtil.decode(ZoneRentStateUtil.merge(ZoneRentStateUtil.encodeRent("", 0, 0), stored)))
                .toEqual({...current, ...NO_PAID_RENT});
            expect(ZoneRentStateUtil.decode(ZoneRentStateUtil.merge(ZoneRentStateUtil.encode(given), stored)))
                .toEqual(given);
            expect(ZoneRentStateUtil.decode(ZoneRentStateUtil.merge(ZoneRentStateUtil.encode(given)))).toEqual(given);
            expect(ZoneRentStateUtil.decode(ZoneRentStateUtil.merge(termsAlone))).toEqual(
                {zoneName: given.zoneName, monthlyFee: given.monthlyFee, ...NO_PAID_RENT});
        }));
    });
});

// ─── The kiosk as an object ─────────────────────────────────────────────────

describe("a rent kiosk", () => {
    beforeEach(async () => {
        await harness.loadRoom(HUB_ID);
    });

    it("is an admin's alone to put up, and only in their own name", () => {
        const canAdd = (user: User, as: User = user) => ObjectUpdateUtil.canAddObject(user, hub, makeWallKiosk(as));
        expect(canAdd(ADMIN)).toBe(true);
        for (const user of [MEMBER, AGENT, GUEST])
            expect(canAdd(user)).toBe(false);
        expect(canAdd(ADMIN, MEMBER)).toBe(false);
    });

    it("is an admin's alone to take down, move or edit, and moved only as a placement", () => {
        const kiosk = makeWallKiosk(ADMIN, {zoneName: "Home 1"});
        hub.objectGroup.addObject(kiosk);
        const canRemove = (user: User) => ObjectUpdateUtil.canRemoveObject(user, hub,
            new RemoveObjectSignal(HUB_ID, kiosk.objectId));
        const canMove = (user: User, ignorePhysics: boolean = true) => ObjectUpdateUtil.canSetObjectTransform(user, hub,
            new SetObjectTransformSignal(HUB_ID, kiosk.objectId, kiosk.transform, ignorePhysics));
        const canSetTerms = (user: User) => ObjectUpdateUtil.canSetObjectMetadata(user, hub,
            new SetObjectMetadataSignal(HUB_ID, kiosk.objectId, ZONE_RENT, ZoneRentStateUtil.encodeTerms("Home 2", FEE)));

        expect([canRemove(ADMIN), canMove(ADMIN), canSetTerms(ADMIN)]).toEqual([true, true, true]);
        for (const user of [MEMBER, AGENT, GUEST])
            expect([canRemove(user), canMove(user), canSetTerms(user)]).toEqual([false, false, false]);
        expect(canMove(ADMIN, false)).toBe(false);
    });

    it("answers to its look, its ink and its terms, and to nothing else: who rents its home is the server's to say", () => {
        const canSet = (key: number, value: string) => ObjectUpdateUtil.canSetObjectMetadata(ADMIN, hub,
            new SetObjectMetadataSignal(HUB_ID, kiosk1.objectId, key, value));
        const rent = {renterUserName: ADMIN.userName, rentEndTime: Date.now() + HOME_RENT_PERIOD_MS};

        expect(canSet(ObjectMetadataKeyEnumMap.InstancedMeshComposition, getLooks("ZoneRent")[1].stored)).toBe(true);
        expect(canSet(ObjectMetadataKeyEnumMap.InstancedMeshComposition, getLooks("Label")[1].stored)).toBe(false);
        expect(canSet(ObjectMetadataKeyEnumMap.LabelColor, "3")).toBe(true);
        expect(canSet(ZONE_RENT, ZoneRentStateUtil.encodeTerms("Home 2", MAX_HOME_RENT_DOLLARS))).toBe(true);
        expect(canSet(ZONE_RENT, ZoneRentStateUtil.encodeRent(rent.renterUserName, rent.rentEndTime, FEE))).toBe(false);
        expect(canSet(ZONE_RENT, ZoneRentStateUtil.encode({zoneName: "Home 1", monthlyFee: FEE, ...rent, paidFee: FEE})))
            .toBe(false);
        expect(canSet(ZONE_RENT, ZoneRentStateUtil.encodeRent("", 0, 0))).toBe(false);

        expect(canSet(ObjectMetadataKeyEnumMap.Label, "Anything")).toBe(false);
        expect(canSet(ObjectMetadataKeyEnumMap.LabelFont, "")).toBe(false);
        expect(canSet(ObjectMetadataKeyEnumMap.ImagePath, "some/image")).toBe(false);
    });

    it("is refused once the room holds as many as it may", () => {
        const cap = ObjectCategoryConfigMap.getMaxCountPerRoom(ZoneRentObjectTypeConfig.category);
        while (ZoneRentObjectTypeConfig.util.getKiosks(hub).length < cap - 1)
            addKiosk(hub, {});
        expect(ObjectUpdateUtil.canAddObject(ADMIN, hub, makeWallKiosk(ADMIN))).toBe(true);
        addKiosk(hub, {});
        expect(ObjectUpdateUtil.canAddObject(ADMIN, hub, makeWallKiosk(ADMIN))).toBe(false);
    });

    it("comes in looks of its own alone, each but the first a plaque with room inside its band for what it says, and "
        + "starts as one of those, by where it hangs", () => {
        const composer = ZoneRentObjectTypeConfig.components.spawnedByAny.instancedMeshComposer;
        const looks = getLooks("ZoneRent");
        for (const look of looks)
            expect(CompositionMetadataUtil.isIndexedLookOf("ZoneRent", composer.codecVersion, look.stored)).toBe(true);
        for (const look of [...getLooks("Label"), ...getLooks("Canvas")])
            expect(CompositionMetadataUtil.isIndexedLookOf("ZoneRent", composer.codecVersion, look.stored)).toBe(false);

        const [frameless, ...plaques] = looks;
        expect(frameless.params.framed).toBe(false);
        expect(plaques.length).toBeGreaterThan(1);
        const smallest = ObjectScaleUtil.getObjectSize(kioskTypeIndex, ZoneRentObjectTypeConfig.scaling.minScale);
        for (const {params} of plaques)
        {
            expect(params.framed).toBe(true);
            const inner = FramedPanelCompositionConstants.getInnerSize(params, smallest);
            expect(Math.min(inner.x, inner.y)).toBeGreaterThan(0);
        }

        const startingLookOf = (objectId: string) => composer.generateDefaultParts(makeKiosk(HUB_ID, {}, {objectId}))
            .params.compositionIndex;
        expect(startingLookOf("same")).toBe(startingLookOf("same"));
        const chosen = new Set(Array.from({length: 40}, (_, i) => startingLookOf(`kiosk-at-${i}`)));
        expect(chosen.size).toBeGreaterThan(1);
        for (const compositionIndex of chosen)
            expect(plaques.map(look => look.compositionIndex)).toContain(compositionIndex);
    });
});

// ─── The signals ────────────────────────────────────────────────────────────

describe("what goes over the wire", () => {
    function roundTrip(signalType: string, signal: EncodableData): EncodableData
    {
        const bufferState = EncodingUtil.startEncoding();
        signal.encode(bufferState);
        return SignalTypeConfigMap.getConfigByType(signalType).decode(
            new BufferState(new Uint8Array(EncodingUtil.endEncoding(bufferState))));
    }

    it("says which kiosk is asked at and the price shown, and how it ended with what was paid", () => {
        const asked = roundTrip("rentHomeSignal", new RentHomeSignal(HUB_ID, "a-kiosk", MAX_HOME_RENT_DOLLARS));
        expect({...asked}).toEqual({roomID: HUB_ID, objectId: "a-kiosk", dollars: MAX_HOME_RENT_DOLLARS});
        for (const outcome of Object.values(HomeRentOutcomeEnumMap))
        {
            const answered = roundTrip("rentHomeResultSignal",
                new RentHomeResultSignal("a-kiosk", outcome, MAX_HOME_RENT_DOLLARS));
            expect({...answered}).toEqual({objectId: "a-kiosk", outcome, dollars: MAX_HOME_RENT_DOLLARS});
        }
    });

    it("says which kiosk a rent is ended at, and nothing of what it pays back", () => {
        const asked = roundTrip("terminateRentSignal", new TerminateRentSignal(HUB_ID, "a-kiosk"));
        expect({...asked}).toEqual({roomID: HUB_ID, objectId: "a-kiosk"});
    });
});

// ─── Renting ────────────────────────────────────────────────────────────────

describe("renting a home", () => {
    it("takes its monthly fee and makes it theirs for a whole period: by their row, by its kiosk, and by what everyone "
        + "in the room is told, the renter before their answer", async () => {
        const renter = await arrive("Renter", FEE + 2);
        const onlooker = await arrive("Onlooker");
        const rent = {renterUserName: "Renter", rentEndTime: Date.now() + HOME_RENT_PERIOD_MS};
        const homeRent = {roomID: HUB_ID, zoneName: "Home 1", rentEndTime: rent.rentEndTime};

        expect(await ask(renter, kiosk1.objectId, FEE)).toEqual({outcome: Rented, dollars: FEE});

        expect(dollarsOf(renter)).toBe(2);
        expect(renter.socketUserContext.homeRent).toEqual(homeRent);
        expect(DBHomeRentUtil.saveRent).toHaveBeenCalledTimes(1);
        // (Written over the rent they were known to have: none.)
        expect(DBHomeRentUtil.saveRent).toHaveBeenCalledWith(renter.user.id, homeRent, -FEE, undefined);
        const row = (await DBUserUtil.findUserById(renter.user.id))!;
        expect(row.homeRent).toEqual(homeRent);
        expect(row.inventory[DOLLAR]).toBe(2);
        expect(HomeUtil.getStatus(hub, kiosk1)).toEqual({zoneName: "Home 1", exists: true, monthlyFee: FEE, ...rent,
            paidFee: FEE});
        expect(rentOf(hub, kiosk2)).toEqual(NO_RENT);

        // A browser holds the kiosk's terms already, and takes what it is told into them.
        for (const user of [renter, onlooker])
        {
            const told = (getPendingSignals(user, "setObjectMetadataSignal") as SetObjectMetadataSignal[])
                .filter(signal => signal.objectId == kiosk1.objectId && signal.metadataKey == ZONE_RENT);
            expect(told).toHaveLength(1);
            expect(ZoneRentStateUtil.decode(ZoneRentStateUtil.merge(told[0].metadataValue,
                ZoneRentStateUtil.encodeTerms("Home 1", FEE)))).toEqual({zoneName: "Home 1", monthlyFee: FEE, ...rent,
                paidFee: FEE});
        }
        expect(getPendingSignals(onlooker, "rentHomeResultSignal")).toEqual([]);
        const order: number[] = (renter.socketUserContext as any).pendingSignalsToUser.runs
            .map((run: {typeIndex: number}) => run.typeIndex);
        const answered = order.lastIndexOf(SignalTypeConfigMap.getIndexByType("rentHomeResultSignal"));
        for (const signalType of ["setObjectMetadataSignal", "inventorySignal"])
        {
            const told = order.lastIndexOf(SignalTypeConfigMap.getIndexByType(signalType));
            expect(told, signalType).toBeGreaterThanOrEqual(0);
            expect(told, signalType).toBeLessThan(answered);
        }
    });

    it("lets its renter build in every zone of it, and nobody else but the room's superuser", async () => {
        const renter = await arrive("Renter", FEE);
        const neighbor = await arrive("Neighbor");
        const admin = await arrive("Admin", 0, UserTypeEnumMap.Admin);
        for (const cell of [IN_HOME_1A, IN_HOME_1B, IN_HOME_2])
            expect(mayBuild(renter, hub, cell)).toBe(false);
        expect(mayBuild(renter, hub, IN_NO_HOME)).toBe(true);

        await ask(renter, kiosk1.objectId, FEE);

        expect(mayBuild(renter, hub, IN_HOME_1A)).toBe(true);
        expect(mayBuild(renter, hub, IN_HOME_1B)).toBe(true);
        expect(mayBuild(renter, hub, IN_HOME_2)).toBe(false);
        for (const cell of [IN_HOME_1A, IN_HOME_1B])
        {
            expect(mayBuild(neighbor, hub, cell)).toBe(false);
            expect(mayBuild(admin, hub, cell)).toBe(true);
        }
    });

    it("is refused a guest, who is to sign in first, whatever they hold", async () => {
        const guest = await arrive("Visitor", FEE, UserTypeEnumMap.Guest);
        expect(await ask(guest, kiosk1.objectId, FEE)).toEqual({outcome: Unavailable, dollars: 0});
        expect(dollarsOf(guest)).toBe(FEE);
        expect(rentOf(hub, kiosk1)).toEqual(NO_RENT);
        expect(DBHomeRentUtil.saveRent).not.toHaveBeenCalled();
    });

    it("is open to an agent as to a member", async () => {
        const agent = await arrive("Agent", FEE, UserTypeEnumMap.Agent);
        expect(await ask(agent, kiosk1.objectId, FEE)).toEqual({outcome: Rented, dollars: FEE});
        expect(rentOf(hub, kiosk1).renterUserName).toBe("Agent");
    });

    it("is refused for a home someone else rents, at a kiosk that names no zone of the room, at what is no kiosk, and "
        + "in a room the asker isn't in", async () => {
        const other = harness.seedHub(OTHER_HUB_ID);
        addHomeZone(other, "Home 9", HOME_1A);
        const kiosk9 = addKiosk(other, {zoneName: "Home 9"});
        await harness.loadRoom(OTHER_HUB_ID);
        const first = await arrive("First", FEE);
        const second = await arrive("Second", FEE);
        await ask(first, kiosk1.objectId, FEE);
        const zone = addHomeZone(hub, "Home 3", {rowMin: 34, rowMax: 36, colMin: 18, colMax: 20});
        // A label that says what a kiosk of "Home 2" would.
        const label = new AddObjectSignal(HUB_ID, ADMIN.id, ADMIN.userName, ObjectTypeConfigMap.getIndexByType("Label"),
            "no-kiosk", kiosk2.transform, {...kiosk2.metadata});
        hub.objectGroup.addObject(label);
        const unavailable = {outcome: Unavailable, dollars: 0};

        expect(await ask(second, kiosk1.objectId, FEE)).toEqual(unavailable);
        expect(await ask(second, addKiosk(hub, {zoneName: "Nowhere"}).objectId, FEE)).toEqual(unavailable);
        expect(await ask(second, addKiosk(hub, {}).objectId, FEE)).toEqual(unavailable);
        expect(await ask(second, zone.objectId, FEE)).toEqual(unavailable);
        expect(await ask(second, label.objectId, FEE)).toEqual(unavailable);
        expect(await ask(second, "nothing-by-this-id", FEE)).toEqual(unavailable);
        expect(await ask(second, kiosk9.objectId, FEE, OTHER_HUB_ID)).toEqual(unavailable);

        expect(dollarsOf(second)).toBe(FEE);
        expect(second.socketUserContext.homeRent).toBeUndefined();
        expect(rentOf(hub, kiosk1).renterUserName).toBe("First");
        expect(rentKeptBy(label)).toEqual(NO_RENT);
        expect(rentOf(other, kiosk9)).toEqual(NO_RENT);
        expect(DBHomeRentUtil.saveRent).toHaveBeenCalledTimes(1);
    });

    it("is of one home at a time: a second is refused in the same room and in another, until the first is theirs no "
        + "longer", async () => {
        const other = harness.seedHub(OTHER_HUB_ID);
        addHomeZone(other, "Home 9", HOME_1A);
        const kiosk9 = addKiosk(other, {zoneName: "Home 9"});
        const renter = await arrive("Renter", 2 * FEE);
        await ask(renter, kiosk1.objectId, FEE);
        const {rentEndTime} = renter.socketUserContext.homeRent!;

        expect(await ask(renter, kiosk2.objectId, FEE)).toEqual({outcome: RentsAnother, dollars: 0});
        await harness.joinRoom(renter, OTHER_HUB_ID);
        expect(await ask(renter, kiosk9.objectId, FEE, OTHER_HUB_ID)).toEqual({outcome: RentsAnother, dollars: 0});
        expect(dollarsOf(renter)).toBe(FEE);
        expect(rentOf(other, kiosk9)).toEqual(NO_RENT);

        vi.setSystemTime(rentEndTime - 1);
        expect(await ask(renter, kiosk9.objectId, FEE, OTHER_HUB_ID)).toEqual({outcome: RentsAnother, dollars: 0});
        vi.setSystemTime(rentEndTime);
        expect(await ask(renter, kiosk9.objectId, FEE, OTHER_HUB_ID)).toEqual({outcome: Rented, dollars: FEE});
        expect(renter.socketUserContext.homeRent).toEqual({roomID: OTHER_HUB_ID, zoneName: "Home 9",
            rentEndTime: rentEndTime + HOME_RENT_PERIOD_MS});
    });

    it("is refused whoever holds too few dollars, and whoever was shown less than it costs", async () => {
        const renter = await arrive("Renter", FEE - 1);
        expect(await ask(renter, kiosk1.objectId, FEE)).toEqual({outcome: TooFewDollars, dollars: 0});
        expect(await ask(renter, kiosk1.objectId, FEE - 1)).toEqual({outcome: PriceChanged, dollars: 0});
        expect(dollarsOf(renter)).toBe(FEE - 1);
        expect(rentOf(hub, kiosk1)).toEqual(NO_RENT);
        expect(renter.socketUserContext.homeRent).toBeUndefined();
        expect(DBHomeRentUtil.saveRent).not.toHaveBeenCalled();
    });

    it("costs what its kiosk asks as it is rented, never more than its renter was shown: a fee raised since is refused, "
        + "and one lowered since is what they pay", async () => {
        const admin = await arrive("Admin", 0, UserTypeEnumMap.Admin);
        const renter = await arrive("Renter", FEE + 1);

        expect(setTerms(admin, kiosk1, ZoneRentStateUtil.encodeTerms("Home 1", FEE + 1))).toBe(true);
        expect(await ask(renter, kiosk1.objectId, FEE)).toEqual({outcome: PriceChanged, dollars: 0});
        expect(dollarsOf(renter)).toBe(FEE + 1);

        expect(setTerms(admin, kiosk1, ZoneRentStateUtil.encodeTerms("Home 1", FEE - 1))).toBe(true);
        expect(await ask(renter, kiosk1.objectId, FEE)).toEqual({outcome: Rented, dollars: FEE - 1});
        expect(dollarsOf(renter)).toBe(2);
        expect(DBHomeRentUtil.saveRent).toHaveBeenLastCalledWith(renter.user.id, renter.socketUserContext.homeRent,
            -(FEE - 1), undefined);
    });

    it("gives the dollars back, and no home, where the payment can't be written", async () => {
        const renter = await arrive("Renter", FEE);
        vi.mocked(DBHomeRentUtil.saveRent).mockResolvedValueOnce(false);

        expect(await ask(renter, kiosk1.objectId, FEE)).toEqual({outcome: Failed, dollars: 0});
        expect(dollarsOf(renter)).toBe(FEE);
        expect(renter.socketUserContext.homeRent).toBeUndefined();
        expect(rentOf(hub, kiosk1)).toEqual(NO_RENT);
        expect(mayBuild(renter, hub, IN_HOME_1A)).toBe(false);

        expect(await ask(renter, kiosk1.objectId, FEE)).toEqual({outcome: Rented, dollars: FEE});
        expect(dollarsOf(renter)).toBe(0);
    });

    it("pays for nothing where their row holds a rent their session doesn't know of, as another session of theirs "
        + "may have just paid for one", async () => {
        const renter = await arrive("Renter", FEE);
        const paidElsewhere = {roomID: "another-room", zoneName: "Home 9", rentEndTime: Date.now() + HOME_RENT_PERIOD_MS};
        (await DBUserUtil.findUserById(renter.user.id))!.homeRent = paidElsewhere;

        expect(await ask(renter, kiosk1.objectId, FEE)).toEqual({outcome: Failed, dollars: 0});

        expect(dollarsOf(renter)).toBe(FEE);
        const row = (await DBUserUtil.findUserById(renter.user.id))!;
        expect([row.homeRent, row.inventory[DOLLAR]]).toEqual([paidElsewhere, FEE]);
        expect(renter.socketUserContext.homeRent).toBeUndefined();
        expect(rentOf(hub, kiosk1)).toEqual(NO_RENT);
        expect(mayBuild(renter, hub, IN_HOME_1A)).toBe(false);
    });

    it("goes to the first of two who ask for one home at once, and costs the other nothing", async () => {
        const first = await arrive("First", FEE);
        const second = await arrive("Second", FEE);

        const answers = await Promise.all([ask(first, kiosk1.objectId, FEE), ask(second, kiosk1.objectId, FEE)]);

        expect(answers).toEqual([{outcome: Rented, dollars: FEE}, {outcome: Unavailable, dollars: 0}]);
        expect([dollarsOf(first), dollarsOf(second)]).toEqual([0, FEE]);
        expect(rentOf(hub, kiosk1).renterUserName).toBe("First");
        expect(DBHomeRentUtil.saveRent).toHaveBeenCalledTimes(1);
    });

    it("is paid for once by someone whose asking arrives twice, and goes to one home of two they ask for at once",
        async () => {
        const renter = await arrive("Renter", 2 * FEE);
        const send = (kiosk: AddObjectSignal) => {
            delete renter.socketUserContext.signalThrottleTimestamps.rentHomeSignal;
            return dispatchAs(renter, "rentHomeSignal", new RentHomeSignal(HUB_ID, kiosk.objectId, FEE));
        };

        await Promise.all([send(kiosk1), send(kiosk1), send(kiosk2)]);

        const answers = (getPendingSignals(renter, "rentHomeResultSignal") as RentHomeResultSignal[])
            .map(({objectId, outcome, dollars}) => ({objectId, outcome, dollars}));
        expect(answers).toEqual([
            {objectId: kiosk1.objectId, outcome: Rented, dollars: FEE},
            {objectId: kiosk1.objectId, outcome: Rented, dollars: 0},
            {objectId: kiosk2.objectId, outcome: RentsAnother, dollars: 0},
        ]);
        expect(dollarsOf(renter)).toBe(FEE);
        expect(rentOf(hub, kiosk2)).toEqual(NO_RENT);
        expect(DBHomeRentUtil.saveRent).toHaveBeenCalledTimes(1);
    });
});

// ─── Extending ──────────────────────────────────────────────────────────────

describe("extending a rent", () => {
    // Needs an extension halfway through the period to cost a dollar.
    it.skipIf(FEE < 2)("costs nothing while there is under a dollar's worth to add, and then the share of the fee that "
        + "the time gone by makes up, for a rent that ends a whole period from then", async () => {
        const renter = await arrive("Renter", 2 * FEE);
        await ask(renter, kiosk1.objectId, FEE);
        const rentedUntil = renter.socketUserContext.homeRent!.rentEndTime;

        expect(await ask(renter, kiosk1.objectId, FEE)).toEqual({outcome: Rented, dollars: 0});
        expect(renter.socketUserContext.homeRent!.rentEndTime).toBe(rentedUntil);
        expect(rentOf(hub, kiosk1).rentEndTime).toBe(rentedUntil);
        expect(dollarsOf(renter)).toBe(FEE);
        expect(DBHomeRentUtil.saveRent).toHaveBeenCalledTimes(1);

        vi.setSystemTime(Date.now() + Math.ceil(HOME_RENT_PERIOD_MS / 2));
        const now = Date.now();
        const price = HomeUtil.getPrice(FEE, rentedUntil, now);
        const homeRent = {roomID: HUB_ID, zoneName: "Home 1", rentEndTime: now + HOME_RENT_PERIOD_MS};
        expect(await ask(renter, kiosk1.objectId, price)).toEqual({outcome: Rented, dollars: price});
        expect(dollarsOf(renter)).toBe(FEE - price);
        expect(renter.socketUserContext.homeRent).toEqual(homeRent);
        expect(rentOf(hub, kiosk1)).toEqual({renterUserName: "Renter", rentEndTime: homeRent.rentEndTime});
        expect(DBHomeRentUtil.saveRent).toHaveBeenCalledTimes(2);
        expect(DBHomeRentUtil.saveRent).toHaveBeenLastCalledWith(renter.user.id, homeRent, -price,
            {...homeRent, rentEndTime: rentedUntil});
        expect((await DBUserUtil.findUserById(renter.user.id))!.homeRent).toEqual(homeRent);
        expect(mayBuild(renter, hub, IN_HOME_1A)).toBe(true);
    });

    // Needs the second dollar of an extension to come due before the rent is over.
    it.skipIf(FEE < 3)("costs what its renter was shown a moment ago, though it costs more by now, and is refused at "
        + "a price shown longer ago than that", async () => {
        const renter = await arrive("Renter", 3 * FEE);
        // The first moment an extension costs two dollars, counted from when the rent began or was last extended.
        const twoDollarsIn = Math.ceil(2 * HOME_RENT_PERIOD_MS / FEE);
        await ask(renter, kiosk1.objectId, FEE);
        const rentedAt = Date.now();
        const rentedUntil = renter.socketUserContext.homeRent!.rentEndTime;
        const shown = HomeUtil.getPrice(FEE, rentedUntil, rentedAt + twoDollarsIn - 1);
        expect(HomeUtil.getPrice(FEE, rentedUntil, rentedAt + twoDollarsIn)).toBe(shown + 1);

        // Shown a millisecond before it went up, and asked that long ago at the most.
        vi.setSystemTime(rentedAt + twoDollarsIn - 1 + SHOWN_PRICE_MAX_AGE_MS);
        expect(await ask(renter, kiosk1.objectId, shown)).toEqual({outcome: Rented, dollars: shown});
        expect(dollarsOf(renter)).toBe(2 * FEE - shown);
        const extendedAt = Date.now();
        expect(renter.socketUserContext.homeRent!.rentEndTime).toBe(extendedAt + HOME_RENT_PERIOD_MS);

        // The same, a millisecond later still.
        vi.setSystemTime(extendedAt + twoDollarsIn + SHOWN_PRICE_MAX_AGE_MS);
        expect(await ask(renter, kiosk1.objectId, shown)).toEqual({outcome: PriceChanged, dollars: 0});
        expect(dollarsOf(renter)).toBe(2 * FEE - shown);
        expect(renter.socketUserContext.homeRent!.rentEndTime).toBe(extendedAt + HOME_RENT_PERIOD_MS);
    });

    it("is nobody's to ask for but the renter's", async () => {
        const renter = await arrive("Renter", FEE);
        const neighbor = await arrive("Neighbor", FEE);
        await ask(renter, kiosk1.objectId, FEE);
        vi.setSystemTime(Date.now() + Math.ceil(HOME_RENT_PERIOD_MS / 2));

        expect(await ask(neighbor, kiosk1.objectId, FEE)).toEqual({outcome: Unavailable, dollars: 0});
        expect(dollarsOf(neighbor)).toBe(FEE);
        expect(rentOf(hub, kiosk1)).toEqual({renterUserName: "Renter",
            rentEndTime: renter.socketUserContext.homeRent!.rentEndTime});
    });
});

// ─── Ending early ───────────────────────────────────────────────────────────

describe("ending a rent early", () => {
    it("ends it at once and pays back what is left of it, at any kiosk of the home: by their row, by the kiosks, and "
        + "by what everyone in the room is told, the renter before their answer; what was built stays", async () => {
        const second = addKiosk(hub, {zoneName: "Home 1"});
        const renter = await arrive("Renter", FEE);
        const onlooker = await arrive("Onlooker");
        await ask(renter, kiosk1.objectId, FEE);
        const homeRent = renter.socketUserContext.homeRent!;
        expect(placeBlock(renter, hub, IN_HOME_1A)).toBe(true);
        const toldOfTheKiosk = (user: ConnectedUser) => (getPendingSignals(user, "setObjectMetadataSignal") as
            SetObjectMetadataSignal[]).filter(signal => signal.objectId == kiosk1.objectId).length;
        const toldBefore = [toldOfTheKiosk(renter), toldOfTheKiosk(onlooker)];
        vi.setSystemTime(Date.now() + Math.ceil(HOME_RENT_PERIOD_MS / 3));
        const refund = HomeUtil.getRefund(FEE, homeRent.rentEndTime, Date.now());

        expect(await askToEnd(renter, second.objectId)).toEqual({outcome: Terminated, dollars: refund});

        expect(dollarsOf(renter)).toBe(refund);
        expect(renter.socketUserContext.homeRent).toEqual(NO_HOME_RENT);
        expect(DBHomeRentUtil.saveRent).toHaveBeenLastCalledWith(renter.user.id, NO_HOME_RENT, refund, homeRent);
        const row = (await DBUserUtil.findUserById(renter.user.id))!;
        expect([row.homeRent, row.inventory[DOLLAR]]).toEqual([NO_HOME_RENT, refund]);
        expect([rentOf(hub, kiosk1), rentOf(hub, second)]).toEqual([NO_RENT, NO_RENT]);
        expect([toldOfTheKiosk(renter), toldOfTheKiosk(onlooker)]).toEqual([toldBefore[0] + 1, toldBefore[1] + 1]);
        expect(getPendingSignals(onlooker, "rentHomeResultSignal")).toEqual([]);
        const order: number[] = (renter.socketUserContext as any).pendingSignalsToUser.runs
            .map((run: {typeIndex: number}) => run.typeIndex);
        const answered = order.lastIndexOf(SignalTypeConfigMap.getIndexByType("rentHomeResultSignal"));
        for (const signalType of ["setObjectMetadataSignal", "inventorySignal"])
        {
            const told = order.lastIndexOf(SignalTypeConfigMap.getIndexByType(signalType));
            expect(told, signalType).toBeGreaterThanOrEqual(0);
            expect(told, signalType).toBeLessThan(answered);
        }

        expect(mayBuild(renter, hub, IN_HOME_1B)).toBe(false);
        expect(removeBlock(renter, hub, IN_HOME_1A)).toBe(false);
        expect(blockIsThere(hub, IN_HOME_1A)).toBe(true);
        // For rent to anyone, them included.
        await giveDollars(renter, FEE);
        expect(await ask(renter, kiosk2.objectId, FEE)).toEqual({outcome: Rented, dollars: FEE});
    });

    // Needs an extension halfway through the period, at the highest fee, to cost a dollar, and that fee to be another.
    it.skipIf(MAX_HOME_RENT_DOLLARS < 2 || MAX_HOME_RENT_DOLLARS <= FEE)("pays back at the fee the rent was paid at, "
        + "through an extension at another, whatever its kiosk asks by then", async () => {
        const admin = await arrive("Admin", 0, UserTypeEnumMap.Admin);
        const renter = await arrive("Renter", FEE + MAX_HOME_RENT_DOLLARS);
        await ask(renter, kiosk1.objectId, FEE);
        expect(setTerms(admin, kiosk1, ZoneRentStateUtil.encodeTerms("Home 1", MAX_HOME_RENT_DOLLARS))).toBe(true);
        vi.setSystemTime(Date.now() + Math.ceil(HOME_RENT_PERIOD_MS / 2));
        const price = priceShown(kiosk1);
        expect(await ask(renter, kiosk1.objectId, price)).toEqual({outcome: Rented, dollars: price});
        expect(ZoneRentStateUtil.getObjectState(kiosk1).paidFee).toBe(FEE);

        vi.setSystemTime(Date.now() + Math.ceil(HOME_RENT_PERIOD_MS / 4));
        const dollarsBefore = dollarsOf(renter);
        const refund = HomeUtil.getRefund(FEE, renter.socketUserContext.homeRent!.rentEndTime, Date.now());
        expect(await askToEnd(renter, kiosk1.objectId)).toEqual({outcome: Terminated, dollars: refund});
        expect(dollarsOf(renter)).toBe(dollarsBefore + refund);
    });

    it("is refused, paying nothing, for a home someone else rents or nobody does, at what is no kiosk, and in a room "
        + "the asker isn't in", async () => {
        const other = harness.seedHub(OTHER_HUB_ID);
        addHomeZone(other, "Home 9", HOME_1A);
        const kiosk9 = addKiosk(other, {zoneName: "Home 9"});
        await harness.loadRoom(OTHER_HUB_ID);
        const renter = await arrive("Renter", FEE);
        const neighbor = await arrive("Neighbor", FEE);
        await ask(renter, kiosk1.objectId, FEE);
        const zone = addHomeZone(hub, "Home 3", {rowMin: 34, rowMax: 36, colMin: 18, colMax: 20});
        const unavailable = {outcome: Unavailable, dollars: 0};

        expect(await askToEnd(neighbor, kiosk1.objectId)).toEqual(unavailable);
        for (const user of [renter, neighbor])
            expect(await askToEnd(user, kiosk2.objectId)).toEqual(unavailable);
        expect(await askToEnd(renter, zone.objectId)).toEqual(unavailable);
        expect(await askToEnd(renter, "nothing-by-this-id")).toEqual(unavailable);
        expect(await askToEnd(renter, kiosk1.objectId, OTHER_HUB_ID)).toEqual(unavailable);
        expect(await askToEnd(renter, kiosk9.objectId, OTHER_HUB_ID)).toEqual(unavailable);

        expect([dollarsOf(renter), dollarsOf(neighbor)]).toEqual([0, FEE]);
        expect(rentOf(hub, kiosk1).renterUserName).toBe("Renter");
        expect(renter.socketUserContext.homeRent!.roomID).toBe(HUB_ID);
        expect(DBHomeRentUtil.saveRent).toHaveBeenCalledTimes(1);
    });

    it("pays back only the rent their row holds: one given up, then put back with a kiosk as an undo does, is let go "
        + "with nothing paid", async () => {
        const admin = await arrive("Admin", 0, UserTypeEnumMap.Admin);
        const renter = await arrive("Renter", FEE);
        await ask(renter, kiosk1.objectId, FEE);
        const asRented = makeWallKiosk(admin.user, ZoneRentStateUtil.getObjectState(kiosk1), kiosk1.objectId);
        vi.setSystemTime(Date.now() + MINUTE_IN_MS);
        expect((await askToEnd(renter, kiosk1.objectId)).outcome).toBe(Terminated);
        const dollarsAfter = dollarsOf(renter);
        expect(takeDown(admin, kiosk1)).toBe(true);
        expect(ServerObjectManager.onAddObjectSignalReceived(admin.socketUserContext, asRented)).toBe(true);
        expect(rentKeptBy(hub.objectById[kiosk1.objectId]).renterUserName).toBe("Renter");

        expect(await askToEnd(renter, kiosk1.objectId)).toEqual({outcome: Unavailable, dollars: 0});
        expect(dollarsOf(renter)).toBe(dollarsAfter);
        expect(rentKeptBy(hub.objectById[kiosk1.objectId])).toEqual(NO_RENT);
        expect(mayBuild(renter, hub, IN_HOME_1A)).toBe(false);
        expect(DBHomeRentUtil.saveRent).toHaveBeenCalledTimes(2);
    });

    it("leaves the rent as it was, paying nothing, where the ending can't be written", async () => {
        const renter = await arrive("Renter", FEE);
        await ask(renter, kiosk1.objectId, FEE);
        const kept = ZoneRentStateUtil.getObjectState(kiosk1);
        const homeRent = {...renter.socketUserContext.homeRent!};
        vi.setSystemTime(Date.now() + MINUTE_IN_MS);
        vi.mocked(DBHomeRentUtil.saveRent).mockResolvedValueOnce(false);

        expect(await askToEnd(renter, kiosk1.objectId)).toEqual({outcome: Failed, dollars: 0});

        expect(dollarsOf(renter)).toBe(0);
        expect(renter.socketUserContext.homeRent).toEqual(homeRent);
        expect(ZoneRentStateUtil.getObjectState(kiosk1)).toEqual(kept);
        expect(mayBuild(renter, hub, IN_HOME_1A)).toBe(true);
        expect((await askToEnd(renter, kiosk1.objectId)).outcome).toBe(Terminated);
    });

    it("is paid back once for an asking that arrives twice", async () => {
        const renter = await arrive("Renter", FEE);
        await ask(renter, kiosk1.objectId, FEE);
        vi.setSystemTime(Date.now() + MINUTE_IN_MS);
        const refund = HomeUtil.getRefund(FEE, renter.socketUserContext.homeRent!.rentEndTime, Date.now());
        const send = () => {
            delete renter.socketUserContext.signalThrottleTimestamps.terminateRentSignal;
            return dispatchAs(renter, "terminateRentSignal", new TerminateRentSignal(HUB_ID, kiosk1.objectId));
        };

        await Promise.all([send(), send()]);

        const answers = (getPendingSignals(renter, "rentHomeResultSignal") as RentHomeResultSignal[]).slice(-2)
            .map(({outcome, dollars}) => ({outcome, dollars}));
        expect(answers).toEqual([{outcome: Terminated, dollars: refund}, {outcome: Unavailable, dollars: 0}]);
        expect(dollarsOf(renter)).toBe(refund);
        expect(DBHomeRentUtil.saveRent).toHaveBeenCalledTimes(2);
    });

    it("never pays: no round of renting, extending and ending, at any times and whatever the kiosk asks meanwhile, "
        + "leaves its renter with more dollars than they had", async () => {
        const renter = await arrive("Renter");
        const startDollars = 3 * MAX_HOME_RENT_DOLLARS;
        const step = fc.record({
            action: fc.constantFrom("rent", "end", "fee"),
            wait: fc.integer({min: 0, max: HOME_RENT_PERIOD_MS}),
            fee: fc.integer({min: MIN_HOME_RENT_DOLLARS, max: MAX_HOME_RENT_DOLLARS}),
        });
        await fc.assert(fc.asyncProperty(fc.array(step, {maxLength: 8}), async (steps) => {
            renter.socketUserContext.inventory[DOLLAR] = 0;
            await giveDollars(renter, startDollars);
            for (const {action, wait, fee} of steps)
            {
                vi.setSystemTime(Date.now() + wait);
                if (action == "fee")
                    ServerObjectManager.setObjectMetadataAsServer(hub, kiosk1, ZONE_RENT,
                        ZoneRentStateUtil.encodeTerms("Home 1", fee));
                else if (action == "rent")
                    await ask(renter, kiosk1.objectId, priceShown(kiosk1));
                else
                    await askToEnd(renter, kiosk1.objectId);
            }
            // What is left of a rent still under way, paid back too.
            if (rentOf(hub, kiosk1).renterUserName == renter.user.userName)
                await askToEnd(renter, kiosk1.objectId);
            expect(dollarsOf(renter)).toBeLessThanOrEqual(startDollars);
            HomeRentServerUtil.endAllExpiredRents();
            expect(rentOf(hub, kiosk1)).toEqual(NO_RENT);
        }), {numRuns: 40});
    });
});

// ─── The end of a rent ──────────────────────────────────────────────────────

describe("a rent that is over", () => {
    it("ends at its time, to the moment: the home is for rent again, everyone is told, and its former renter builds "
        + "there no more, nor takes away what they built", async () => {
        const renter = await arrive("Renter", FEE);
        const next = await arrive("Next", FEE);
        await ask(renter, kiosk1.objectId, FEE);
        const {rentEndTime} = renter.socketUserContext.homeRent!;
        expect(placeBlock(renter, hub, IN_HOME_1A)).toBe(true);
        const toldOfTheKiosk = (user: ConnectedUser) => (getPendingSignals(user, "setObjectMetadataSignal") as
            SetObjectMetadataSignal[]).filter(signal => signal.objectId == kiosk1.objectId).length;
        const [renterTold, nextTold] = [toldOfTheKiosk(renter), toldOfTheKiosk(next)];

        vi.setSystemTime(rentEndTime - 1);
        HomeRentServerUtil.endAllExpiredRents();
        expect(rentOf(hub, kiosk1)).toEqual({renterUserName: "Renter", rentEndTime});
        expect(mayBuild(renter, hub, IN_HOME_1B)).toBe(true);
        expect(await ask(next, kiosk1.objectId, FEE)).toEqual({outcome: Unavailable, dollars: 0});
        expect([toldOfTheKiosk(renter), toldOfTheKiosk(next)]).toEqual([renterTold, nextTold]);

        vi.setSystemTime(rentEndTime);
        HomeRentServerUtil.endAllExpiredRents();
        expect(rentKeptBy(kiosk1)).toEqual(NO_RENT);
        expect([toldOfTheKiosk(renter), toldOfTheKiosk(next)]).toEqual([renterTold + 1, nextTold + 1]);
        expect(mayBuild(renter, hub, IN_HOME_1B)).toBe(false);
        expect(removeBlock(renter, hub, IN_HOME_1A)).toBe(false);
        expect(blockIsThere(hub, IN_HOME_1A)).toBe(true);

        // Ended once, and for rent to whoever comes next, with what was built in it.
        HomeRentServerUtil.endAllExpiredRents();
        expect([toldOfTheKiosk(renter), toldOfTheKiosk(next)]).toEqual([renterTold + 1, nextTold + 1]);
        expect(await ask(next, kiosk1.objectId, FEE)).toEqual({outcome: Rented, dollars: FEE});
        expect(removeBlock(next, hub, IN_HOME_1A)).toBe(true);
    });

    it("is ended as its room is read, where it ran out with nobody there", async () => {
        const other = harness.seedHub(OTHER_HUB_ID);
        addHomeZone(other, "Home 8", HOME_1A);
        addHomeZone(other, "Home 9", HOME_2);
        const rentEndTime = Date.now() + HOME_RENT_PERIOD_MS;
        const over = addKiosk(other, {zoneName: "Home 8", renterUserName: "Gone", rentEndTime: Date.now()});
        const underWay = addKiosk(other, {zoneName: "Home 9", renterUserName: "Staying", rentEndTime});

        await harness.loadRoom(OTHER_HUB_ID);

        const room = ServerRoomManager.roomRuntimeMemories[OTHER_HUB_ID].room;
        expect(rentKeptBy(room.objectById[over.objectId])).toEqual(NO_RENT);
        expect(rentKeptBy(room.objectById[underWay.objectId])).toEqual({renterUserName: "Staying", rentEndTime});
    });

    it("leaves its former renter free to rent again, the same home or another, at the whole fee", async () => {
        const renter = await arrive("Renter", 2 * FEE);
        await ask(renter, kiosk1.objectId, FEE);
        vi.setSystemTime(renter.socketUserContext.homeRent!.rentEndTime);
        HomeRentServerUtil.endAllExpiredRents();

        expect(await ask(renter, kiosk2.objectId, FEE)).toEqual({outcome: Rented, dollars: FEE});
        expect(renter.socketUserContext.homeRent).toEqual({roomID: HUB_ID, zoneName: "Home 2",
            rentEndTime: Date.now() + HOME_RENT_PERIOD_MS});
        expect(mayBuild(renter, hub, IN_HOME_2)).toBe(true);
        expect(mayBuild(renter, hub, IN_HOME_1A)).toBe(false);
    });
});

// ─── The kiosks of one home ─────────────────────────────────────────────────

describe("a home's kiosks", () => {
    it("all show the one rent, whichever of them keeps it: taking down the one that does hands it to another, and "
        + "taking down the last ends it, with nothing paid back", async () => {
        const second = addKiosk(hub, {zoneName: "Home 1"});
        const renter = await arrive("Renter", FEE);
        const neighbor = await arrive("Neighbor", FEE);
        const admin = await arrive("Admin", 0, UserTypeEnumMap.Admin);
        await ask(renter, kiosk1.objectId, FEE);
        const rent = {renterUserName: "Renter", rentEndTime: renter.socketUserContext.homeRent!.rentEndTime};

        expect([rentOf(hub, kiosk1), rentOf(hub, second)]).toEqual([rent, rent]);
        expect([rentKeptBy(kiosk1), rentKeptBy(second)]).toEqual([rent, NO_RENT]);
        expect(await ask(neighbor, second.objectId, FEE)).toEqual({outcome: Unavailable, dollars: 0});

        expect(takeDown(admin, kiosk1)).toBe(true);
        expect(hub.objectById[kiosk1.objectId]).toBeUndefined();
        expect(rentKeptBy(second)).toEqual(rent);
        expect(mayBuild(renter, hub, IN_HOME_1A)).toBe(true);
        expect(await ask(neighbor, second.objectId, FEE)).toEqual({outcome: Unavailable, dollars: 0});

        expect(takeDown(admin, second)).toBe(true);
        expect(mayBuild(renter, hub, IN_HOME_1A)).toBe(false);
        expect(dollarsOf(renter)).toBe(0);

        // Theirs no longer, so that another home may be.
        await giveDollars(renter, FEE);
        expect(await ask(renter, kiosk2.objectId, FEE)).toEqual({outcome: Rented, dollars: FEE});
    });

    it("give a home back to its renter where the last of them is put back as it was taken down, as an undo does",
        async () => {
        const admin = await arrive("Admin", 0, UserTypeEnumMap.Admin);
        const renter = await arrive("Renter", FEE);
        addHomeZone(hub, "Home 3", {rowMin: 34, rowMax: 36, colMin: 18, colMax: 20});
        const kiosk3 = makeWallKiosk(admin.user, {zoneName: "Home 3"});
        expect(ServerObjectManager.onAddObjectSignalReceived(admin.socketUserContext, kiosk3)).toBe(true);
        await ask(renter, kiosk3.objectId, FEE);
        const rent = rentKeptBy(hub.objectById[kiosk3.objectId]);
        expect(rent.renterUserName).toBe("Renter");
        const asTakenDown = makeWallKiosk(admin.user, ZoneRentStateUtil.getObjectState(hub.objectById[kiosk3.objectId]),
            kiosk3.objectId);

        expect(takeDown(admin, kiosk3)).toBe(true);
        expect(mayBuild(renter, hub, {row: 35, col: 19})).toBe(false);
        expect(ServerObjectManager.onAddObjectSignalReceived(admin.socketUserContext, asTakenDown)).toBe(true);

        expect(rentKeptBy(hub.objectById[kiosk3.objectId])).toEqual(rent);
        HomeRentServerUtil.endAllExpiredRents();
        expect(rentKeptBy(hub.objectById[kiosk3.objectId])).toEqual(rent);
        expect(mayBuild(renter, hub, {row: 35, col: 19})).toBe(true);
        // Still the one home they rent.
        await giveDollars(renter, FEE);
        expect(await ask(renter, kiosk2.objectId, FEE)).toEqual({outcome: RentsAnother, dollars: 0});
    });

    it("let go of a rent put back with one of them once its renter has paid for another home since: as they next "
        + "come into the room, or ask at a kiosk", async () => {
        harness.seedHub(OTHER_HUB_ID);
        const admin = await arrive("Admin", 0, UserTypeEnumMap.Admin);
        const renter = await arrive("Renter", 2 * FEE);
        await ask(renter, kiosk1.objectId, FEE);
        const asTakenDown = makeWallKiosk(admin.user, ZoneRentStateUtil.getObjectState(kiosk1), kiosk1.objectId);
        expect(takeDown(admin, kiosk1)).toBe(true);
        vi.setSystemTime(Date.now() + MINUTE_IN_MS);
        expect(await ask(renter, kiosk2.objectId, FEE)).toEqual({outcome: Rented, dollars: FEE});
        const rent = rentKeptBy(kiosk2);

        const putBack = (): AddObjectSignal => {
            const kiosk = makeWallKiosk(admin.user, ZoneRentStateUtil.getObjectState(asTakenDown), kiosk1.objectId);
            expect(ServerObjectManager.onAddObjectSignalReceived(admin.socketUserContext, kiosk)).toBe(true);
            expect(rentKeptBy(hub.objectById[kiosk1.objectId]).renterUserName).toBe("Renter");
            return hub.objectById[kiosk1.objectId];
        };

        // As they come back into the room.
        let old = putBack();
        await harness.joinRoom(renter, OTHER_HUB_ID);
        await harness.joinRoom(renter, HUB_ID);
        expect(rentKeptBy(old)).toEqual(NO_RENT);
        expect(rentKeptBy(kiosk2)).toEqual(rent);
        expect(mayBuild(renter, hub, IN_HOME_1A)).toBe(false);
        expect(mayBuild(renter, hub, IN_HOME_2)).toBe(true);

        // As they ask at a kiosk.
        expect(takeDown(admin, old)).toBe(true);
        old = putBack();
        expect(await ask(renter, kiosk2.objectId, FEE)).toEqual({outcome: Rented, dollars: 0});
        expect(rentKeptBy(old)).toEqual(NO_RENT);
        expect(rentKeptBy(kiosk2)).toEqual(rent);
    });

    it("keep one rent between them, the one that ends last, where two of them come to name different renters", async () => {
        const admin = await arrive("Admin", 0, UserTypeEnumMap.Admin);
        const first = await arrive("First", 2 * FEE);
        const second = await arrive("Second", FEE);
        await ask(first, kiosk1.objectId, FEE);
        const asTakenDown = makeWallKiosk(admin.user, ZoneRentStateUtil.getObjectState(kiosk1), kiosk1.objectId);
        expect(takeDown(admin, kiosk1)).toBe(true);
        const newKiosk = addKiosk(hub, {zoneName: "Home 1"});
        vi.setSystemTime(Date.now() + MINUTE_IN_MS);
        expect(await ask(second, newKiosk.objectId, FEE)).toEqual({outcome: Rented, dollars: FEE});
        const rent = rentKeptBy(newKiosk);

        expect(ServerObjectManager.onAddObjectSignalReceived(admin.socketUserContext, asTakenDown)).toBe(true);
        const old = hub.objectById[kiosk1.objectId];
        expect(rentKeptBy(old).renterUserName).toBe("First");

        // Both show the later rent at once, and the home is its renter's alone.
        expect([rentOf(hub, old), rentOf(hub, newKiosk)]).toEqual([rent, rent]);
        expect(mayBuild(first, hub, IN_HOME_1A)).toBe(false);
        expect(mayBuild(second, hub, IN_HOME_1A)).toBe(true);

        HomeRentServerUtil.endAllExpiredRents();
        expect(rentKeptBy(old)).toEqual(NO_RENT);
        expect(rentKeptBy(newKiosk)).toEqual(rent);
        // So the one who lost it may rent another.
        expect(await ask(first, kiosk2.objectId, FEE)).toEqual({outcome: Rented, dollars: FEE});
    });

    it("carry the rent they keep to another home as an admin renames theirs, and keep it, and the fee it was paid at, "
        + "through any other change of their terms, held within bounds", async () => {
        const admin = await arrive("Admin", 0, UserTypeEnumMap.Admin);
        const renter = await arrive("Renter", FEE);
        await ask(renter, kiosk1.objectId, FEE);
        const rent = {renterUserName: "Renter", rentEndTime: renter.socketUserContext.homeRent!.rentEndTime,
            paidFee: FEE};
        expect(takeDown(admin, kiosk2)).toBe(true);

        expect(setTerms(admin, kiosk1, rawTerms("Home 1", MAX_HOME_RENT_DOLLARS + 1))).toBe(true);
        expect(ZoneRentStateUtil.getObjectState(kiosk1)).toEqual(
            {zoneName: "Home 1", monthlyFee: MAX_HOME_RENT_DOLLARS, ...rent});
        expect(setTerms(admin, kiosk1, rawTerms("Home 1", MIN_HOME_RENT_DOLLARS - 1))).toBe(true);
        expect(ZoneRentStateUtil.getObjectState(kiosk1)).toEqual(
            {zoneName: "Home 1", monthlyFee: MIN_HOME_RENT_DOLLARS, ...rent});
        expect(setTerms(admin, kiosk1, rawTerms("Home 1", MIN_HOME_RENT_DOLLARS + 0.9))).toBe(true);
        expect(ZoneRentStateUtil.getObjectState(kiosk1).monthlyFee).toBe(MIN_HOME_RENT_DOLLARS);

        // Who rents it, and at what, stays the server's to say, for an admin too.
        expect(setTerms(admin, kiosk1, ZoneRentStateUtil.encodeRent("Admin", rent.rentEndTime, FEE))).toBe(false);
        expect(setTerms(admin, kiosk1, ZoneRentStateUtil.encodeRent(rent.renterUserName, rent.rentEndTime,
            MAX_HOME_RENT_DOLLARS))).toBe(false);
        expect(setTerms(admin, kiosk1, ZoneRentStateUtil.encodeRent("", 0, 0))).toBe(false);
        expect(rentKeptBy(kiosk1)).toEqual({renterUserName: rent.renterUserName, rentEndTime: rent.rentEndTime});
        expect(ZoneRentStateUtil.getObjectState(kiosk1).paidFee).toBe(FEE);

        expect(setTerms(admin, kiosk1, rawTerms("  Home 2  ", FEE))).toBe(true);
        expect(ZoneRentStateUtil.getObjectState(kiosk1)).toEqual({zoneName: "Home 2", monthlyFee: FEE, ...rent});
        HomeRentServerUtil.endAllExpiredRents();
        expect(ZoneRentStateUtil.getObjectState(kiosk1)).toEqual({zoneName: "Home 2", monthlyFee: FEE, ...rent});
        expect(mayBuild(renter, hub, IN_HOME_2)).toBe(true);
        expect(mayBuild(renter, hub, IN_HOME_1A)).toBe(false);

        // The one home they rent still, under its new name, wherever they ask for another.
        const other = harness.seedHub(OTHER_HUB_ID);
        addHomeZone(other, "Home 9", HOME_1A);
        const kiosk9 = addKiosk(other, {zoneName: "Home 9"});
        await giveDollars(renter, FEE);
        await harness.joinRoom(renter, OTHER_HUB_ID);
        expect(await ask(renter, kiosk9.objectId, FEE, OTHER_HUB_ID)).toEqual({outcome: RentsAnother, dollars: 0});
    });
});

// ─── The renter's row ───────────────────────────────────────────────────────

describe("what a renter has paid for", () => {
    // A kiosk as the room was last stored, the server having stopped before it was told of the rent.
    function forget(kiosk: AddObjectSignal): void
    {
        ServerObjectManager.setObjectMetadataAsServer(hub, kiosk, ZONE_RENT, ZoneRentStateUtil.encodeRent("", 0, 0));
        expect(rentKeptBy(kiosk)).toEqual(NO_RENT);
    }

    async function leaveAndComeBack(user: ConnectedUser): Promise<void>
    {
        await harness.joinRoom(user, OTHER_HUB_ID);
        await harness.joinRoom(user, HUB_ID);
    }

    beforeEach(() => {
        harness.seedHub(OTHER_HUB_ID);
    });

    it("is shown again by its kiosk as they come into the room, where the kiosk no longer says so", async () => {
        const renter = await arrive("Renter", FEE);
        const neighbor = await arrive("Neighbor");
        await ask(renter, kiosk1.objectId, FEE);
        const rent = rentKeptBy(kiosk1);
        forget(kiosk1);
        expect(mayBuild(renter, hub, IN_HOME_1A)).toBe(false);

        await leaveAndComeBack(neighbor);
        expect(rentKeptBy(kiosk1)).toEqual(NO_RENT);
        await leaveAndComeBack(renter);
        expect(rentKeptBy(kiosk1)).toEqual(rent);
        expect(mayBuild(renter, hub, IN_HOME_1A)).toBe(true);
    });

    it("is shown again at a kiosk put up anew for their home, and as they sign in again", async () => {
        const admin = await arrive("Admin", 0, UserTypeEnumMap.Admin);
        const renter = await arrive("Renter", FEE);
        await ask(renter, kiosk1.objectId, FEE);
        const rent = rentKeptBy(kiosk1);
        hub.objectGroup.removeObject(kiosk1.objectId);
        const anew = makeWallKiosk(admin.user, {zoneName: "Home 1"});
        expect(ServerObjectManager.onAddObjectSignalReceived(admin.socketUserContext, anew)).toBe(true);
        expect(rentKeptBy(hub.objectById[anew.objectId])).toEqual(NO_RENT);

        await harness.disconnectUser(renter);
        const back = harness.reconnectUser(renter);
        expect(back.socketUserContext.homeRent).toEqual({roomID: HUB_ID, zoneName: "Home 1", rentEndTime: rent.rentEndTime});
        await harness.joinRoom(back, HUB_ID);
        expect(rentKeptBy(hub.objectById[anew.objectId])).toEqual(rent);
    });

    // Needs an extension halfway through the period, at the highest fee, to cost a dollar, and that fee to be another.
    it.skipIf(MAX_HOME_RENT_DOLLARS < 2 || MAX_HOME_RENT_DOLLARS <= FEE)("is shown again with the fee its rent was paid "
        + "at, where the kiosk lost an extension, whatever the kiosk asks by now", async () => {
        const admin = await arrive("Admin", 0, UserTypeEnumMap.Admin);
        const renter = await arrive("Renter", FEE + MAX_HOME_RENT_DOLLARS);
        await ask(renter, kiosk1.objectId, FEE);
        const asFirstRented = ZoneRentStateUtil.getObjectState(kiosk1);
        expect(setTerms(admin, kiosk1, ZoneRentStateUtil.encodeTerms("Home 1", MAX_HOME_RENT_DOLLARS))).toBe(true);
        vi.setSystemTime(Date.now() + Math.ceil(HOME_RENT_PERIOD_MS / 2));
        expect((await ask(renter, kiosk1.objectId, priceShown(kiosk1))).dollars).toBeGreaterThan(0);
        const extended = rentKeptBy(kiosk1);

        // As the room was last stored: rented, not extended.
        ServerObjectManager.setObjectMetadataAsServer(hub, kiosk1, ZONE_RENT, ZoneRentStateUtil.encodeRent(
            asFirstRented.renterUserName, asFirstRented.rentEndTime, asFirstRented.paidFee));
        await leaveAndComeBack(renter);

        expect(rentKeptBy(kiosk1)).toEqual(extended);
        expect(ZoneRentStateUtil.getObjectState(kiosk1).paidFee).toBe(FEE);
    });

    it("is not shown where someone else rents their home by now, nor once their time is up", async () => {
        const renter = await arrive("Renter", FEE);
        await ask(renter, kiosk1.objectId, FEE);
        const {rentEndTime} = renter.socketUserContext.homeRent!;

        const theirs = {renterUserName: "Somebody", rentEndTime: rentEndTime - 1};
        ServerObjectManager.setObjectMetadataAsServer(hub, kiosk1, ZONE_RENT,
            ZoneRentStateUtil.encodeRent(theirs.renterUserName, theirs.rentEndTime, FEE));
        await leaveAndComeBack(renter);
        expect(rentKeptBy(kiosk1)).toEqual(theirs);

        forget(kiosk1);
        vi.setSystemTime(rentEndTime);
        await leaveAndComeBack(renter);
        expect(rentKeptBy(kiosk1)).toEqual(NO_RENT);
    });
});

// ─── Room files ─────────────────────────────────────────────────────────────

describe("a room file", () => {
    // A room's file as it is read back from its bytes.
    function readFileOf(room: Room): RoomFile
    {
        const bufferState = EncodingUtil.startEncoding();
        RoomFile.fromRoom(room).encode(bufferState);
        return RoomFile.decodeWithParams(new BufferState(new Uint8Array(EncodingUtil.endEncoding(bufferState))),
            room.id) as RoomFile;
    }

    it("takes a room's kiosks with their terms, and without whoever rents their homes", async () => {
        const renter = await arrive("Renter", FEE);
        await ask(renter, kiosk1.objectId, FEE);

        for (const inFile of [RoomFile.fromRoom(hub).objectGroup.objectById, readFileOf(hub).objectGroup.objectById])
        {
            expect(ZoneRentStateUtil.getObjectState(inFile[kiosk1.objectId])).toEqual(
                {zoneName: "Home 1", monthlyFee: FEE, ...NO_PAID_RENT});
            expect(ZoneRentStateUtil.getObjectState(inFile[kiosk2.objectId])).toEqual(
                {zoneName: "Home 2", monthlyFee: FEE, ...NO_PAID_RENT});
        }
        expect(rentKeptBy(kiosk1).renterUserName).toBe("Renter");
    });

    it("loaded over a room leaves whoever rents a home there renting it, at a kiosk of that home in the file, and ends "
        + "the rent of a home the file has no kiosk of", async () => {
        const first = await arrive("First", FEE);
        const second = await arrive("Second", FEE);
        const roomFile = readFileOf(hub);
        roomFile.objectGroup.removeObject(kiosk2.objectId);
        await ask(first, kiosk1.objectId, FEE);
        await ask(second, kiosk2.objectId, FEE);
        const rent = rentKeptBy(kiosk1);

        expect(await ServerRoomManager.loadRoomFile(HUB_ID, roomFile)).toBe(true);

        const room = ServerRoomManager.roomRuntimeMemories[HUB_ID].room;
        expect(rentKeptBy(room.objectById[kiosk1.objectId])).toEqual(rent);
        expect(room.objectById[kiosk2.objectId]).toBeUndefined();
        expect(mayBuild(first, room, IN_HOME_1A)).toBe(true);
        expect(mayBuild(second, room, IN_HOME_2)).toBe(false);
    });
});
