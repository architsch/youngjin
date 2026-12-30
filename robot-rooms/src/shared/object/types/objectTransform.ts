import BufferState from "../../networking/types/bufferState";
import EncodableData from "../../networking/types/encodableData";
import Vec3 from "../../math/types/vec3";
import Transform from "../../math/types/transform";
import Encodable2ByteVec3 from "../../networking/types/encodable2ByteVec3";
import EncodableByteVec3 from "../../networking/types/encodableByteVec3";

// Positions are stored as fractions of these ranges, so the ranges are part of the format: changing one
// silently moves every stored object. Frozen literals, independent of room dimensions (tying them to
// the room height once doubled every painting's height). A room that outgrows them needs a new
// ObjectGroup version and converter. Upward they run far past a room's blocks, for whoever is over them.
const X_RANGE = [0, 32];
const Y_RANGE = [0, 32];
const Z_RANGE = [0, 32];

const dirVecRange = [-1, 1]; // direction vector is a unit vector, so none of its components will ever exceed 1.

// Likewise frozen, and likewise part of the format. One byte per component is enough because a decoded
// scale is snapped back onto its type's own step grid before anything reads it (see ObjectScaleUtil),
// which absorbs the quantization error this range leaves.
const SCALE_RANGE = [0, 16];

export default class ObjectTransform extends EncodableData implements Transform
{
    pos: Vec3;
    dir: Vec3;
    scale: Vec3;

    constructor(pos: Vec3, dir: Vec3, scale: Vec3)
    {
        super();
        this.pos = pos;
        this.dir = dir;
        this.scale = scale;
    }

    // What the room's dimensions, and whatever moves in and over it, have to stay within for the ranges above to keep
    // describing them.
    static get encodableBounds(): {maxX: number, maxY: number, maxZ: number}
    {
        return {maxX: X_RANGE[1], maxY: Y_RANGE[1], maxZ: Z_RANGE[1]};
    }

    encode(bufferState: BufferState)
    {
        new Encodable2ByteVec3(this.pos,
            X_RANGE[0], X_RANGE[1],
            Y_RANGE[0], Y_RANGE[1],
            Z_RANGE[0], Z_RANGE[1],).encode(bufferState);

        new Encodable2ByteVec3(this.dir,
            dirVecRange[0], dirVecRange[1],
            dirVecRange[0], dirVecRange[1],
            dirVecRange[0], dirVecRange[1]).encode(bufferState);

        new EncodableByteVec3(this.scale,
            SCALE_RANGE[0], SCALE_RANGE[1],
            SCALE_RANGE[0], SCALE_RANGE[1],
            SCALE_RANGE[0], SCALE_RANGE[1]).encode(bufferState);
    }

    // These two are shared with the reader of older layouts (see ObjectGroupVersionMigration), so the ranges above stay
    // declared once. Those layouts had heights end lower, and the oldest had no scale.
    static decodePosAndDir(bufferState: BufferState, maxY: number = Y_RANGE[1]): {pos: Vec3, dir: Vec3}
    {
        const posData = Encodable2ByteVec3.decodeWithParams(bufferState,
            X_RANGE[0], X_RANGE[1],
            Y_RANGE[0], maxY,
            Z_RANGE[0], Z_RANGE[1]) as Encodable2ByteVec3;

        const dirData = Encodable2ByteVec3.decodeWithParams(bufferState,
            dirVecRange[0], dirVecRange[1],
            dirVecRange[0], dirVecRange[1],
            dirVecRange[0], dirVecRange[1]) as Encodable2ByteVec3;

        return {pos: posData.v, dir: dirData.v};
    }

    static decodeScale(bufferState: BufferState): Vec3
    {
        return (EncodableByteVec3.decodeWithParams(bufferState,
            SCALE_RANGE[0], SCALE_RANGE[1],
            SCALE_RANGE[0], SCALE_RANGE[1],
            SCALE_RANGE[0], SCALE_RANGE[1]) as EncodableByteVec3).v;
    }

    static decode(bufferState: BufferState): EncodableData
    {
        const {pos, dir} = ObjectTransform.decodePosAndDir(bufferState);
        return new ObjectTransform(pos, dir, ObjectTransform.decodeScale(bufferState));
    }
}
