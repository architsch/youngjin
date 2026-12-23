import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import { HomeRentOutcome, HomeRentOutcomeEnumMap } from "../../../shared/object/types/homeRentOutcome";
import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import ZoneRentObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/zoneRentObjectTypeConfig";
import RentHomeResultSignal from "../../../shared/object/types/rentHomeResultSignal";
import RentHomeSignal from "../../../shared/object/types/rentHomeSignal";
import TerminateRentSignal from "../../../shared/object/types/terminateRentSignal";
import ZoneRentState from "../../../shared/object/types/zoneRentState";
import HomeUtil from "../../../shared/object/util/homeUtil";
import ZoneRentStateUtil from "../../../shared/object/util/zoneRentStateUtil";
import { InventoryItemTypeEnumMap } from "../../../shared/inventory/types/inventoryItemType";
import Room from "../../../shared/room/types/room";
import { HOME_RENT_PERIOD_MS } from "../../../shared/system/sharedConstants";
import LogUtil from "../../../shared/system/util/logUtil";
import { UserTypeEnumMap } from "../../../shared/user/types/userType";
import DBHomeRentUtil from "../../db/util/dbHomeRentUtil";
import DBRoomUtil from "../../db/util/dbRoomUtil";
import ServerInventoryManager from "../../inventory/serverInventoryManager";
import ServerRoomManager from "../../room/serverRoomManager";
import UserContext from "../../sockets/types/userContext";
import ServerObjectManager from "../serverObjectManager";
import HomeRent from "../types/homeRent";

// What a user's row keeps once they rent no home, as a new row does.
const NO_HOME_RENT: HomeRent = {roomID: "", zoneName: "", rentEndTime: 0};

// Done once the last request made is answered, which the next one waits for.
let lastAnswer: Promise<void> = Promise.resolve();

// The server's part in homes (see HomeUtil): who rents each, and until when, which is the server's alone to say. A rent is
// paid for in the user's row, which keeps it with the dollars it cost (see DBHomeRentUtil), and held by the home's kiosk,
// which everyone reads it off, whoever may build in the home included (see RestrictedZoneUtil).
const HomeRentServerUtil =
{
    // A user's asking to rent a home, or to extend their rent of it (see RentHomeSignal), and the answer. One at a time,
    // whoever asks: two users may want one home, or one user two.
    onRentHomeSignalReceived: (ctx: UserContext, signal: RentHomeSignal): Promise<void> =>
    {
        return answerInTurn(ctx, signal.objectId, () => rentHome(ctx, signal));
    },
    // A user's asking to end their rent of a home (see TerminateRentSignal), and the answer, in turn with the askings to
    // rent.
    onTerminateRentSignalReceived: (ctx: UserContext, signal: TerminateRentSignal): Promise<void> =>
    {
        return answerInTurn(ctx, signal.objectId, () => terminateRent(ctx, signal));
    },
    // Has the kiosks of a room say what a user's row holds: the home's may have been put up anew, or the server may have
    // stopped before the room was stored. Not if someone else rents it by now. One that names them for any other rent (a
    // home given up since, which an undo brought back) is let go: their row says what they rent. (Asked as they come into
    // the room.)
    showPaidRent: (ctx: UserContext, room: Room): void =>
    {
        const rent = ctx.homeRent;
        if (rent == undefined)
            return;
        const kiosk = findKioskOfPaidHome(room, ctx);
        for (const outdated of HomeUtil.getKiosksRentedBy(room, ctx.user.userName).filter(other => other != kiosk))
            setRent(room, outdated, "", 0);
        if (kiosk == undefined || ZoneRentStateUtil.getObjectState(kiosk).rentEndTime >= rent.rentEndTime)
            return;
        setRent(room, kiosk, ctx.user.userName, rent.rentEndTime);
        // Stored with the next round of saves, rather than once the room is due one.
        ServerRoomManager.roomRuntimeMemories[room.id].lastSavedTimeInMillis = 0;
    },
    // Ends the rents in a room whose time is up, and any that a kiosk keeps beside the one its home goes by (an undo put
    // the kiosk back, or its home was renamed into another's).
    endExpiredRents: (room: Room): void =>
    {
        const now = Date.now();
        for (const kiosk of ZoneRentObjectTypeConfig.util.getKiosks(room))
        {
            const {renterUserName, rentEndTime} = ZoneRentStateUtil.getObjectState(kiosk);
            if (renterUserName.length > 0 && (rentEndTime <= now || HomeUtil.findRentKeeper(room, kiosk) != kiosk))
                setRent(room, kiosk, "", 0);
        }
    },
    endAllExpiredRents: (): void =>
    {
        for (const {room} of Object.values(ServerRoomManager.roomRuntimeMemories))
            HomeRentServerUtil.endExpiredRents(room);
    },
    // The rents in a room, to give back once its contents have been replaced (see ServerRoomManager.loadRoomFile).
    getRents: (room: Room): ZoneRentState[] =>
    {
        return ZoneRentObjectTypeConfig.util.getKiosks(room).map(ZoneRentStateUtil.getObjectState)
            .filter(state => state.renterUserName.length > 0);
    },
    // Each goes to a kiosk of the home it was of, if there is one left, and none of them says so already.
    giveBackRents: (room: Room, rents: ZoneRentState[]): void =>
    {
        for (const {zoneName, renterUserName, rentEndTime} of rents)
        {
            const kiosk = findKiosk(room, zoneName);
            if (kiosk != undefined && HomeUtil.getStatus(room, kiosk).rentEndTime < rentEndTime)
                setRent(room, kiosk, renterUserName, rentEndTime);
        }
    },
    // As an object is taken out of a room: the rent a kiosk kept goes on at another of its home. With the last one, the
    // rent ends.
    onObjectRemoved: (room: Room, removed: AddObjectSignal): void =>
    {
        if (ZoneRentObjectTypeConfig.util.isKiosk(removed))
            HomeRentServerUtil.giveBackRents(room, [ZoneRentStateUtil.getObjectState(removed)]);
    },
}

