import Vec3 from "../../../../math/types/vec3";
import { FaceExpression } from "../../../../object/types/faceExpression";
import NpcCompositionConstants from "../types/compositionConstants/npcCompositionConstants";
import { UNIT_PLAYER_PART_LENGTH } from "../types/compositionConstants/playerCompositionConstants";
import InstancedMeshCompositionPart from "../types/instancedMeshCompositionPart";
import FaceGlyphUtil from "./faceGlyphUtil";

const C = NpcCompositionConstants;

// A helper's body as its codec builds it (see NpcCompositionCodec): the face its screen shows, and where its print lies,
// for whatever draws that (see HelperPrint).
const NpcCompositionUtil =
{
    // Shows the face on its screen, blinking unless its eyes are shut.
    showFace: (parts: InstancedMeshCompositionPart[], expression: FaceExpression): void =>
    {
        for (const part of parts)
        {
            if (part.glyph?.kind == "face")
                part.glyph = {...FaceGlyphUtil.getFace(expression), blinks: FaceGlyphUtil.isAwake(expression)};
        }
    },
    // On the front of its torso and on the back, near its top, about the body's middle, in world units.
    getPrints: (): {offset: Vec3, dir: Vec3, size: Vec3}[] =>
    {
        const unit = UNIT_PLAYER_PART_LENGTH;
        const y = (C.torsoTop - C.printTopMargin - 0.5 * C.printSize.y) * unit;
        const z = (0.5 * C.torsoSize.z + C.relief) * unit;
        return [-1, 1].map(side => ({offset: {x: 0, y, z: side * z}, dir: {x: 0, y: 0, z: side},
            size: {x: C.printSize.x * unit, y: C.printSize.y * unit, z: 1}}));
    },
}

export default NpcCompositionUtil;
