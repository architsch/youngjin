import AABB3 from "../../../../shared/math/types/aabb3";
import Voxel from "../../../../shared/voxel/types/voxel";
import { PrecipitationCoverRect } from "../types/precipitationCoverRect";
import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MAX, MAX_ROOM_X, MAX_ROOM_Y, MAX_ROOM_Z, MID_ROOM_Y, NUM_VOXEL_COLS,
    NUM_VOXEL_ROWS, VOXEL_CELL_SIZE } from "../../../../shared/system/sharedConstants";

// Rain and snow are made over the room and this far round it, between these two heights.
export const PRECIPITATION_MARGIN = 8;
export const PRECIPITATION_TOP_Y = MAX_ROOM_Y + 4;
export const PRECIPITATION_BOTTOM_Y = -4;
// A path is told by where it crosses this height: all of them slant alike, so that names it.
export const PRECIPITATION_REFERENCE_Y = MID_ROOM_Y;

export const PRECIPITATION_AREA_MIN_X = -PRECIPITATION_MARGIN;
export const PRECIPITATION_AREA_MIN_Z = -PRECIPITATION_MARGIN;
export const PRECIPITATION_AREA_SIZE_X = MAX_ROOM_X + 2 * PRECIPITATION_MARGIN;
export const PRECIPITATION_AREA_SIZE_Z = MAX_ROOM_Z + 2 * PRECIPITATION_MARGIN;

// The cover map: for every path, by where it crosses the reference height, the first solid thing it meets. Half a
// block's width a texel, so that what falls straight down stops exactly at the blocks' edges.
export const PRECIPITATION_COVER_TEXELS_PER_UNIT = 4;
export const PRECIPITATION_COVER_WIDTH = PRECIPITATION_AREA_SIZE_X * PRECIPITATION_COVER_TEXELS_PER_UNIT;
export const PRECIPITATION_COVER_HEIGHT = PRECIPITATION_AREA_SIZE_Z * PRECIPITATION_COVER_TEXELS_PER_UNIT;

// A texel's four numbers. The face met is one seen from above (its height is the plane) or one that stands in the
// wind, across x or z (its x or z is the plane, and it runs from low to high); the code is the face and its flags.
export const PRECIPITATION_COVER_TEXEL = {plane: 0, low: 1, high: 2, code: 3};
export const PRECIPITATION_FACE = {none: 0, top: 1, acrossX: 2, acrossZ: 3};
export const PRECIPITATION_FLAG = {
    // The face is never drawn, so nothing is seen to land on it.
    unseen: 4,
    // A path of the same texel that passes over the face's upper edge, or under its lower one, lands on a face seen
    // from above there. Without it, such a path is lost at the edge.
    landsOver: 8,
    landsUnder: 16,
    // The face is an object's, which may move away, rather than a block's.
    object: 32,
};

// How far down from the reference height a path that meets nothing is followed.
const BOTTOM_DEPTH = PRECIPITATION_REFERENCE_Y - PRECIPITATION_BOTTOM_Y;
const FLOOR_DEPTH = PRECIPITATION_REFERENCE_Y;
const BLOCKS_TOP_DEPTH = PRECIPITATION_REFERENCE_Y - MAX_ROOM_Y;
// The body under the room's floor reaches down past anything that falls.
const UNDER_FLOOR_LOW = PRECIPITATION_BOTTOM_Y - 1;

