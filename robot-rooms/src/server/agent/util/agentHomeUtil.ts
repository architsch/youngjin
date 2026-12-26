import { InventoryItemTypeEnumMap } from "../../../shared/inventory/types/inventoryItemType";
import Vec3 from "../../../shared/math/types/vec3";
import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import { HomeRentOutcomeEnumMap } from "../../../shared/object/types/homeRentOutcome";
import ZoneRentObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/zoneRentObjectTypeConfig";
import RentHomeSignal from "../../../shared/object/types/rentHomeSignal";
import TerminateRentSignal from "../../../shared/object/types/terminateRentSignal";
import HomeUtil from "../../../shared/object/util/homeUtil";
import ObjectAttachmentUtil from "../../../shared/object/util/objectAttachmentUtil";
import ZoneRentStateUtil from "../../../shared/object/util/zoneRentStateUtil";
import Room from "../../../shared/room/types/room";
import { HOME_RENT_EXTENSION_INTERVAL_MS, MAX_HOMES_PER_USER, VOXEL_CELL_SIZE } from "../../../shared/system/sharedConstants";
import User from "../../../shared/user/types/user";
import AgentUserContext from "../types/agentUserContext";
import AgentGridUtil from "./agentGridUtil";
import AgentRoomUtil from "./agentRoomUtil";
import AgentSignalUtil from "./agentSignalUtil";

const NO_SUCH_SIGN = "No home's sign by that id is here (look lists the room's homes, each by its sign's id).";
const TOO_MANY_HOMES = `You rent as many homes already as anyone may at a time, which is ${MAX_HOMES_PER_USER}: a rent of yours `
    + "has to end first (inventory tells the homes you rent, with their rooms).";
const GET_DOLLARS_NOTE = "collect_bill gets you dollars, and coming back gives you some once a day.";

// The agents whose asking the server hasn't answered yet: one asking at a time each, so that the answer an agent's inbox
// keeps is that asking's own.
const asking = new Set<string>();

