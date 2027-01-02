/**
 * Homes (see @docs/gameplay/home.md), through the real signal dispatch. That the dollars and the home are written as
 * one is the DB suite's, and what a kiosk shows and how a browser asks is home-kiosk.test.ts's.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fc from "fast-check";
import { harness, ConnectedUser } from "../helpers/serverHarness";
import { getPendingSignals } from "../helpers/invariants";
import { addHomeZone, addKiosk, makeKiosk, RENT_IS_EXTENDABLE } from "../helpers/home";
import { getLooks } from "../helpers/composition";
import { ZoneBlocks } from "../helpers/restrictedZone";
import DBHomeRentUtil from "../../../src/server/db/util/dbHomeRentUtil";
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import ServerObjectManager from "../../../src/server/object/serverObjectManager";
import HomeRentServerUtil from "../../../src/server/object/util/homeRentServerUtil";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import UserSignalDispatchUtil from "../../../src/server/user/util/userSignalDispatchUtil";
import ServerVoxelManager from "../../../src/server/voxel/serverVoxelManager";
import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import BufferState from "../../../src/shared/networking/types/bufferState";
import EncodableData from "../../../src/shared/networking/types/encodableData";
import EncodingUtil from "../../../src/shared/networking/util/encodingUtil";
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
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import ZoneRentStateUtil from "../../../src/shared/object/util/zoneRentStateUtil";
import Room from "../../../src/shared/room/types/room";
import RoomFile from "../../../src/shared/room/types/roomFile";
import { COLLISION_LAYER_MIN, DEFAULT_HOME_RENT_DOLLARS, HOME_RENT_EXTENSION_INTERVAL_MS, HOME_RENT_PERIOD_MS,
    INITIAL_MULTI_PLAYER_ENTRANCE_POS, MAX_HOMES_PER_USER, MAX_HOME_RENT_DOLLARS, MIN_HOME_RENT_DOLLARS,
    OBJECT_NAME_MAX_LENGTH, OBJECT_USER_NAME_MAX_LENGTH } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import AddVoxelBlockSignal from "../../../src/shared/voxel/types/update/addVoxelBlockSignal";
import RemoveVoxelBlockSignal from "../../../src/shared/voxel/types/update/removeVoxelBlockSignal";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";

const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const OTHER_HUB_ID = "hubBBBBBBBBBBBBBBBBB";
const DOLLAR = InventoryItemTypeEnumMap.Dollar;
const ZONE_RENT = ObjectMetadataKeyEnumMap.ZoneRent;
const COLORS = ObjectMetadataKeyEnumMap.ZoneRentColors;
// What a kiosk asks unless it is told otherwise.
const FEE = DEFAULT_HOME_RENT_DOLLARS;
const {Rented, Unavailable, TooManyHomes, TooFewDollars, PriceChanged, Failed, Terminated} = HomeRentOutcomeEnumMap;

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
    vi.mocked(DBHomeRentUtil.saveRents).mockClear();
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

// ─── The price ──────────────────────────────────────────────────────────────

describe("what a rent costs", () => {
    const now = 1_000_000_000_000;
    const nothing = {offer: "none", price: 0};
    const status = (state: Partial<HomeStatus>): HomeStatus => ({zoneName: "Home 1", exists: true, monthlyFee: FEE,
        renterUserName: "", rentEndTime: 0, ...state});
    const offered = (home: HomeStatus, user: User, at: number) => {
        const offer = HomeUtil.getOffer(home, user, at);
        return {offer, price: HomeUtil.getPrice(home, offer)};
    };

    it("is the monthly fee to anyone while nobody rents the home: nobody is offered one that someone else rents, nor one the "
        + "room has no zone of", () => {
        for (const user of [MEMBER, GUEST, ADMIN])
        {
            expect(offered(status({}), user, now)).toEqual({offer: "rent", price: FEE});
            expect(offered(status({exists: false}), user, now)).toEqual(nothing);
            expect(offered(status({renterUserName: "Somebody", rentEndTime: now + 1}), user, now)).toEqual(nothing);
        }
    });

    it.skipIf(!RENT_IS_EXTENDABLE)("is nothing to its renter, who alone may extend their rent, from an interval after it "
        + "began or was last extended until it is over", () => {
        const rentEndTime = now + HOME_RENT_PERIOD_MS;
        const extendableFrom = now + HOME_RENT_EXTENSION_INTERVAL_MS;
        const theirs = status({renterUserName: MEMBER.userName, rentEndTime});
        for (const at of [extendableFrom, rentEndTime - 1])
        {
            expect(offered(theirs, MEMBER, at)).toEqual({offer: "extend", price: 0});
            expect(offered(theirs, ADMIN, at)).toEqual(nothing);
            expect(offered({...theirs, exists: false}, MEMBER, at)).toEqual(nothing);
        }
        for (const at of [extendableFrom - 1, rentEndTime])
            expect(offered(theirs, MEMBER, at)).toEqual(nothing);
    });
});

// ─── What a kiosk keeps ─────────────────────────────────────────────────────

describe("what a kiosk keeps", () => {
    const anyState = fc.record({
        zoneName: fc.string({maxLength: OBJECT_NAME_MAX_LENGTH}),
        monthlyFee: fc.integer({min: MIN_HOME_RENT_DOLLARS, max: MAX_HOME_RENT_DOLLARS}),
        renterUserName: fc.string({minLength: 1, maxLength: OBJECT_USER_NAME_MAX_LENGTH}),
        rentEndTime: fc.integer({min: 1, max: Number.MAX_SAFE_INTEGER}),
    }).map(state => ZoneRentStateUtil.decode(ZoneRentStateUtil.encode(state)));

    it("reads any text at all as a kiosk's: a fee an admin may ask, a home's name of one line, and a renter only "
        + "together with the time their rent ends", () => {
        const anyText = fc.oneof(fc.string(), fc.array(fc.oneof(fc.string(), fc.integer().map(String), fc.double().map(String)),
            {maxLength: 6}).map(lines => lines.join("\n")));
        fc.assert(fc.property(anyText, (text) => {
            const {zoneName, monthlyFee, renterUserName, rentEndTime} = ZoneRentStateUtil.decode(text);
            expect(Number.isInteger(monthlyFee)).toBe(true);
            expect(monthlyFee).toBeGreaterThanOrEqual(MIN_HOME_RENT_DOLLARS);
            expect(monthlyFee).toBeLessThanOrEqual(MAX_HOME_RENT_DOLLARS);
            expect(zoneName).toBe(zoneName.trim());
            expect(zoneName).not.toMatch(/\n/);
            expect([...zoneName].length).toBeLessThanOrEqual(OBJECT_NAME_MAX_LENGTH);
            expect(renterUserName.length > 0).toBe(rentEndTime > 0);
            expect(rentEndTime).toBeGreaterThanOrEqual(0);
        }));
        expect(ZoneRentStateUtil.decode("")).toEqual({zoneName: "", monthlyFee: DEFAULT_HOME_RENT_DOLLARS, ...NO_RENT});
    });

    it("reads a rent stored with the fee it was paid at on a fifth line, as each once was, and writes that no more", () => {
        const rentEndTime = Date.now() + HOME_RENT_PERIOD_MS;
        const stored = [`${FEE}`, "Home 1", `${rentEndTime}`, MEMBER.userName, `${FEE + 1}`].join("\n");
        const state = {zoneName: "Home 1", monthlyFee: FEE, renterUserName: MEMBER.userName, rentEndTime};
        expect(ZoneRentStateUtil.decode(stored)).toEqual(state);
        expect(ZoneRentStateUtil.merge(ZoneRentStateUtil.encodeTerms("Home 1", FEE), stored)).toBe(
            [`${FEE}`, "Home 1", `${rentEndTime}`, MEMBER.userName].join("\n"));
    });

    it("reads back what was written of it", () => {
        fc.assert(fc.property(anyState, (state) => {
            expect(ZoneRentStateUtil.decode(ZoneRentStateUtil.encode(state))).toEqual(state);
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

    it("answers to its look, its ink, the colors it glows in and its terms, and to nothing else: who rents its home is the "
        + "server's to say", () => {
        const canSet = (key: number, value: string) => ObjectUpdateUtil.canSetObjectMetadata(ADMIN, hub,
            new SetObjectMetadataSignal(HUB_ID, kiosk1.objectId, key, value));
        const rent = {renterUserName: ADMIN.userName, rentEndTime: Date.now() + HOME_RENT_PERIOD_MS};

        expect(canSet(ObjectMetadataKeyEnumMap.InstancedMeshComposition, getLooks("ZoneRent")[1].stored)).toBe(true);
        expect(canSet(ObjectMetadataKeyEnumMap.InstancedMeshComposition, getLooks("Label")[1].stored)).toBe(false);
        expect(canSet(ObjectMetadataKeyEnumMap.LabelColor, "3")).toBe(true);
        expect(canSet(COLORS, ZoneRentObjectTypeConfig.util.encodeColors(0, 1))).toBe(true);
        expect(canSet(ZONE_RENT, ZoneRentStateUtil.encodeTerms("Home 2", MAX_HOME_RENT_DOLLARS))).toBe(true);
        expect(canSet(ZONE_RENT, ZoneRentStateUtil.encodeRent(rent.renterUserName, rent.rentEndTime))).toBe(false);
        expect(canSet(ZONE_RENT, ZoneRentStateUtil.encode({zoneName: "Home 1", monthlyFee: FEE, ...rent}))).toBe(false);
        expect(canSet(ZONE_RENT, ZoneRentStateUtil.encodeRent("", 0))).toBe(false);

        expect(canSet(ObjectMetadataKeyEnumMap.Label, "Anything")).toBe(false);
        expect(canSet(ObjectMetadataKeyEnumMap.LabelFont, "")).toBe(false);
        expect(canSet(ObjectMetadataKeyEnumMap.ImagePath, "some/image")).toBe(false);
    });
});

// ─── Renting ────────────────────────────────────────────────────────────────

describe("renting a home", () => {
    it("takes its monthly fee and makes it theirs for a whole period: by their row, by its kiosk, and by what everyone "
        + "in the room is told", async () => {
        const renter = await arrive("Renter", FEE + 2);
        const onlooker = await arrive("Onlooker");
        const rent = {renterUserName: "Renter", rentEndTime: Date.now() + HOME_RENT_PERIOD_MS};
        const homeRent = {roomID: HUB_ID, zoneName: "Home 1", rentEndTime: rent.rentEndTime};

        expect(await ask(renter, kiosk1.objectId, FEE)).toEqual({outcome: Rented, dollars: FEE});

        expect(dollarsOf(renter)).toBe(2);
        expect(renter.socketUserContext.homeRents).toEqual([homeRent]);
        expect(DBHomeRentUtil.saveRents).toHaveBeenCalledTimes(1);
        // (Written over the rents they were known to have: none.)
        expect(DBHomeRentUtil.saveRents).toHaveBeenCalledWith(renter.user.id, [homeRent], -FEE, []);
        const row = (await DBUserUtil.findUserById(renter.user.id))!;
        expect(row.homeRents).toEqual([homeRent]);
        expect(row.inventory[DOLLAR]).toBe(2);
        expect(HomeUtil.getStatus(hub, kiosk1)).toEqual({zoneName: "Home 1", exists: true, monthlyFee: FEE, ...rent});
        expect(rentOf(hub, kiosk2)).toEqual(NO_RENT);

        // A browser holds the kiosk's terms already, and takes what it is told into them.
        for (const user of [renter, onlooker])
        {
            const told = (getPendingSignals(user, "setObjectMetadataSignal") as SetObjectMetadataSignal[])
                .filter(signal => signal.objectId == kiosk1.objectId && signal.metadataKey == ZONE_RENT);
            expect(told).toHaveLength(1);
            expect(ZoneRentStateUtil.decode(ZoneRentStateUtil.merge(told[0].metadataValue,
                ZoneRentStateUtil.encodeTerms("Home 1", FEE)))).toEqual({zoneName: "Home 1", monthlyFee: FEE, ...rent});
        }
        expect(getPendingSignals(onlooker, "rentHomeResultSignal")).toEqual([]);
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

    it("is refused a guest, who is to sign in first, and an AI agent, whatever they hold", async () => {
        for (const userType of [UserTypeEnumMap.Guest, UserTypeEnumMap.Agent])
        {
            const refused = await arrive(`Visitor-${userType}`, FEE, userType);
            expect(await ask(refused, kiosk1.objectId, FEE)).toEqual({outcome: Unavailable, dollars: 0});
            expect(dollarsOf(refused)).toBe(FEE);
        }
        expect(rentOf(hub, kiosk1)).toEqual(NO_RENT);
        expect(DBHomeRentUtil.saveRents).not.toHaveBeenCalled();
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
        expect(second.socketUserContext.homeRents).toEqual([]);
        expect(rentOf(hub, kiosk1).renterUserName).toBe("First");
        expect(rentKeptBy(label)).toEqual(NO_RENT);
        expect(rentOf(other, kiosk9)).toEqual(NO_RENT);
        expect(DBHomeRentUtil.saveRents).toHaveBeenCalledTimes(1);
    });

    it("is of so many homes at a time and no more, whatever rooms they are in, until one of them is theirs no longer",
        async () => {
        const other = harness.seedHub(OTHER_HUB_ID);
        const [spare, ...more] = Array.from({length: MAX_HOMES_PER_USER}, (_, i) => {
            addHomeZone(other, `Flat ${i}`, HOME_1A);
            return addKiosk(other, {zoneName: `Flat ${i}`}).objectId;
        });
        const renter = await arrive("Renter", (MAX_HOMES_PER_USER + 1) * FEE);
        const namesOfTheirs = () => renter.socketUserContext.homeRents.map(rent => rent.zoneName);
        const refused = {outcome: TooManyHomes, dollars: 0};
        await ask(renter, kiosk1.objectId, FEE);
        const {rentEndTime} = renter.socketUserContext.homeRents[0];

        // The others end later than the first.
        vi.setSystemTime(Date.now() + 1);
        await harness.joinRoom(renter, OTHER_HUB_ID);
        for (const kioskId of more)
            expect(await ask(renter, kioskId, FEE, OTHER_HUB_ID)).toEqual({outcome: Rented, dollars: FEE});
        const namesOfMore = more.map((_, i) => `Flat ${i + 1}`);
        expect(namesOfTheirs()).toEqual(["Home 1", ...namesOfMore]);

        expect(await ask(renter, spare, FEE, OTHER_HUB_ID)).toEqual(refused);
        await harness.joinRoom(renter, HUB_ID);
        expect(await ask(renter, kiosk2.objectId, FEE)).toEqual(refused);
        expect([dollarsOf(renter), namesOfTheirs()]).toEqual([FEE, ["Home 1", ...namesOfMore]]);

        vi.setSystemTime(rentEndTime);
        expect(await ask(renter, kiosk2.objectId, FEE)).toEqual({outcome: Rented, dollars: FEE});
        expect(namesOfTheirs()).toEqual([...namesOfMore, "Home 2"]);
    });

    it.skipIf(MAX_HOMES_PER_USER < 2 || !RENT_IS_EXTENDABLE)("keeps the homes of one renter apart: one is extended, then "
        + "ended, and the other stays theirs as it was", async () => {
        const renter = await arrive("Renter", 2 * FEE);
        await ask(renter, kiosk1.objectId, FEE);
        await ask(renter, kiosk2.objectId, FEE);
        const second = {renterUserName: "Renter", rentEndTime: Date.now() + HOME_RENT_PERIOD_MS};
        const secondRent = {roomID: HUB_ID, zoneName: "Home 2", rentEndTime: second.rentEndTime};
        expect([rentOf(hub, kiosk1), rentOf(hub, kiosk2)]).toEqual([second, second]);

        vi.setSystemTime(Date.now() + HOME_RENT_EXTENSION_INTERVAL_MS);
        expect(await ask(renter, kiosk1.objectId, 0)).toEqual({outcome: Rented, dollars: 0});
        expect(rentOf(hub, kiosk1).rentEndTime).toBe(Date.now() + HOME_RENT_PERIOD_MS);
        expect(rentOf(hub, kiosk2)).toEqual(second);

        expect(await askToEnd(renter, kiosk1.objectId)).toEqual({outcome: Terminated, dollars: 0});
        expect([rentOf(hub, kiosk1), rentOf(hub, kiosk2)]).toEqual([NO_RENT, second]);
        expect((await DBUserUtil.findUserById(renter.user.id))!.homeRents).toEqual([secondRent]);
        expect([mayBuild(renter, hub, IN_HOME_1A), mayBuild(renter, hub, IN_HOME_2)]).toEqual([false, true]);
    });

    it("is refused whoever holds too few dollars, and whoever was shown less than it costs", async () => {
        const renter = await arrive("Renter", FEE - 1);
        expect(await ask(renter, kiosk1.objectId, FEE)).toEqual({outcome: TooFewDollars, dollars: 0});
        expect(await ask(renter, kiosk1.objectId, FEE - 1)).toEqual({outcome: PriceChanged, dollars: 0});
        expect(dollarsOf(renter)).toBe(FEE - 1);
        expect(rentOf(hub, kiosk1)).toEqual(NO_RENT);
        expect(renter.socketUserContext.homeRents).toEqual([]);
        expect(DBHomeRentUtil.saveRents).not.toHaveBeenCalled();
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
        expect(DBHomeRentUtil.saveRents).toHaveBeenLastCalledWith(renter.user.id, renter.socketUserContext.homeRents,
            -(FEE - 1), []);
    });

    it("gives the dollars back, and no home, where the payment can't be written", async () => {
        const renter = await arrive("Renter", FEE);
        vi.mocked(DBHomeRentUtil.saveRents).mockResolvedValueOnce(false);

        expect(await ask(renter, kiosk1.objectId, FEE)).toEqual({outcome: Failed, dollars: 0});
        expect(dollarsOf(renter)).toBe(FEE);
        expect(renter.socketUserContext.homeRents).toEqual([]);
        expect(rentOf(hub, kiosk1)).toEqual(NO_RENT);
        expect(mayBuild(renter, hub, IN_HOME_1A)).toBe(false);

        expect(await ask(renter, kiosk1.objectId, FEE)).toEqual({outcome: Rented, dollars: FEE});
        expect(dollarsOf(renter)).toBe(0);
    });

    it("goes to the first of two who ask for one home at once, and costs the other nothing", async () => {
        const first = await arrive("First", FEE);
        const second = await arrive("Second", FEE);

        const answers = await Promise.all([ask(first, kiosk1.objectId, FEE), ask(second, kiosk1.objectId, FEE)]);

        expect(answers).toEqual([{outcome: Rented, dollars: FEE}, {outcome: Unavailable, dollars: 0}]);
        expect([dollarsOf(first), dollarsOf(second)]).toEqual([0, FEE]);
        expect(rentOf(hub, kiosk1).renterUserName).toBe("First");
        expect(DBHomeRentUtil.saveRents).toHaveBeenCalledTimes(1);
    });

    it("is paid for once by someone whose asking arrives twice", async () => {
        const renter = await arrive("Renter", 2 * FEE);
        const send = () => {
            delete renter.socketUserContext.signalThrottleTimestamps.rentHomeSignal;
            return dispatchAs(renter, "rentHomeSignal", new RentHomeSignal(HUB_ID, kiosk1.objectId, FEE));
        };

        await Promise.all([send(), send()]);

        // By then, the second is an asking to extend it.
        const paid = (getPendingSignals(renter, "rentHomeResultSignal") as RentHomeResultSignal[]).map(({dollars}) => dollars);
        expect(paid).toEqual([FEE, 0]);
        expect(dollarsOf(renter)).toBe(FEE);
        expect((await DBUserUtil.findUserById(renter.user.id))!.inventory[DOLLAR]).toBe(FEE);
    });
});

// ─── Extending ──────────────────────────────────────────────────────────────

describe.skipIf(!RENT_IS_EXTENDABLE)("extending a rent", () => {
    it("costs nothing, from an interval after it began or was last extended until it is over, though its renter holds no "
        + "dollar: it then ends a whole period from there, by their row and by its kiosk", async () => {
        const renter = await arrive("Renter", FEE);
        await ask(renter, kiosk1.objectId, FEE);

        for (const wait of [HOME_RENT_EXTENSION_INTERVAL_MS, HOME_RENT_PERIOD_MS - 1])
        {
            vi.setSystemTime(Date.now() + wait);
            const homeRent = {roomID: HUB_ID, zoneName: "Home 1", rentEndTime: Date.now() + HOME_RENT_PERIOD_MS};

            expect(await ask(renter, kiosk1.objectId, 0)).toEqual({outcome: Rented, dollars: 0});

            expect(renter.socketUserContext.homeRents).toEqual([homeRent]);
            const row = (await DBUserUtil.findUserById(renter.user.id))!;
            expect([row.homeRents, row.inventory[DOLLAR], dollarsOf(renter)]).toEqual([[homeRent], 0, 0]);
            expect(rentOf(hub, kiosk1)).toEqual({renterUserName: "Renter", rentEndTime: homeRent.rentEndTime});
        }
        expect(mayBuild(renter, hub, IN_HOME_1A)).toBe(true);
    });

    it("is refused sooner than that by the server itself: nothing is written, and the rent stays as it was", async () => {
        const renter = await arrive("Renter", FEE);
        await ask(renter, kiosk1.objectId, FEE);
        const homeRent = {...renter.socketUserContext.homeRents[0]};
        vi.setSystemTime(Date.now() + HOME_RENT_EXTENSION_INTERVAL_MS - 1);
        vi.mocked(DBHomeRentUtil.saveRents).mockClear();

        expect(await ask(renter, kiosk1.objectId, 0)).toEqual({outcome: Unavailable, dollars: 0});
        expect(DBHomeRentUtil.saveRents).not.toHaveBeenCalled();
        expect(renter.socketUserContext.homeRents).toEqual([homeRent]);
        expect(rentOf(hub, kiosk1)).toEqual({renterUserName: "Renter", rentEndTime: homeRent.rentEndTime});
    });
});

// ─── Ending early ───────────────────────────────────────────────────────────

describe("ending a rent early", () => {
    it("ends it at once, at any kiosk of the home, and pays nothing back: by their row, by the kiosks, and by what "
        + "everyone in the room is told; what was built stays", async () => {
        const second = addKiosk(hub, {zoneName: "Home 1"});
        const renter = await arrive("Renter", FEE + 2);
        const onlooker = await arrive("Onlooker");
        await ask(renter, kiosk1.objectId, FEE);
        const homeRent = renter.socketUserContext.homeRents[0];
        expect(placeBlock(renter, hub, IN_HOME_1A)).toBe(true);
        const toldOfTheKiosk = (user: ConnectedUser) => (getPendingSignals(user, "setObjectMetadataSignal") as
            SetObjectMetadataSignal[]).filter(signal => signal.objectId == kiosk1.objectId).length;
        const toldBefore = [toldOfTheKiosk(renter), toldOfTheKiosk(onlooker)];

        expect(await askToEnd(renter, second.objectId)).toEqual({outcome: Terminated, dollars: 0});

        expect(dollarsOf(renter)).toBe(2);
        expect(renter.socketUserContext.homeRents).toEqual([]);
        expect(DBHomeRentUtil.saveRents).toHaveBeenLastCalledWith(renter.user.id, [], 0, [homeRent]);
        const row = (await DBUserUtil.findUserById(renter.user.id))!;
        expect([row.homeRents, row.inventory[DOLLAR]]).toEqual([[], 2]);
        expect([rentOf(hub, kiosk1), rentOf(hub, second)]).toEqual([NO_RENT, NO_RENT]);
        expect([toldOfTheKiosk(renter), toldOfTheKiosk(onlooker)]).toEqual([toldBefore[0] + 1, toldBefore[1] + 1]);
        expect(getPendingSignals(onlooker, "rentHomeResultSignal")).toEqual([]);

        expect(mayBuild(renter, hub, IN_HOME_1B)).toBe(false);
        expect(removeBlock(renter, hub, IN_HOME_1A)).toBe(false);
        expect(blockIsThere(hub, IN_HOME_1A)).toBe(true);
        // For rent to anyone, them included.
        await giveDollars(renter, FEE);
        expect(await ask(renter, kiosk2.objectId, FEE)).toEqual({outcome: Rented, dollars: FEE});
    });
});

// ─── The end of a rent ──────────────────────────────────────────────────────

describe("a rent that is over", () => {
    it("ends at its time, to the moment: the home is for rent again, everyone is told, and its former renter builds "
        + "there no more, nor takes away what they built", async () => {
        const renter = await arrive("Renter", FEE);
        const next = await arrive("Next", FEE);
        await ask(renter, kiosk1.objectId, FEE);
        const {rentEndTime} = renter.socketUserContext.homeRents[0];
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
        const rent = {renterUserName: "Renter", rentEndTime: renter.socketUserContext.homeRents[0].rentEndTime};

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

        // Theirs no longer, so that as many others may be as if it had never been.
        await giveDollars(renter, MAX_HOMES_PER_USER * FEE);
        for (let i = 0; i < MAX_HOMES_PER_USER; ++i)
        {
            addHomeZone(hub, `Other ${i}`, HOME_2);
            const {objectId} = addKiosk(hub, {zoneName: `Other ${i}`});
            expect(await ask(renter, objectId, FEE)).toEqual({outcome: Rented, dollars: FEE});
        }
    });
});

// ─── The renter's row ───────────────────────────────────────────────────────

describe("what a renter has paid for", () => {
    // A kiosk as the room was last stored, the server having stopped before it was told of the rent.
    function forget(kiosk: AddObjectSignal): void
    {
        ServerObjectManager.setObjectMetadataAsServer(hub, kiosk, ZONE_RENT, ZoneRentStateUtil.encodeRent("", 0));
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
                {zoneName: "Home 1", monthlyFee: FEE, ...NO_RENT});
            expect(ZoneRentStateUtil.getObjectState(inFile[kiosk2.objectId])).toEqual(
                {zoneName: "Home 2", monthlyFee: FEE, ...NO_RENT});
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
