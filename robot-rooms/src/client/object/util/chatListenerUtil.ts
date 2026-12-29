import App from "../../app";
import ClientObjectManager from "../clientObjectManager";
import type NpcGameObject from "../types/gameObject/npcGameObject";
import PetDriverUtil from "./petDriverUtil";
import { answerShownObservable, chatLineObservable, chatTypingObservable, singlePlayerChatLineObservable, updateObservable,
    viewDegreesObservable } from "../../system/clientObservables";
import { PET_HITBOX_WIDTH } from "../../../shared/graphics/mesh/composition/types/compositionConstants/petCompositionConstants";
import Vec3 from "../../../shared/math/types/vec3";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import ChatTalk from "../../../shared/object/types/chatTalk";
import { PLAYER_RADIUS_XZ } from "../../../shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import AdminPrefsUtil from "../../../shared/object/util/adminPrefsUtil";
import ChatTalkUtil from "../../../shared/object/util/chatTalkUtil";
import FacedPlayerUtil from "../../../shared/object/util/facedPlayerUtil";
import HelperBehaviorUtil, { HEARING_DISTANCE } from "../../../shared/object/util/helperBehaviorUtil";
import NpcFacingUtil from "../../../shared/object/util/npcFacingUtil";
import PetListenerUtil, { PET_HEARING_DISTANCE } from "../../../shared/object/util/petListenerUtil";

const LISTENER_KEY = "chatListenerUtil";
const NPC_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Npc");
// How much nearer than the edge of its hearing a helper or a pet has to be to count as in front of the user.
const IN_FRONT_HEARING_MARGIN = 1;

type Listener = {objectId: string, at: Vec3, halfWidth: number};

// Whom the user is talking with (see ChatTalkUtil), kept as the server keeps it of them (see HelperAgentUtil).
let talk: ChatTalk | undefined = undefined;

const ChatListenerUtil =
{
    // Those a line of the user's is for, were it said now, by their objects' ids: the player right in front of them (see
    // FacedPlayerUtil), and the helper and the pet that will hear it, by the rule the server goes by (see
    // HelperBehaviorUtil.pickListener), from where each is shown here. Whom they are talking with already come first,
    // then the one they face most directly.
    find: (text: string): string[] =>
    {
        const picked = pick(text);
        if (picked == undefined)
            return [];
        const {speaker, facing, viewDegrees, facedPlayer, helper, pet} = picked;
        const current = ChatListenerUtil.getTalk();
        const isKept = (one: Listener) => ChatTalkUtil.keeps(current, one, speaker, facing, viewDegrees);
        return [facedPlayer, helper, pet].filter((one): one is Listener => one != undefined)
            .sort((a, b) => Number(isKept(b)) - Number(isKept(a))
                || (NpcFacingUtil.isFacedOver(speaker, facing, a, b) ? -1 : 1)).map(({objectId}) => objectId);
    },
    // Whom the user plainly has in front of them to talk to, whoever they face most directly first: of the helper and the
    // pet that would hear a line now, those well within their hearing and the middle of the user's view, which are likely
    // to be there still once it is typed; with neither, the player right in front of the user.
    findInFront: (): string[] =>
    {
        const picked = pick("");
        if (picked == undefined)
            return [];
        const {speaker, facing, viewDegrees, facedPlayer, helper, pet} = picked;
        const isPlain = (one: Listener | undefined, hearingDistance: number): one is Listener => one != undefined
            && Math.hypot(one.at.x - speaker.x, one.at.z - speaker.z) <= hearingDistance - IN_FRONT_HEARING_MARGIN
            && NpcFacingUtil.isCentered(speaker, facing, one.at, viewDegrees);
        const inFront = [...isPlain(helper, HEARING_DISTANCE) ? [helper] : [], ...isPlain(pet, PET_HEARING_DISTANCE) ? [pet] : []]
            .sort((a, b) => NpcFacingUtil.isFacedOver(speaker, facing, a, b) ? -1 : 1);
        return (inFront.length > 0 ? inFront : facedPlayer != undefined ? [facedPlayer] : []).map(({objectId}) => objectId);
    },
    getTalk: (): ChatTalk | undefined =>
    {
        return ChatTalkUtil.getCurrent(talk, Date.now());
    },
}

chatLineObservable.addListener(LISTENER_KEY, ({userID, text}) => {
    if (userID == App.getUser()?.id)
        noteLine(text);
});
singlePlayerChatLineObservable.addListener(LISTENER_KEY, text => noteLine(text));
answerShownObservable.addListener(LISTENER_KEY, objectId => {
    talk = ChatTalkUtil.afterAnswer(talk, objectId, Date.now());
});
updateObservable.addListener(LISTENER_KEY, () => {
    if (chatTypingObservable.peek())
        talk = ChatTalkUtil.afterTyping(talk, Date.now());
});

function noteLine(text: string): void
{
    const {helper, pet} = pick(text) ?? {};
    talk = ChatTalkUtil.afterLine([helper, pet], Date.now());
}

function pick(text: string): {speaker: Vec3, facing: Vec3, viewDegrees: number, facedPlayer: Listener | undefined,
    helper: Listener | undefined, pet: Listener | undefined} | undefined
{
    const room = App.getCurrentRoom();
    const me = ClientObjectManager.getMyPlayer();
    if (room == undefined || me == undefined || AdminPrefsUtil.isGhost(me.params))
        return undefined;
    const player = FacedPlayerUtil.find(room.objectById, me.params.objectId);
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
        ChatListenerUtil.getTalk());
    return {speaker, facing, viewDegrees,
        facedPlayer: player && {objectId: player.objectId, at: player.transform.pos, halfWidth: PLAYER_RADIUS_XZ},
        helper: helper && {objectId: helper.objectId, at: helper.at, halfWidth: PLAYER_RADIUS_XZ},
        pet: pet && {objectId: pet.objectId, at: pet.at, halfWidth: PET_HITBOX_WIDTH / 2}};
}

export default ChatListenerUtil;
