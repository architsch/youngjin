import ColorUtil from "../../math/util/colorUtil";
import { LIGHT_COLOR_PALETTE_NAME } from "../../system/sharedConstants";
import ProceduralRoomBuild from "../types/proceduralRoomBuild";

// A light color is pale whose weakest channel is at least this share of its strongest.
const PALE_LIGHT_SHARE = 0.6;

const ProceduralRoomLightUtil =
{
    // One of the light colors pale enough to light a room by, or of all of them where none is.
    drawPaleColor: (build: ProceduralRoomBuild): number =>
    {
        return build.rand.pick(build.once("paleLightColors", getPaleColors));
    },
}

function getPaleColors(): number[]
{
    const all = Array.from({length: ColorUtil.getPaletteSize(LIGHT_COLOR_PALETTE_NAME)}, (_, colorIndex) => colorIndex);
    const pale = all.filter(colorIndex => {
        const {x, y, z} = ColorUtil.paletteIndexToRGB(LIGHT_COLOR_PALETTE_NAME, colorIndex);
        return Math.min(x, y, z) >= PALE_LIGHT_SHARE * Math.max(x, y, z);
    });
    return (pale.length > 0) ? pale : all;
}

export default ProceduralRoomLightUtil;
