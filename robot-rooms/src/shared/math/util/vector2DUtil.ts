import Vec2 from "../types/vec2"

const Vector2DUtil =
{
    length: (v: Vec2): number =>
    {
        return Math.sqrt(v.x * v.x + v.y * v.y);
    },
    distSqr: (v1: Vec2, v2: Vec2): number =>
    {
        const dx = v2.x - v1.x;
        const dy = v2.y - v1.y;
        return dx*dx + dy*dy;
    },
}

export default Vector2DUtil;
