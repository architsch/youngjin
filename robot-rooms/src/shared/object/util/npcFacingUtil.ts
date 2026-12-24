import Vec3 from "../../math/types/vec3";

// Someone sees a helper or a pet no more than this many degrees across the floor off the way they face, unless their page
// has told how wide its own view is (see UserViewSignal), which is never taken for wider than the most.
export const VIEW_DEGREES = 45;
export const MAX_VIEW_DEGREES = 60;
// How much farther off that the one waiting on someone typing it a line may get before it stops waiting (see
// HelperBehaviorUtil.pickWaitedOn), and the one whose answer someone awaits before its answer turns them to it no more
// (see PlayerAnswerTurn): neither is lost at the edge, nor as it comes to a stop.
export const WAITING_VIEW_SLACK = 15;

// An NPC's Facing: which way across the floor a helper faces as the server plays it (see HelperAgentUtil), shown to its
// room and never kept. Whole degrees clockwise from north (-z, toward row 0) as seen from above. Decoding is total (a
// value that isn't a number reads as none), so the value needs no validation beyond canonicalize.
const NpcFacingUtil =
{
    decode: (str: string): number | undefined =>
    {
        const degrees = parseInt(str.trim());
        return isNaN(degrees) ? undefined : wrap(degrees);
    },
    encode: (degrees: number): string =>
    {
        return `${wrap(Math.round(degrees))}`;
    },
    canonicalize: (str: string): string =>
    {
        const degrees = NpcFacingUtil.decode(str);
        return (degrees == undefined) ? "" : NpcFacingUtil.encode(degrees);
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
}

function wrap(degrees: number): number
{
    return ((degrees % 360) + 360) % 360;
}

export default NpcFacingUtil;
