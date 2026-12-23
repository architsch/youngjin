import { GENERATED_WALL_THICKNESS } from "../../system/sharedConstants";
import ProceduralRoomBuild from "../types/proceduralRoomBuild";
import RoomPalette from "../types/roomPalette";
import RoomVolume from "../types/roomVolume";
import RoomGenerationUtil from "./roomGenerationUtil";
import RoomVolumeUtil from "./roomVolumeUtil";

// In voxels: how thick the basin's rim is, how wide the column, and how far the column's bowl reaches out past it.
const RIM_THICKNESS = 1;
const COLUMN_WIDTH = GENERATED_WALL_THICKNESS;
const BOWL_REACH = 1;
// In layers: how high the rim stands, which is more than a person steps up; how far under the slab between the storeys
// the bowl is; and how far the column rises over the floor of the storey above.
const RIM_HEIGHT = 2;
const BOWL_DROP = 1;
const COLUMN_RISE = 2;
// How many walls' thicknesses of open floor the basin keeps round it, for whoever walks round it.
export const CENTERPIECE_WAY_ROUND = 1;

// The centrepiece of a procedural room's plan: a basin in the plaza's middle with a pool in it, and in the pool a
// column that rises past the balconies' floor, a bowl on its way up, for the lamps that light the plaza (see
// ProceduralRoomObjectUtil.addLamp). No top of it is level with a storey's floor, so it adds no floor to walk to.
const ProceduralRoomCenterpieceUtil =
{
    // The least a basin spans, in walls' thicknesses: its rim round the column.
    getLeastSpan: (): number =>
    {
        return Math.ceil((COLUMN_WIDTH + 2 * Math.max(0, Math.floor(RIM_THICKNESS))) / GENERATED_WALL_THICKNESS);
    },
    // Sets it as wide as asked for, or as leaves it its way round clear of what is kept clear: none where even the
    // least has no room. Whether it set one.
    plan: (build: ProceduralRoomBuild, plaza: RoomVolume, palette: RoomPalette): boolean =>
    {
        const {plan} = build;
        const wall = GENERATED_WALL_THICKNESS;
        const [ground, upper] = RoomGenerationUtil.getStoreys();
        const rim = Math.max(0, Math.floor(RIM_THICKNESS));
        // Both kept where no top comes level with a storey's floor: the pool's floor is a layer under the rim's top.
        const bowlLayer = Math.max(ground.collisionLayerMin + 2,
            upper.collisionLayerMin - 1 - Math.max(1, Math.floor(BOWL_DROP)));
        const rimTop = Math.min(bowlLayer - 1, ground.collisionLayerMin + Math.max(2, Math.floor(RIM_HEIGHT)) - 1);
        const leastSpan = ProceduralRoomCenterpieceUtil.getLeastSpan();
        for (let span = Math.floor(build.params.centerpieceSpan); span >= leastSpan; --span)
        {
            const basin = centerIn(plaza, span * wall, ground.collisionLayerMin, rimTop);
            const kept = RoomVolumeUtil.getExpandedVolume(basin, CENTERPIECE_WAY_ROUND);
            if (kept.rowMin < plaza.rowMin || kept.rowMax > plaza.rowMax || kept.colMin < plaza.colMin
                || kept.colMax > plaza.colMax
                || plan.reserved.some(reserved => RoomVolumeUtil.volumesIntersect(reserved, kept)))
            {
                continue;
            }
            const solid = new RoomPalette(palette.prop, palette.prop, palette.prop, palette.prop);
            const topLayer = Math.min(upper.collisionLayerMax - 1,
                upper.collisionLayerMin + Math.max(1, Math.floor(COLUMN_RISE)) - 1);
            const bowlWidth = Math.min(span * wall, COLUMN_WIDTH + 2 * Math.max(0, Math.floor(BOWL_REACH)));
            plan.basin = {volume: basin, palette: solid};
            // Lined unlike its rim, as the pool it is.
            plan.pool = {volume: new RoomVolume(basin.rowMin + rim, basin.rowMax - rim, basin.colMin + rim,
                basin.colMax - rim, rimTop, rimTop), palette: new RoomPalette(palette.wall, palette.prop, palette.prop,
                palette.prop)};
            plan.column = [centerIn(plaza, COLUMN_WIDTH, rimTop, bowlLayer - 1),
                centerIn(plaza, bowlWidth, bowlLayer, bowlLayer), centerIn(plaza, COLUMN_WIDTH, bowlLayer + 1, topLayer)]
                .filter(volume => volume.collisionLayerMin <= volume.collisionLayerMax)
                .map(volume => ({volume, palette: solid}));
            return true;
        }
        return false;
    },
}

// A square that wide in the plaza's very middle, through those layers.
function centerIn(plaza: RoomVolume, width: number, layerMin: number, layerMax: number): RoomVolume
{
    const rowMin = plaza.rowMin + Math.floor((plaza.rowMax - plaza.rowMin + 1 - width) / 2);
    const colMin = plaza.colMin + Math.floor((plaza.colMax - plaza.colMin + 1 - width) / 2);
    return new RoomVolume(rowMin, rowMin + width - 1, colMin, colMin + width - 1, layerMin, layerMax);
}

export default ProceduralRoomCenterpieceUtil;
