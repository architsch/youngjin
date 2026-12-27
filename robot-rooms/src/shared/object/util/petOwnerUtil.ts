import Room from "../../room/types/room";
import ObjectTypeConfigMap from "../maps/objectTypeConfigMap";
import AddObjectSignal from "../types/addObjectSignal";
import PetRecord from "../types/petRecord";
import { SpeakerActivityEnumMap } from "../types/speakerActivity";
import PetRecordUtil from "./petRecordUtil";
import SpeakerActivityUtil from "./speakerActivityUtil";

// The pets a user owns, as the room they are in holds them: on their player there (see PetRecordUtil).
const PetOwnerUtil =
{
    // Whose a pet is: the user's who generated it, for one that follows them (see PetObjectTypeConfig); nobody's ("")
    // for one the room keeps (see ServerPetObjectTypeConfig), whichever admin generated it.
    getOwnerUserID: (pet: AddObjectSignal): string =>
    {
        return (pet.objectTypeIndex == ObjectTypeConfigMap.getIndexByType("Pet")) ? pet.sourceUserID : "";
    },
    // A user's player in a room; undefined while they aren't in it.
    findPlayer: (room: Room, userID: string): AddObjectSignal | undefined =>
    {
        const playerTypeIndex = ObjectTypeConfigMap.getIndexByType("Player");
        for (const objectId in room.objectById)
        {
            const obj = room.objectById[objectId];
            if (obj.objectTypeIndex == playerTypeIndex && obj.sourceUserID == userID)
                return obj;
        }
        return undefined;
    },
    // None while the user isn't in the room.
    getRecords: (room: Room, userID: string): PetRecord[] =>
    {
        return PetRecordUtil.getPlayerRecords(PetOwnerUtil.findPlayer(room, userID));
    },
    // The user's record of a pet by its id, which is its object's.
    findRecord: (room: Room, userID: string, petId: string): PetRecord | undefined =>
    {
        return PetOwnerUtil.getRecords(room, userID).find(record => record.petId == petId);
    },
    // Whether an object is a pet of either living type (see PetObjectTypeConfig, ServerPetObjectTypeConfig).
    isPet: (obj: AddObjectSignal | undefined): boolean =>
    {
        return obj != undefined && (obj.objectTypeIndex == ObjectTypeConfigMap.getIndexByType("Pet")
            || obj.objectTypeIndex == ObjectTypeConfigMap.getIndexByType("ServerPet"));
    },
    // Whether a pet is offline along with its owner, by their player in its room: nobody plays it for now, since a
    // browser gives its user's pets no beat while its page is hidden, and is heard by nobody without its connection
    // (see PlayerActivityUtil, SeatHoldUtil). One the room keeps is the server's to play, whoever generated it.
    isOffline: (pet: AddObjectSignal, ownerPlayer: AddObjectSignal | undefined): boolean =>
    {
        return pet.objectTypeIndex == ObjectTypeConfigMap.getIndexByType("Pet") && ownerPlayer != undefined
            && SpeakerActivityUtil.get(ownerPlayer) == SpeakerActivityEnumMap.Away;
    },
}

export default PetOwnerUtil;