// Answers an asking at a kiosk once every asking before it is answered, whoever asked.
function answerInTurn(ctx: UserContext, objectId: string, ask: () => Promise<[HomeRentOutcome, number]>): Promise<void>
{
    const answer = lastAnswer.then(async () => {
        const [outcome, dollars] = await ask();
        ctx.addPendingSignalToUser("rentHomeResultSignal", new RentHomeResultSignal(objectId, outcome, dollars));
    });
    lastAnswer = answer.catch(() => {});
    return answer;
}

// Rents the home a kiosk names to a user, or extends their rent of it, for nothing: until a whole period from now, either
// way. How it ended, and what it cost them.
async function rentHome(ctx: UserContext, signal: RentHomeSignal): Promise<[HomeRentOutcome, number]>
{
    const {Rented, Unavailable, RentsAnother, TooFewDollars, PriceChanged, Failed} = HomeRentOutcomeEnumMap;

    // (Asked first, since it may have to wait for that room to be read.)
    const rentsElsewhere = await rentsInAnotherRoom(ctx, signal.roomID);

    const room = getRoomAskedIn(ctx, signal.roomID);
    const kiosk = room?.objectById[signal.objectId];
    if (room == undefined || kiosk == undefined || !ZoneRentObjectTypeConfig.util.isKiosk(kiosk)
        || ctx.user.userType == UserTypeEnumMap.Guest)
    {
        return [Unavailable, 0];
    }
    HomeRentServerUtil.showPaidRent(ctx, room);

    const now = Date.now();
    const status = HomeUtil.getStatus(room, kiosk);
    const offer = HomeUtil.getOffer(status, ctx.user, now);
    if (offer == "none")
        return [Unavailable, 0];
    if (rentsElsewhere || (offer == "rent" && HomeUtil.getKiosksRentedBy(room, ctx.user.userName).length > 0))
        return [RentsAnother, 0];
    const price = HomeUtil.getPrice(status, offer);
    if (signal.dollars < price)
        return [PriceChanged, 0];

    // Taken at once, so that nothing else is bought with them meanwhile.
    if (!ServerInventoryManager.spendDollars(ctx, price, false))
        return [TooFewDollars, 0];
    const homeRent = {roomID: room.id, zoneName: status.zoneName, rentEndTime: now + HOME_RENT_PERIOD_MS};
    if (!await DBHomeRentUtil.saveRent(ctx.user.id, homeRent, -price, ctx.homeRent))
    {
        ServerInventoryManager.addItem(ctx, InventoryItemTypeEnumMap.Dollar, price, false);
        return [Failed, 0];
    }
    ctx.homeRent = homeRent;
    LogUtil.log((offer == "rent") ? "A home was rented" : "A home's rent was extended",
        {userID: ctx.user.id, homeRent, price}, "low", "info");

    // The room may have emptied and gone meanwhile, and be read again since: it is shown as they come back into it.
    const roomNow = ServerRoomManager.roomRuntimeMemories[room.id]?.room;
    if (roomNow != undefined)
        HomeRentServerUtil.showPaidRent(ctx, roomNow);
    return [Rented, price];
}

