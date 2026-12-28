import Vec3 from "../../math/types/vec3";
import { MAX_ROOM_X, MAX_ROOM_Z } from "../../system/sharedConstants";
import Voxel from "../../voxel/types/voxel";
import VoxelVertex from "../../voxel/types/voxelVertex";
import VoxelWalker from "../../voxel/types/voxelWalker";
import VoxelPathUtil from "../../voxel/util/voxelPathUtil";
import { ChatTellWay } from "../types/chatTellWay";

// One sent to tell someone something goes to them only by a walk shorter than this, in world units: half the room's
// width.
export const TELL_MAX_WAY = Math.min(MAX_ROOM_X, MAX_ROOM_Z) / 2;
// With no way to them at all, it can't reach them only where they are no farther off than this across the floor, a
// third of the room's width: farther off, it doesn't know where they are.
export const TELL_NEAR_DISTANCE = Math.min(MAX_ROOM_X, MAX_ROOM_Z) / 3;
// What it calls whoever it was to tell, in its own words about them, where they go unnamed: a pet's own human, and
// anyone else.
export const TOLD_OWNER = "my owner";
export const TOLD_UNNAMED = "that one";
// How far from someone's feet the place they stand at is looked for, in vertices and layers.
const STANDING_RADIUS = 2;

// What a helper or a pet sent to tell someone something (see ChatTaskKind) finds out before it goes, wherever it is
// played.
const ChatTellUtil =
{
    // Whether it can go to them: from, to: its feet and theirs, none for someone who is not there. The way is one its own
    // body walks (walker, isOpen, passes: see VoxelPathUtil.findReach), right up to where they stand.
    judge: (voxels: Voxel[], from: Vec3, to: Vec3 | undefined, walker: VoxelWalker,
        isOpen: (vertex: VoxelVertex) => boolean, passes?: (vertex: VoxelVertex) => boolean): ChatTellWay =>
    {
        if (to == undefined)
            return "lost";
        const start = VoxelPathUtil.findStandingVertexNear(voxels, from, 1, undefined, walker);
        const goal = VoxelPathUtil.findStandingVertexNear(voxels, to, STANDING_RADIUS, isOpen, walker);
        const reaches = (maxDistance: number): boolean => start != undefined && goal != undefined
            && VoxelPathUtil.getPathWithin(VoxelPathUtil.findReach(voxels, start, maxDistance, passes, isOpen, walker),
                goal) != undefined;
        if (reaches(TELL_MAX_WAY))
            return "open";
        const unreached = ChatTellUtil.judgeUnreached(from, to);
        // (A way too long for it is one it doesn't know of.)
        return (unreached == "closed" && reaches(Infinity)) ? "lost" : unreached;
    },
    // What it finds of someone no way of its own leads to: near enough, that it can't get to them, and else nothing of
    // where they are.
    judgeUnreached: (from: Vec3, to: Vec3 | undefined): ChatTellWay =>
    {
        return (to != undefined && Math.hypot(to.x - from.x, to.z - from.z) <= TELL_NEAR_DISTANCE) ? "closed" : "lost";
    },
}

export default ChatTellUtil;
