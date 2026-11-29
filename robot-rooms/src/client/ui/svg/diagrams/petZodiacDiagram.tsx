import PetZodiacUtil, { NUM_ZODIAC_SIGNS } from "../../../../shared/object/util/petZodiacUtil";

const VIEW_BOX_WIDTH = 428;
const VIEW_BOX_HEIGHT = 330;
// The signs stand in a ring wider than it is high, in the year's order clockwise, none straight over or beside the
// middle: so the longest names clear their neighbors.
const RING_HALF_WIDTH = 171;
const RING_HALF_HEIGHT = 140;
const FIRST_SIGN_DEGREES = -75;
const PILL_HALF_WIDTH = 42;
const PILL_HALF_HEIGHT = 11.5;
const NAME_FONT_SIZE = 12;
// An arrow stops this short of the signs it runs between, and runs this far to the left of the line between their
// middles, so that the one coming back shows beside it.
const ARROW_GAP = 3;
const ARROW_SIDE_STEP = 3.5;
const HEAD_LENGTH = 8;
const HEAD_HALF_WIDTH = 3.4;

const SIGNS = Array.from({length: NUM_ZODIAC_SIGNS}, (_, sign) => sign);
const ARROWS = SIGNS.flatMap(from => SIGNS.filter(to => PetZodiacUtil.getPull(from, to) != 0)
    .map(to => makeArrow(from, to)));

// How the signs take to one another (see PetZodiacUtil): an arrow from each sign to the two it is drawn to, and a
// dashed one to the two it is put off by. With a sign in focus, its own arrows stand out, those that come to it show
// fainter, and the rest fade; a click on a sign brings it into focus, or lets it go.
export default function PetZodiacDiagram({ focus, setFocus, additionalClassNames = "" }: Props)
{
    const getStrength = (arrow: {from: number, to: number}): "full" | "own" | "toward" | "faint" =>
        (focus == undefined) ? "full" : (arrow.from == focus) ? "own" : (arrow.to == focus) ? "toward" : "faint";
    const isRelated = (sign: number) => focus == undefined || sign == focus
        || PetZodiacUtil.getPull(focus, sign) != 0 || PetZodiacUtil.getPull(sign, focus) != 0;
    // The faintest first, so that what stands out lies over what doesn't.
    const order = {faint: 0, toward: 1, full: 2, own: 3};
    const arrows = [...ARROWS].sort((a, b) => order[getStrength(a)] - order[getStrength(b)]);

    return <svg viewBox={`0 0 ${VIEW_BOX_WIDTH} ${VIEW_BOX_HEIGHT}`} className={additionalClassNames}>
        {arrows.map(arrow => {
            const strength = getStrength(arrow);
            const drawn = arrow.pull > 0;
            return <g key={`${arrow.from}>${arrow.to}`} opacity={ARROW_OPACITY[strength]}
                className={drawn ? "stroke-green-300 fill-green-300" : "stroke-pink-300 fill-pink-300"}>
                <path d={arrow.shaft} fill="none" strokeWidth={(strength == "own") ? 2.2 : 1.4} strokeLinecap="round"
                    strokeDasharray={drawn ? undefined : "5 3.5"}/>
                <path d={arrow.head} stroke="none"/>
            </g>;
        })}
        {SIGNS.map(sign => {
            const at = getPlace(sign);
            return <g key={sign} id={`petZodiacSign.${sign}`} className="cursor-pointer" opacity={isRelated(sign) ? 1 : 0.4}
                onClick={() => setFocus((sign == focus) ? undefined : sign)}>
                <rect x={at.x - PILL_HALF_WIDTH} y={at.y - PILL_HALF_HEIGHT} width={2 * PILL_HALF_WIDTH}
                    height={2 * PILL_HALF_HEIGHT} rx={PILL_HALF_HEIGHT} strokeWidth={(sign == focus) ? 2 : 1}
                    className={(sign == focus) ? "fill-gray-500 stroke-gray-100" : "fill-gray-800 stroke-gray-500"}/>
                <text x={at.x} y={at.y} textAnchor="middle" dominantBaseline="central" fontSize={NAME_FONT_SIZE}
                    className="fill-gray-100 select-none pointer-events-none">{PetZodiacUtil.getName(sign)}</text>
            </g>;
        })}
    </svg>;
}

const ARROW_OPACITY = {full: 0.9, own: 1, toward: 0.6, faint: 0.12};

function getPlace(sign: number): {x: number, y: number}
{
    const radians = (FIRST_SIGN_DEGREES + sign * 360 / NUM_ZODIAC_SIGNS) * Math.PI / 180;
    return {x: 0.5 * VIEW_BOX_WIDTH + RING_HALF_WIDTH * Math.cos(radians),
        y: 0.5 * VIEW_BOX_HEIGHT + RING_HALF_HEIGHT * Math.sin(radians)};
}

// From the edge of one sign's pill to the edge of the other's, beside the line between their middles.
function makeArrow(from: number, to: number): {from: number, to: number, pull: number, shaft: string, head: string}
{
    const a = getPlace(from);
    const b = getPlace(to);
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const dir = {x: (b.x - a.x) / length, y: (b.y - a.y) / length};
    const side = {x: dir.y, y: -dir.x};
    // How far along the arrow's way a pill reaches from its middle.
    const reach = Math.min(PILL_HALF_WIDTH / Math.max(Math.abs(dir.x), 1e-6), PILL_HALF_HEIGHT / Math.max(Math.abs(dir.y), 1e-6))
        + ARROW_GAP;
    const at = (along: number, across: number) => ({x: a.x + dir.x * along + side.x * (ARROW_SIDE_STEP + across),
        y: a.y + dir.y * along + side.y * (ARROW_SIDE_STEP + across)});
    const start = at(reach, 0);
    const tip = at(length - reach, 0);
    const neck = at(length - reach - HEAD_LENGTH, 0);
    const corners = [at(length - reach - HEAD_LENGTH, HEAD_HALF_WIDTH), at(length - reach - HEAD_LENGTH, -HEAD_HALF_WIDTH)];
    const point = (p: {x: number, y: number}) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    return {from, to, pull: PetZodiacUtil.getPull(from, to), shaft: `M${point(start)} L${point(neck)}`,
        head: `M${point(tip)} L${point(corners[0])} L${point(corners[1])} Z`};
}

interface Props
{
    // The sign whose arrows stand out, if any.
    focus: number | undefined;
    setFocus: (sign: number | undefined) => void;
    additionalClassNames?: string;
}
