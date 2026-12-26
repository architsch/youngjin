import AABB3 from "../../../../shared/math/types/aabb3";
import { PrecipitationCoverRect } from "./precipitationCoverRect";

// A collider that was put into the cover map (see PrecipitationCoverMap), as it stood then, with the texels whose
// paths could meet it.
export type PrecipitationStampedBox = {
    box: AABB3,
    rect: PrecipitationCoverRect,
    hasRect: boolean,
    // Whether any path may still meet it first, so that taking it away changes the map.
    isMet: boolean,
    seenInPass: number,
};
