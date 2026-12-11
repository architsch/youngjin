import AddObjectSignal from "../types/addObjectSignal";
import { FaceExpression, FaceExpressionEnumMap } from "../types/faceExpression";
import { ObjectMetadataKeyEnumMap } from "../types/objectMetadataKey";

const expressions = Object.values(FaceExpressionEnumMap);

// An NPC's Expression: the face a helper's screen shows as whoever plays it has it (see HelperBehaviorUtil), its number
// in decimal, "" for a neutral one. Decoding is total (anything else reads as neutral), so the value needs no validation
// beyond canonicalize.
const FaceExpressionUtil =
{
    decode: (str: string): FaceExpression =>
    {
        const expression = Number(str.trim());
        return (str.trim().length > 0 && expressions.includes(expression)) ? expression : FaceExpressionEnumMap.Neutral;
    },
    encode: (expression: FaceExpression): string =>
    {
        return (expression == FaceExpressionEnumMap.Neutral || !expressions.includes(expression)) ? "" : `${expression}`;
    },
    canonicalize: (str: string): string =>
    {
        return FaceExpressionUtil.encode(FaceExpressionUtil.decode(str));
    },
    getObjectExpression: (obj: AddObjectSignal): FaceExpression =>
    {
        return FaceExpressionUtil.decode(obj.metadata[ObjectMetadataKeyEnumMap.Expression]?.str ?? "");
    },
    // A face as JSON carries it, if it is one.
    read: (value: unknown): FaceExpression | undefined =>
    {
        return (typeof value == "number" && expressions.includes(value)) ? value : undefined;
    },
    // The face by name in lower case ("happy"), as agents are told it.
    getName: (expression: FaceExpression): string =>
    {
        const name = Object.keys(FaceExpressionEnumMap).find(key => FaceExpressionEnumMap[key] == expression);
        return (name ?? "Neutral").toLowerCase();
    },
}

export default FaceExpressionUtil;
