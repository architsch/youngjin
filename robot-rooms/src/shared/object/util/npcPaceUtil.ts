import Vec3 from "../../math/types/vec3";
import NumUtil from "../../math/util/numUtil";
import Vector3DUtil from "../../math/util/vector3DUtil";
import Onlooker from "../types/onlooker";
import NpcFacingUtil from "./npcFacingUtil";
import SpeakerActivityUtil from "./speakerActivityUtil";

// The share of its usual pace a helper or a pet goes at while someone faces it from near enough to talk to it.
export const FACED_PACE = 0.5;
// It slows down to that little by little: from this much short of where a line of theirs would reach it, to as much past
// that, in degrees off the way they face and in world units away from them.
export const FACED_MARGIN_DEGREES = 10;
export const FACED_MARGIN_DISTANCE = 1.5;

// How a helper or a pet slows down for those who come up to it, so that they can talk to it without a chase.
const NpcPaceUtil =
{
    // The share of its usual pace that one with its feet there, hearing that far, goes at: by whichever of the onlookers
    // has it most in front of them.
    getFacedPace: (at: Vec3, hearingDistance: number, onlookers: Onlooker[]): number =>
    {
        const frontness = Math.max(0, ...onlookers.map(onlooker => getFrontness(at, hearingDistance, onlooker)));
        return 1 - (1 - FACED_PACE) * frontness;
    },
}

// How far in front of someone it is, from 0 to 1, by the way they face or by how near they are, whichever is less: half
// where a line of theirs begins to reach it. Someone editing, reading or away has nothing in front of them.
function getFrontness(at: Vec3, hearingDistance: number, {player, viewDegrees}: Onlooker): number
{
    if (!SpeakerActivityUtil.isInPlay(SpeakerActivityUtil.get(player)))
        return 0;
    const {pos, dir} = player.transform;
    // A player's transform points behind it (see SpawnHotspotUtil).
    const degreesOff = NpcFacingUtil.getDegreesOff(pos, Vector3DUtil.scale(dir, -1), at);
    const distance = Math.hypot(at.x - pos.x, at.z - pos.z);
    return Math.min(ease(viewDegrees - degreesOff, FACED_MARGIN_DEGREES),
        ease(hearingDistance - distance, FACED_MARGIN_DISTANCE));
}

// From 0, a margin short of a threshold, to 1, a margin past it (all at once, with no margin).
function ease(past: number, margin: number): number
{
    return NumUtil.clampInRange(0.5 + 0.5 * past / Math.max(margin, 1e-6), 0, 1);
}

export default NpcPaceUtil;
