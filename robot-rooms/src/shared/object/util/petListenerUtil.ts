import Vec3 from "../../math/types/vec3";
import Vector3DUtil from "../../math/util/vector3DUtil";
import Room from "../../room/types/room";
import VoxelPathUtil from "../../voxel/util/voxelPathUtil";
import VoxelQueryUtil from "../../voxel/util/voxelQueryUtil";
import ObjectTypeConfigMap from "../maps/objectTypeConfigMap";
import AddObjectSignal from "../types/addObjectSignal";
import { PLAYER_EYE_HEIGHT, PLAYER_HEIGHT } from "../types/objectTypeConfig/playerObjectTypeConfig";
import { PetActionEnumMap } from "../types/petAction";
import PetBehavior from "../types/petBehavior";
import PetListener from "../types/petListener";
import PetListeners from "../types/petListeners";
import PetPersonSighting from "../types/petPersonSighting";
import { SpeakerActivityEnumMap } from "../types/speakerActivity";
import NpcFacingUtil, { MAX_VIEW_DEGREES, WAITING_VIEW_SLACK } from "./npcFacingUtil";
import NpcPaceUtil, { FACED_MARGIN_DISTANCE } from "./npcPaceUtil";
import PetBehaviorUtil, { HEAD_HEIGHT } from "./petBehaviorUtil";
import PetBodyUtil from "./petBodyUtil";
import PetIdentityUtil from "./petIdentityUtil";
import PetOwnerUtil from "./petOwnerUtil";
import PetShownStateUtil from "./petShownStateUtil";
import SpeakerActivityUtil from "./speakerActivityUtil";

// A pet hears someone who speaks this near it, on its own floor (feet within this height of its own), or in its sight
// and less than a person's height above or below it: up on a thing, or down a few steps.
export const PET_HEARING_DISTANCE = 5;
// How much farther the pet waiting on someone typing it a line still hears them: it walks on for a moment before the
// telling reaches it and it stops.
export const PET_WAITING_HEARING_SLACK = 1.5;
export const SAME_FLOOR_HEIGHT = 1;

const A = PetActionEnumMap;

// Which of a room's pets a line someone says may be for (see HelperBehaviorUtil.pickListener, which picks among them
// and the room's helpers): read from the room as the server keeps it, and as each browser does, by what the pets show
// of themselves. Asleep, in a fight or in a fright, a pet hears as any other, and leaves that to answer (see
// PetBehaviorUtil.attend). One that is dead or out of battery hears nothing, nor one nobody plays for now (see isPlayed),
// nor one out of the speaker's view, who wouldn't see its answer: its name calls that one over instead (see
// PetBehaviorUtil.hear).
const PetListenerUtil =
{
    // speaker: where whoever says the line stands, at their middle, the way they face, and how far to each side of it
    // they see (see VIEW_DEGREES). waitingPetId: the pet that stood waiting on them as they typed it, if whoever asks
    // knows of one (see HelperAgentUtil): it is found a little farther off, and a little past the edge of their view,
    // where it only waits on (see HelperBehaviorUtil.pickWaitedOn), since it walked on before it stopped.
    find: (room: Room, text: string, speaker: Vec3, facing: Vec3, viewDegrees: number,
        waitingPetId?: string): PetListeners =>
    {
        const listeners = collect(room, text, speaker,
            pet => isInView(speaker, facing, viewDegrees, pet, pet.objectId == waitingPetId), waitingPetId);
        return {...listeners, waiting: listeners.hearing.find(pet => pet.objectId == waitingPetId)};
    },
    // A pet waiting on someone typing it a line (see PetBehaviorUtil.waitFor) waits only while their player shows them
    // typing it, in its hearing and facing it, as far as whoever plays it can tell, whom nobody tells how wide the
    // typist's view is (see UserViewSignal): once they stop, turn away or walk off, it goes back to whatever it was at.
    heedTypist: (room: Room, pet: AddObjectSignal, b: PetBehavior, now: number): void =>
    {
        const typistId = PetBehaviorUtil.getTypist(b);
        if (typistId == undefined)
            return;
        const typist = room.objectById[typistId];
        if (typist == undefined || SpeakerActivityUtil.get(typist) != SpeakerActivityEnumMap.Typing
            || !hears(room, pet, typist.transform.pos, PET_WAITING_HEARING_SLACK)
            || !isInView(typist.transform.pos, Vector3DUtil.scale(typist.transform.dir, -1), MAX_VIEW_DEGREES, pet, true))
        {
            PetBehaviorUtil.letGo(b, now);
        }
    },
    // A pet slows down for whoever of the people about faces it from near enough to talk to it (see NpcPaceUtil).
    // getViewDegrees: how far to each side one of them sees, by user id, as far as whoever plays the pet can tell.
    heedOnlookers: (room: Room, pet: AddObjectSignal, b: PetBehavior, people: PetPersonSighting[],
        getViewDegrees: (userID: string) => number): void =>
    {
        const onlookers = people.map(({userID, objectId}) =>
            ({player: room.objectById[objectId], viewDegrees: getViewDegrees(userID)}));
        b.facedPace = NpcPaceUtil.getFacedPace(b.at, PET_HEARING_DISTANCE, onlookers.filter(({player}) =>
            hears(room, pet, player.transform.pos, FACED_MARGIN_DISTANCE)));
    },
    // The nearest pet the line would have been for, had whoever said it faced it; undefined for none.
    findUnfaced: (room: Room, text: string, speaker: Vec3, facing: Vec3, viewDegrees: number): PetListener | undefined =>
    {
        const unfaced = collect(room, text, speaker, pet => !isInView(speaker, facing, viewDegrees, pet));
        return [...(unfaced.named == undefined) ? [] : [unfaced.named], ...unfaced.hearing].sort((a, b) =>
            Math.hypot(a.at.x - speaker.x, a.at.z - speaker.z) - Math.hypot(b.at.x - speaker.x, b.at.z - speaker.z))[0];
    },
}