// What rain and snow fall onto (see PrecipitationSystem). Every path slants alike: slantX and slantZ are how far it
// goes along x and z for each unit it falls. A path's depth is how far it has fallen below the reference height.
// Only the path through a texel's middle is followed; the others of the texel are told from what it met, by the
// plane and the edges of that face (see the precipitation shader).
const PrecipitationCoverUtil =
{
    // What each path meets first of the room's blocks and its floor, and how deep.
    castAtBlocks: (voxels: Voxel[], slantX: number, slantZ: number, texels: Float32Array, depths: Float32Array): void =>
    {
        for (let texelZ = 0; texelZ < PRECIPITATION_COVER_HEIGHT; ++texelZ)
        {
            const v = PRECIPITATION_AREA_MIN_Z + (texelZ + 0.5) / PRECIPITATION_COVER_TEXELS_PER_UNIT;
            for (let texelX = 0; texelX < PRECIPITATION_COVER_WIDTH; ++texelX)
            {
                const u = PRECIPITATION_AREA_MIN_X + (texelX + 0.5) / PRECIPITATION_COVER_TEXELS_PER_UNIT;
                castPath(voxels, u, v, slantX, slantZ, texels, depths, texelZ * PRECIPITATION_COVER_WIDTH + texelX);
            }
        }
    },
    // The texels whose paths can meet a box, or false if none can.
    getBoxRect: (box: AABB3, slantX: number, slantZ: number, out: PrecipitationCoverRect): boolean =>
    {
        const topDepth = PRECIPITATION_REFERENCE_Y - (box.center.y + box.halfSize.y);
        const bottomDepth = PRECIPITATION_REFERENCE_Y - (box.center.y - box.halfSize.y);
        const minU = box.center.x - box.halfSize.x - Math.max(slantX * topDepth, slantX * bottomDepth);
        const maxU = box.center.x + box.halfSize.x - Math.min(slantX * topDepth, slantX * bottomDepth);
        const minV = box.center.z - box.halfSize.z - Math.max(slantZ * topDepth, slantZ * bottomDepth);
        const maxV = box.center.z + box.halfSize.z - Math.min(slantZ * topDepth, slantZ * bottomDepth);
        out.minX = Math.max(0, Math.floor((minU - PRECIPITATION_AREA_MIN_X) * PRECIPITATION_COVER_TEXELS_PER_UNIT));
        out.maxX = Math.min(PRECIPITATION_COVER_WIDTH - 1,
            Math.floor((maxU - PRECIPITATION_AREA_MIN_X) * PRECIPITATION_COVER_TEXELS_PER_UNIT));
        out.minZ = Math.max(0, Math.floor((minV - PRECIPITATION_AREA_MIN_Z) * PRECIPITATION_COVER_TEXELS_PER_UNIT));
        out.maxZ = Math.min(PRECIPITATION_COVER_HEIGHT - 1,
            Math.floor((maxV - PRECIPITATION_AREA_MIN_Z) * PRECIPITATION_COVER_TEXELS_PER_UNIT));
        return out.minX <= out.maxX && out.minZ <= out.maxZ;
    },
    // Puts a box in the way of the paths that meet it before whatever they met so far, among the texels given.
    // Whether any of them does.
    stampBox: (box: AABB3, slantX: number, slantZ: number, texels: Float32Array, depths: Float32Array,
        rect: PrecipitationCoverRect): boolean =>
    {
        let stamped = false;
        const topDepth = PRECIPITATION_REFERENCE_Y - (box.center.y + box.halfSize.y);
        const bottomDepth = PRECIPITATION_REFERENCE_Y - (box.center.y - box.halfSize.y);
        const minX = box.center.x - box.halfSize.x, maxX = box.center.x + box.halfSize.x;
        const minZ = box.center.z - box.halfSize.z, maxZ = box.center.z + box.halfSize.z;
        for (let texelZ = rect.minZ; texelZ <= rect.maxZ; ++texelZ)
        {
            const v = PRECIPITATION_AREA_MIN_Z + (texelZ + 0.5) / PRECIPITATION_COVER_TEXELS_PER_UNIT;
            const zEnter = getEnterDepth(v, minZ, maxZ, slantZ), zLeave = getLeaveDepth(v, minZ, maxZ, slantZ);
            if (zEnter >= zLeave)
                continue;
            for (let texelX = rect.minX; texelX <= rect.maxX; ++texelX)
            {
                const u = PRECIPITATION_AREA_MIN_X + (texelX + 0.5) / PRECIPITATION_COVER_TEXELS_PER_UNIT;
                const xEnter = getEnterDepth(u, minX, maxX, slantX);
                const enter = Math.max(topDepth, xEnter, zEnter);
                const index = texelZ * PRECIPITATION_COVER_WIDTH + texelX;
                if (enter >= Math.min(bottomDepth, getLeaveDepth(u, minX, maxX, slantX), zLeave) || enter >= depths[index])
                    continue;
                depths[index] = enter;
                stamped = true;
                if (enter == topDepth)
                {
                    writeTexel(texels, index, box.center.y + box.halfSize.y, 0, 0,
                        PRECIPITATION_FACE.top | PRECIPITATION_FLAG.object);
                }
                else if (enter == xEnter)
                {
                    writeTexel(texels, index, (slantX > 0) ? minX : maxX, box.center.y - box.halfSize.y,
                        box.center.y + box.halfSize.y,
                        PRECIPITATION_FACE.acrossX | PRECIPITATION_FLAG.landsOver | PRECIPITATION_FLAG.object);
                }
                else
                {
                    writeTexel(texels, index, (slantZ > 0) ? minZ : maxZ, box.center.y - box.halfSize.y,
                        box.center.y + box.halfSize.y,
                        PRECIPITATION_FACE.acrossZ | PRECIPITATION_FLAG.landsOver | PRECIPITATION_FLAG.object);
                }
            }
        }
        return stamped;
    },
}

