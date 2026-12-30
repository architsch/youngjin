import { DOOR_FOOTPRINT_WIDTH } from "../../graphics/mesh/composition/types/compositionConstants/doorCompositionConstants";
import NumUtil from "../../math/util/numUtil";
import { GENERATED_WALL_THICKNESS, INITIAL_MULTI_PLAYER_ENTRANCE_POS, VOXEL_CELL_SIZE } from "../../system/sharedConstants";
import ProceduralRoomBuild from "../types/proceduralRoomBuild";
import ProceduralRoomWing from "../types/proceduralRoomWing";
import ProceduralRoomAreaUtil from "./proceduralRoomAreaUtil";
import ProceduralRoomCenterpieceUtil from "./proceduralRoomCenterpieceUtil";
import ProceduralRoomSkylightUtil from "./proceduralRoomSkylightUtil";
import ProceduralRoomStaircaseUtil from "./proceduralRoomStaircaseUtil";
import ProceduralRoomWindowUtil from "./proceduralRoomWindowUtil";
import ProceduralRoomWingUtil from "./proceduralRoomWingUtil";

// In walls' thicknesses: how wide the hall before the entrance is, and the least the plaza spans from the entrance's
// side to the far one, however deep the rooms are asked to be.
const ARRIVAL_WIDTH = 7;
const MIN_PLAZA_SPAN = 10;

