import { COLLISION_LAYER_MAX, GENERATED_WALL_THICKNESS } from "../../system/sharedConstants";
import ProceduralRoomBuild from "../types/proceduralRoomBuild";
import ProceduralRoomSpace from "../types/proceduralRoomSpace";
import RoomVolume from "../types/roomVolume";
import ProceduralRoomAreaUtil from "./proceduralRoomAreaUtil";
import RoomVolumeUtil from "./roomVolumeUtil";

// In walls' thicknesses: how far the hole over the updraft spans at the least, each way, so that a body blown up at it
// gets through; and how much floor is kept clear round the updraft.
const MIN_UPDRAFT_HOLE_SPAN = 3;
const UPDRAFT_CLEARANCE = 1;

// The holes in a procedural room's ceiling (its top layer), through which its sky shows and its rain or snow falls in.
const ProceduralRoomSkylightUtil =
{
    // The first over the updraft (see ProceduralRoomPlan), in a room that has no other. The rest by turns over the
    // plaza, which is seen from most of the room, and over any of the spaces that reach the ceiling.
    plan: (build: ProceduralRoomBuild): void =>
    {
        const {params, plan, rand} = build;
        const updraftRoom = findUpdraftRoom(build);
        const under = plan.areas.filter(area => area != updraftRoom && reachesCeiling(area));
        for (let i = 0; i < params.numSkylights; ++i)
        {
            if (i == 0 && updraftRoom != undefined)
            {
                const hole = drawHole(build, updraftRoom, MIN_UPDRAFT_HOLE_SPAN);
                const floorLayer = updraftRoom.volume.collisionLayerMin;
                plan.updraft = ProceduralRoomAreaUtil.centerIn(hole, GENERATED_WALL_THICKNESS, floorLayer, floorLayer);
                plan.reserved.push(RoomVolumeUtil.getExpandedVolume(plan.updraft, UPDRAFT_CLEARANCE));
                continue;
            }
            const area = (i % 2 == 1) ? under.find(({volume}) => volume == plan.plaza) : rand.pick(under);
            if (area != undefined)
                drawHole(build, area, 1);
        }
    },
}

// The room nearest the top of a flight of steps, where it is soon found, of those upstairs that the least hole over an
// updraft fits in.
function findUpdraftRoom({plan}: ProceduralRoomBuild): ProceduralRoomSpace | undefined
{
    const least = MIN_UPDRAFT_HOLE_SPAN * GENERATED_WALL_THICKNESS;
    const topLayer = Math.max(...plan.steps.map(({volume}) => volume.collisionLayerMax));
    const tops = plan.steps.filter(({volume}) => volume.collisionLayerMax == topLayer);
    const getWay = ({volume}: ProceduralRoomSpace) => Math.min(...tops.map(top => getDistance(volume, top.volume)));
    return plan.rooms.filter(room => reachesCeiling(room) && room.volume.rowMax - room.volume.rowMin + 1 >= least
            && room.volume.colMax - room.volume.colMin + 1 >= least)
        .sort((a, b) => getWay(a) - getWay(b))[0];
}

function reachesCeiling({volume}: ProceduralRoomSpace): boolean
{
    return volume.collisionLayerMax == COLLISION_LAYER_MAX - 1;
}

// Opens a hole somewhere over a space, spanning at least that many walls' thicknesses each way.
function drawHole(build: ProceduralRoomBuild, {volume, palette}: ProceduralRoomSpace, leastSpan: number): RoomVolume
{
    const [rowMin, rowMax] = drawStretch(build, volume.rowMin, volume.rowMax, leastSpan);
    const [colMin, colMax] = drawStretch(build, volume.colMin, volume.colMax, leastSpan);
    const hole = new RoomVolume(rowMin, rowMax, colMin, colMax, COLLISION_LAYER_MAX, COLLISION_LAYER_MAX);
    build.plan.skylights.push({palette, volume: hole});
    return hole;
}

// The first and the last voxel of a drawn part of a side, in whole walls' thicknesses as the side is.
function drawStretch({params, rand}: ProceduralRoomBuild, min: number, max: number, leastSpan: number): [number, number]
{
    const wall = GENERATED_WALL_THICKNESS;
    const side = (max - min + 1) / wall;
    const least = Math.max(leastSpan, Math.floor(params.minSkylightSpan));
    const most = Math.max(least, Math.floor(params.maxSkylightSpan));
    const span = Math.min(side, rand.randomInt(least, most + 1));
    const first = min + wall * rand.randomInt(0, side - span + 1);
    return [first, first + wall * span - 1];
}

// Between the middles of two footprints, in voxels.
function getDistance(a: RoomVolume, b: RoomVolume): number
{
    return 0.5 * Math.hypot(a.rowMin + a.rowMax - b.rowMin - b.rowMax, a.colMin + a.colMax - b.colMin - b.colMax);
}

export default ProceduralRoomSkylightUtil;