// The depths between which a path is within a span along one axis, going along it by slant for each unit it falls.
function getEnterDepth(at: number, min: number, max: number, slant: number): number
{
    if (slant == 0)
        return (at >= min && at <= max) ? -Infinity : Infinity;
    return Math.min((min - at) / slant, (max - at) / slant);
}

function getLeaveDepth(at: number, min: number, max: number, slant: number): number
{
    if (slant == 0)
        return (at >= min && at <= max) ? Infinity : -Infinity;
    return Math.max((min - at) / slant, (max - at) / slant);
}

function writeTexel(texels: Float32Array, index: number, plane: number, low: number, high: number, code: number): void
{
    texels[4 * index + PRECIPITATION_COVER_TEXEL.plane] = plane;
    texels[4 * index + PRECIPITATION_COVER_TEXEL.low] = low;
    texels[4 * index + PRECIPITATION_COVER_TEXEL.high] = high;
    texels[4 * index + PRECIPITATION_COVER_TEXEL.code] = code;
}

function isBlock(voxels: Voxel[], row: number, col: number, layer: number): boolean
{
    return (voxels[row * NUM_VOXEL_COLS + col].blockLayerMask & (1 << layer)) != 0;
}

function clampCell(cell: number, count: number): number
{
    return Math.max(0, Math.min(count - 1, cell));
}

