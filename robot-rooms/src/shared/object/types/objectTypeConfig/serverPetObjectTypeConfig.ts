import Room from "../../../room/types/room";
import RoomValidationUtil from "../../../room/util/roomValidationUtil";
import { PET_PRICE_DOLLARS } from "../../../system/sharedConstants";
import User from "../../../user/types/user";
import AddObjectSignal from "../addObjectSignal";
import { ObjectCategoryEnumMap } from "../objectCategory";
import { ObjectMetadataKeyEnumMap } from "../objectMetadataKey";
import SetObjectMetadataSignal from "../setObjectMetadataSignal";
import SetObjectTransformSignal from "../setObjectTransformSignal";
import PetBodyUtil from "../../util/petBodyUtil";
import PetTypeConfigUtil from "../../util/petTypeConfigUtil";
import ObjectTypeConfig from "./objectTypeConfig";

// A server-side pet: one an admin generated, which stays with the room it was put in rather than follow them (see
// PetObjectTypeConfig), and is nobody's, whoever generated it (see PetOwnerUtil.getOwnerUserID). The room keeps it,
// where it is and how it is (its PetNeeds), and the server plays it for as long as anyone is there (see PetPlayUtil);
// nobody else moves it. Its health and its charge are kept at the levels its identity names (see PetIdentity), so it
// never dies, and nothing goes into it (see PetInjectionUtil). Any admin changes who it is, its sign included, and
// removes it, which sells it to them.
const ServerPetObjectTypeConfig =
{
    objectType: "ServerPet",
    persistent: true,
    autoUnload: true,
    category: ObjectCategoryEnumMap.ServerPet,
    price: PET_PRICE_DOLLARS,
    movedAsBody: true,
    canUserAddObject: (user: User, room: Room, obj: AddObjectSignal) => {
        return RoomValidationUtil.userIsAdmin(user) && PetTypeConfigUtil.isGeneratedBy(user, room, obj, true)
            && PetBodyUtil.isClear(room, obj.transform.pos);
    },
    canUserRemoveObject: (user: User, room: Room, obj: AddObjectSignal) => {
        return RoomValidationUtil.userIsAdmin(user);
    },
    canUserSetObjectTransform: (user: User, room: Room, obj: AddObjectSignal, signal: SetObjectTransformSignal) => {
        return false;
    },
    canUserSetObjectMetadata: (user: User, room: Room, obj: AddObjectSignal, signal: SetObjectMetadataSignal) => {
        if (PetTypeConfigUtil.isIdentityOfNewObject(room, obj, signal.metadataKey))
            return obj.sourceUserID == user.id;
        return signal.metadataKey == ObjectMetadataKeyEnumMap.PetIdentity && RoomValidationUtil.userIsAdmin(user)
            && PetTypeConfigUtil.isWhole(signal.metadataValue, true);
    },
    components: {
        spawnedByAny: PetTypeConfigUtil.getComponents(),
    },
} satisfies ObjectTypeConfig;

export default ServerPetObjectTypeConfig;
