import Vec2 from "../../../shared/math/types/vec2";

// A part of what a LabelText shows, where its object lays that out itself (see LabelText.setBlocks): words as large as fit
// in a rectangle of the text area, given in world units from the area's middle (x to the right, y up).
export default interface LabelTextBlock
{
    text: string;
    center: Vec2;
    size: Vec2;
}
