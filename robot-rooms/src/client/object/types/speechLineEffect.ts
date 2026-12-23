// How a line newly shown in a speech bubble comes up (see SpeechBubble): with a glow and a bounce, for a person's line, a
// helper's or a pet's answer to one, or a rent extended at its kiosk; with a plain bounce, for a thing's hint; or with
// nothing, for whatever else a helper or a pet says.
type SpeechLineEffect = "pop" | "bounce" | "none";

export default SpeechLineEffect;
