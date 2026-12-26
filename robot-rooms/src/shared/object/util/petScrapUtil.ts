import Room from "../../room/types/room";
import ObjectTypeConfigMap from "../maps/objectTypeConfigMap";
import AddObjectSignal from "../types/addObjectSignal";
import { ObjectCategoryEnumMap } from "../types/objectCategory";
import { ObjectMetadata } from "../types/objectMetadata";
import { ObjectMetadataKeyEnumMap } from "../types/objectMetadataKey";
import { PetActionEnumMap } from "../types/petAction";
import PetOwnerUtil from "./petOwnerUtil";
import PetRecordUtil from "./petRecordUtil";
import PetShownStateUtil from "./petShownStateUtil";

// How long a pet's scrap is seen coming back to life, before the pet stands in its place (see PetRevivalServerUtil).
export const PET_REVIVAL_MS = 5500;
// How far off the floor the scrap is drawn risen meanwhile, in world units.
export const PET_REVIVAL_RISE = 0.4;

// What is left of a pet (see PetScrapObjectTypeConfig), as whoever owned the pet may bring it back from it, for the price
// of a new one (see PetServerUtil). It keeps the pet's id, which the pet comes back under, in what it shows of itself: as
// its PetState's target. The scrap's type imports this, so it looks the types up only inside its functions.
const PetScrapUtil =
{
    // What scrap shows of itself: the pet it was, and whether that is coming back.
    encodeState: (petId: string, reviving: boolean): string =>
    {
        return PetShownStateUtil.encode({...PetShownStateUtil.decode(""), targetId: petId,
            action: reviving ? PetActionEnumMap.Reviving : PetActionEnumMap.Dead});
    },
    // "" for scrap that no pet anyone owned left (see ProceduralRoomObjectUtil).
    getPetId: (scrap: AddObjectSignal): string =>
    {
        const {targetId} = PetShownStateUtil.getObjectState(scrap);
        return PetRecordUtil.isPetId(targetId) ? targetId : "";
    },
    isReviving: (scrap: {metadata: ObjectMetadata}): boolean =>
    {
        return PetShownStateUtil.decode(scrap.metadata[ObjectMetadataKeyEnumMap.PetState]?.str ?? "").action
            == PetActionEnumMap.Reviving;
    },
    // Whether a pet is coming back from scrap in the room, where it will stand.
    isComingBack: (room: Room, petId: string): boolean =>
    {
        if (room.objectGroup.getCategoryCount(ObjectCategoryEnumMap.PetScrap) == 0)
            return false;
        const scrapTypeIndex = ObjectTypeConfigMap.getIndexByType("PetScrap");
        return Object.values(room.objectById).some(obj => obj.objectTypeIndex == scrapTypeIndex
            && PetScrapUtil.isReviving(obj) && PetScrapUtil.getPetId(obj) == petId);
    },
    // Whether the scrap's pet is a user's to bring back: once theirs, neither back already nor on its way, and they in the
    // room, on whose player it is listed. They need room among their pets for it besides (see MAX_PETS_PER_USER).
    isOfferedTo: (room: Room, scrap: AddObjectSignal, userID: string): boolean =>
    {
        const petId = PetScrapUtil.getPetId(scrap);
        return scrap.objectTypeIndex == ObjectTypeConfigMap.getIndexByType("PetScrap") && scrap.sourceUserID == userID
            && petId.length > 0 && !PetScrapUtil.isReviving(scrap)
            && PetOwnerUtil.findPlayer(room, userID) != undefined
            && PetOwnerUtil.findRecord(room, userID, petId) == undefined;
    },
}

export default PetScrapUtil;
