import { COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, GENERATED_WALL_THICKNESS } from "../../system/sharedConstants";
import ProceduralRoomBuild from "../types/proceduralRoomBuild";
import ProceduralRoomSpace from "../types/proceduralRoomSpace";
import RoomPalette from "../types/roomPalette";
import RoomVolume from "../types/roomVolume";
import RoomGenerationUtil from "./roomGenerationUtil";
import RoomVolumeUtil from "./roomVolumeUtil";

// The open spaces of a procedural room's plan (see ProceduralRoomLayoutUtil, which sets them out). Every place and
// size is a whole number of walls' thicknesses, in voxels.
const ProceduralRoomAreaUtil =
{
    // The room inside its boundary wall, through all its layers, which every area keeps within.
    getInterior: (): RoomVolume =>
    {
        const [ground] = RoomGenerationUtil.getStoreys();
        return new RoomVolume(ground.rowMin, ground.rowMax, ground.colMin, ground.colMax,
            COLLISION_LAYER_MIN, COLLISION_LAYER_MAX);
    },
    // A footprint as an open space of the ground floor, of the storey over it, or of both in one.
    makeVolume: (storey: "ground" | "upper" | "both", rowMin: number, rowMax: number, colMin: number,
        colMax: number): RoomVolume =>
    {
        const [ground, upper] = RoomGenerationUtil.getStoreys();
        return new RoomVolume(rowMin, rowMax, colMin, colMax,
            (storey == "upper") ? upper.collisionLayerMin : ground.collisionLayerMin,
            (storey == "ground") ? ground.collisionLayerMax : upper.collisionLayerMax);
    },
    // A square that wide in the very middle of a volume's footprint, through those layers.
    centerIn: (volume: RoomVolume, width: number, collisionLayerMin: number, collisionLayerMax: number): RoomVolume =>
    {
        const rowMin = volume.rowMin + Math.floor((volume.rowMax - volume.rowMin + 1 - width) / 2);
        const colMin = volume.colMin + Math.floor((volume.colMax - volume.colMin + 1 - width) / 2);
        return new RoomVolume(rowMin, rowMin + width - 1, colMin, colMin + width - 1, collisionLayerMin,
            collisionLayerMax);
    },
    // Whether a volume is as high as both storeys in one, as the plaza is.
    spansBothStoreys: (volume: RoomVolume): boolean =>
    {
        const [ground] = RoomGenerationUtil.getStoreys();
        return volume.collisionLayerMin == ground.collisionLayerMin && volume.collisionLayerMax > ground.collisionLayerMax;
    },
    // Where something as solid as a block may stand on a room's floor: every other wall's thickness each way, a wall in
    // from the sides, so that whoever walks gets round them all; none on floor kept clear.
    getStandSpots: (build: ProceduralRoomBuild, room: RoomVolume): RoomVolume[] =>
    {
        const wall = GENERATED_WALL_THICKNESS;
        const spots: RoomVolume[] = [];
        for (let rowMin = room.rowMin + wall; rowMin + 2 * wall - 1 <= room.rowMax; rowMin += 2 * wall)
        {
            for (let colMin = room.colMin + wall; colMin + 2 * wall - 1 <= room.colMax; colMin += 2 * wall)
            {
                const spot = new RoomVolume(rowMin, rowMin + wall - 1, colMin, colMin + wall - 1,
                    room.collisionLayerMin, room.collisionLayerMin);
                if (build.plan.reserved.every(reserved => !RoomVolumeUtil.volumesIntersect(reserved, spot)))
                    spots.push(spot);
            }
        }
        return spots;
    },
    // Adds an area that has any extent, in the palette given, and gives it back.
    add: (build: ProceduralRoomBuild, volume: RoomVolume, palette: RoomPalette): ProceduralRoomSpace | undefined =>
    {
        if (volume.rowMin > volume.rowMax || volume.colMin > volume.colMax)
            return undefined;
        const area = {volume, palette};
        build.plan.areas.push(area);
        return area;
    },
}

export default ProceduralRoomAreaUtil;
