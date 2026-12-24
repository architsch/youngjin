import App from "../../app";
import ClientObjectManager from "../clientObjectManager";
import type NpcGameObject from "../types/gameObject/npcGameObject";
import PetDriverUtil from "./petDriverUtil";
import { viewDegreesObservable } from "../../system/clientObservables";
import { PET_HITBOX_WIDTH } from "../../../shared/graphics/mesh/composition/types/compositionConstants/petCompositionConstants";
import Vec3 from "../../../shared/math/types/vec3";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import { PLAYER_RADIUS_XZ } from "../../../shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import AdminPrefsUtil from "../../../shared/object/util/adminPrefsUtil";
import FacedPlayerUtil from "../../../shared/object/util/facedPlayerUtil";
import HelperBehaviorUtil from "../../../shared/object/util/helperBehaviorUtil";
import NpcFacingUtil from "../../../shared/object/util/npcFacingUtil";
import PetListenerUtil from "../../../shared/object/util/petListenerUtil";

const NPC_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Npc");

const ChatListenerUtil =
{
    // Those a line of the user's is for, were it said now, by their objects' ids, the one they face most directly first:
    // the player right in front of them (see FacedPlayerUtil), and the helper and the pet that will hear it, by the rule
    // the server goes by (see HelperBehaviorUtil.pickListener), from where each is shown here.
    find: (text: string): string[] =>
    {
        const room = App.getCurrentRoom();
        const me = ClientObjectManager.getMyPlayer();
        if (room == undefined || me == undefined || AdminPrefsUtil.isGhost(me.params))
            return [];
        const facedPlayer = FacedPlayerUtil.find(room.objectById, me.params.objectId);
        const now = Date.now();
        // Where each was last shown standing, rather than at home, where the room keeps it.
        const helpers = Object.values(room.objectById)
            .filter(obj => obj.objectTypeIndex == NPC_TYPE_INDEX && HelperBehaviorUtil.isPlayed(obj))
            .map(obj => {
                const body = ClientObjectManager.getObjectById(obj.objectId) as NpcGameObject | undefined;
                return {...HelperBehaviorUtil.create(obj, now), objectId: obj.objectId,
                    at: body?.getShownAt() ?? {...obj.transform.pos}};
            });
        // A player's transform points behind it, so it faces the other way (see PlayerController).
        const turned = me.direction.negate();
        const facing = {x: turned.x, y: turned.y, z: turned.z};
        const speaker = {x: me.position.x, y: me.position.y, z: me.position.z};
        const viewDegrees = viewDegreesObservable.peek();
        const {helper, pet} = HelperBehaviorUtil.pickListener(helpers, text, speaker, facing, viewDegrees,
            PetListenerUtil.find(room, text, speaker, facing, viewDegrees, PetDriverUtil.getPetWaitingOnUser()),
            facedPlayer?.transform.pos);
        return [
            {objectId: facedPlayer?.objectId, at: facedPlayer?.transform.pos, halfWidth: PLAYER_RADIUS_XZ},
            {objectId: helper?.objectId, at: helper?.at, halfWidth: PLAYER_RADIUS_XZ},
            {objectId: pet?.objectId, at: pet?.at, halfWidth: PET_HITBOX_WIDTH / 2},
        ].filter((one): one is {objectId: string, at: Vec3, halfWidth: number} => one.at != undefined)
            .sort((a, b) => NpcFacingUtil.isFacedOver(speaker, facing, a, b) ? -1 : 1).map(({objectId}) => objectId);
    },
}

export default ChatListenerUtil;