// Follows one path down through the room's cells (a walk from cell to cell, so that it cuts no corner), to the first
// block's face, the floor, or the side of the body under the floor.
function castPath(voxels: Voxel[], u: number, v: number, slantX: number, slantZ: number, texels: Float32Array,
    depths: Float32Array, index: number): void
{
    // The stretch of the path that is over the room's footprint.
    const xEnter = getEnterDepth(u, 0, MAX_ROOM_X, slantX), zEnter = getEnterDepth(v, 0, MAX_ROOM_Z, slantZ);
    const enter = Math.max(xEnter, zEnter);
    const leave = Math.min(getLeaveDepth(u, 0, MAX_ROOM_X, slantX), getLeaveDepth(v, 0, MAX_ROOM_Z, slantZ));
    if (enter >= leave || leave <= BLOCKS_TOP_DEPTH || enter >= BOTTOM_DEPTH)
    {
        writeTexel(texels, index, 0, 0, 0, PRECIPITATION_FACE.none);
        depths[index] = BOTTOM_DEPTH;
        return;
    }
    // It comes over the footprint below the floor, into the side of what the room stands on.
    if (enter >= FLOOR_DEPTH)
    {
        const acrossX = enter == xEnter;
        writeTexel(texels, index, acrossX ? ((slantX > 0) ? 0 : MAX_ROOM_X) : ((slantZ > 0) ? 0 : MAX_ROOM_Z),
            UNDER_FLOOR_LOW, 0,
            (acrossX ? PRECIPITATION_FACE.acrossX : PRECIPITATION_FACE.acrossZ) | PRECIPITATION_FLAG.unseen);
        depths[index] = enter;
        return;
    }

    const stepX = Math.sign(slantX), stepZ = Math.sign(slantZ);
    let depth = Math.max(enter, BLOCKS_TOP_DEPTH);
    // The face the path came into its cell through: 0 from above, 1 across x, 2 across z.
    let through = 0;
    let col: number, row: number, layer: number;
    if (enter <= BLOCKS_TOP_DEPTH)
    {
        col = clampCell(Math.floor((u + slantX * depth) / VOXEL_CELL_SIZE), NUM_VOXEL_COLS);
        row = clampCell(Math.floor((v + slantZ * depth) / VOXEL_CELL_SIZE), NUM_VOXEL_ROWS);
        layer = COLLISION_LAYER_MAX;
    }
    else
    {
        through = (enter == xEnter) ? 1 : 2;
        col = (through == 1) ? ((stepX > 0) ? 0 : NUM_VOXEL_COLS - 1)
            : clampCell(Math.floor((u + slantX * depth) / VOXEL_CELL_SIZE), NUM_VOXEL_COLS);
        row = (through == 2) ? ((stepZ > 0) ? 0 : NUM_VOXEL_ROWS - 1)
            : clampCell(Math.floor((v + slantZ * depth) / VOXEL_CELL_SIZE), NUM_VOXEL_ROWS);
        layer = clampCell(Math.floor((PRECIPITATION_REFERENCE_Y - depth) / COLLISION_LAYER_HEIGHT),
            COLLISION_LAYER_MAX + 1);
    }

    // The depth at which the path leaves its cell along each axis.
    let nextX = (stepX == 0) ? Infinity : ((col + ((stepX > 0) ? 1 : 0)) * VOXEL_CELL_SIZE - u) / slantX;
    let nextZ = (stepZ == 0) ? Infinity : ((row + ((stepZ > 0) ? 1 : 0)) * VOXEL_CELL_SIZE - v) / slantZ;
    let nextY = PRECIPITATION_REFERENCE_Y - layer * COLLISION_LAYER_HEIGHT;
    const spanX = (stepX == 0) ? Infinity : VOXEL_CELL_SIZE / Math.abs(slantX);
    const spanZ = (stepZ == 0) ? Infinity : VOXEL_CELL_SIZE / Math.abs(slantZ);

    while (!isBlock(voxels, row, col, layer))
    {
        if (nextY <= nextX && nextY <= nextZ)
        {
            depth = nextY;
            nextY += COLLISION_LAYER_HEIGHT;
            through = 0;
            if (--layer < 0)
            {
                writeTexel(texels, index, 0, 0, 0, PRECIPITATION_FACE.top);
                depths[index] = FLOOR_DEPTH;
                return;
            }
        }
        else if (nextX <= nextZ)
        {
            depth = nextX;
            nextX += spanX;
            through = 1;
            col += stepX;
        }
        else
        {
            depth = nextZ;
            nextZ += spanZ;
            through = 2;
            row += stepZ;
        }
        if (col < 0 || col >= NUM_VOXEL_COLS || row < 0 || row >= NUM_VOXEL_ROWS)
        {
            writeTexel(texels, index, 0, 0, 0, PRECIPITATION_FACE.none);
            depths[index] = BOTTOM_DEPTH;
            return;
        }
    }

    depths[index] = depth;
    if (through == 0)
    {
        // The tops of the highest layer's blocks are never drawn (see VoxelQueryUtil.isVoxelQuadVisible).
        writeTexel(texels, index, (layer + 1) * COLLISION_LAYER_HEIGHT, 0, 0,
            PRECIPITATION_FACE.top | ((layer == COLLISION_LAYER_MAX) ? PRECIPITATION_FLAG.unseen : 0));
        return;
    }

    // A face standing in the wind: as much of the column's side as the column before it, the way the path came,
    // leaves bare. That one is outside the room where the face is the room's own outer side, which is never drawn.
    const beforeCol = col - ((through == 1) ? stepX : 0), beforeRow = row - ((through == 2) ? stepZ : 0);
    const beforeIsInRoom = beforeCol >= 0 && beforeCol < NUM_VOXEL_COLS && beforeRow >= 0 && beforeRow < NUM_VOXEL_ROWS;
    const isBare = (atLayer: number) => isBlock(voxels, row, col, atLayer)
        && !(beforeIsInRoom && isBlock(voxels, beforeRow, beforeCol, atLayer));
    let lowLayer = layer, highLayer = layer;
    while (lowLayer > 0 && isBare(lowLayer - 1))
        --lowLayer;
    while (highLayer < COLLISION_LAYER_MAX && isBare(highLayer + 1))
        ++highLayer;

    let code = (through == 1) ? PRECIPITATION_FACE.acrossX : PRECIPITATION_FACE.acrossZ;
    if (!beforeIsInRoom)
        code |= PRECIPITATION_FLAG.unseen;
    // Over the face lies the column's own top, unless the column before overhangs it there.
    if (highLayer == COLLISION_LAYER_MAX || !isBlock(voxels, row, col, highLayer + 1))
        code |= PRECIPITATION_FLAG.landsOver;
    // Under it lies the floor or the top of the column before, unless the face is the side of an overhang.
    if (beforeIsInRoom && (lowLayer == 0 || isBlock(voxels, beforeRow, beforeCol, lowLayer - 1)))
        code |= PRECIPITATION_FLAG.landsUnder;
    const plane = (through == 1) ? (col + ((stepX > 0) ? 0 : 1)) * VOXEL_CELL_SIZE
        : (row + ((stepZ > 0) ? 0 : 1)) * VOXEL_CELL_SIZE;
    writeTexel(texels, index, plane, lowLayer * COLLISION_LAYER_HEIGHT, (highLayer + 1) * COLLISION_LAYER_HEIGHT, code);
}

export default PrecipitationCoverUtil;
