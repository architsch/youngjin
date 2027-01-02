import { PointerEvent as ReactPointerEvent, RefObject, useEffect, useRef } from "react";
import { MOUSE_DRAG_THRESHOLD_PX } from "../../system/clientConstants";
import ScrollAreaUtil from "./scrollAreaUtil";

// Has a popup move as it is dragged by its free areas (see isFree), like a window on a PC: partway off the screen if
// need be, but never out of reach. Returns what each press on the popup is to be told to. The popup's parent fills the
// screen, and says where it stands until it is moved.
export default function usePopupDrag(popupRef: RefObject<HTMLElement | null>): (event: ReactPointerEvent) => void
{
    const offsetRef = useRef<Offset>({x: 0, y: 0});
    // Ends the drag in progress, if any.
    const endRef = useRef<(() => void) | undefined>(undefined);

    useEffect(() => {
        const popup = popupRef.current;
        if (!popup)
            return;
        // A finger's drag is the browser's to pan by unless its move is refused, which only a listener there since the
        // touch began can do. Two fingers are a pinch.
        const refuseWhileHeld = (event: TouchEvent) => {
            if (endRef.current && event.touches.length == 1)
                event.preventDefault();
        };
        popup.addEventListener("touchmove", refuseWhileHeld, { passive: false });

        // Another size of the popup, or of the screen, can leave a moved one out of reach.
        const observer = new ResizeObserver(() => {
            if (offsetRef.current.x != 0 || offsetRef.current.y != 0)
                offsetRef.current = place(popup, offsetRef.current, offsetRef.current);
        });
        observer.observe(popup);
        observer.observe(popup.parentElement!);
        return () => {
            popup.removeEventListener("touchmove", refuseWhileHeld);
            observer.disconnect();
            endRef.current?.();
        };
    }, []);

    return (event: ReactPointerEvent) => {
        const popup = popupRef.current;
        if (!popup || event.button != 0 || !event.isPrimary || !isFree(event.nativeEvent, popup))
            return;
        endRef.current?.();

        const { pointerId, clientX, clientY } = event;
        const start = offsetRef.current;
        const listeners = new AbortController();
        const signal = listeners.signal;
        const end = () => {
            listeners.abort();
            endRef.current = undefined;
        };
        endRef.current = end;

        window.addEventListener("pointermove", (move: PointerEvent) => {
            if (move.pointerId != pointerId)
                return;
            // Let go where the page couldn't see it.
            if (move.buttons == 0)
            {
                end();
                return;
            }
            const x = move.clientX - clientX, y = move.clientY - clientY;
            if (!popup.hasPointerCapture(pointerId))
            {
                // A finger's own, longer threshold would have the popup jump: a tap does nothing here to be told from.
                if (Math.hypot(x, y) <= MOUSE_DRAG_THRESHOLD_PX)
                    return;
                // So the drag goes on over a page's frame and past the window's edge.
                popup.setPointerCapture(pointerId);
            }
            offsetRef.current = place(popup, offsetRef.current, {x: start.x + x, y: start.y + y});
        }, { signal });
        for (const type of ["pointerup", "pointercancel"] as const)
        {
            window.addEventListener(type, (release: PointerEvent) => {
                if (release.pointerId == pointerId)
                    end();
            }, { signal });
        }
    };
}

// From where the popup stood before it was moved, in CSS px.
interface Offset
{
    x: number;
    y: number;
}

// How much of a popup stays on the screen each way, whatever edge it is dragged past. Its top edge always does, as its
// title and its close button are there.
const MIN_SHOWN_PX = 96;

// What a press is for even where the cursor doesn't say so. The last is what opens over a popup from within it (a
// palette, a dropdown's list).
const TAKEN_SELECTOR = "a, button, input, label, select, textarea, .select-text, .fixed";

// Whether a press does nothing in the popup but take hold of it. Whatever can be pressed has a cursor of its own.
function isFree(event: PointerEvent, popup: HTMLElement): boolean
{
    const target = event.target as Element;
    const taken = target.closest(TAKEN_SELECTOR);
    if (getComputedStyle(target).cursor != "auto" || (taken != null && popup.contains(taken)))
        return false;
    const scroller = ScrollAreaUtil.find(target);
    if (scroller == null)
        return true;
    // A form too tall for the screen is scrolled by a finger's drag, but by a mouse's wheel or its scrollbar.
    const onScrollbar = target == scroller && event.offsetX >= scroller.clientWidth;
    return event.pointerType == "mouse" && scroller.hasAttribute("data-form") && !onScrollbar;
}

// Moves a popup that stands at one offset as near to another as keeps it in reach, and returns where it then stands.
function place(popup: HTMLElement, from: Offset, to: Offset): Offset
{
    const screen = popup.parentElement!;
    const unmovedLeft = popup.offsetLeft - from.x;
    const unmovedTop = popup.offsetTop - from.y;
    const x = Math.round(Math.max(MIN_SHOWN_PX - popup.offsetWidth - unmovedLeft,
        Math.min(screen.clientWidth - MIN_SHOWN_PX - unmovedLeft, to.x)));
    const y = Math.round(Math.max(-unmovedTop,
        Math.min(screen.clientHeight - MIN_SHOWN_PX - unmovedTop, to.y)));

    // Not by a transform, which would have an open palette's fixed position count from the popup.
    popup.style.left = `${x}px`;
    popup.style.top = `${y}px`;
    // An open palette or list goes with its button whenever something around it scrolls.
    popup.dispatchEvent(new Event("scroll"));
    return {x, y};
}
