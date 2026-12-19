/**
 * Homes for tests, as the game holds them: a room's restricted zones of one name, and the kiosks they are rented at
 * (see HomeUtil).
 */
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import ZoneRentState from "../../../src/shared/object/types/zoneRentState";
import ZoneRentStateUtil from "../../../src/shared/object/util/zoneRentStateUtil";
import Vec3 from "../../../src/shared/math/types/vec3";
import Room from "../../../src/shared/room/types/room";
import { DEFAULT_HOME_RENT_DOLLARS } from "../../../src/shared/system/sharedConstants";
import { restrictedZonesChangedObservable } from "../../../src/shared/system/sharedObservables";
import { makeZoneSignal, NO_ONE, ZoneBlocks } from "./restrictedZone";

let numKiosksMade = 0;

/** Lays a restricted zone of that name straight into a room, kept for nobody unless a user is named. */
export function addHomeZone(room: Room, zoneName: string, blocks: ZoneBlocks, userName: string = NO_ONE): AddObjectSignal
{
    const zone = makeZoneSignal(room, blocks, userName);
    zone.metadata[ObjectMetadataKeyEnumMap.Label] = new EncodableByteString(zoneName);
    room.objectGroup.addObject(zone);
    restrictedZonesChangedObservable.set(room.id);
    return zone;
}

/**
 * A kiosk as an admin would put it up, not yet in any room: for rent at the default fee, unless it says otherwise. A rent
 * it is given was paid at its fee, unless it says otherwise.
 */
export function makeKiosk(roomID: string, state: Partial<ZoneRentState>,
    {objectId = `kiosk-${++numKiosksMade}`, pos = {x: 16, y: 2, z: 16}, dir = {x: 0, y: 0, z: 1}, sourceUserID = "admin",
        sourceUserName = "Admin"}: {objectId?: string, pos?: Vec3, dir?: Vec3, sourceUserID?: string,
        sourceUserName?: string} = {}): AddObjectSignal
{
    const {paidFee, ...given} = state;
    const terms = {zoneName: "", monthlyFee: DEFAULT_HOME_RENT_DOLLARS, renterUserName: "", rentEndTime: 0, ...given};
    return new AddObjectSignal(roomID, sourceUserID, sourceUserName, ObjectTypeConfigMap.getIndexByType("ZoneRent"),
        objectId, new ObjectTransform({...pos}, {...dir}, {x: 1.5, y: 1, z: 1}),
        {[ObjectMetadataKeyEnumMap.ZoneRent]: new EncodableByteString(ZoneRentStateUtil.encode({...terms,
            paidFee: paidFee ?? ((terms.renterUserName.length > 0) ? terms.monthlyFee : 0)}))});
}

/** Puts such a kiosk straight into a room. */
export function addKiosk(room: Room, state: Partial<ZoneRentState>, options: Parameters<typeof makeKiosk>[2] = {}):
    AddObjectSignal
{
    const kiosk = makeKiosk(room.id, state, options);
    room.objectGroup.addObject(kiosk);
    restrictedZonesChangedObservable.set(room.id);
    return kiosk;
}
