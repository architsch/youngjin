import Vec3 from "../../../shared/math/types/vec3";
import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import ZoneRentObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/zoneRentObjectTypeConfig";
import HomeUtil from "../../../shared/object/util/homeUtil";
import ObjectAttachmentUtil from "../../../shared/object/util/objectAttachmentUtil";
import Room from "../../../shared/room/types/room";
import { VOXEL_CELL_SIZE } from "../../../shared/system/sharedConstants";
import AgentGridUtil from "./agentGridUtil";

// Homes as an agent sees them (see HomeUtil), each by its sign, the kiosk a person rents it at. No tool rents one: homes
// are for people alone (see HomeUtil.getOffer).
const AgentHomeUtil =
{
    // The room's homes, nearest first, one for each sign that rents one out. A sign whose home the room has no zone of is
    // left out, as a door that leads nowhere is.
    describeHomes: (room: Room, from: Vec3): object[] =>
    {
        return ZoneRentObjectTypeConfig.util.getKiosks(room)
            .filter(sign => HomeUtil.getStatus(room, sign).exists)
            .map(sign => ({sign, distance: getDistance(from, sign.transform.pos)}))
            .sort((a, b) => a.distance - b.distance)
            .map(({sign, distance}) => ({...describeHome(room, sign), distance}));
    },
}

function describeHome(room: Room, sign: AddObjectSignal): object
{
    const {zoneName, monthlyFee, renterUserName} = HomeUtil.getStatus(room, sign);
    const rented = renterUserName.length > 0;
    const transform = ObjectAttachmentUtil.quantize(sign.objectTypeIndex, sign.transform);
    return {
        id: sign.objectId,
        name: zoneName,
        on: AgentGridUtil.getFaceBehind(transform.pos, transform.dir),
        monthlyFee,
        forRent: rented ? undefined : true,
        rentedBy: rented ? renterUserName : undefined,
    };
}

function getDistance(from: Vec3, to: Vec3): number
{
    return Math.round(10 * Math.hypot(from.x - to.x, from.y - to.y, from.z - to.z) / VOXEL_CELL_SIZE) / 10;
}

export default AgentHomeUtil;