// Ends a user's rent of the home a kiosk names, at once, with nothing paid back for what was left of it. Only the rent
// their row holds.
async function terminateRent(ctx: UserContext, signal: TerminateRentSignal): Promise<[HomeRentOutcome, number]>
{
    const {Terminated, Unavailable, Failed} = HomeRentOutcomeEnumMap;

    const room = getRoomAskedIn(ctx, signal.roomID);
    const kiosk = room?.objectById[signal.objectId];
    if (room == undefined || kiosk == undefined || !ZoneRentObjectTypeConfig.util.isKiosk(kiosk))
        return [Unavailable, 0];
    HomeRentServerUtil.showPaidRent(ctx, room);

    const {renterUserName, rentEndTime} = HomeUtil.getStatus(room, kiosk);
    const rent = ctx.homeRent;
    if (renterUserName != ctx.user.userName || rent == undefined || rent.roomID != room.id
        || rent.rentEndTime != rentEndTime)
    {
        return [Unavailable, 0];
    }

    // Ended at once, so that nothing is built in it meanwhile, and put back if that can't be written.
    const ended = HomeUtil.getKiosksOfHome(room, kiosk).map(other => ({objectId: other.objectId,
        ...ZoneRentStateUtil.getObjectState(other)})).filter(state => state.renterUserName == ctx.user.userName);
    for (const {objectId} of ended)
        setRent(room, room.objectById[objectId], "", 0);
    if (!await DBHomeRentUtil.saveRent(ctx.user.id, NO_HOME_RENT, 0, rent))
    {
        // In the room as it is now, which may have been stored and read again meanwhile.
        const roomNow = ServerRoomManager.roomRuntimeMemories[room.id]?.room;
        for (const state of ended)
        {
            const kioskNow = roomNow?.objectById[state.objectId];
            if (roomNow != undefined && kioskNow != undefined
                && ZoneRentStateUtil.getObjectState(kioskNow).renterUserName.length == 0)
            {
                setRent(roomNow, kioskNow, state.renterUserName, state.rentEndTime);
            }
        }
        return [Failed, 0];
    }
    ctx.homeRent = NO_HOME_RENT;
    LogUtil.log("A home's rent was ended", {userID: ctx.user.id, homeRent: rent}, "low", "info");

    // Stored with the next round of saves, so that a restart doesn't bring the rent back.
    const roomNow = ServerRoomManager.roomRuntimeMemories[room.id];
    if (roomNow != undefined)
        roomNow.lastSavedTimeInMillis = 0;
    return [Terminated, 0];
}

// The room a user asks at a kiosk of, if they are in it.
function getRoomAskedIn(ctx: UserContext, roomID: string): Room | undefined
{
    return (ServerRoomManager.currentRoomIDByUserID[ctx.user.id] == roomID)
        ? ServerRoomManager.roomRuntimeMemories[roomID]?.room : undefined;
}

// Whether the home a user has paid to rent is in another room than this one, and still theirs.
async function rentsInAnotherRoom(ctx: UserContext, roomID: string): Promise<boolean>
{
    const rent = ctx.homeRent;
    if (rent == undefined || rent.roomID == roomID || rent.rentEndTime <= Date.now())
        return false;
    const room = ServerRoomManager.roomRuntimeMemories[rent.roomID]?.room ?? await DBRoomUtil.getRoomContent(rent.roomID);
    return room != null && findKioskOfPaidHome(room, ctx) != undefined;
}

// The kiosk of the home a user has paid to rent, if that is in this room and still theirs: the one that says so (by the
// time it ends, as its home may have been renamed since), or one of that home while nobody else rents it. None once an
// admin has taken it down, which ends the rent.
function findKioskOfPaidHome(room: Room, ctx: UserContext): AddObjectSignal | undefined
{
    const rent = ctx.homeRent;
    if (rent == undefined || rent.roomID != room.id || rent.rentEndTime <= Date.now())
        return undefined;
    const shown = HomeUtil.getKiosksRentedBy(room, ctx.user.userName)
        .find(kiosk => ZoneRentStateUtil.getObjectState(kiosk).rentEndTime == rent.rentEndTime);
    if (shown != undefined)
        return shown;
    const kiosk = findKiosk(room, rent.zoneName);
    if (kiosk == undefined)
        return undefined;
    const keeper = HomeUtil.findRentKeeper(room, kiosk);
    return (keeper == undefined) ? kiosk
        : ((ZoneRentStateUtil.getObjectState(keeper).renterUserName == ctx.user.userName) ? keeper : undefined);
}

function findKiosk(room: Room, zoneName: string): AddObjectSignal | undefined
{
    return (zoneName.length == 0) ? undefined : ZoneRentObjectTypeConfig.util.getKiosks(room)
        .find(kiosk => ZoneRentStateUtil.getObjectState(kiosk).zoneName == zoneName);
}

// Nobody's, for no name.
function setRent(room: Room, kiosk: AddObjectSignal, renterUserName: string, rentEndTime: number): void
{
    ServerObjectManager.setObjectMetadataAsServer(room, kiosk, ObjectMetadataKeyEnumMap.ZoneRent,
        ZoneRentStateUtil.encodeRent(renterUserName, rentEndTime));
}

export default HomeRentServerUtil;
