import EncodableByteString from "../../networking/types/encodableByteString";
import Room from "../../room/types/room";
import { DAY_IN_MS, HOME_RENT_EXTENSION_INTERVAL_MS, HOME_RENT_PERIOD_MS, HOUR_IN_MS, MINUTE_IN_MS }
    from "../../system/sharedConstants";
import User from "../../user/types/user";
import { UserTypeEnumMap } from "../../user/types/userType";
import RestrictedZoneUtil from "../../voxel/util/restrictedZoneUtil";
import AddObjectSignal from "../types/addObjectSignal";
import { HomeOffer } from "../types/homeOffer";
import HomeStatus from "../types/homeStatus";
import { ObjectMetadataKeyEnumMap } from "../types/objectMetadataKey";
import VolumeObjectTypeConfig from "../types/objectTypeConfig/volumeObjectTypeConfig";
import ZoneRentObjectTypeConfig from "../types/objectTypeConfig/zoneRentObjectTypeConfig";
import ZoneRentStateUtil from "./zoneRentStateUtil";

// What a kiosk's sign and its buttons say (see HomeKioskLayoutUtil, HomeRentUtil), which guides, pets and agents quote to
// say what to look for.
export const HOME_SIGN_WORDS = {forRent: "Rent this Home!", rentButton: "Rent", homeOf: "Home of",
    extendButton: "Extend Rent", terminateButton: "Terminate Rent", notForRent: "Not for Rent"};

// Homes (see @docs/gameplay/home.md): all of a room's restricted zones of one name, which a user rents at a kiosk that
// names them. The rent belongs to the home: every kiosk that names it shows the one rent, whichever of them keeps it.
// Times are as Date.now() counts them, by the server's clock.
const HomeUtil =
{
    // How the home a kiosk names stands.
    getStatus: (room: Room, kiosk: AddObjectSignal): HomeStatus =>
    {
        const {zoneName, monthlyFee} = ZoneRentStateUtil.getObjectState(kiosk);
        const rent = ZoneRentStateUtil.getObjectState(HomeUtil.findRentKeeper(room, kiosk) ?? kiosk);
        return {zoneName, exists: HomeUtil.getZones(room, zoneName).length > 0, monthlyFee,
            renterUserName: rent.renterUserName, rentEndTime: rent.rentEndTime};
    },
    // The kiosk that keeps the rent of the home a kiosk names: of several that keep one (one of them put back by an undo,
    // say), the one whose rent ends last. Undefined while nobody rents it.
    findRentKeeper: (room: Room, kiosk: AddObjectSignal): AddObjectSignal | undefined =>
    {
        return HomeUtil.getKiosksOfHome(room, kiosk).filter(isRented)
            .sort((a, b) => ZoneRentStateUtil.getObjectState(b).rentEndTime - ZoneRentStateUtil.getObjectState(a).rentEndTime)[0];
    },
    // Every kiosk that names the home a kiosk names, that one among them.
    getKiosksOfHome: (room: Room, kiosk: AddObjectSignal): AddObjectSignal[] =>
    {
        const {zoneName} = ZoneRentStateUtil.getObjectState(kiosk);
        return ZoneRentObjectTypeConfig.util.getKiosks(room).filter(other => other.objectId == kiosk.objectId
            || (zoneName.length > 0 && ZoneRentStateUtil.getObjectState(other).zoneName == zoneName));
    },
    // The restricted zones a home is made of.
    getZones: (room: Room, zoneName: string): AddObjectSignal[] =>
    {
        return (zoneName.length == 0) ? []
            : RestrictedZoneUtil.getZones(room).filter(zone => VolumeObjectTypeConfig.util.getName(zone) == zoneName);
    },
    // The kiosks that say a user rents their home.
    getKiosksRentedBy: (room: Room, userName: string): AddObjectSignal[] =>
    {
        return ZoneRentObjectTypeConfig.util.getKiosks(room).filter(kiosk => isRented(kiosk)
            && ZoneRentStateUtil.getObjectState(kiosk).renterUserName == userName);
    },
    // An object as a room file takes it (see RoomFile): a kiosk without the rent it keeps, which holds in its own room.
    withoutRent: (obj: AddObjectSignal): AddObjectSignal =>
    {
        if (!ZoneRentObjectTypeConfig.util.isKiosk(obj) || !isRented(obj))
            return obj;
        const {zoneName, monthlyFee} = ZoneRentStateUtil.getObjectState(obj);
        return new AddObjectSignal(obj.roomID, obj.sourceUserID, obj.sourceUserName, obj.objectTypeIndex, obj.objectId,
            obj.transform, {...obj.metadata, [ObjectMetadataKeyEnumMap.ZoneRent]:
                new EncodableByteString(ZoneRentStateUtil.encodeTerms(zoneName, monthlyFee))});
    },
    // What a kiosk's button does for a user: rents a home nobody rents, or extends their own rent while it runs, once it
    // can be (see getTimeUntilExtendable). Nothing for an AI agent: homes are for people alone.
    getOffer: (status: HomeStatus, user: User, now: number): HomeOffer =>
    {
        if (!status.exists || user.userType == UserTypeEnumMap.Agent)
            return "none";
        if (status.renterUserName.length == 0)
            return "rent";
        return (status.renterUserName == user.userName && status.rentEndTime > now
            && HomeUtil.getTimeUntilExtendable(status.rentEndTime, now) == 0) ? "extend" : "none";
    },
    // How long until a rent can be extended, which began or was last extended a whole period before it ends. 0 once it can.
    getTimeUntilExtendable: (rentEndTime: number, now: number): number =>
    {
        return Math.max(0, rentEndTime - HOME_RENT_PERIOD_MS + HOME_RENT_EXTENSION_INTERVAL_MS - now);
    },
    // What taking that up costs, in dollars: the home's monthly fee, to rent it, and nothing, to extend a rent.
    getPrice: (status: HomeStatus, offer: HomeOffer): number =>
    {
        return (offer == "rent") ? status.monthlyFee : 0;
    },
    // How much later a rent under way would end, extended now: a whole period from now.
    getTimeAdded: (rentEndTime: number, now: number): number =>
    {
        return Math.max(0, HOME_RENT_PERIOD_MS - (rentEndTime - now));
    },
    // A stretch of time in the largest unit it fills, to the nearest whole one: a period just paid for reads as a whole
    // period, though an instant of it has passed.
    describeDuration: (ms: number): string =>
    {
        const duration = Math.max(0, ms);
        const count = (unit: number) => Math.round(duration / unit);
        if (duration >= DAY_IN_MS)
            return `${count(DAY_IN_MS)} ${(count(DAY_IN_MS) == 1) ? "day" : "days"}`;
        if (duration >= HOUR_IN_MS)
            return `${count(HOUR_IN_MS)} ${(count(HOUR_IN_MS) == 1) ? "hour" : "hours"}`;
        return (duration >= MINUTE_IN_MS) ? `${count(MINUTE_IN_MS)} min` : `${count(1000)} sec`;
    },
}

function isRented(kiosk: AddObjectSignal): boolean
{
    return ZoneRentStateUtil.getObjectState(kiosk).renterUserName.length > 0;
}

export default HomeUtil;
