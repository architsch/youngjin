import EmissiveGlyph from "./emissiveGlyph";

// A face, of the glyphs an emissive square draws (see EmissiveGlyph).
type EmissiveFaceGlyph = Extract<EmissiveGlyph, {kind: "face"}>;

export default EmissiveFaceGlyph;
