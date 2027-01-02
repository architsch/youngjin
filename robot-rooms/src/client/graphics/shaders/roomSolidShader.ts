import * as THREE from "three";
import { ROOM_CELL_HOLDS_BLOCK, ROOM_CELL_IS_CARVED, ROOM_CELL_PARS_GLSL } from "./roomCellGLSL";

// Draws the faces on the sides of the room's grid (see RoomSolidSystem), spliced into a stock material. All of them are
// always there, an instance each, and the vertex stage keeps those the view asks for by what their cells hold, so that
// neither an edit, a carving, the roof nor a turn of the camera has the CPU write them again.

// Which faces are kept.
export const ROOM_SOLID_VIEW = {
    // The blocks' faces turned to a camera outside the room, but for the carved ones.
    shell: 0,
    // Those, and wherever it isn't near what is orbited, the room's openings and its roof as well.
    cover: 1,
    // The blocks' far faces, as a camera inside the room sees them.
    within: 2,
};

const VERTEX_PARS_GLSL = `
    uniform int roomSolidView;
    // What is near what is orbited, along with every cell it reaches into (see RoomExposureUtil).
    uniform vec3 roomNearCenter;
    uniform vec3 roomNearHalfSize;
    ${ROOM_CELL_PARS_GLSL}

    // Whether the view asks for a cell's face, by the way it faces and whether it is turned to the camera.
    // (ClientVoxelQueryUtil has lines of sight stop at the same ones.)
    bool roomSolidFaceIsKept(ivec3 cell, vec3 normal, bool isTurned)
    {
        int flags = roomCellAt(cell);
        bool holdsBlock = (flags & ${ROOM_CELL_HOLDS_BLOCK}) != 0;
        if (roomSolidView == ${ROOM_SOLID_VIEW.within})
        {
            // (Left out of the view, the highest blocks still close the room.)
            bool isClosedOver = normal.y > 0.5 && cell.y < ROOM_LAST_CELL.y && roomCellHoldsBlock(cell + ivec3(0, 1, 0));
            return !isTurned && (holdsBlock || isClosedOver);
        }

        if (!isTurned || (flags & ${ROOM_CELL_IS_CARVED}) != 0)
            return false;
        bool isNear = all(lessThan(abs((vec3(cell) + 0.5) * ROOM_CELL_SIZE - roomNearCenter),
            roomNearHalfSize + 0.5 * ROOM_CELL_SIZE));
        if (roomSolidView == ${ROOM_SOLID_VIEW.cover} && !isNear)
            return true;
        // (A roof that shows is the room's own. From below, an open cell has the room's floor to show.)
        bool isRoof = normal.y > 0.5 && cell.y == ROOM_LAST_CELL.y;
        return normal.y < -0.5 || (holdsBlock && !isRoof);
    }
`;

// Once the stock chunks have placed the vertex. A face not kept is put out of view whole.
const VERTEX_GLSL = `
    vec3 roomSolidMiddle = instanceMatrix[3].xyz;
    vec3 roomSolidNormal = normalize(instanceMatrix[2].xyz);
    // The tops are those of the layer under the highest, which comes and goes whole: while it is there they go up to its own.
    float roomSolidRise = (roomSolidNormal.y > 0.5) ? roomCellsTop - roomSolidMiddle.y : 0.0;
    roomSolidMiddle.y += roomSolidRise;
    gl_Position += projectionMatrix * (viewMatrix * vec4(0.0, roomSolidRise, 0.0, 0.0));

    bool roomSolidIsTurned = dot(roomSolidNormal, cameraPosition - roomSolidMiddle) > 0.0;
    ivec3 roomSolidCell = ivec3(floor((roomSolidMiddle - 0.5 * ROOM_CELL_SIZE * roomSolidNormal) / ROOM_CELL_SIZE));
    if (roomSolidMiddle.y > roomCellsTop || !roomSolidFaceIsKept(roomSolidCell, roomSolidNormal, roomSolidIsTurned))
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
`;

export default function installRoomSolidShader(shader: THREE.WebGLProgramParametersWithUniforms)
{
    shader.vertexShader = VERTEX_PARS_GLSL + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
        "#include <fog_vertex>",
        `
        #include <fog_vertex>
        ${VERTEX_GLSL}
        `
    );
}