// Homes as an agent sees, rents and gives them up (see HomeUtil): each by its sign, the kiosk a person rents it at. The
// asking goes by the signal a browser sends, so it passes the same checks (see HomeRentServerUtil); what those would
// refuse is refused here first, saying why, but for what only the server can tell.
const AgentHomeUtil =
{
    // The room's homes, nearest first, one for each sign that rents one out. A sign whose home the room has no zone of is
    // left out, as a door that leads nowhere is.
    describeHomes: (room: Room, user: User, from: Vec3): object[] =>
    {
        const now = Date.now();
        return ZoneRentObjectTypeConfig.util.getKiosks(room)
            .filter(sign => HomeUtil.getStatus(room, sign).exists)
            .map(sign => ({sign, distance: getDistance(from, sign.transform.pos)}))
            .sort((a, b) => a.distance - b.distance)
            .map(({sign, distance}) => ({...describeHome(room, user, sign, now), distance}));
    },
    // The homes the agent rents, wherever they are: none whose rent has ended.
    describeRented: (ctx: AgentUserContext): object[] =>
    {
        const now = Date.now();
        const describe = (roomID: string, name: string, rentEndTime: number) => ({name, room: roomID,
            link: AgentRoomUtil.getLink(roomID), rentEndsIn: HomeUtil.describeDuration(rentEndTime - now)});
        // In the room it is in, the signs have the last word: an admin may have renamed a home, or ended its rent by
        // taking them down.
        const room = AgentRoomUtil.getCurrentRoom(ctx);
        const here = (room == undefined) ? [] : HomeUtil.getKiosksRentedBy(room, ctx.user.userName)
            .map(ZoneRentStateUtil.getObjectState)
            .map(({zoneName, rentEndTime}) => describe(room.id, zoneName, rentEndTime));
        const elsewhere = ctx.homeRents.filter(({roomID, rentEndTime}) => roomID != room?.id && rentEndTime > now)
            .map(({roomID, zoneName, rentEndTime}) => describe(roomID, zoneName, rentEndTime));
        return [...here, ...elsewhere];
    },
    // Rents the home a sign of the agent's room names, at its fee, or extends the agent's own rent of it, for nothing.
    rent: async (ctx: AgentUserContext, signId: string): Promise<object> =>
    {
        const room = AgentRoomUtil.getCurrentRoom(ctx);
        if (room == undefined)
            return {error: "You aren't in a room."};
        const sign = room.objectById[signId];
        if (sign == undefined || !ZoneRentObjectTypeConfig.util.isKiosk(sign))
            return {error: NO_SUCH_SIGN};
        const user = ctx.user;
        const now = Date.now();
        const status = HomeUtil.getStatus(room, sign);
        const theirs = status.renterUserName == user.userName;
        if (!status.exists)
            return {error: "That sign rents out no home just now: the room has no restricted zone under its home's name."};
        if (status.renterUserName.length > 0 && !theirs)
            return {error: `That home is ${status.renterUserName}'s. look marks the homes nobody rents with forRent.`};
        const untilExtendable = HomeUtil.getTimeUntilExtendable(status.rentEndTime, now);
        if (theirs && untilExtendable > 0)
        {
            return {error: `It is yours already, for another ${HomeUtil.describeDuration(status.rentEndTime - now)}, and it is `
                + `too soon to extend its rent: ask again in ${HomeUtil.describeDuration(untilExtendable)}.`};
        }
        if (!theirs && HomeUtil.getKiosksRentedBy(room, user.userName).length >= MAX_HOMES_PER_USER)
            return {error: TOO_MANY_HOMES};
        const price = HomeUtil.getPrice(status, HomeUtil.getOffer(status, user, now));
        if (getDollars(ctx) < price)
            return {error: `It costs $${price}, and you hold $${getDollars(ctx)}. ${GET_DOLLARS_NOTE}`};
        if (asking.has(user.id))
            return {error: "You are asking at a sign already: wait for its answer."};

        asking.add(user.id);
        try
        {
            ctx.inbox.takeHomeRentAnswer();
            if (!await AgentSignalUtil.send(ctx, "rentHomeSignal", new RentHomeSignal(room.id, signId, price)))
                return {error: "You asked at a sign a moment ago: wait a second, and ask again."};
            const answer = ctx.inbox.takeHomeRentAnswer();
            const {Rented, TooManyHomes, TooFewDollars, PriceChanged, Unavailable} = HomeRentOutcomeEnumMap;
            switch (answer?.outcome)
            {
                case Rented:
                    return {[theirs ? "extended" : "rented"]: describeHome(room, user, room.objectById[signId] ?? sign, Date.now()),
                        spent: answer?.dollars, dollars: getDollars(ctx),
                        note: "Its restricted zones (look's zones of its name) are yours alone to build in until the rent "
                            + "ends. Calling rent_home on it again before then extends the rent, for free, no sooner than "
                            + `${HomeUtil.describeDuration(HOME_RENT_EXTENSION_INTERVAL_MS)} from now.`};
                case TooManyHomes:
                    return {error: TOO_MANY_HOMES};
                case TooFewDollars:
                    return {error: `It costs $${price}, and you hold $${getDollars(ctx)}. ${GET_DOLLARS_NOTE}`};
                case PriceChanged:
                    return {error: "Its price changed as you asked, and no dollars were spent: look, and ask again."};
                case Unavailable:
                    return {error: "It isn't for rent any more, and no dollars were spent: look lists the homes as they "
                        + "are now."};
                default:
                    return {error: theirs ? "It couldn't be extended, and your rent goes on as it was. Try again later."
                        : "It couldn't be paid for, and no dollars were spent. Try again later."};
            }
        }
        finally
        {
            asking.delete(user.id);
        }
    },
    // Ends the agent's rent of the home a sign of its room names, at once.
    terminate: async (ctx: AgentUserContext, signId: string): Promise<object> =>
    {
        const room = AgentRoomUtil.getCurrentRoom(ctx);
        if (room == undefined)
            return {error: "You aren't in a room."};
        const sign = room.objectById[signId];
        if (sign == undefined || !ZoneRentObjectTypeConfig.util.isKiosk(sign))
            return {error: NO_SUCH_SIGN};
        const user = ctx.user;
        if (HomeUtil.getStatus(room, sign).renterUserName != user.userName)
            return {error: "That home isn't yours: only your own rent can be ended (look marks your homes with yours)."};
        if (asking.has(user.id))
            return {error: "You are asking at a sign already: wait for its answer."};

        asking.add(user.id);
        try
        {
            ctx.inbox.takeHomeRentAnswer();
            if (!await AgentSignalUtil.send(ctx, "terminateRentSignal", new TerminateRentSignal(room.id, signId)))
                return {error: "You asked at a sign a moment ago: wait a second, and ask again."};
            const answer = ctx.inbox.takeHomeRentAnswer();
            const {Terminated, Unavailable} = HomeRentOutcomeEnumMap;
            switch (answer?.outcome)
            {
                case Terminated:
                    return {ended: describeHome(room, user, room.objectById[signId] ?? sign, Date.now()),
                        note: "Its restricted zones are no longer yours to build in, and what you built stays in them, "
                            + "for whoever rents it next."};
                case Unavailable:
                    return {error: "It isn't your rent to end any more: look lists the homes as they are now."};
                default:
                    return {error: "It couldn't be ended, and your rent goes on. Try again later."};
            }
        }
        finally
        {
            asking.delete(user.id);
        }
    },
}

// A home as its sign shows it to this user: whose it is, with how long their own rent has left; and what renting or
// extending it there would cost them now, where they may, with how much later their rent would then end.
function describeHome(room: Room, user: User, sign: AddObjectSignal, now: number): object
{
    const status = HomeUtil.getStatus(room, sign);
    const rented = status.renterUserName.length > 0;
    const yours = rented && status.renterUserName == user.userName;
    const offer = HomeUtil.getOffer(status, user, now);
    const transform = ObjectAttachmentUtil.quantize(sign.objectTypeIndex, sign.transform);
    return {
        id: sign.objectId,
        name: status.zoneName,
        on: AgentGridUtil.getFaceBehind(transform.pos, transform.dir),
        monthlyFee: status.monthlyFee,
        forRent: rented ? undefined : true,
        rentedBy: (rented && !yours) ? status.renterUserName : undefined,
        yours: yours ? true : undefined,
        rentEndsIn: yours ? HomeUtil.describeDuration(status.rentEndTime - now) : undefined,
        price: (offer != "none") ? HomeUtil.getPrice(status, offer) : undefined,
        adds: (offer == "extend") ? HomeUtil.describeDuration(HomeUtil.getTimeAdded(status.rentEndTime, now)) : undefined,
    };
}

function getDistance(from: Vec3, to: Vec3): number
{
    return Math.round(10 * Math.hypot(from.x - to.x, from.y - to.y, from.z - to.z) / VOXEL_CELL_SIZE) / 10;
}

function getDollars(ctx: AgentUserContext): number
{
    return ctx.inventory[InventoryItemTypeEnumMap.Dollar] ?? 0;
}

export default AgentHomeUtil;
