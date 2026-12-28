import Vec3 from "../../math/types/vec3";
import BufferState from "../../networking/types/bufferState";
import Encodable2ByteVec3 from "../../networking/types/encodable2ByteVec3";
import EncodableData from "../../networking/types/encodableData";
import EncodableByteString from "../../networking/types/encodableByteString";
import EncodableRaw2ByteNumber from "../../networking/types/encodableRaw2ByteNumber";
import EncodableRawByteNumber from "../../networking/types/encodableRawByteNumber";
import ChatTask from "./chatTask";
import { FaceExpression } from "./faceExpression";
import ObjectTransform from "./objectTransform";
import FaceExpressionUtil from "../util/faceExpressionUtil";

const BOUNDS = ObjectTransform.encodableBounds;

// The server's word to the browser that plays a pet, of someone speaking to it (see PetChatUtil): that they are typing
// it a line, again and again while they go on, for the pet to stand turned to them meanwhile; then that they have said
// it, without words, for the pet to wait on its answer; then what it answers, as Claude wrote it, the mood it says it
// in and the face, if it has one of its own (see PetLine), and what that answer sets it about for a while, if anything
// (see ChatTask). The typist's own browser is sent the first of these too, which then knows who will answer them.
// Likewise its word back to a helper or another pet that has come up to it with one (see PetChatUtil.answerVisitor).
// Nobody else is sent any: what the pet then does and says reaches the room as all it does.
export default class PetChatSignal extends EncodableData
{
    roomID: string;
    objectId: string;
    // Whoever speaks to it, by their player's object; or the helper or the pet come up to it, by its own.
    speakerObjectId: string;
    // "" for none yet.
    text: string;
    mood: number;
    // Whether their line is still being typed.
    typing: boolean;
    task: ChatTask | undefined;
    face: FaceExpression | undefined;
    // Its word is one back to a helper or a pet come up to it: where that one stands, and how long from now, in
    // milliseconds, until that one's own word has been read.
    visit: {at: Vec3, wait: number} | undefined;

    constructor(roomID: string, objectId: string, speakerObjectId: string, text: string, mood: number, typing: boolean,
        task?: ChatTask, face?: FaceExpression, visit?: {at: Vec3, wait: number})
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
        this.visit = visit;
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
        // (A kind of 0 is no task, and nothing of one follows it.)
        new EncodableRawByteNumber(this.task?.kind ?? 0).encode(bufferState);
        if (this.task != undefined)
        {
            new EncodableByteString(this.task.targetId).encode(bufferState);
            new EncodableByteString(this.task.remark).encode(bufferState);
            encodePlace(bufferState, this.task.at);
            new EncodableRawByteNumber((this.task.told == undefined) ? 0 : 1).encode(bufferState);
            if (this.task.told != undefined)
            {
                new EncodableByteString(this.task.told.name).encode(bufferState);
                new EncodableByteString(this.task.told.answer).encode(bufferState);
            }
        }
        encodePlace(bufferState, this.visit?.at);
        if (this.visit != undefined)
        {
            new EncodableRaw2ByteNumber(Math.round(Math.min(Math.max(this.visit.wait, 0),
                EncodableRaw2ByteNumber.MAX_VALUE))).encode(bufferState);
        }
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
        const kind = (EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n;
        let task: ChatTask | undefined = undefined;
        if (kind != 0)
        {
            const targetId = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
            const remark = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
            const at = decodePlace(bufferState);
            task = {kind, targetId, at, remark};
            if ((EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n == 1)
            {
                const name = (EncodableByteString.decode(bufferState) as EncodableByteString).str;
                task.told = {name, answer: (EncodableByteString.decode(bufferState) as EncodableByteString).str};
            }
        }
        const visitAt = decodePlace(bufferState);
        const visit = (visitAt == undefined) ? undefined
            : {at: visitAt, wait: (EncodableRaw2ByteNumber.decode(bufferState) as EncodableRaw2ByteNumber).n};
        return new PetChatSignal(roomID, objectId, speakerObjectId, text, Math.max(-1, Math.min(1, mood)), typing, task,
            face, visit);
    }
}

// A place, or none: a byte that says which, then the place.
function encodePlace(bufferState: BufferState, at: Vec3 | undefined): void
{
    new EncodableRawByteNumber((at == undefined) ? 0 : 1).encode(bufferState);
    if (at != undefined)
        new Encodable2ByteVec3(at, 0, BOUNDS.maxX, 0, BOUNDS.maxY, 0, BOUNDS.maxZ).encode(bufferState);
}

function decodePlace(bufferState: BufferState): Vec3 | undefined
{
    const hasPlace = (EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n == 1;
    return hasPlace ? (Encodable2ByteVec3.decodeWithParams(bufferState, 0, BOUNDS.maxX, 0, BOUNDS.maxY, 0,
        BOUNDS.maxZ) as Encodable2ByteVec3).v : undefined;
}
