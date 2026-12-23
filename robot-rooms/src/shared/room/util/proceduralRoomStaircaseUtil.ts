import { GENERATED_WALL_THICKNESS } from "../../system/sharedConstants";
import ProceduralRoomBuild from "../types/proceduralRoomBuild";
import RoomPalette from "../types/roomPalette";
import RoomVolume from "../types/roomVolume";
import RoomGenerationUtil from "./roomGenerationUtil";
import RoomVolumeUtil from "./roomVolumeUtil";

// A flight rises a layer a step, each step a wall's thickness deep, which a body climbs at a walk, and is wide enough
// to walk up rather than balance along. In voxels.
const STEP_DEPTH = GENERATED_WALL_THICKNESS;
const WIDTH = 2 * GENERATED_WALL_THICKNESS;
// How many walls' thicknesses round a flight are kept clear of whatever would stand in its way.
const CLEARANCE = 1;
// The sides of the plaza a flight may stand against: all but the entrance's.
const SIDES = ["north", "west", "east"] as const;

// The flights of steps of a procedural room's plan: each stands in the plaza against one of its sides, and climbs
// along it to a landing level with the balcony there, so that the plaza's middle is left to its centrepiece.
const ProceduralRoomStaircaseUtil =
{
    // Sets as many flights as are asked for, each against a side of its own, where it stands clear of the others.
    // How many it set.
    plan: (build: ProceduralRoomBuild, plaza: RoomVolume, palette: RoomPalette): number =>
    {
        const {plan} = build;
        let numSet = 0;
        for (const side of build.rand.shuffle([...SIDES]))
        {
            if (numSet >= Math.floor(build.params.numStaircases))
                break;
            const flight = planFlight(build, plaza, side);
            if (flight == undefined
                || plan.reserved.some(reserved => RoomVolumeUtil.volumesIntersect(reserved, flight.footprint)))
            {
                continue;
            }
            for (const step of flight.steps)
                plan.steps.push({volume: step, palette});
            plan.reserved.push(RoomVolumeUtil.getExpandedVolume(flight.footprint, CLEARANCE));
            ++numSet;
        }
        return numSet;
    },
}

// One flight somewhere along a side of the plaza, climbing either way; undefined where the side is too short. Its run
// starts with a step's depth of bare floor to walk on from, and ends in a landing level with the storey above.
function planFlight(build: ProceduralRoomBuild, plaza: RoomVolume,
    side: typeof SIDES[number]): {footprint: RoomVolume, steps: RoomVolume[]} | undefined
{
    const [ground, upper] = RoomGenerationUtil.getStoreys();
    const rise = upper.collisionLayerMin - ground.collisionLayerMin;
    const run = (rise + 1) * STEP_DEPTH;
    const alongRows = side != "north";
    const [runMin, runMax] = alongRows ? [plaza.rowMin, plaza.rowMax] : [plaza.colMin, plaza.colMax];
    const [acrossMin, acrossMax] = alongRows ? [plaza.colMin, plaza.colMax] : [plaza.rowMin, plaza.rowMax];
    const slack = Math.floor((runMax - runMin + 1 - run) / GENERATED_WALL_THICKNESS);
    if (slack < 0 || acrossMax - acrossMin + 1 < WIDTH)
        return undefined;

    const runStart = runMin + GENERATED_WALL_THICKNESS * build.rand.randomInt(0, slack + 1);
    const widthStart = (side == "east") ? acrossMax - WIDTH + 1 : acrossMin;
    const climbsBack = build.rand.randomInt(0, 2) == 0;
    const makeStretch = (from: number, to: number, layerMax: number) => alongRows
        ? new RoomVolume(from, to, widthStart, widthStart + WIDTH - 1, ground.collisionLayerMin, layerMax)
        : new RoomVolume(widthStart, widthStart + WIDTH - 1, from, to, ground.collisionLayerMin, layerMax);

    const steps: RoomVolume[] = [];
    for (let i = 1; i <= rise; ++i)
    {
        const from = climbsBack ? runStart + run - (i + 1) * STEP_DEPTH : runStart + i * STEP_DEPTH;
        steps.push(makeStretch(from, from + STEP_DEPTH - 1, ground.collisionLayerMin + i - 1));
    }
    return {footprint: makeStretch(runStart, runStart + run - 1, upper.collisionLayerMin - 1), steps};
}

export default ProceduralRoomStaircaseUtil;
