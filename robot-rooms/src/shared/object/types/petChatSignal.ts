import BufferState from "../../networking/types/bufferState";
import Encodable2ByteVec3 from "../../networking/types/encodable2ByteVec3";
import EncodableData from "../../networking/types/encodableData";
import EncodableByteString from "../../networking/types/encodableByteString";
import EncodableRawByteNumber from "../../networking/types/encodableRawByteNumber";
import ChatTask from "./chatTask";
import { FaceExpression } from "./faceExpression";
import ObjectTransform from "./objectTransform";
import { PetEmotionShift, PetEmotionShiftEnumMap } from "./petEmotionShift";
import FaceExpressionUtil from "../util/faceExpressionUtil";

const BOUNDS = ObjectTransform.encodableBounds;
const KNOWN_FEELS = Object.values(PetEmotionShiftEnumMap);

// The server's word to the browser that plays a pet, of someone speaking to it (see PetChatUtil): that they are typing
// it a line, again and again while they go on, for the pet to stand turned to them meanwhile; then that they have said
// it, without words, for the pet to wait on its answer; then what it answers, as Claude wrote it, the mood it says it
// in and the face, if it has one of its own (see PetLine), how the talk changed what it feels (see PetEmotionShift), and
// what that answer sets it about for a while, if anything (see ChatTask). The typist's own browser is sent the first of
// these too, which then knows who will answer them. Nobody else is sent any: what the pet then does and says reaches
// the room as all it does.
export default class PetChatSignal extends EncodableData
{
    roomID: string;
    objectId: string;
    // Whoever speaks to it, by their player's object.
    speakerObjectId: string;
    // "" for none yet.
    text: string;
    mood: number;
    // Whether their line is still being typed.
    typing: boolean;
    task: ChatTask | undefined;
    face: FaceExpression | undefined;
    feels: PetEmotionShift[];

    constructor(roomID: string, objectId: string, speakerObjectId: string, text: string, mood: number, typing: boolean,
        task?: ChatTask, face?: FaceExpression, feels: PetEmotionShift[] = [])
    {
        super();
        this.roomID = roomID;
        this.objectId = objectId;
        this.speakerObjectId = speakerObjectId;
        this.text = text;
        this.mood = mood;
        this.typing = typing;
        this.task = task;
        this.face = face;
        this.feels = feels;
    }

    encode(bufferState: BufferState)
    {
        new EncodableByteString(this.roomID).encode(bufferState);
        new EncodableByteString(this.objectId).encode(bufferState);
        new EncodableByteString(this.speakerObjectId).encode(bufferState);
        new EncodableByteString(this.text).encode(bufferState);
        new EncodableRawByteNumber(Math.sign(this.mood) + 1).encode(bufferState);
        new EncodableRawByteNumber(this.typing ? 1 : 0).encode(bufferState);
        // (0 for no face of its own.)
        new EncodableRawByteNumber((this.face == undefined) ? 0 : this.face + 1).encode(bufferState);
        // (Their count first, in a byte.)
        const feels = this.feels.slice(0, EncodableRawByteNumber.MAX_VALUE);
        new EncodableRawByteNumber(feels.length).encode(bufferState);
        for (const feel of feels)
            new EncodableRawByteNumber(feel).encode(bufferState);
        // (A kind of 0 is no task, and nothing more follows it.)
        new EncodableRawByteNumber(this.task?.kind ?? 0).encode(bufferState);
        if (this.task == undefined)
            return;
        new EncodableByteString(this.task.targetId).encode(bufferState);
        new EncodableByteString(this.task.remark).encode(bufferState);
        new EncodableRawByteNumber((this.task.at == undefined) ? 0 : 1).encode(bufferState);
        if (this.task.at != undefined)
            new Encodable2ByteVec3(this.task.at, 0, BOUNDS.maxX, 0, BOUNDS.maxY, 0, BOUNDS.maxZ).encode(bufferState);
    }

    static decode(bufferState: BufferState): EncodableData
    {
        const roomID = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
        const objectId = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
        const speakerObjectId = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
        const text = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
        const mood = (EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n - 1;
        const typing = (EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n == 1;
        const face = FaceExpressionUtil.read((EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n - 1);
        const feelCount = (EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n;
        // (One it doesn't know is none.)
        const feels = Array.from({length: feelCount}, () => (EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n)
            .filter(feel => KNOWN_FEELS.includes(feel));
        const kind = (EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n;
        let task: ChatTask | undefined = undefined;
        if (kind != 0)
        {
            const targetId = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
            const remark = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
            const hasPlace = (EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n == 1;
            const at = hasPlace ? (Encodable2ByteVec3.decodeWithParams(bufferState, 0, BOUNDS.maxX, 0, BOUNDS.maxY, 0,
                BOUNDS.maxZ) as Encodable2ByteVec3).v : undefined;
            task = {kind, targetId, at, remark};
        }
        return new PetChatSignal(roomID, objectId, speakerObjectId, text, Math.max(-1, Math.min(1, mood)), typing, task,
            face, feels);
    }
}
