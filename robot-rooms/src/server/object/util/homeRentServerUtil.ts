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
import { HOME_RENT_PERIOD_MS, MAX_HOMES_PER_USER } from "../../../shared/system/sharedConstants";
import LogUtil from "../../../shared/system/util/logUtil";
import { UserTypeEnumMap } from "../../../shared/user/types/userType";
import ActivityLogUtil from "../../agent/util/activityLogUtil";
import DBHomeRentUtil from "../../db/util/dbHomeRentUtil";
import DBRoomUtil from "../../db/util/dbRoomUtil";
import ServerInventoryManager from "../../inventory/serverInventoryManager";
import ServerRoomManager from "../../room/serverRoomManager";
import UserContext from "../../sockets/types/userContext";
import ServerObjectManager from "../serverObjectManager";
import HomeRent from "../types/homeRent";

// Done once the last request made is answered, which the next one waits for.
let lastAnswer: Promise<void> = Promise.resolve();

// The server's part in homes (see HomeUtil): who rents each, and until when, which is the server's alone to say. A rent is
// paid for in the user's row, which keeps it with the dollars it cost (see DBHomeRentUtil), and held by the home's kiosk,
// which everyone reads it off, whoever may build in the home included (see RestrictedZoneUtil).
const HomeRentServerUtil =
{
    // A user's asking to rent a home, or to extend their rent of it (see RentHomeSignal), and the answer. One at a time,
    // whoever asks: two users may want one home, or one user more than they may have.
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
    // Has the kiosks of a room say what a user's row holds: a home's may have been put up anew, or the server may have
    // stopped before the room was stored. Not if someone else rents it by now. One that names them for any other rent (a
    // home given up since, which an undo brought back) is let go: their row says what they rent. (Asked as they come into
    // the room.)
    showPaidRents: (ctx: UserContext, room: Room): void =>
    {
        const kioskByRent = findKiosksOfPaidHomes(room, ctx);
        const kiosks = [...kioskByRent.values()];
        for (const outdated of HomeUtil.getKiosksRentedBy(room, ctx.user.userName).filter(other => !kiosks.includes(other)))
            setRent(room, outdated, "", 0);
        for (const [rent, kiosk] of kioskByRent)
        {
            if (ZoneRentStateUtil.getObjectState(kiosk).rentEndTime >= rent.rentEndTime)
                continue;
            setRent(room, kiosk, ctx.user.userName, rent.rentEndTime);
            // Stored with the next round of saves, rather than once the room is due one.
            ServerRoomManager.roomRuntimeMemories[room.id].lastSavedTimeInMillis = 0;
        }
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
// way. How it ended, and what it cost them. gone: rents of theirs known to be of homes no longer theirs (see
// findGoneRents), whose place the new one may take.
async function rentHome(ctx: UserContext, signal: RentHomeSignal, gone: HomeRent[] = []): Promise<[HomeRentOutcome, number]>
{
    const {Rented, Unavailable, TooManyHomes, TooFewDollars, PriceChanged, Failed} = HomeRentOutcomeEnumMap;

    const room = getRoomAskedIn(ctx, signal.roomID);
    const kiosk = room?.objectById[signal.objectId];
    if (room == undefined || kiosk == undefined || !ZoneRentObjectTypeConfig.util.isKiosk(kiosk)
        || ctx.user.userType == UserTypeEnumMap.Guest)
    {
        return [Unavailable, 0];
    }
    HomeRentServerUtil.showPaidRents(ctx, room);

    const now = Date.now();
    const status = HomeUtil.getStatus(room, kiosk);
    const offer = HomeUtil.getOffer(status, ctx.user, now);
    if (offer == "none")
        return [Unavailable, 0];
    const extended = findPaidRent(room, ctx, kiosk);
    const others = getRentsUnderWay(ctx).filter(rent => rent != extended && !gone.includes(rent));
    if (offer == "rent" && others.length >= MAX_HOMES_PER_USER)
    {
        const goneNow = await findGoneRents(ctx);
        // Begun anew: this room may have changed while others were read.
        return (goneNow.length > gone.length) ? await rentHome(ctx, signal, goneNow) : [TooManyHomes, 0];
    }
    const price = HomeUtil.getPrice(status, offer);
    if (signal.dollars < price)
        return [PriceChanged, 0];

    // Taken at once, so that nothing else is bought with them meanwhile.
    if (!ServerInventoryManager.spendDollars(ctx, price, false))
        return [TooFewDollars, 0];
    const homeRent = {roomID: room.id, zoneName: status.zoneName, rentEndTime: now + HOME_RENT_PERIOD_MS};
    const homeRents = [...others, homeRent];
    if (!await DBHomeRentUtil.saveRents(ctx.user.id, homeRents, -price, ctx.homeRents))
    {
        ServerInventoryManager.addItem(ctx, InventoryItemTypeEnumMap.Dollar, price, false);
        return [Failed, 0];
    }
    ctx.homeRents = homeRents;
    LogUtil.log((offer == "rent") ? "A home was rented" : "A home's rent was extended",
        {userID: ctx.user.id, homeRent, price}, "low", "info");
    ActivityLogUtil.noteHome(ctx, (offer == "rent") ? "rented" : "extended");

    // The room may have emptied and gone meanwhile, and be read again since: it is shown as they come back into it.
    const roomNow = ServerRoomManager.roomRuntimeMemories[room.id]?.room;
    if (roomNow != undefined)
        HomeRentServerUtil.showPaidRents(ctx, roomNow);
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
    HomeRentServerUtil.showPaidRents(ctx, room);

    const rent = findPaidRent(room, ctx, kiosk);
    if (rent == undefined || rent.rentEndTime != HomeUtil.getStatus(room, kiosk).rentEndTime)
        return [Unavailable, 0];

    // Ended at once, so that nothing is built in it meanwhile, and put back if that can't be written.
    const ended = HomeUtil.getKiosksOfHome(room, kiosk).map(other => ({objectId: other.objectId,
        ...ZoneRentStateUtil.getObjectState(other)})).filter(state => state.renterUserName == ctx.user.userName);
    for (const {objectId} of ended)
        setRent(room, room.objectById[objectId], "", 0);
    const homeRents = getRentsUnderWay(ctx).filter(other => other != rent);
    if (!await DBHomeRentUtil.saveRents(ctx.user.id, homeRents, 0, ctx.homeRents))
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
    ctx.homeRents = homeRents;
    LogUtil.log("A home's rent was ended", {userID: ctx.user.id, homeRent: rent}, "low", "info");
    ActivityLogUtil.noteHome(ctx, "ended");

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

// The rents a user has paid for whose time isn't up, whatever has become of their homes.
function getRentsUnderWay(ctx: UserContext): HomeRent[]
{
    const now = Date.now();
    return ctx.homeRents.filter(({rentEndTime}) => rentEndTime > now);
}

// Those of them whose homes are theirs no longer, wherever they are: an admin has taken their kiosks down, say.
async function findGoneRents(ctx: UserContext): Promise<HomeRent[]>
{
    const gone: HomeRent[] = [];
    for (const rent of getRentsUnderWay(ctx))
    {
        const room = ServerRoomManager.roomRuntimeMemories[rent.roomID]?.room ?? await DBRoomUtil.getRoomContent(rent.roomID);
        if (room == null || !findKiosksOfPaidHomes(room, ctx).has(rent))
            gone.push(rent);
    }
    return gone;
}

// The rent a user has paid for of the home a kiosk names, if it is theirs (as showPaidRents has its kiosks say).
function findPaidRent(room: Room, ctx: UserContext, kiosk: AddObjectSignal): HomeRent | undefined
{
    const keeper = HomeUtil.findRentKeeper(room, kiosk);
    return [...findKiosksOfPaidHomes(room, ctx)].find(([, other]) => other == keeper)?.[0];
}

// The kiosk of each home a user has paid to rent in this room, by its rent, while that home is still theirs: the one that
// says so (by the time it ends, as its home may have been renamed since), or else one of that home while nobody else rents
// it. None for a rent whose kiosk an admin has taken down, which ends it, nor for one of two whose homes were made one.
function findKiosksOfPaidHomes(room: Room, ctx: UserContext): Map<HomeRent, AddObjectSignal>
{
    const kioskByRent = new Map<HomeRent, AddObjectSignal>();
    const isFree = (kiosk: AddObjectSignal) => ![...kioskByRent.values()].includes(kiosk);
    const rents = getRentsUnderWay(ctx).filter(({roomID}) => roomID == room.id);
    const kiosksSayingSo = HomeUtil.getKiosksRentedBy(room, ctx.user.userName);
    for (const rent of rents)
    {
        const shown = kiosksSayingSo.filter(kiosk => isFree(kiosk)
            && ZoneRentStateUtil.getObjectState(kiosk).rentEndTime == rent.rentEndTime);
        const kiosk = shown.find(other => ZoneRentStateUtil.getObjectState(other).zoneName == rent.zoneName) ?? shown[0];
        if (kiosk != undefined)
            kioskByRent.set(rent, kiosk);
    }
    for (const rent of rents.filter(other => !kioskByRent.has(other)))
    {
        const named = findKiosk(room, rent.zoneName);
        const keeper = (named != undefined) ? HomeUtil.findRentKeeper(room, named) : undefined;
        const kiosk = keeper ?? named;
        if (kiosk != undefined && isFree(kiosk)
            && (keeper == undefined || ZoneRentStateUtil.getObjectState(keeper).renterUserName == ctx.user.userName))
        {
            kioskByRent.set(rent, kiosk);
        }
    }
    return kioskByRent;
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
