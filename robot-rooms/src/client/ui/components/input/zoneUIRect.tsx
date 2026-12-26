import ZoneGridItem from "../../types/zoneGridItem";
import { ZoneHandle } from "../../types/zoneHandle";

const ZONE_HANDLES: ZoneHandle[] = ["nw", "n", "ne", "w", "e", "sw", "s", "se"];

// Fingertip-sized handles.
const HANDLE_SIZE_PX = 14;

// The plan's inset, which the handles on a zone at the room's edge hang into.
export const PLAN_INSET_PX = HANDLE_SIZE_PX / 2 + 1;

// The shortest side with room for a handle at its middle, between those at its corners.
const MIN_SIDE_WITH_MIDDLE_HANDLE_PX = 20;

// Marks zone elements, so zone drags can be told apart from plan scrolls (see ZoneGrid).
export const ZONE_RECT_MARKER_ATTRIBUTE = "data-zone-rect";

// One zone on the plan, by the rows and columns of its blocks: a filled rectangle, its name across it, and when it is
// selected with eight handles and over the others, which could cover those. The grid interprets presses.
export default function ZoneUIRect({zone, cellSizePx, selected, onGrab}: Props)
{
    const {rowMin, rowMax, colMin, colMax} = zone.blocks;
    const color = COLORS[zone.color];

    // Rows map to z and columns to x, matching the room.
    const left = PLAN_INSET_PX + colMin * cellSizePx;
    const top = PLAN_INSET_PX + rowMin * cellSizePx;
    const width = (colMax - colMin + 1) * cellSizePx;
    const height = (rowMax - rowMin + 1) * cellSizePx;

    const handles = ZONE_HANDLES.filter(handle =>
        (width >= MIN_SIDE_WITH_MIDDLE_HANDLE_PX || (handle != "n" && handle != "s")) &&
        (height >= MIN_SIDE_WITH_MIDDLE_HANDLE_PX || (handle != "w" && handle != "e")));

    // A handle is centred on its edge, or on a side thinner than itself, as far outside it as keeps it off the one
    // across from it.
    const getHandleOffset = (anchor: number, side: number) =>
        anchor * side + (anchor - 0.5) * Math.max(0, HANDLE_SIZE_PX - side) - HANDLE_SIZE_PX / 2;

    return <div
        {...{[ZONE_RECT_MARKER_ATTRIBUTE]: true}}
        className={`absolute flex items-center justify-center touch-none select-none cursor-move ${selected ? color.selected : color.unselected}`}
        style={{left, top, width, height, zIndex: selected ? 1 : undefined}}
        onPointerDown={(ev) => onGrab(ev, "body")}
    >
        <span className="max-w-full max-h-full overflow-hidden font-sans text-[10px] leading-tight text-center text-white wrap-anywhere pointer-events-none">
            {zone.name}
        </span>
        {selected && handles.map(handle => <div
            key={handle}
            {...{[ZONE_RECT_MARKER_ATTRIBUTE]: true}}
            className={`absolute touch-none border rounded-xs ${color.handle} ${HANDLE_CURSORS[handle]}`}
            style={{
                width: HANDLE_SIZE_PX,
                height: HANDLE_SIZE_PX,
                left: getHandleOffset(HANDLE_ANCHORS[handle].x, width),
                top: getHandleOffset(HANDLE_ANCHORS[handle].y, height),
            }}
            onPointerDown={(ev) => onGrab(ev, handle)}
        />)}
    </div>
}

// No surface depth treatment; selection shows as a brighter edge and fill. The edge is an inset ring, not a border, from
// inside which the handles would be placed, and which would hold a thin zone wider than its blocks.
const COLORS: {[color in ZoneGridItem["color"]]: {unselected: string, selected: string, handle: string}} = {
    red: {
        unselected: "bg-red-500/25 inset-ring-2 inset-ring-red-400/70",
        selected: "bg-red-500/45 inset-ring-3 inset-ring-red-300",
        handle: "bg-red-200 border-red-900",
    },
    green: {
        unselected: "bg-green-500/25 inset-ring-2 inset-ring-green-400/70",
        selected: "bg-green-500/45 inset-ring-3 inset-ring-green-300",
        handle: "bg-green-200 border-green-900",
    },
    gray: {
        unselected: "bg-gray-300/45 inset-ring-2 inset-ring-gray-300/70",
        selected: "bg-gray-300/70 inset-ring-3 inset-ring-gray-100",
        handle: "bg-gray-100 border-gray-900",
    },
};

// Where along the zone's sides each handle is, from its left and top edges to its right and bottom ones.
const HANDLE_ANCHORS: {[handle in ZoneHandle]: {x: number, y: number}} = {
    nw: {x: 0,   y: 0},
    n:  {x: 0.5, y: 0},
    ne: {x: 1,   y: 0},
    w:  {x: 0,   y: 0.5},
    e:  {x: 1,   y: 0.5},
    sw: {x: 0,   y: 1},
    s:  {x: 0.5, y: 1},
    se: {x: 1,   y: 1},
};

const HANDLE_CURSORS: {[handle in ZoneHandle]: string} = {
    nw: "cursor-nwse-resize",
    n:  "cursor-ns-resize",
    ne: "cursor-nesw-resize",
    w:  "cursor-ew-resize",
    e:  "cursor-ew-resize",
    sw: "cursor-nesw-resize",
    s:  "cursor-ns-resize",
    se: "cursor-nwse-resize",
};

interface Props
{
    zone: ZoneGridItem;
    cellSizePx: number; // how large the plan draws a voxel
    selected: boolean;
    // A press landing on the rectangle: on one of its handles, or on the body of it.
    onGrab: (ev: React.PointerEvent, handle: ZoneHandle | "body") => void;
}
