import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import { HomeRentOutcome, HomeRentOutcomeEnumMap } from "../../../shared/object/types/homeRentOutcome";
import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import ZoneRentObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/zoneRentObjectTypeConfig";
import RentHomeResultSignal from "../../../shared/object/types/rentHomeResultSignal";
import RentHomeSignal from "../../../shared/object/types/rentHomeSignal";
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

// How long ago the price a user was shown may have been right: an extension's goes up with time (see HomeUtil.getPrice),
// and their asking takes a while to arrive.
export const SHOWN_PRICE_MAX_AGE_MS = 10000;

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
        const answer = lastAnswer.then(async () => {
            const [outcome, dollars] = await rentHome(ctx, signal);
            ctx.addPendingSignalToUser("rentHomeResultSignal", new RentHomeResultSignal(signal.objectId, outcome, dollars));
        });
        lastAnswer = answer.catch(() => {});
        return answer;
    },
    // Has the kiosks of a room say what a user last paid for: the home's may have been put up anew, or the server may have
    // stopped before the room was stored. Not if someone else rents it by now. One that still names them for a home they
    // have given up since (an undo brought it back) is let go: what was paid for later always ends later. (Asked as they
    // come into the room.)
    showPaidRent: (ctx: UserContext, room: Room): void =>
    {
        const rent = ctx.homeRent;
        if (rent == undefined)
            return;
        const kiosk = findKioskOfPaidHome(room, ctx);
        for (const outdated of HomeUtil.getKiosksRentedBy(room, ctx.user.userName)
            .filter(other => other != kiosk && ZoneRentStateUtil.getObjectState(other).rentEndTime < rent.rentEndTime))
        {
            setRent(room, outdated, "", 0);
        }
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

// Rents the home a kiosk names to a user, or extends their rent of it: until a whole period from now, either way. How it
// ended, and what it cost them.
async function rentHome(ctx: UserContext, signal: RentHomeSignal): Promise<[HomeRentOutcome, number]>
{
    const {Rented, Unavailable, RentsAnother, TooFewDollars, PriceChanged, Failed} = HomeRentOutcomeEnumMap;

    // (Asked first, since it may have to wait for that room to be read.)
    const rentsElsewhere = await rentsInAnotherRoom(ctx, signal.roomID);

    const room = (ServerRoomManager.currentRoomIDByUserID[ctx.user.id] == signal.roomID)
        ? ServerRoomManager.roomRuntimeMemories[signal.roomID]?.room : undefined;
    const kiosk = room?.objectById[signal.objectId];
    if (room == undefined || kiosk == undefined || !ZoneRentObjectTypeConfig.util.isKiosk(kiosk)
        || ctx.user.userType == UserTypeEnumMap.Guest)
    {
        return [Unavailable, 0];
    }
    HomeRentServerUtil.showPaidRent(ctx, room);

    const {zoneName, exists, monthlyFee, renterUserName, rentEndTime} = HomeUtil.getStatus(room, kiosk);
    const theirs = renterUserName == ctx.user.userName;
    if (!exists || (renterUserName.length > 0 && !theirs))
        return [Unavailable, 0];
    if (rentsElsewhere || (!theirs && HomeUtil.getKiosksRentedBy(room, ctx.user.userName).length > 0))
        return [RentsAnother, 0];

    const now = Date.now();
    if (signal.dollars < HomeUtil.getPrice(monthlyFee, rentEndTime, now - SHOWN_PRICE_MAX_AGE_MS))
        return [PriceChanged, 0];
    const price = Math.min(signal.dollars, HomeUtil.getPrice(monthlyFee, rentEndTime, now));
    // Theirs already, with nothing to extend yet (see HomeUtil.getOffer).
    if (price < 1)
        return [Rented, 0];

    // Taken at once, so that nothing else is bought with them meanwhile.
    if (!ServerInventoryManager.spendDollars(ctx, price, false))
        return [TooFewDollars, 0];
    const homeRent = {roomID: room.id, zoneName, rentEndTime: now + HOME_RENT_PERIOD_MS};
    if (!await DBHomeRentUtil.saveRent(ctx.user.id, homeRent, -price, ctx.homeRent))
    {
        ServerInventoryManager.addItem(ctx, InventoryItemTypeEnumMap.Dollar, price, false);
        return [Failed, 0];
    }
    ctx.homeRent = homeRent;
    LogUtil.log("A home was rented", {userID: ctx.user.id, homeRent, price}, "low", "info");

    // The room may have emptied and gone meanwhile, and be read again since: it is shown as they come back into it.
    const roomNow = ServerRoomManager.roomRuntimeMemories[room.id]?.room;
    if (roomNow != undefined)
        HomeRentServerUtil.showPaidRent(ctx, roomNow);
    return [Rented, price];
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
