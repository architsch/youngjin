import Vector3DUtil from "../../../shared/math/util/vector3DUtil";
import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import { ChatTaskKindEnumMap } from "../../../shared/object/types/chatTaskKind";
import { PetActionEnumMap } from "../../../shared/object/types/petAction";
import { PetFrightCauseEnumMap } from "../../../shared/object/types/petFrightCause";
import PetShownState from "../../../shared/object/types/petShownState";
import PetIdentityUtil from "../../../shared/object/util/petIdentityUtil";
import PetOwnerUtil from "../../../shared/object/util/petOwnerUtil";
import PetShownStateUtil from "../../../shared/object/util/petShownStateUtil";
import Room from "../../../shared/room/types/room";
import PetIncidentLog from "../types/petIncidentLog";
import PetMention from "../types/petMention";
import ChatMemoryUtil from "./chatMemoryUtil";
import OwnHistoryUtil from "./ownHistoryUtil";

const A = PetActionEnumMap;
const C = PetFrightCauseEnumMap;
// How long after a pet was set on what it does about that pet is still its answer to it: a talk may hold it meanwhile.
const FIGHT_MS = 30_000;

// The frights and fights of the pets, noted among each one's own last few minutes (see OwnHistoryUtil) as the server
// takes what whoever plays a pet has it show: that it panics, runs or is shaken, with what put it in that fright, and
// that it sets on another pet, which has that among its own too. An attack someone asked it for is a task of theirs
// instead (see ActivityLogUtil.noteTask).
const PetIncidentUtil =
{
    // shownBefore: what it showed until now, as its PetState metadata held it.
    noteShown: (room: Room, obj: AddObjectSignal, shownBefore: string, now: number = Date.now()): void =>
    {
        if (!PetOwnerUtil.isPet(obj))
            return;
        const before = PetShownStateUtil.decode(shownBefore);
        const shown = PetShownStateUtil.getObjectState(obj);
        if (shown.action == A.Attack)
        {
            if (before.action != A.Attack || before.targetId != shown.targetId)
                noteAttack(room, obj, shown, now);
        }
        else if (shown.frightCause != C.None)
            noteFright(room, obj, before, shown, now);
    },
}

function noteAttack(room: Room, pet: AddObjectSignal, shown: PetShownState, now: number): void
{
    const other = room.objectById[shown.targetId];
    if (!PetOwnerUtil.isPet(other))
        return;
    const by = toMention(room, pet), on = toMention(room, other);
    const unanswered = findUnanswered(by.key, now, on.key);
    if (unanswered != undefined)
    {
        unanswered.did = "foughtBack";
        return;
    }
    if (shown.task != ChatTaskKindEnumMap.Attack)
        OwnHistoryUtil.fileIncident(by.key, {at: now, kind: "attack", on});
    OwnHistoryUtil.fileIncident(on.key, {at: now, kind: "attacked", by});
}

// A fright is one until it is over, however long the pet runs about in it: a new one only if that has it do more than it
// did already. One that a talk kept it from acting on it may act on once the talk is over.
function noteFright(room: Room, pet: AddObjectSignal, before: PetShownState, shown: PetShownState, now: number): void
{
    const key = ChatMemoryUtil.getKeyOfPet(room.id, pet);
    const did = (shown.action == A.Panic) ? "panicked" : (shown.action == A.Flee) ? "ran" : "stayed";
    if (shown.frightCause == C.Attack)
    {
        const unanswered = findUnanswered(key, now);
        if (unanswered != undefined && did != "stayed")
            unanswered.did = "ran";
        return;
    }
    if (before.frightCause != C.None)
    {
        const latest = OwnHistoryUtil.getIncidents(key, now).pop();
        const held = before.action == A.Chat;
        if (held && latest?.kind == "fright" && latest.did == "stayed")
            latest.did = did;
        if (held || did == "stayed" || shown.action == before.action)
            return;
    }
    const fight = (shown.frightCause == C.Fight) ? findFight(room, pet) : undefined;
    OwnHistoryUtil.fileIncident(key, {at: now, kind: "fright", cause: shown.frightCause, did,
        ...(fight == undefined) ? {} : {fight}});
}

// The last time another pet (byKey: that one, if given) set on this one, if it has done nothing about it yet.
function findUnanswered(key: string, now: number, byKey?: string): Extract<PetIncidentLog, {kind: "attacked"}> | undefined
{
    for (const log of OwnHistoryUtil.getIncidents(key, now).reverse())
    {
        if (log.kind == "attacked" && (byKey == undefined || log.by.key == byKey))
            return (log.did == undefined && now - log.at <= FIGHT_MS) ? log : undefined;
    }
    return undefined;
}

// The nearest fight to a pet that it has no part in.
function findFight(room: Room, pet: AddObjectSignal): {by: PetMention, on: PetMention} | undefined
{
    const fights: {by: AddObjectSignal, on: AddObjectSignal, distance: number}[] = [];
    for (const objectId in room.objectById)
    {
        const by = room.objectById[objectId];
        const shown = (objectId != pet.objectId && PetOwnerUtil.isPet(by)) ? PetShownStateUtil.getObjectState(by) : undefined;
        const on = (shown?.action == A.Attack) ? room.objectById[shown.targetId] : undefined;
        if (on != undefined && on.objectId != pet.objectId && PetOwnerUtil.isPet(on))
            fights.push({by, on, distance: Vector3DUtil.distSqr(by.transform.pos, pet.transform.pos)});
    }
    const nearest = fights.sort((a, b) => a.distance - b.distance)[0];
    return (nearest == undefined) ? undefined : {by: toMention(room, nearest.by), on: toMention(room, nearest.on)};
}

function toMention(room: Room, pet: AddObjectSignal): PetMention
{
    const userID = PetOwnerUtil.getOwnerUserID(pet);
    return {key: ChatMemoryUtil.getKeyOfPet(room.id, pet), name: PetIdentityUtil.getObjectIdentity(pet).name,
        ...(userID.length == 0) ? {} : {owner: {userID, name: pet.sourceUserName}}};
}

export default PetIncidentUtil;
