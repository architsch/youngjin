import { FaceExpression, FaceExpressionEnumMap } from "../types/faceExpression";

const expressions = Object.values(FaceExpressionEnumMap);

const FaceExpressionUtil =
{
    // The face of that number, if there is one.
    read: (num: number): FaceExpression | undefined =>
    {
        return expressions.includes(num) ? num : undefined;
    },
    // The face by name in lower case ("happy"), as agents are told it.
    getName: (expression: FaceExpression): string =>
    {
        const name = Object.keys(FaceExpressionEnumMap).find(key => FaceExpressionEnumMap[key] == expression);
        return (name ?? "Neutral").toLowerCase();
    },
}

export default FaceExpressionUtil;