// Of the room's pets that pass the test, those a line may be for, as find has it.
function collect(room: Room, text: string, speaker: Vec3, passes: (pet: AddObjectSignal) => boolean,
    waitingPetId?: string): PetListeners
{
    const listeners: PetListeners = {named: undefined, hearing: [], waiting: undefined};
    const awayUserIDs = findAwayUserIDs(room);
    for (const objectId in room.objectById)
    {
        const pet = room.objectById[objectId];
        if (!PetOwnerUtil.isPet(pet))
            continue;
        const shown = PetShownStateUtil.getObjectState(pet);
        if (shown.action == A.Dead || shown.powerless || !isPlayed(pet, awayUserIDs) || !passes(pet))
            continue;
        const listener = toListener(pet);
        if (listener.name.length > 0 && PetBehaviorUtil.mentions(text, listener.name))
            listeners.named ??= listener;
        if (hears(room, pet, speaker, (objectId == waitingPetId) ? PET_WAITING_HEARING_SLACK : 0))
            listeners.hearing.push(listener);
    }
    return listeners;
}

// Whether a pet hears whoever speaks from there (at their middle), or would from so much nearer.
function hears(room: Room, pet: AddObjectSignal, speaker: Vec3, slack: number): boolean
{
    const feet = PetBodyUtil.getFeet(pet.transform.pos);
    if (Math.hypot(feet.x - speaker.x, feet.z - speaker.z) > PET_HEARING_DISTANCE + slack)
        return false;
    const rise = Math.abs(feet.y - VoxelPathUtil.feetOf(speaker).y);
    return rise <= SAME_FLOOR_HEIGHT || (rise < PLAYER_HEIGHT && VoxelQueryUtil.isLineClear(room.voxelGrid.voxels,
        {x: speaker.x, y: speaker.y + PLAYER_EYE_HEIGHT, z: speaker.z}, {x: feet.x, y: feet.y + HEAD_HEIGHT, z: feet.z}));
}

// Those in a room whose page is hidden or whose connection dropped, as their player shows (see PlayerActivityUtil).
function findAwayUserIDs(room: Room): Set<string>
{
    const playerTypeIndex = ObjectTypeConfigMap.getIndexByType("Player");
    return new Set(Object.values(room.objectById).filter(obj => obj.objectTypeIndex == playerTypeIndex
        && SpeakerActivityUtil.get(obj) == SpeakerActivityEnumMap.Away).map(player => player.sourceUserID));
}

// Whether anyone plays a pet for now: a browser gives its user's pets no beat while its page is hidden, so one of
// theirs would turn to nobody and say nothing. (A pet the room keeps is the server's to play, whoever generated it.)
function isPlayed(pet: AddObjectSignal, awayUserIDs: Set<string>): boolean
{
    return pet.objectTypeIndex != ObjectTypeConfigMap.getIndexByType("Pet") || !awayUserIDs.has(pet.sourceUserID);
}

function isInView(speaker: Vec3, facing: Vec3, viewDegrees: number, pet: AddObjectSignal,
    waiting: boolean = false): boolean
{
    return NpcFacingUtil.getDegreesOff(speaker, facing, pet.transform.pos)
        <= viewDegrees + (waiting ? WAITING_VIEW_SLACK : 0);
}

function toListener(pet: AddObjectSignal): PetListener
{
    return {objectId: pet.objectId, name: PetIdentityUtil.getObjectIdentity(pet).name, at: {...pet.transform.pos}};
}

export default PetListenerUtil;
