import { FaceExpression } from "./faceExpression";
import { PetEmotion } from "./petEmotion";

// Something a pet says in fixed words (see PetLineMap), and the mood it says it in, which its face shows: 1 for a
// pleasant one, which also calms it, -1 for a sorry one, 0 for neither. An answer of its own may be said with a face of
// its own instead (see ChatReply). One marked owned presumes a human the pet goes about with (its own, or its
// listener's): a pet the room keeps, which is nobody's, never says it, nor joins a chat holding one. The emotion a line
// is a pet's in is told by its mood, unless the line is marked with one (see PetLineMap).
type PetLine = {
    text: string,
    mood: number,
    face?: FaceExpression,
    owned?: boolean,
    emotion?: PetEmotion,
};

export default PetLine;