// The layout of a procedural room (see ProceduralRoomPlan): a plaza in the middle, as high as both storeys, with the
// entrance's hall into it and a centrepiece in its middle (see ProceduralRoomCenterpieceUtil); a walk round it on each
// storey, the upper one a balcony; rooms behind the walks (see ProceduralRoomWingUtil), with windows at the backs of
// some (see ProceduralRoomWindowUtil); holes in the ceiling (see ProceduralRoomSkylightUtil). The storey above is there
// only with a flight up to it (see ProceduralRoomStaircaseUtil).
const ProceduralRoomLayoutUtil =
{
    plan: (build: ProceduralRoomBuild): void =>
    {
        const {params, plan, rand} = build;
        const wall = GENERATED_WALL_THICKNESS;
        const interior = ProceduralRoomAreaUtil.getInterior();
        const [hallColMin, hallColMax] = getHallCols();

        // How far the walk and the rooms of each side take the room in, the wall of the rooms' fronts included: north,
        // south, west, east. No farther than leaves the plaza its least span, and the hall's whole width open to it.
        const mostNorthSouth = Math.floor(((interior.rowMax - interior.rowMin + 1) / wall - MIN_PLAZA_SPAN) / 2);
        const most = [mostNorthSouth, mostNorthSouth, (hallColMin - interior.colMin) / wall,
            (interior.colMax - hallColMax) / wall];
        const walkSpan = NumUtil.clampInRange(Math.floor(params.balconyDepth), 1, Math.min(...most) - 2);
        const leastDepth = Math.floor(params.minRoomDepth);
        const mostDepth = Math.max(leastDepth, Math.floor(params.maxRoomDepth));
        const [north, south, west, east] = most.map(mostOfSide => wall * (walkSpan + 1 + NumUtil.clampInRange(
            rand.randomInt(leastDepth, mostDepth + 1), 1, mostOfSide - walkSpan - 1)));

        const plaza = ProceduralRoomAreaUtil.makeVolume("both", interior.rowMin + north, interior.rowMax - south,
            interior.colMin + west, interior.colMax - east);
        const hall = ProceduralRoomAreaUtil.makeVolume("both", plaza.rowMax + 1, interior.rowMax, hallColMin, hallColMax);
        const openPalette = build.nextPalette();
        ProceduralRoomAreaUtil.add(build, plaza, openPalette);
        ProceduralRoomAreaUtil.add(build, hall, openPalette);
        plan.plaza = plaza;
        plan.arrival = ProceduralRoomAreaUtil.makeVolume("ground", hall.rowMin, hall.rowMax, hall.colMin, hall.colMax);
        plan.reserved.push(plan.arrival);

        // The walks' outer edges.
        const walk = wall * walkSpan;
        const [rowMin, rowMax, colMin, colMax] = [plaza.rowMin - walk, plaza.rowMax + walk, plaza.colMin - walk,
            plaza.colMax + walk];
        const walks = [
            [rowMin, plaza.rowMin - 1, colMin, colMax],
            [plaza.rowMax + 1, rowMax, colMin, hallColMin - 1],
            [plaza.rowMax + 1, rowMax, hallColMax + 1, colMax],
            [plaza.rowMin, plaza.rowMax, colMin, plaza.colMin - 1],
            [plaza.rowMin, plaza.rowMax, plaza.colMax + 1, colMax],
        ];
        // North; south, to the hall's west and to its east, a wall from it; west; east. Those to the north and the
        // south take the room's corners.
        const wings: ProceduralRoomWing[] = [
            {alongRows: false, alongMin: interior.colMin, alongMax: interior.colMax, frontageMin: colMin, frontageMax: colMax,
                acrossMin: interior.rowMin, acrossMax: rowMin - wall - 1, frontMin: rowMin - wall, frontMax: rowMin - 1},
            {alongRows: false, alongMin: interior.colMin, alongMax: hallColMin - wall - 1, frontageMin: colMin,
                frontageMax: hallColMin - wall - 1,
                acrossMin: rowMax + wall + 1, acrossMax: interior.rowMax, frontMin: rowMax + 1, frontMax: rowMax + wall},
            {alongRows: false, alongMin: hallColMax + wall + 1, alongMax: interior.colMax, frontageMin: hallColMax + wall + 1,
                frontageMax: colMax,
                acrossMin: rowMax + wall + 1, acrossMax: interior.rowMax, frontMin: rowMax + 1, frontMax: rowMax + wall},
            {alongRows: true, alongMin: rowMin, alongMax: rowMax, frontageMin: rowMin, frontageMax: rowMax,
                acrossMin: interior.colMin, acrossMax: colMin - wall - 1, frontMin: colMin - wall, frontMax: colMin - 1},
            {alongRows: true, alongMin: rowMin, alongMax: rowMax, frontageMin: rowMin, frontageMax: rowMax,
                acrossMin: colMax + wall + 1, acrossMax: interior.colMax, frontMin: colMax + 1, frontMax: colMax + wall},
        ];

        const walkPalette = build.nextPalette();
        const hasUpperStorey = ProceduralRoomStaircaseUtil.plan(build, plaza, walkPalette) > 0;
        ProceduralRoomCenterpieceUtil.plan(build, plaza, openPalette);
        for (const storey of hasUpperStorey ? ["ground", "upper"] as const : ["ground"] as const)
        {
            for (const [walkRowMin, walkRowMax, walkColMin, walkColMax] of walks)
            {
                ProceduralRoomAreaUtil.add(build, ProceduralRoomAreaUtil.makeVolume(storey, walkRowMin, walkRowMax,
                    walkColMin, walkColMax), walkPalette);
            }
            for (const wing of wings)
                ProceduralRoomWingUtil.plan(build, wing, storey);
        }
        ProceduralRoomWindowUtil.plan(build);
        ProceduralRoomSkylightUtil.plan(build);
    },
}

// The hall's columns, before the entrance in the south boundary wall (see INITIAL_MULTI_PLAYER_ENTRANCE_POS): as wide
// as the door at the least, and out to whole walls' thicknesses from the room's edge, as everything is.
function getHallCols(): [number, number]
{
    const wall = GENERATED_WALL_THICKNESS;
    const interior = ProceduralRoomAreaUtil.getInterior();
    const doorCol = INITIAL_MULTI_PLAYER_ENTRANCE_POS.x / VOXEL_CELL_SIZE;
    const halfWidth = Math.max(0.5 * ARRIVAL_WIDTH * wall, 0.5 * DOOR_FOOTPRINT_WIDTH / VOXEL_CELL_SIZE);
    const colMin = interior.colMin + wall * Math.floor((doorCol - halfWidth - interior.colMin) / wall);
    const colEnd = interior.colMin + wall * Math.ceil((doorCol + halfWidth - interior.colMin) / wall);
    return [Math.max(interior.colMin, colMin), Math.min(interior.colMax, colEnd - 1)];
}

export default ProceduralRoomLayoutUtil;
