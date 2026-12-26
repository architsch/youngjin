import PhysicsRoom from "../../../../shared/physics/types/physicsRoom";
import PhysicsForceUtil from "../../../../shared/physics/util/physicsForceUtil";
import { MAX_PRECIPITATION_STREAMS } from "../../shaders/precipitationShader";
import PrecipitationMaterialUtil from "./precipitationMaterialUtil";

// How fast a stream carries a drop or a flake at its face, for the square root of how hard it pushes there (as it
// carries a dollar bill, see DollarBillFlightUtil).
const STREAM_PACE = 0.6;

const AXES = ["x", "y", "z"] as const;

// The room's streams (see PhysicsForceUtil) as the precipitation shader reads them: a box each, from its face to
// where its middle line ends, as the wind effect of the thing that blows it is drawn.
const PrecipitationStreamUtil =
{
    // Writes them into the shader's arrays, and returns how many there are.
    write: (physicsRoom: PhysicsRoom): number =>
    {
        if (physicsRoom.forceEmitterIds.size == 0)
            return 0;

        const {precipitationStreamMin, precipitationStreamMax, precipitationStreamFace, precipitationStreamWay}
            = PrecipitationMaterialUtil.uniforms;
        let count = 0;
        for (const stream of PhysicsForceUtil.getStreams(physicsRoom))
        {
            if (count == MAX_PRECIPITATION_STREAMS)
                break;
            // One blowing down only hurries what falls anyway.
            if (stream.normal.y < 0 || stream.reach <= 0)
                continue;

            const at = 4 * count++;
            for (let i = 0; i < AXES.length; ++i)
            {
                const axis = AXES[i];
                const end = stream.face[axis] + stream.normal[axis] * stream.reach;
                const across = 0.5 * (Math.abs(stream.right[axis]) * stream.width
                    + Math.abs(stream.up[axis]) * stream.height);
                precipitationStreamMin.value[at + i] = Math.min(stream.face[axis], end) - across;
                precipitationStreamMax.value[at + i] = Math.max(stream.face[axis], end) + across;
                precipitationStreamFace.value[at + i] = stream.face[axis];
                precipitationStreamWay.value[at + i] = stream.normal[axis];
            }
            precipitationStreamMin.value[at + 3] = STREAM_PACE * Math.sqrt(stream.acceleration);
            precipitationStreamMax.value[at + 3] = stream.range;
        }
        return count;
    },
}

export default PrecipitationStreamUtil;
