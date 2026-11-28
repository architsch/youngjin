import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import { ObjectCategoryEnumMap } from "../../../shared/object/types/objectCategory";
import PetObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/petObjectTypeConfig";
import RemoveObjectSignal from "../../../shared/object/types/removeObjectSignal";
import PetShareUtil from "../../../shared/object/util/petShareUtil";
import RoomRuntimeMemory from "../../../shared/room/types/roomRuntimeMemory";
import ErrorUtil from "../../../shared/system/util/errorUtil";
import ServerRoomManager from "../../room/serverRoomManager";
import ServerUserManager from "../../user/serverUserManager";
import ServerObjectManager from "../serverObjectManager";
import PetPlayUtil from "./petPlayUtil";

const PET_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(PetObjectTypeConfig.objectType);

// When each pet that follows its owner was first found in a room, by object id, for as long as the room is loaded.
const firstFoundAtByMemory = new WeakMap<RoomRuntimeMemory, Map<string, number>>();

// Keeps each owner in a room to their share of its places for pets (see PetShareUtil), from the socket flush. As someone
// with pets comes in, or someone there generates their first, the share shrinks, and the pets over an owner's share go
// out, those in the room longest first, as they would on their owner's leaving: a pet just generated past it is the
// newest there, so another of theirs goes in its place. Each then waits outside, as one the room has no room for does,
// until the share grows again (see PetDriverUtil, PetPlayUtil).
const PetShareServerUtil =
{
    stepAll: (): void =>
    {
        const now = Date.now();
        for (const memory of Object.values(ServerRoomManager.roomRuntimeMemories))
        {
            try
            {
                sendOutExcess(memory, now);
            }
            catch (err)
            {
                console.error(`PetShareServerUtil.stepAll :: (roomID = ${memory.room.id}) Error: ${ErrorUtil.getErrorMessage(err)}`);
            }
        }
    },
}

function sendOutExcess(memory: RoomRuntimeMemory, now: number): void
{
    const room = memory.room;
    if (room.objectGroup.getCategoryCount(ObjectCategoryEnumMap.Pet) == 0)
    {
        firstFoundAtByMemory.delete(memory);
        return;
    }
    let firstFoundAt = firstFoundAtByMemory.get(memory);
    if (firstFoundAt == undefined)
        firstFoundAtByMemory.set(memory, firstFoundAt = new Map());
    for (const objectId of [...firstFoundAt.keys()])
    {
        if (room.objectById[objectId] == undefined)
            firstFoundAt.delete(objectId);
    }
    const petsByOwner = new Map<string, AddObjectSignal[]>();
    for (const objectId in room.objectById)
    {
        const obj = room.objectById[objectId];
        if (obj.objectTypeIndex != PET_TYPE_INDEX)
            continue;
        if (!firstFoundAt.has(objectId))
            firstFoundAt.set(objectId, now);
        const pets = petsByOwner.get(obj.sourceUserID);
        if (pets == undefined)
            petsByOwner.set(obj.sourceUserID, [obj]);
        else
            pets.push(obj);
    }

    const share = PetShareUtil.getShare(room);
    for (const [userID, pets] of petsByOwner)
    {
        const owner = ServerUserManager.getSocketUserContext(userID)?.user;
        if (pets.length <= share || owner == undefined)
            continue;
        // How those the server plays (an agent's) are goes into the owner's record first, which they come in again as.
        PetPlayUtil.noteLeaving(room.id, userID);
        pets.sort((a, b) => firstFoundAt.get(a.objectId)! - firstFoundAt.get(b.objectId)!);
        for (const pet of pets.slice(0, pets.length - share))
            ServerObjectManager.removeObjectAsServer(room, owner, new RemoveObjectSignal(room.id, pet.objectId));
    }
}

export default PetShareServerUtil;
