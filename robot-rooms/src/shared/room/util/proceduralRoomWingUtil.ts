import { GENERATED_WALL_THICKNESS } from "../../system/sharedConstants";
import ProceduralRoomBuild from "../types/proceduralRoomBuild";
import ProceduralRoomWing from "../types/proceduralRoomWing";
import RoomVolume from "../types/roomVolume";
import ProceduralRoomAreaUtil from "./proceduralRoomAreaUtil";

// The rooms of a procedural room's plan: a row along each side of the plaza on each storey, a wall between each two,
// and in each one's front an opening onto its walk, of a drawn width: from a doorway to the whole front.
const ProceduralRoomWingUtil =
{
    // Sets out a wing's rooms on a storey. Those at its ends take the corners of the room the wing reaches into.
    plan: (build: ProceduralRoomBuild, wing: ProceduralRoomWing, storey: "ground" | "upper"): void =>
    {
        const {params, plan, rand} = build;
        const wall = GENERATED_WALL_THICKNESS;
        const spans = divide(build, wing.frontageMin, wing.frontageMax);
        if (spans.length == 0)
            return;
        spans[0].min = wing.alongMin;
        spans[spans.length - 1].max = wing.alongMax;

        for (const span of spans)
        {
            const room = ProceduralRoomAreaUtil.add(build,
                makeVolume(wing, storey, span.min, span.max, wing.acrossMin, wing.acrossMax), build.nextPalette());
            if (room == undefined)
                continue;
            plan.rooms.push(room);

            // Somewhere along the part of its front that the walk runs by.
            const frontMin = Math.max(span.min, wing.frontageMin);
            const frontSpan = Math.floor((Math.min(span.max, wing.frontageMax) - frontMin + 1) / wall);
            const openingSpan = rand.randomInt(Math.min(Math.max(1, Math.floor(params.minOpeningSpan)), frontSpan),
                frontSpan + 1);
            const openingMin = frontMin + wall * rand.randomInt(0, frontSpan - openingSpan + 1);
            plan.openings.push({palette: room.palette, volume: makeVolume(wing, storey,
                openingMin, openingMin + wall * openingSpan - 1, wing.frontMin, wing.frontMax)});
        }
    },
}

// Divides a stretch into rooms' spans with a wall between each two, in voxels: each drawn between the least and the
// most asked for, while what is left takes one more after it; the last takes the rest.
function divide(build: ProceduralRoomBuild, min: number, max: number): {min: number, max: number}[]
{
    const {params, rand} = build;
    const wall = GENERATED_WALL_THICKNESS;
    const least = Math.max(1, Math.floor(params.minRoomSpan));
    const most = Math.max(least, Math.floor(params.maxRoomSpan));
    const spans: {min: number, max: number}[] = [];
    let start = min;
    for (let left = Math.floor((max - min + 1) / wall); left >= 1;)
    {
        const span = (left < 2 * least + 1) ? left : rand.randomInt(least, Math.min(most, left - 1 - least) + 1);
        spans.push({min: start, max: start + wall * span - 1});
        start += wall * (span + 1);
        left -= span + 1;
    }
    return spans;
}

function makeVolume(wing: ProceduralRoomWing, storey: "ground" | "upper", alongMin: number, alongMax: number,
    acrossMin: number, acrossMax: number): RoomVolume
{
    return wing.alongRows ? ProceduralRoomAreaUtil.makeVolume(storey, alongMin, alongMax, acrossMin, acrossMax)
        : ProceduralRoomAreaUtil.makeVolume(storey, acrossMin, acrossMax, alongMin, alongMax);
}

export default ProceduralRoomWingUtil;
