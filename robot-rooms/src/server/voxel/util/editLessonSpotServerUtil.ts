import { FTUEElementCodeEnumMap } from "../../../shared/user/types/ftueElementCode";
import FTUEElementUtil from "../../../shared/user/util/ftueElementUtil";
import EditLessonSpotResultSignal from "../../../shared/voxel/types/editLessonSpotResultSignal";
import EditLessonSpotSignal from "../../../shared/voxel/types/editLessonSpotSignal";
import EditLessonSpotUtil from "../../../shared/voxel/util/editLessonSpotUtil";
import VoxelQueryUtil from "../../../shared/voxel/util/voxelQueryUtil";
import VoxelUpdateUtil from "../../../shared/voxel/util/voxelUpdateUtil";
import ServerRoomManager from "../../room/serverRoomManager";
import UserContext from "../../sockets/types/userContext";

// Keeps a spot of a room for a user's editing lesson (see EditLessonSpotUtil), and tells them which: the first of the
// faces their browser proposes that they may paint and build on now, which leaves out what anyone else's lesson has.
// Only for someone with the lesson still to finish, so that nobody keeps others off a spot at will. It is given up
// as they finish the lesson (see UserCommandUtil) or leave the room (see ServerRoomManager), at their browser's word, and
// by itself after a while.
const EditLessonSpotServerUtil =
{
    onEditLessonSpotSignalReceived: (ctx: UserContext, signal: EditLessonSpotSignal): void =>
    {
        const user = ctx.user;
        EditLessonSpotUtil.release(user.id);
        if (signal.quadIndices.length == 0)
            return;

        const room = ServerRoomManager.roomRuntimeMemories[ServerRoomManager.currentRoomIDByUserID[user.id]]?.room;
        const owesLesson = !FTUEElementUtil.has(user.ftue, FTUEElementCodeEnumMap.ExitEditMode);
        const quadIndex = (room == undefined || !owesLesson) ? undefined
            : signal.quadIndices.slice(0, EditLessonSpotSignal.MAX_QUADS).find(quadIndex => {
                if (!VoxelQueryUtil.isValidVoxelQuadIndex(quadIndex))
                    return false;
                const builtQuadIndex = VoxelQueryUtil.getVoxelBlockAddTargetQuadIndex(quadIndex);
                return builtQuadIndex >= 0 && VoxelUpdateUtil.canSetVoxelQuadTexture(user, room, quadIndex)
                    && VoxelUpdateUtil.canAddVoxelBlock(user, room, builtQuadIndex);
            });
        if (room != undefined && quadIndex != undefined)
            EditLessonSpotUtil.keep(user.id, room.id, quadIndex);
        ctx.addPendingSignalToUser("editLessonSpotResultSignal", new EditLessonSpotResultSignal(quadIndex ?? -1));
    },
}

export default EditLessonSpotServerUtil;
