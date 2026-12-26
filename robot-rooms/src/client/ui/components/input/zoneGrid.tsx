import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import RoomVolume from "../../../../shared/room/types/roomVolume";
import { NUM_VOXEL_COLS, NUM_VOXEL_ROWS } from "../../../../shared/system/sharedConstants";
import ZoneGridItem from "../../types/zoneGridItem";
import { ZoneHandle } from "../../types/zoneHandle";
import useMouseDragScroll from "../../util/mouseDragScroll";
import ZonePlanUtil from "../../util/zonePlanUtil";
import ZoneUIRect, { PLAN_INSET_PX, ZONE_RECT_MARKER_ATTRIBUTE } from "./zoneUIRect";

// How large a voxel is drawn on a plan that scrolls: fingertip-friendly, as fitting a phone would pile up handles.
const SCROLLED_CELL_SIZE_PX = 10;

// Top-down room plan for laying out zones, like an image editor marquee: drag a zone's body to move it, its
// handles to resize; edges snap to voxels. The zones are the caller's, which is told of each finished drag; only the
// in-progress drag is local.
export default function ZoneGrid({zones, selectedZoneId, fitted = false, onSelect, onCommit}: Props)
{
    const panelRef = useRef<HTMLDivElement | null>(null);
    const planRef = useRef<HTMLDivElement | null>(null);
    const dragRef = useRef<DragState | null>(null);

    const [cellSizePx, setCellSizePx] = useState(SCROLLED_CELL_SIZE_PX);
    useLayoutEffect(() => {
        const panel = panelRef.current;
        if (!fitted || !panel)
            return;
        // Whole screen pixels, so that the grid's lines stay even.
        const fit = () => setCellSizePx(Math.max(1, Math.floor(window.devicePixelRatio
            * (panel.clientWidth - 2 * PLAN_INSET_PX) / NUM_VOXEL_COLS)) / window.devicePixelRatio);
        fit();
        const observer = new ResizeObserver(fit);
        observer.observe(panel);
        return () => observer.disconnect();
    }, [fitted]);

    // The zone being dragged, kept local so the caller isn't notified every frame.
    const [draft, setDraft] = useState<{zoneId: string, blocks: RoomVolume} | null>(null);

    // Dragging the plan scrolls it (easier than aiming at scrollbars). Presses on zones don't reach
    // this (see below).
    const onPanelRefChange = useMouseDragScroll("both", "neverGrab");
    const setPanelRef = useCallback((node: HTMLDivElement | null) => {
        panelRef.current = node;
        onPanelRefChange(node);
    }, [onPanelRefChange]);

    // Native mousedown/touchstart listeners stop presses on the plan reaching the drag-scroll of whatever holds it
    // (React's stopPropagation runs too late). The component's own handlers use
    // pointerdown, which fires first and is unaffected.
    useEffect(() => {
        const panel = panelRef.current;
        const plan = planRef.current;
        if (!panel || !plan)
            return;
        panel.addEventListener("mousedown", stopPropagation);
        panel.addEventListener("touchstart", stopPropagation);
        plan.addEventListener("mousedown", stopPropagationFromZoneRect);
        plan.addEventListener("touchstart", stopPropagationFromZoneRect);

        // Open centred on the room rather than its corner.
        panel.scrollLeft = 0.5 * (panel.scrollWidth - panel.clientWidth);
        panel.scrollTop = 0.5 * (panel.scrollHeight - panel.clientHeight);

        return () => {
            panel.removeEventListener("mousedown", stopPropagation);
            panel.removeEventListener("touchstart", stopPropagation);
            plan.removeEventListener("mousedown", stopPropagationFromZoneRect);
            plan.removeEventListener("touchstart", stopPropagationFromZoneRect);
        };
    }, []);

    // Scroll a newly selected zone into view (nearest edge, so zones already visible don't move).
    const selectedIndex = zones.findIndex(zone => zone.id == selectedZoneId);
    useEffect(() => {
        const rect = planRef.current?.children[selectedIndex] as HTMLElement | undefined;
        rect?.scrollIntoView({block: "nearest", inline: "nearest"});
    }, [selectedZoneId]);

    const onGrab = useCallback((ev: React.PointerEvent, zone: ZoneGridItem, handle: ZoneHandle | "body") => {
        // Don't let the plan treat this as an empty-space press that deselects.
        ev.stopPropagation();

        (ev.currentTarget as Element).setPointerCapture(ev.pointerId);
        dragRef.current = {
            zoneId: zone.id,
            handle,
            blocks: zone.blocks,
            startX: ev.clientX,
            startY: ev.clientY,
            wasSelected: selectedZoneId == zone.id,
            moved: false,
        };
        if (selectedZoneId != zone.id)
            onSelect(zone.id);
    }, [selectedZoneId, onSelect]);

    // A press on empty plan space; tap (deselect) vs. scroll is decided on release.
    const onPlanPointerDown = useCallback((ev: React.PointerEvent) => {
        dragRef.current = {
            zoneId: null,
            handle: "body",
            blocks: null,
            startX: ev.clientX,
            startY: ev.clientY,
            wasSelected: false,
            moved: false,
        };
    }, []);

    const onPointerMove = useCallback((ev: React.PointerEvent) => {
        const drag = dragRef.current;
        if (!drag)
            return;

        const dx = ev.clientX - drag.startX;
        const dy = ev.clientY - drag.startY;
        // A drag starts only once the pointer is a whole voxel from where it went down, so a tap that
        // wobbles moves nothing, and what is dragged sets off in step with the pointer.
        if (!drag.moved && Math.abs(dx) < cellSizePx && Math.abs(dy) < cellSizePx)
            return;
        drag.moved = true;

        if (drag.zoneId != null && drag.blocks)
        {
            setDraft({zoneId: drag.zoneId, blocks: ZonePlanUtil.applyDrag(drag.blocks, drag.handle,
                Math.round(dy / cellSizePx), Math.round(dx / cellSizePx))});
        }
    }, [cellSizePx]);

    const endDrag = useCallback((cancelled: boolean) => {
        const drag = dragRef.current;
        dragRef.current = null;
        if (!drag)
            return;

        if (!drag.moved)
        {
            // A tap on the selected zone or on empty plan deselects; a browser-cancelled press
            // (scroll takeover) doesn't.
            if (!cancelled && (drag.zoneId == null || drag.wasSelected))
                onSelect(null);
            return;
        }

        const dragged = draft;
        setDraft(null);
        if (dragged)
            onCommit(dragged.zoneId, dragged.blocks);
    }, [draft, onSelect, onCommit]);

    return <div
        ref={setPanelRef}
        // Concave (a value holder); scrollbars always visible to signal more content.
        className={`flex shrink-0 self-center rounded-md bg-gray-800 select-none yj-surface-concave max-w-full aspect-square
            ${fitted ? "w-[min(74vw,46vh,340px)] overflow-hidden" : "w-[min(74vw,42vh,340px)] overflow-auto yj-visible-scrollbar"}`}
    >
        <div
            ref={planRef}
            className="relative shrink-0 m-auto"
            style={getPlanStyle(cellSizePx)}
            onPointerDown={onPlanPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={() => endDrag(false)}
            onPointerCancel={() => endDrag(true)}
        >
            {zones.map(zone => <ZoneUIRect
                key={zone.id}
                zone={draft?.zoneId == zone.id ? {...zone, blocks: draft.blocks} : zone}
                cellSizePx={cellSizePx}
                selected={selectedZoneId == zone.id}
                onGrab={(ev, handle) => onGrab(ev, zone, handle)}
            />)}
        </div>
    </div>
}

const GRID_LINE_COLOR = "rgba(255,255,255,0.09)";

// Grid drawn as background lines rather than a thousand cell elements, inset so its edge is the
// room's edge.
function getPlanStyle(cellSizePx: number): React.CSSProperties
{
    const widthPx = NUM_VOXEL_COLS * cellSizePx;
    const heightPx = NUM_VOXEL_ROWS * cellSizePx;
    return {
        width: widthPx + 2 * PLAN_INSET_PX,
        height: heightPx + 2 * PLAN_INSET_PX,
        backgroundImage:
            `repeating-linear-gradient(to right, ${GRID_LINE_COLOR} 0 1px, transparent 1px ${cellSizePx}px), ` +
            `repeating-linear-gradient(to bottom, ${GRID_LINE_COLOR} 0 1px, transparent 1px ${cellSizePx}px)`,
        backgroundRepeat: "no-repeat",
        backgroundPosition: `${PLAN_INSET_PX}px ${PLAN_INSET_PX}px`,
        backgroundSize: `${widthPx}px ${heightPx}px`,
    };
}

function stopPropagation(ev: Event): void
{
    ev.stopPropagation();
}

function stopPropagationFromZoneRect(ev: Event): void
{
    if ((ev.target as Element | null)?.closest(`[${ZONE_RECT_MARKER_ATTRIBUTE}]`))
        ev.stopPropagation();
}

interface DragState
{
    // The zone being dragged, or null while it is the plan itself.
    zoneId: string | null;
    handle: ZoneHandle | "body";
    blocks: RoomVolume | null; // the zone's blocks as they stood when the drag began
    startX: number;
    startY: number;
    // Captured at press time, since the press itself selects the zone (otherwise a first tap would
    // immediately deselect it).
    wasSelected: boolean;
    moved: boolean;
}

interface Props
{
    zones: ZoneGridItem[];
    selectedZoneId: string | null;
    // Whether the whole room is in view at once, drawn as small as that takes. The plan scrolls otherwise.
    fitted?: boolean;
    onSelect: (zoneId: string | null) => void;
    // A zone's blocks, as they stand now that a drag of it has finished.
    onCommit: (zoneId: string, blocks: RoomVolume) => void;
}
