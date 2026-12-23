import { FaceExpression, FaceExpressionEnumMap } from "../../../../object/types/faceExpression";
import { EmissiveEyeStyleEnumMap } from "../types/emissiveEyeStyle";
import { EmissiveFaceMarkEnumMap } from "../types/emissiveFaceMark";
import EmissiveFaceGlyph from "../types/emissiveFaceGlyph";
import { EmissiveMouthStyleEnumMap } from "../types/emissiveMouthStyle";

const E = FaceExpressionEnumMap;
const EYE = EmissiveEyeStyleEnumMap;
const MOUTH = EmissiveMouthStyleEnumMap;
const MARK = EmissiveFaceMarkEnumMap;
// How wide eyes open in surprise or fright, by their own size, and how far they stay open in boredom.
const WIDE_EYES = 1.35;
const HALF_SHUT_EYES = 0.4;

const FACES: {[expression: number]: EmissiveFaceGlyph} = {
    [E.Neutral]: face(1, EYE.Round, 0, MOUTH.Curved),
    [E.Happy]: face(1, EYE.Round, 1, MOUTH.Curved),
    [E.Sad]: face(1, EYE.Round, -1, MOUTH.Curved),
    [E.Surprised]: face(WIDE_EYES, EYE.Round, 0, MOUTH.Round),
    [E.Asleep]: face(0, EYE.Round, 0, MOUTH.Curved),
    [E.Angry]: face(1, EYE.Slanted, -1, MOUTH.Curved),
    [E.Panicked]: face(1, EYE.Crossed, 0, MOUTH.Round),
    [E.Off]: {...face(0, EYE.Round, 0, MOUTH.Curved), brightness: 0},
    [E.Laughing]: face(1, EYE.Arched, 0, MOUTH.Grin),
    [E.Loving]: face(1, EYE.Heart, 1, MOUTH.Curved),
    [E.Crying]: face(1, EYE.Worried, -1, MOUTH.Curved, MARK.Tears),
    [E.Scared]: face(WIDE_EYES, EYE.Worried, 0, MOUTH.Wavy),
    [E.Confused]: face(1, EYE.Round, 0, MOUTH.Wavy, MARK.Askew),
    [E.Shy]: face(1, EYE.Arched, 0.5, MOUTH.Curved, MARK.Blush),
    [E.Winking]: face(1, EYE.Round, 1, MOUTH.Curved, MARK.Wink),
    [E.Excited]: face(1, EYE.Star, 0, MOUTH.Grin),
    [E.Thinking]: face(1, EYE.Round, 0, MOUTH.Curved, MARK.Glance),
    [E.Bored]: face(HALF_SHUT_EYES, EYE.Round, 0, MOUTH.Curved),
};

// What a pet's screen shows for each expression (see FaceExpression and PetCompositionUtil).
const FaceGlyphUtil =
{
    // The face an expression is drawn as, at rest.
    getFace: (expression: FaceExpression): EmissiveFaceGlyph =>
    {
        return {...(FACES[expression] ?? FACES[E.Neutral])};
    },
    // Whether its eyes are open, to blink now and then.
    isAwake: (expression: FaceExpression): boolean =>
    {
        return expression != E.Asleep && expression != E.Off;
    },
}

function face(eyeOpen: number, eyeStyle: number, mouthCurve: number, mouthStyle: number, marks: number = 0):
    EmissiveFaceGlyph
{
    return {kind: "face", eyeOpen, eyeStyle, mouthCurve, mouthStyle, marks, brightness: 1};
}

export default FaceGlyphUtil;
