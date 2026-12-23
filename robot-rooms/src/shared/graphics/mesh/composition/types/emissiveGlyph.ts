// What an emissive square draws within itself, lit in its own color, in place of that color all over (see
// instancedEmissiveShader).
type EmissiveGlyph =
    // A face on a dark screen. eyeOpen: how far its eyes are open, from shut (0) through open (1) to wide. eyeStyle: how
    // they are drawn (see EmissiveEyeStyleEnumMap). mouthCurve: how its mouth curves, from down (-1) through level (0)
    // to up (1). mouthStyle: how its mouth is drawn (see EmissiveMouthStyleEnumMap). marks: what else it shows, added up
    // (see EmissiveFaceMarkEnumMap). brightness: how much of its glow shows, from none (0), a dark screen, to all of it
    // (1). Of itself, it may blink now and then, let its eyes keep drooping shut, and flicker on and off.
    | {kind: "face", eyeOpen: number, eyeStyle: number, mouthCurve: number, mouthStyle: number, marks: number,
        brightness: number, blinks?: boolean, droops?: boolean, flickers?: boolean}
    // A battery lying on its side: its casing, and as many of its cells lit as its level, from none.
    | {kind: "battery", level: number}
    // Its color all over after all, but as a light behind a pane of rough rolled glass (see rolledGlassGLSL). frequency: how
    // many of the glass's coarsest ripples there are to a world unit across. amplitude: how steep they and the finer ones on
    // them are, from flat (0) to those of a usual sheet (1), and past it.
    | {kind: "glass", frequency: number, amplitude: number};

export default EmissiveGlyph;
