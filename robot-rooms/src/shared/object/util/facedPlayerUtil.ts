import Vector3DUtil from "../../math/util/vector3DUtil";
import ObjectTypeConfigMap from "../maps/objectTypeConfigMap";
import AddObjectSignal from "../types/addObjectSignal";
import { PLAYER_HEIGHT, PLAYER_RADIUS_XZ } from "../types/objectTypeConfig/playerObjectTypeConfig";
import AdminPrefsUtil from "./adminPrefsUtil";
import NpcFacingUtil from "./npcFacingUtil";
import SpeakerActivityUtil from "./speakerActivityUtil";

// A player has another right in front of them within this far across the floor, and this many degrees of the way they
// face.
export const FACED_PLAYER_DISTANCE = 4;
export const FACED_PLAYER_DEGREES = 30;

// Whom a player is talking with, by the way they stand: while they face another player close by, what they type and say
// is for that player alone, and no helper or pet takes it for its own, however near or directly faced.
const FacedPlayerUtil =
{
    // The nearest player right in front of a player (by their object), undefined for none: a ghost is nobody, and one
    // editing, reading or away is nobody to talk with for now.
    find: (objectById: {[objectId: string]: AddObjectSignal}, playerObjectId: string): AddObjectSignal | undefined =>
    {
        const player = objectById[playerObjectId];
        if (player == undefined)
            return undefined;
        const {pos, dir} = player.transform;
        // A player's transform points behind it (see SpawnHotspotUtil).
        const facing = Vector3DUtil.scale(dir, -1);
        const playerTypeIndex = ObjectTypeConfigMap.getIndexByType("Player");
        let nearest: AddObjectSignal | undefined = undefined;
        let nearestDistance = FACED_PLAYER_DISTANCE;
        for (const objectId in objectById)
        {
            const other = objectById[objectId];
            if (other.objectTypeIndex != playerTypeIndex || objectId == playerObjectId || AdminPrefsUtil.isGhost(other)
                || !SpeakerActivityUtil.isInPlay(SpeakerActivityUtil.get(other)))
            {
                continue;
            }
            const at = other.transform.pos;
            const distance = Math.hypot(at.x - pos.x, at.z - pos.z);
            // One it stands inside, as arrivals at a door may, is out of its sight, whichever way it faces. Higher or
            // lower by less than a body's height is up a few steps, but never on another storey.
            if (distance >= PLAYER_RADIUS_XZ && distance <= nearestDistance && Math.abs(at.y - pos.y) < PLAYER_HEIGHT
                && NpcFacingUtil.getDegreesOff(pos, facing, at) <= FACED_PLAYER_DEGREES)
            {
                nearest = other;
                nearestDistance = distance;
            }
        }
        return nearest;
    },
}

export default FacedPlayerUtil;
