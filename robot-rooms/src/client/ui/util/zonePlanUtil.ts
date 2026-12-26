import { ZoneHandle } from "../types/zoneHandle";
import NumUtil from "../../../shared/math/util/numUtil";
import RoomVolume from "../../../shared/room/types/roomVolume";
import { COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, NUM_VOXEL_COLS, NUM_VOXEL_ROWS } from "../../../shared/system/sharedConstants";

// New zone size in voxels: grabbable on a phone, obviously resizable.
export const NEW_ZONE_SIZE = 12;

// How zones are laid out on a plan of a room (see ZoneGrid), whatever they are zones of. The plan looks down on the
// room, so it sets a zone's rows and columns, and leaves it the layers it has.
const ZonePlanUtil =
{
    // The blocks of a zone added on the plan: at the room's centre (the plan scrolls to it), from the floor to the
    // ceiling.
    makeNewZoneBlocks: (): RoomVolume =>
    {
        const rowMin = Math.floor((NUM_VOXEL_ROWS - NEW_ZONE_SIZE) / 2);
        const colMin = Math.floor((NUM_VOXEL_COLS - NEW_ZONE_SIZE) / 2);
        return new RoomVolume(rowMin, rowMin + NEW_ZONE_SIZE - 1, colMin, colMin + NEW_ZONE_SIZE - 1,
            COLLISION_LAYER_MIN, COLLISION_LAYER_MAX);
    },

    // A zone's blocks after a drag of whole voxels from where it began, so edges always snap: of its body, which
    // moves it, or of a handle, which moves the edges it is on.
    applyDrag: (blocks: RoomVolume, handle: ZoneHandle | "body", rowDelta: number, colDelta: number): RoomVolume =>
    {
        let {rowMin, rowMax, colMin, colMax} = blocks;
        if (handle == "body")
        {
            // Clamp the shift (not individual edges), so moving never resizes.
            const rowShift = NumUtil.clampInRange(rowDelta, -rowMin, NUM_VOXEL_ROWS - 1 - rowMax);
            const colShift = NumUtil.clampInRange(colDelta, -colMin, NUM_VOXEL_COLS - 1 - colMax);
            rowMin += rowShift;
            rowMax += rowShift;
            colMin += colShift;
            colMax += colShift;
        }
        else
        {
            // Edges stop at the opposite edge: minimum one voxel, never inverted.
            if (handle == "nw" || handle == "n" || handle == "ne")
                rowMin = NumUtil.clampInRange(rowMin + rowDelta, 0, rowMax);
            if (handle == "sw" || handle == "s" || handle == "se")
                rowMax = NumUtil.clampInRange(rowMax + rowDelta, rowMin, NUM_VOXEL_ROWS - 1);
            if (handle == "nw" || handle == "w" || handle == "sw")
                colMin = NumUtil.clampInRange(colMin + colDelta, 0, colMax);
            if (handle == "ne" || handle == "e" || handle == "se")
                colMax = NumUtil.clampInRange(colMax + colDelta, colMin, NUM_VOXEL_COLS - 1);
        }
        return new RoomVolume(rowMin, rowMax, colMin, colMax, blocks.collisionLayerMin, blocks.collisionLayerMax);
    },
}

export default ZonePlanUtil;
