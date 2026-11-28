import Room from "../../room/types/room";
import ObjectCategoryConfigMap from "../maps/objectCategoryConfigMap";
import ObjectTypeConfigMap from "../maps/objectTypeConfigMap";
import { ObjectCategoryEnumMap } from "../types/objectCategory";
import PetRecordUtil, { MAX_PETS_PER_USER } from "./petRecordUtil";

// How a room's places for the pets that follow their owners in are shared among those owners (see PetObjectTypeConfig):
// each has room for an equal share at once, so that a room crowded with owners holds some of every one's pets, whoever
// came in first. The pet types import it, so it looks the types up only inside its functions.
const PetShareUtil =
{
    // How many of their pets each owner in the room may have in it at once: an equal share of its places for them among
    // the users in it who own any, never less than one, nor more than anyone owns.
    getShare: (room: Room): number =>
    {
        const playerTypeIndex = ObjectTypeConfigMap.getIndexByType("Player");
        let owners = 0;
        for (const objectId in room.objectById)
        {
            const obj = room.objectById[objectId];
            if (obj.objectTypeIndex == playerTypeIndex && PetRecordUtil.getPlayerRecords(obj).length > 0)
                ++owners;
        }
        return Math.max(1, Math.min(MAX_PETS_PER_USER, Math.floor(getPlaces() / Math.max(1, owners))));
    },
    // How many of the user's pets are in the room.
    countIn: (room: Room, userID: string): number =>
    {
        const petTypeIndex = ObjectTypeConfigMap.getIndexByType("Pet");
        let count = 0;
        for (const objectId in room.objectById)
        {
            const obj = room.objectById[objectId];
            if (obj.objectTypeIndex == petTypeIndex && obj.sourceUserID == userID)
                ++count;
        }
        return count;
    },
    // Whether another of the user's pets may come into the room: one of its places for pets free, and the user's share
    // of them not taken up.
    hasRoomFor: (room: Room, userID: string): boolean =>
    {
        return room.objectGroup.getCategoryCount(ObjectCategoryEnumMap.Pet) < getPlaces()
            && PetShareUtil.countIn(room, userID) < PetShareUtil.getShare(room);
    },
}

function getPlaces(): number
{
    return ObjectCategoryConfigMap.getMaxCountPerRoom(ObjectCategoryEnumMap.Pet);
}

export default PetShareUtil;
