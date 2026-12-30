import Vec3 from "../../../../math/types/vec3";
import Geometry3DUtil from "../../../../math/util/geometry3DUtil";
import NumUtil from "../../../../math/util/numUtil";
import Vector3DUtil from "../../../../math/util/vector3DUtil";
import { PLAYER_HEAD_MAX_TILT, PLAYER_HEAD_PIVOT_IN_UNITS,
    UNIT_PLAYER_PART_LENGTH } from "../types/compositionConstants/playerCompositionConstants";
import InstancedMeshCompositionPart from "../types/instancedMeshCompositionPart";

const PIVOT: Vec3 = {x: 0, y: PLAYER_HEAD_PIVOT_IN_UNITS * UNIT_PLAYER_PART_LENGTH, z: 0};

// How a character's head, its ears and hat with it, stands for how far up or down a player looks (see PlayerGazeUtil), or a
// helper (see NpcFacingUtil).
const PlayerCompositionUtil =
{
    // Marks the parts the neck carries, as built, with how they stand while the character looks straight ahead.
    markHead: (headParts: InstancedMeshCompositionPart[]): void =>
    {
        for (const part of headParts)
        {
            // The up it is drawn with while the head is level (see InstancedPartUtil).
            const {up} = Geometry3DUtil.getAxisFacingBasis(part.dir);
            part.headRest = {offset: part.offset, dir: part.dir, up};
        }
    },
    // Tilts them by a pitch, as far as the head goes.
    poseHead: (parts: InstancedMeshCompositionPart[], pitch: number): void =>
    {
        const tilt = NumUtil.clampInRange(pitch, -PLAYER_HEAD_MAX_TILT, PLAYER_HEAD_MAX_TILT);
        for (const part of parts)
        {
            const rest: {offset: Vec3, dir: Vec3, up: Vec3} | undefined = part.headRest;
            if (rest == undefined)
                continue;
            part.offset = Vector3DUtil.add(PIVOT, tiltUp(Vector3DUtil.subtract(rest.offset, PIVOT), tilt));
            part.dir = tiltUp(rest.dir, tilt);
            part.up = tiltUp(rest.up, tilt);
        }
    },
}

// Turns a vector about the body's right, which lifts what is in front (-z, see FORWARD_DIR).
function tiltUp(v: Vec3, angle: number): Vec3
{
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return {x: v.x, y: v.y * cos - v.z * sin, z: v.y * sin + v.z * cos};
}

export default PlayerCompositionUtil;
