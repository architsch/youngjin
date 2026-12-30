import Vec3 from "../../math/types/vec3";
import NumUtil from "../../math/util/numUtil";

// Someone sees a helper or a pet no more than this many degrees across the floor off the way they face, unless their page
// has told how wide its own view is (see UserViewSignal), which is never taken for wider than the most.
export const VIEW_DEGREES = 45;
export const MAX_VIEW_DEGREES = 60;
// How much farther off that the one waiting on someone typing it a line may get before it stops waiting (see
// HelperBehaviorUtil.pickWaitedOn), and the one whose answer someone awaits before its answer turns them to it no more
// (see PlayerAnswerTurn): neither is lost at the edge, nor as it comes to a stop.
export const WAITING_VIEW_SLACK = 15;
// One this little farther off the way someone faces than the one most in front of them is as good as faced too, and the
// nearest of those is the one they face (see findFaced): one just behind another in view isn't.
export const FACING_TIE_DEGREES = 10;
// The middle of someone's view reaches this share of the way from its center to either side. One they are talking with
// goes on answering them while it shows there, whoever else is in front of them (see ChatTalkUtil), and their view turns
// to an answer that comes from outside it (see PlayerAnswerTurn).
export const VIEW_MIDDLE_SHARE = 0.5;

// An NPC's Facing: which way across the floor a helper faces as the server plays it (see HelperAgentUtil), shown to its
// room and never kept. Whole degrees clockwise from north (-z, toward row 0) as seen from above; then, where its head
// isn't level, a comma and how many it looks up (below zero, down). Decoding is total (a value that isn't a number reads
// as none), so the value needs no validation beyond canonicalize.
const NpcFacingUtil =
{
    decode: (str: string): number | undefined =>
    {
        const degrees = parseInt(str.trim());
        return isNaN(degrees) ? undefined : wrap(degrees);
    },
    decodePitch: (str: string): number =>
    {
        const pitch = parseInt(str.split(",")[1]);
        return isNaN(pitch) ? 0 : NumUtil.clampInRange(pitch, -90, 90);
    },
    encode: (degrees: number, pitch: number = 0): string =>
    {
        const up = Math.round(pitch);
        return `${wrap(Math.round(degrees))}${(up == 0) ? "" : `,${up}`}`;
    },
    canonicalize: (str: string): string =>
    {
        const degrees = NpcFacingUtil.decode(str);
        return (degrees == undefined) ? "" : NpcFacingUtil.encode(degrees, NpcFacingUtil.decodePitch(str));
    },
    // The way a direction points across the floor, its height aside, to the whole degree a Facing holds; and back.
    getDegrees: (dir: Vec3): number =>
    {
        return wrap(Math.round(Math.atan2(dir.x, -dir.z) * 180 / Math.PI));
    },
    getDir: (degrees: number): Vec3 =>
    {
        const radians = degrees * Math.PI / 180;
        return {x: Math.sin(radians), y: 0, z: -Math.cos(radians)};
    },
    // The turn from one facing to another the short way round, clockwise positive.
    getTurn: (from: number, to: number): number =>
    {
        const turn = wrap(to - from);
        return (turn > 180) ? turn - 360 : turn;
    },
    // How many degrees the way across the floor to a point is off the way someone there faces (none, for where they
    // stand).
    getDegreesOff: (from: Vec3, facing: Vec3, to: Vec3): number =>
    {
        if (to.x == from.x && to.z == from.z)
            return 0;
        return Math.abs(NpcFacingUtil.getTurn(NpcFacingUtil.getDegrees(facing),
            NpcFacingUtil.getDegrees({x: to.x - from.x, y: 0, z: to.z - from.z})));
    },
    // How many degrees to each side of the way someone faces the middle of their view reaches (see VIEW_MIDDLE_SHARE), by
    // how many the whole of it does; and whether a point is within that.
    getMiddleDegrees: (viewDegrees: number): number =>
    {
        return Math.atan(VIEW_MIDDLE_SHARE * Math.tan(viewDegrees * Math.PI / 180)) * 180 / Math.PI;
    },
    isCentered: (from: Vec3, facing: Vec3, to: Vec3, viewDegrees: number): boolean =>
    {
        return NpcFacingUtil.getDegreesOff(from, facing, to) <= NpcFacingUtil.getMiddleDegrees(viewDegrees);
    },
    // Of those someone has before them, each so wide to either side of its middle, the ones they face: the most directly
    // faced and any as good as that (see FACING_TIE_DEGREES), the one they face first: one that stood waiting on them as
    // they typed, else the nearest.
    findFaced: <T extends {at: Vec3, halfWidth: number, waited?: boolean}>(from: Vec3, facing: Vec3, them: T[]): T[] =>
    {
        const seen = them.map(one => ({one, ...see(from, facing, one)}));
        const leastOff = Math.min(...seen.map(({off}) => off));
        return seen.filter(({off}) => off <= leastOff + FACING_TIE_DEGREES)
            .sort((a, b) => (Number(b.one.waited ?? false) - Number(a.one.waited ?? false))
                || (a.distance - b.distance)).map(({one}) => one);
    },
    // Whether they face one of two more directly than the other, or, with both straight ahead, have it nearer.
    isFacedOver: (from: Vec3, facing: Vec3, one: {at: Vec3, halfWidth: number}, other: {at: Vec3, halfWidth: number}):
        boolean =>
    {
        const [a, b] = [see(from, facing, one), see(from, facing, other)];
        return a.off < b.off || (a.off == b.off && a.distance < b.distance);
    },
}

// How far away a body is across the floor, and how many degrees its nearest part is off the way someone faces: up close,
// one right in front of them may have its middle far off that.
function see(from: Vec3, facing: Vec3, {at, halfWidth}: {at: Vec3, halfWidth: number}): {distance: number, off: number}
{
    const distance = Math.hypot(at.x - from.x, at.z - from.z);
    const halfAngle = (distance <= halfWidth) ? 90 : Math.asin(halfWidth / distance) * 180 / Math.PI;
    return {distance, off: Math.max(0, NpcFacingUtil.getDegreesOff(from, facing, at) - halfAngle)};
}

function wrap(degrees: number): number
{
    return ((degrees % 360) + 360) % 360;
}

export default NpcFacingUtil;
