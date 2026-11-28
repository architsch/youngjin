import Vec3 from "../../math/types/vec3";
import Room from "../../room/types/room";
import VoxelPathUtil from "../../voxel/util/voxelPathUtil";
import AddObjectSignal from "../types/addObjectSignal";
import { PetActionEnumMap } from "../types/petAction";
import PetListener from "../types/petListener";
import PetListeners from "../types/petListeners";
import NpcFacingUtil from "./npcFacingUtil";
import PetBehaviorUtil from "./petBehaviorUtil";
import PetBodyUtil from "./petBodyUtil";
import PetIdentityUtil from "./petIdentityUtil";
import PetOwnerUtil from "./petOwnerUtil";
import PetShownStateUtil from "./petShownStateUtil";

// A pet hears someone who speaks this near it, on its own floor (feet within this height of its own).
export const PET_HEARING_DISTANCE = 5;
const SAME_FLOOR_HEIGHT = 1;
// A line is for a pet only where whoever says it faces it, within this many degrees across the floor: about half the
// width of a first-person view in a wide window (see GraphicsManager's camera).
export const PET_VIEW_DEGREES = 45;

const A = PetActionEnumMap;
// What a pet is too taken up with to hear anyone but by its name, which finds it however far off it is.
const DEAF_ACTIONS = [A.Sleep, A.Panic, A.Attack, A.Flee];

// Which of a room's pets a line someone says may be for (see HelperBehaviorUtil.pickListener, which picks among them
// and the room's helpers): read from the room as the server keeps it, and as each browser does, by what the pets show
// of themselves. One that is dead or out of battery hears nothing, nor one the speaker doesn't face, who wouldn't see
// its answer: its name calls that one over instead (see PetBehaviorUtil.hear).
const PetListenerUtil =
{
    // speaker: where whoever says the line stands, at their middle, and the way they face.
    find: (room: Room, text: string, speaker: Vec3, facing: Vec3): PetListeners =>
    {
        return collect(room, text, speaker, pet => isFaced(speaker, facing, pet));
    },
    // The nearest pet the line would have been for, had whoever said it faced it; undefined for none.
    findUnfaced: (room: Room, text: string, speaker: Vec3, facing: Vec3): PetListener | undefined =>
    {
        const unfaced = collect(room, text, speaker, pet => !isFaced(speaker, facing, pet));
        return [...(unfaced.named == undefined) ? [] : [unfaced.named], ...unfaced.hearing].sort((a, b) =>
            Math.hypot(a.at.x - speaker.x, a.at.z - speaker.z) - Math.hypot(b.at.x - speaker.x, b.at.z - speaker.z))[0];
    },
}

// Of the room's pets that pass the test, those a line may be for, as find has it.
function collect(room: Room, text: string, speaker: Vec3, passes: (pet: AddObjectSignal) => boolean): PetListeners
{
    const feet = VoxelPathUtil.feetOf(speaker);
    const listeners: PetListeners = {named: undefined, hearing: []};
    for (const objectId in room.objectById)
    {
        const pet = room.objectById[objectId];
        if (!PetOwnerUtil.isPet(pet))
            continue;
        const shown = PetShownStateUtil.getObjectState(pet);
        if (shown.action == A.Dead || shown.powerless || !passes(pet))
            continue;
        const listener = toListener(pet);
        if (listener.name.length > 0 && PetBehaviorUtil.mentions(text, listener.name))
            listeners.named ??= listener;
        const {pos} = pet.transform;
        if (!DEAF_ACTIONS.includes(shown.action) && Math.hypot(pos.x - speaker.x, pos.z - speaker.z) <= PET_HEARING_DISTANCE
            && Math.abs(PetBodyUtil.getFeet(pos).y - feet.y) <= SAME_FLOOR_HEIGHT)
        {
            listeners.hearing.push(listener);
        }
    }
    return listeners;
}

function isFaced(speaker: Vec3, facing: Vec3, pet: AddObjectSignal): boolean
{
    return NpcFacingUtil.getDegreesOff(speaker, facing, pet.transform.pos) <= PET_VIEW_DEGREES;
}

function toListener(pet: AddObjectSignal): PetListener
{
    return {objectId: pet.objectId, name: PetIdentityUtil.getObjectIdentity(pet).name, at: {...pet.transform.pos}};
}

export default PetListenerUtil;
