import ClientObjectManager from "../../object/clientObjectManager";
import ObjectSelection from "../../graphics/types/gizmo/objectSelection";
import VoxelQuadSelection from "../../graphics/types/gizmo/voxelQuadSelection";
import Room from "../../../shared/room/types/room";
import VoxelQueryUtil from "../../../shared/voxel/util/voxelQueryUtil";

// Goes back to a selection left earlier (see RoomEditUtil, UserMonitorSelectionUtil).
const ReselectionUtil =
{
    // Selects again what a selection was of, if it can be selected now: the same quad, or the same object, which a
    // removal undone has since made anew.
    trySelect: (room: Room, selection: VoxelQuadSelection | ObjectSelection): boolean =>
    {
        if (selection instanceof VoxelQuadSelection)
        {
            const voxel = VoxelQueryUtil.getVoxel(room.voxelGrid.voxels,
                VoxelQueryUtil.getVoxelRowFromQuadIndex(selection.quadIndex),
                VoxelQueryUtil.getVoxelColFromQuadIndex(selection.quadIndex));
            return voxel != undefined && VoxelQuadSelection.trySelect(voxel, selection.quadIndex);
        }
        const gameObject = ClientObjectManager.getObjectById(selection.gameObject.params.objectId);
        return gameObject != undefined && gameObject.canBeSelected() && ObjectSelection.trySelect(gameObject);
    },
}

export default ReselectionUtil;
