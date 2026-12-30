import AABB3 from "../../math/types/aabb3";
import Vec3 from "../../math/types/vec3";
import NumUtil from "../../math/util/numUtil";
import PhysicsRoom from "../../physics/types/physicsRoom";
import PhysicsColliderStateUtil from "../../physics/util/physicsColliderStateUtil";
import { COLLISION_LAYER_HEIGHT } from "../../system/sharedConstants";
import Voxel from "../../voxel/types/voxel";
import OpenSpaceDropUtil from "../../voxel/util/openSpaceDropUtil";
import { PLAYER_EYE_HEIGHT, PLAYER_HEIGHT, PLAYER_RADIUS_XZ } from "../types/objectTypeConfig/playerObjectTypeConfig";

// Pitch per unit of ground drop ahead. The drop is a neighbourhood average, so even a sheer drop
// arrives well short of its depth.
const PITCH_PER_DROP = 0.7;

// How far down the room ahead or a fall pitches the gaze, in radians.
export const MAX_PITCH_DOWN = 0.8;

// How far up or down a spot pitches the gaze, in radians: short of vertical, where turning would spin the
// view about its middle.
const MAX_PITCH_TOWARD_SPOT = 1.3;

// Gap under the feet past which a player is falling: more than one collision layer, so stepping down
// a stair isn't a fall.
const FREE_FALL_CLEARANCE = 1.2 * COLLISION_LAYER_HEIGHT;

// Footprint inset of the ground probe, so a wall touched from the side isn't taken for ground.
const GROUND_PROBE_INSET = 0.1;

const eyeTemp: Vec3 = {x: 0, y: 0, z: 0};
const groundProbe: AABB3 = {
    center: {x: 0, y: 0, z: 0},
    halfSize: {
        x: PLAYER_RADIUS_XZ - GROUND_PROBE_INSET,
        y: 0.5 * FREE_FALL_CLEARANCE,
        z: PLAYER_RADIUS_XZ - GROUND_PROBE_INSET,
    },
};

// How far up or down a player looks: the pitch its first-person view turns to, in radians, up being positive (see
// FirstPersonCameraPose, and AgentBodyUtil for an agent's). Its transform's direction tells it along with the way it
// faces, and its head shows it (see PlayerCompositionUtil). A player's place is its middle.
const PlayerGazeUtil =
{
    getEyes: (playerPos: Vec3): Vec3 =>
    {
        return {x: playerPos.x, y: playerPos.y + PLAYER_EYE_HEIGHT, z: playerPos.z};
    },
    // A player's transform points behind it (see SpawnHotspotUtil), and so down as the player looks up.
    getPitch: (dir: Vec3): number =>
    {
        return Math.atan2(-dir.y, Math.hypot(dir.x, dir.z));
    },
    // The direction that tells a pitch, for a player whose own is level and of length 1.
    withPitch: (dir: Vec3, pitch: number): Vec3 =>
    {
        const share = Math.cos(pitch);
        return {x: share * dir.x, y: -Math.sin(pitch), z: share * dir.z};
    },
    // The pitch of the line of sight from the eye to a spot, whichever way the player faces. Facing the
    // spot, that brings it level with the middle of the view.
    getPitchToward: (playerPos: Vec3, spot: Vec3): number =>
    {
        const pitch = Math.atan2(spot.y - (playerPos.y + PLAYER_EYE_HEIGHT),
            Math.hypot(spot.x - playerPos.x, spot.z - playerPos.z));
        return NumUtil.clampInRange(pitch, -MAX_PITCH_TOWARD_SPOT, MAX_PITCH_TOWARD_SPOT);
    },
    // Down by how far the room ahead drops below the level the player stands at. forwardDir: the way the player
    // faces, level and of length 1.
    getPitchForRoomAhead: (voxels: Voxel[], playerPos: Vec3, forwardDir: Vec3): number =>
    {
        eyeTemp.x = playerPos.x;
        eyeTemp.y = playerPos.y + PLAYER_EYE_HEIGHT;
        eyeTemp.z = playerPos.z;
        const drop = OpenSpaceDropUtil.getDropAhead(voxels, eyeTemp, forwardDir, playerPos.y - 0.5 * PLAYER_HEIGHT);
        return -NumUtil.clampInRange(PITCH_PER_DROP * drop, 0, MAX_PITCH_DOWN);
    },
    // Nothing solid under the player's footprint within FREE_FALL_CLEARANCE of the feet.
    isFalling: (physicsRoom: PhysicsRoom, playerPos: Vec3): boolean =>
    {
        groundProbe.center.x = playerPos.x;
        groundProbe.center.y = playerPos.y - 0.5 * PLAYER_HEIGHT - 0.5 * FREE_FALL_CLEARANCE;
        groundProbe.center.z = playerPos.z;
        return !PhysicsColliderStateUtil.boxOverlapsHardCollider(physicsRoom, groundProbe);
    },
}

export default PlayerGazeUtil;
