import { COLLISION_LAYER_HEIGHT, MAX_ROOM_X, MAX_ROOM_Z, NUM_COLLISION_LAYERS, NUM_VOXEL_COLS, NUM_VOXEL_ROWS,
    VOXEL_CELL_SIZE } from "../../../shared/system/sharedConstants";

// The room's grid as shaders read it (see RoomCellMap), and where the sky shows through the room.

// What a cell's texel says, a bit each.
export const ROOM_CELL_HOLDS_BLOCK = 1;
export const ROOM_CELL_IS_CARVED = 2;

export const ROOM_CELL_PARS_GLSL = `
    // A cell's layer along x, its column along y and its row along z.
    uniform usampler3D roomCells;
    // How high the room reaches in the view: a layer less while its highest blocks are left out (see RoofViewUtil).
    uniform float roomCellsTop;
    // Whether what is outside the room is all one color (see RoomExposureUtil), and that color.
    uniform bool roomOutsideIsPlain;
    uniform vec3 roomOutsideColor;

    const vec3 ROOM_CELL_SIZE = vec3(${VOXEL_CELL_SIZE.toFixed(4)}, ${COLLISION_LAYER_HEIGHT.toFixed(4)}, ${VOXEL_CELL_SIZE.toFixed(4)});
    const ivec3 ROOM_LAST_CELL = ivec3(${NUM_VOXEL_COLS - 1}, ${NUM_COLLISION_LAYERS - 1}, ${NUM_VOXEL_ROWS - 1});

    // cell: its column, its layer and its row.
    int roomCellAt(ivec3 cell)
    {
        return int(texelFetch(roomCells, cell.yxz, 0).r);
    }

    bool roomCellHoldsBlock(ivec3 cell)
    {
        return (roomCellAt(cell) & ${ROOM_CELL_HOLDS_BLOCK}) != 0;
    }

    vec3 roomSizeInView()
    {
        return vec3(${MAX_ROOM_X.toFixed(1)}, roomCellsTop, ${MAX_ROOM_Z.toFixed(1)});
    }

    bool roomHasInside(vec3 place)
    {
        return all(greaterThan(place, vec3(0.0))) && all(lessThan(place, roomSizeInView()));
    }

    // Whether a line of sight leaves the room through an opening in its walls or its ceiling, and how far along, in
    // lengths of way. Not one that passes the room by, or goes down through its floor.
    bool roomIsLeftThroughOpening(vec3 eye, vec3 way, out float leave)
    {
        // (Never nothing along an axis, as it divides.)
        vec3 safe = mix(way, vec3(1e-6), lessThan(abs(way), vec3(1e-6)));
        vec3 toOrigin = -eye / safe;
        vec3 toFarCorner = (roomSizeInView() - eye) / safe;
        vec3 into = min(toOrigin, toFarCorner);
        vec3 outOf = max(toOrigin, toFarCorner);
        leave = min(min(outOf.x, outOf.y), outOf.z);
        if (leave <= max(max(into.x, into.y), max(into.z, 0.0)))
            return false;

        bool byTopOrFloor = outOf.y <= leave;
        if (byTopOrFloor && safe.y < 0.0)
            return false;
        ivec3 lastCell = ivec3(ROOM_LAST_CELL.x, int(roomCellsTop / ROOM_CELL_SIZE.y + 0.5) - 1, ROOM_LAST_CELL.z);
        ivec3 cell = clamp(ivec3(floor((eye + safe * leave) / ROOM_CELL_SIZE)), ivec3(0), lastCell);
        if (roomCellHoldsBlock(cell))
            return false;
        // (Left out of the view, the highest blocks still close the room.)
        return !byTopOrFloor || cell.y == ROOM_LAST_CELL.y || !roomCellHoldsBlock(cell + ivec3(0, 1, 0));
    }
`;
