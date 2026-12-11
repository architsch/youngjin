import { InstancedMeshCompositionBuilderMap } from "../../maps/instancedMeshCompositionBuilderMap";
import NpcCompositionConstants from "../compositionConstants/npcCompositionConstants";
import InstancedMeshCompositionBuilder from "./instancedMeshCompositionBuilder";
import PlayerCompositionBuilder from "./playerCompositionBuilder";

const C = NpcCompositionConstants;

// A helper's torso and the waist under it, placed about the body's middle (see NpcCompositionCodec).
class NpcTorso extends PlayerCompositionBuilder
{
    override run(): InstancedMeshCompositionBuilder
    {
        const torsoBottom = C.torsoTop - C.torsoSize.y;
        this.addBox({x: 0, y: C.torsoTop - 0.5 * C.torsoSize.y, z: 0}, C.torsoSize, this.params.colors.torso);
        this.addBox({x: 0, y: 0.5 * (torsoBottom + C.waistBottom), z: 0},
            {x: C.waistWidth, y: torsoBottom - C.waistBottom, z: C.waistWidth}, C.waistColor);
        return this;
    }
}
InstancedMeshCompositionBuilderMap["NpcTorso"] =
    (params, parts) => new NpcTorso(params, parts);
