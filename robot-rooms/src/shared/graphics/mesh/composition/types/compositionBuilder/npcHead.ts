import { ZERO_VEC3 } from "../../../../../system/sharedConstants";
import { FaceExpressionEnumMap } from "../../../../../object/types/faceExpression";
import { InstancedMeshCompositionBuilderMap } from "../../maps/instancedMeshCompositionBuilderMap";
import NpcCompositionConstants from "../compositionConstants/npcCompositionConstants";
import FaceGlyphUtil from "../../util/faceGlyphUtil";
import InstancedMeshCompositionBuilder from "./instancedMeshCompositionBuilder";
import PlayerCompositionBuilder from "./playerCompositionBuilder";

const C = NpcCompositionConstants;

// A helper's head: a box with a screen on its front, its face lit in the eyes' color (see NpcCompositionUtil.showFace).
class NpcHead extends PlayerCompositionBuilder
{
    override run(): InstancedMeshCompositionBuilder
    {
        this.addBox(ZERO_VEC3, C.headSize, this.params.colors.head);
        this.addSquare({x: 0, y: 0, z: -0.5 * C.headSize.z - C.relief}, C.screenSize, this.params.colors.eye, true);
        this.parts[this.parts.length - 1].glyph = {...FaceGlyphUtil.getFace(FaceExpressionEnumMap.Neutral), blinks: true};
        return this;
    }
}
InstancedMeshCompositionBuilderMap["NpcHead"] =
    (params, parts) => new NpcHead(params, parts);
