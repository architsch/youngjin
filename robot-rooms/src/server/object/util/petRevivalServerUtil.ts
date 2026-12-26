import EncodableByteString from "../../../shared/networking/types/encodableByteString";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import { FaceExpressionEnumMap } from "../../../shared/object/types/faceExpression";
import { ObjectCategoryEnumMap } from "../../../shared/object/types/objectCategory";
import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../shared/object/types/objectTransform";
import { PetActionEnumMap } from "../../../shared/object/types/petAction";
import PetRecord from "../../../shared/object/types/petRecord";
import RemoveObjectSignal from "../../../shared/object/types/removeObjectSignal";
import NpcFacingUtil from "../../../shared/object/util/npcFacingUtil";
import ObjectUpdateUtil from "../../../shared/object/util/objectUpdateUtil";
import PetBodyUtil from "../../../shared/object/util/petBodyUtil";
import PetEntranceUtil from "../../../shared/object/util/petEntranceUtil";
import PetIdentityUtil from "../../../shared/object/util/petIdentityUtil";
import PetOwnerUtil from "../../../shared/object/util/petOwnerUtil";
import PetScrapUtil, { PET_REVIVAL_MS } from "../../../shared/object/util/petScrapUtil";
import PetShownStateUtil from "../../../shared/object/util/petShownStateUtil";
import Room from "../../../shared/room/types/room";
import RoomRuntimeMemory from "../../../shared/room/types/roomRuntimeMemory";
import { UNIT_VEC3 } from "../../../shared/system/sharedConstants";
import User from "../../../shared/user/types/user";
import { UserTypeEnumMap } from "../../../shared/user/types/userType";
import ServerRoomManager from "../../room/serverRoomManager";
import ServerUserManager from "../../user/serverUserManager";
import ServerObjectManager from "../serverObjectManager";

const PET_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Pet");
const SCRAP_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("PetScrap");
const KEYS = ObjectMetadataKeyEnumMap;
const NOBODY = new User("", "", UserTypeEnumMap.Guest, "", "");

// When each scrap in a room was first found coming back to life, by its object id, for as long as the room is loaded.
const firstFoundAtByMemory = new WeakMap<RoomRuntimeMemory, Map<string, number>>();

// Sees the pets their owners have paid to have back (see PetServerUtil) through coming back to life, from the socket
// flush: each one's scrap is seen at it for PET_REVIVAL_MS, and the pet then stands in its place, thankful (see
// PetBehaviorUtil.giveThanks). It is its owner's all along, so where they have left meanwhile, or there is no room for it,
// only its scrap goes, and it comes in after them as any pet of theirs does (see PetEntranceUtil).
const PetRevivalServerUtil =
{
    stepAll: (): void =>
    {
        const now = Date.now();
        ServerRoomManager.stepRooms("PetRevivalServerUtil.stepAll", memory => stepRoom(memory, now));
    },
}

function stepRoom(memory: RoomRuntimeMemory, now: number): void
{
    const room = memory.room;
    if (room.objectGroup.getCategoryCount(ObjectCategoryEnumMap.PetScrap) == 0)
    {
        firstFoundAtByMemory.delete(memory);
        return;
    }
    const lastFoundAt = firstFoundAtByMemory.get(memory);
    const firstFoundAt = new Map<string, number>();
    firstFoundAtByMemory.set(memory, firstFoundAt);

    for (const scrap of Object.values(room.objectById))
    {
        if (scrap.objectTypeIndex != SCRAP_TYPE_INDEX || !PetScrapUtil.isReviving(scrap))
            continue;
        const owner = ServerUserManager.getSocketUserContext(scrap.sourceUserID)?.user;
        const record = PetOwnerUtil.findRecord(room, scrap.sourceUserID, PetScrapUtil.getPetId(scrap));
        if (owner != undefined && record != undefined)
        {
            const since = lastFoundAt?.get(scrap.objectId) ?? now;
            if (now - since < PET_REVIVAL_MS)
            {
                firstFoundAt.set(scrap.objectId, since);
                continue;
            }
            putBack(room, owner, record, scrap);
        }
        // Once the pet is there, so that its owner's browser never finds neither, and brings it in by the door.
        ServerObjectManager.removeObjectAsServer(room, owner ?? NOBODY, new RemoveObjectSignal(room.id, scrap.objectId));
    }
}

// The pet, right where its scrap was seen coming back to life and facing its way, whoever stands there (bodies push each
// other apart), or beside it, where something solid has been put there meanwhile.
function putBack(room: Room, owner: User, record: PetRecord, scrap: AddObjectSignal): void
{
    const at = PetBodyUtil.getStandingPos(scrap.transform.pos);
    const pos = PetBodyUtil.isClear(room, at) ? at : PetEntranceUtil.findFreeNearby(room, at);
    if (pos == undefined)
        return;
    const facing = NpcFacingUtil.decode(scrap.metadata[KEYS.Facing]?.str ?? "") ?? 0;
    const shown = {...PetShownStateUtil.decode(""), action: PetActionEnumMap.Revived,
        expression: FaceExpressionEnumMap.Happy, targetId: PetOwnerUtil.findPlayer(room, owner.id)?.objectId ?? ""};
    const pet = new AddObjectSignal(room.id, owner.id, owner.userName, PET_TYPE_INDEX, record.petId,
        new ObjectTransform(pos, PetBodyUtil.getDir(facing), {...UNIT_VEC3}), {
            [KEYS.PetIdentity]: new EncodableByteString(PetIdentityUtil.encode(record.identity)),
            [KEYS.PetState]: new EncodableByteString(PetShownStateUtil.encode(shown)),
        });
    if (ObjectUpdateUtil.canAddObject(owner, room, pet, true))
        ServerObjectManager.addObjectAsServer(room, owner, pet);
}

export default PetRevivalServerUtil;
