import { COLLISION_LAYER_HEIGHT, MAX_ROOM_Y } from "../../../shared/system/sharedConstants";
import CameraMode from "../../graphics/types/cameraMode";
import { roofShownObservable } from "../../system/clientObservables";

// An orbit is around one of the room's highest blocks, or something as high, from a little under that block's middle up. It
// stays so down to the block's underside, or a body hovering about there would have the roof drawn over and over.
const LOWEST_TOP_BLOCK_MIDDLE_Y = MAX_ROOM_Y - 0.75 * COLLISION_LAYER_HEIGHT;
const TOP_BLOCK_UNDERSIDE_Y = MAX_ROOM_Y - COLLISION_LAYER_HEIGHT;

// Whether the view is one the roof belongs in.
let viewTakesInRoof = false;

// When the room's roof is drawn: the tops of its highest blocks, which can be stood on (see VoxelQueryUtil.isRoofVoxelQuad).
// Not always, since it would hide the room from a camera that looks down into it. Its quads are lent instances of the voxel
// mesh as any others are, for as long as they show (see VoxelGameObject).
const RoofViewUtil =
{
    // Each frame, with how high the camera stands. From within the room the roof is never seen, so in first person it
    // stays once drawn: a player bouncing over it on a fan's wind has it drawn once, not at every bounce. An orbit goes
    // by what it is around: any face of a block that has a part of the roof on it will do, a ceiling's seen from within
    // too, so that the roof is there to edit for whoever turns the view over it, without going up.
    update: (cameraMode: CameraMode, cameraY: number): void =>
    {
        if (cameraMode.type == "firstPerson")
            viewTakesInRoof = cameraY > MAX_ROOM_Y;
        else if (cameraMode.type == "orbit")
        {
            const {y} = cameraMode.target.center;
            viewTakesInRoof = y >= (viewTakesInRoof ? TOP_BLOCK_UNDERSIDE_Y : LOWEST_TOP_BLOCK_MIDDLE_Y);
        }
        else
            viewTakesInRoof = false;

        const shown = viewTakesInRoof || (cameraMode.type == "firstPerson" && roofShownObservable.peek());
        if (shown != roofShownObservable.peek())
            roofShownObservable.set(shown);
    },
    // As the camera leaves the player it was looking for.
    reset: (): void =>
    {
        viewTakesInRoof = false;
        if (roofShownObservable.peek())
            roofShownObservable.set(false);
    },
}

export default RoofViewUtil;
