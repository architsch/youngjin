import { GENERATED_WALL_THICKNESS } from "../../system/sharedConstants";
import ProceduralRoomBuild from "../types/proceduralRoomBuild";
import RoomVolume from "../types/roomVolume";

// In layers: how high a window's sill is over the floor, which is more than a person steps up, and how much of the wall
// is left over it.
const SILL_HEIGHT = 2;
const LINTEL_HEIGHT = 1;

// The windows of a procedural room's plan, through its boundary wall. The ground under its sky, which no hole in the
// ceiling shows, is seen through them alone.
const ProceduralRoomWindowUtil =
{
    // By turns on each storey, each across from the widest of the openings in the rooms' fronts, one to a room: so it is
    // seen through the room, from the plaza or its balcony.
    plan: ({params, plan, rand}: ProceduralRoomBuild): void =>
    {
        const left = rand.shuffle(plan.rooms.map((room, i) => ({room, opening: plan.openings[i].volume})))
            .sort((a, b) => getSpan(b.opening) - getSpan(a.opening));
        const floorLayers = [...new Set(left.map(({room}) => room.volume.collisionLayerMin))];
        for (let i = 0; i < params.numWindows && left.length > 0; ++i)
        {
            const floorLayer = floorLayers[i % floorLayers.length];
            const index = left.findIndex(({room}) => room.volume.collisionLayerMin == floorLayer);
            if (index < 0)
                continue;
            const [{room, opening}] = left.splice(index, 1);
            plan.windows.push({palette: room.palette,
                volume: makeWindow(room.volume, opening, Math.max(1, Math.floor(params.maxWindowSpan)))});
        }
    },
}

// The opening in a room's front carried through the room into the wall at its back, which is as thick, cut down there to
// the span a window has at most, and to its height.
function makeWindow(room: RoomVolume, opening: RoomVolume, maxSpan: number): RoomVolume
{
    const rows = carryThrough(opening.rowMin, opening.rowMax, room.rowMin, room.rowMax);
    const cols = carryThrough(opening.colMin, opening.colMax, room.colMin, room.colMax);
    const [rowMin, rowMax] = cutDown(rows, maxSpan);
    const [colMin, colMax] = cutDown(cols, maxSpan);
    return new RoomVolume(rowMin, rowMax, colMin, colMax, room.collisionLayerMin + SILL_HEIGHT,
        room.collisionLayerMax - LINTEL_HEIGHT);
}

// Across the room's side the opening is in, to the far side of it; along that side, where it was.
function carryThrough(openingMin: number, openingMax: number, roomMin: number, roomMax: number): [number, number]
{
    const way = (roomMax - roomMin + 1) + (openingMax - openingMin + 1);
    const shift = (openingMin > roomMax) ? -way : (openingMax < roomMin) ? way : 0;
    return [openingMin + shift, openingMax + shift];
}

// The middle of a stretch, in whole walls' thicknesses from its start, so many of them at most.
function cutDown([min, max]: [number, number], maxSpan: number): [number, number]
{
    const wall = GENERATED_WALL_THICKNESS;
    const span = Math.floor((max - min + 1) / wall);
    const kept = Math.min(span, maxSpan);
    const start = min + wall * Math.floor((span - kept) / 2);
    return [start, start + wall * kept - 1];
}

// How wide an opening is, which is never less than the wall it goes through is thick.
function getSpan(opening: RoomVolume): number
{
    return Math.max(opening.rowMax - opening.rowMin, opening.colMax - opening.colMin) + 1;
}

export default ProceduralRoomWindowUtil;
