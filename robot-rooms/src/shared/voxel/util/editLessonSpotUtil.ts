import Room from "../../room/types/room";
import { EDIT_LESSON_SPOT_HOLD_MS } from "../../system/sharedConstants";
import User from "../../user/types/user";
import VoxelQueryUtil from "./voxelQueryUtil";

// The spot kept for each user going through the editing lesson (see EditLessonUtil, on the client): the block their
// lesson's face is of, and the cell that the block built on that face takes. Only the server keeps any (see
// EditLessonSpotServerUtil), so a browser finds none.
const spotByUserID = new Map<string, {roomID: string, cells: string[], until: number}>();

// While a spot is kept, and never for longer than EDIT_LESSON_SPOT_HOLD_MS, nobody but its user may add, take out, move
// or paint a block in it (see VoxelUpdateUtil), so that nothing comes between the lesson's steps.
const EditLessonSpotUtil =
{
    // Keeps the spot of a face for a user, in place of any they had.
    keep: (userID: string, roomID: string, quadIndex: number): void =>
    {
        const cells = [getCellOfBlock(quadIndex), getCellOfBlock(VoxelQueryUtil.getVoxelBlockAddTargetQuadIndex(quadIndex))];
        spotByUserID.set(userID, {roomID, cells, until: Date.now() + EDIT_LESSON_SPOT_HOLD_MS});
    },
    release: (userID: string): void =>
    {
        spotByUserID.delete(userID);
    },
    // Whether a block here is in a spot kept for someone else.
    blocksVoxelBlockEdit: (user: User, room: Room, row: number, col: number, collisionLayer: number): boolean =>
    {
        return isKeptFromUser(user.id, room.id, getCell(row, col, collisionLayer));
    },
    // Whether a face is of a block in one.
    blocksVoxelQuadEdit: (user: User, room: Room, quadIndex: number): boolean =>
    {
        return isKeptFromUser(user.id, room.id, getCellOfBlock(quadIndex));
    },
}

function isKeptFromUser(userID: string, roomID: string, cell: string): boolean
{
    const now = Date.now();
    for (const [keeperID, spot] of spotByUserID)
    {
        if (spot.until <= now)
            spotByUserID.delete(keeperID);
        else if (keeperID != userID && spot.roomID == roomID && spot.cells.includes(cell))
            return true;
    }
    return false;
}

function getCellOfBlock(quadIndex: number): string
{
    return getCell(VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex), VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex),
        VoxelQueryUtil.getVoxelBlockCollisionLayerFromQuadIndex(quadIndex));
}

function getCell(row: number, col: number, collisionLayer: number): string
{
    return `${row},${col},${collisionLayer}`;
}

export default EditLessonSpotUtil;
