import { DIR_VEC_BY_CODE } from "../../system/sharedConstants";
import Vec3 from "../types/vec3";

const DirUtil =
{
    // Nearest of the six axis directions, by dot product, so a vector a little off an axis snaps to
    // it rather than failing. The numbering is DIR_VEC_BY_CODE's.
    dirVecToCode: (v: Vec3): number =>
    {
        let bestCode = 0;
        let bestDot = -Infinity;
        for (let code = 0; code < DIR_VEC_BY_CODE.length; ++code)
        {
            const dirVec = DIR_VEC_BY_CODE[code];
            const dot = v.x * dirVec.x + v.y * dirVec.y + v.z * dirVec.z;
            if (dot > bestDot)
            {
                bestDot = dot;
                bestCode = code;
            }
        }
        return bestCode;
    },
}

export default DirUtil;
