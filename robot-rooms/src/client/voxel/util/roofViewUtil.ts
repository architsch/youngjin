import { COLLISION_LAYER_HEIGHT, MAX_ROOM_Y } from "../../../shared/system/sharedConstants";
import CameraMode from "../../graphics/types/cameraMode";
import { roofShownObservable } from "../../system/clientObservables";

// From here up, what an orbit is around is on the roof or over it: a hair under the roof, since a stored height is a hair
// off.
const LOWEST_ON_ROOF_Y = MAX_ROOM_Y - 0.25 * COLLISION_LAYER_HEIGHT;

// Whether the view is of the room from over it, rather than from within.
let viewIsFromOver = false;

// When the room's roof is drawn: the tops of its highest blocks, which can be stood on (see VoxelQueryUtil.isRoofVoxelQuad).
// Only for who or what is over it, since it would hide the room from a camera that looks down into it. Its quads are lent
// instances of the voxel mesh as any others are, for as long as they show (see VoxelGameObject).
const RoofViewUtil =
{
    // Each frame, with how high the camera stands. From within the room the roof is never seen, so in first person it
    // stays once drawn: a player bouncing over it on a fan's wind has it drawn once, not at every bounce. An orbit goes
    // by what it is around: at the sides of a hole in the ceiling, or on the wall at the bottom of one, seen from over it
    // and from within alike, it stays as it was, so that whoever breaks the roof has the rest of it still there to break.
    update: (cameraMode: CameraMode, cameraY: number): void =>
    {
        if (cameraMode.type == "firstPerson")
            viewIsFromOver = cameraY > MAX_ROOM_Y;
        else if (cameraMode.type == "orbit")
        {
            const {y} = cameraMode.target.center;
            viewIsFromOver = y >= LOWEST_ON_ROOF_Y || (viewIsFromOver && y >= MAX_ROOM_Y - COLLISION_LAYER_HEIGHT);
        }
        else
            viewIsFromOver = false;

        const shown = viewIsFromOver || (cameraMode.type == "firstPerson" && roofShownObservable.peek());
        if (shown != roofShownObservable.peek())
            roofShownObservable.set(shown);
    },
    // As the camera leaves the player it was looking for.
    reset: (): void =>
    {
        viewIsFromOver = false;
        if (roofShownObservable.peek())
            roofShownObservable.set(false);
    },
}

export default RoofViewUtil;
