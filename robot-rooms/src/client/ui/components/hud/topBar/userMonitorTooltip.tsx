import { useEffect, useState } from "react";
import UserMonitorEntry from "../../../../../shared/user/types/userMonitorEntry";

const MAX_WIDTH_PX = 240;
const GAP_PX = 18; // from the row to the box, whose pointer ends at the user monitor's edge
const SCREEN_MARGIN_PX = 8; // how close to the window's right edge the box may come

// Which room someone in a list of the user monitor (by DOM id) is in, told while the mouse is on their row: at once, and
// beside the list, so that the mouse can run down it. Never for a finger or a pen.
export default function UserMonitorTooltip({ listElementId, entries }: Props)
{
    const [row, setRow] = useState<HTMLElement | null>(null);

    // Listened for on the whole list, as a row that it moves or drops from under the mouse gets no leave event.
    useEffect(() => {
        const list = document.getElementById(listElementId);
        if (!list)
            return;
        const over = ({target, pointerType}: PointerEvent) => setRow((pointerType == "mouse" && target instanceof Element)
            ? target.closest<HTMLElement>("[data-user-id]") : null);
        const leave = () => setRow(null);
        list.addEventListener("pointerover", over);
        list.addEventListener("pointerleave", leave);
        return () => {
            list.removeEventListener("pointerover", over);
            list.removeEventListener("pointerleave", leave);
        };
    }, [listElementId]);

    const entry = row?.isConnected ? entries.find(({userID}) => userID == row.dataset.userId) : undefined;
    if (!row || !entry)
        return null;

    const {roomID, roomDesc} = entry;
    const rect = row.getBoundingClientRect();
    return <div id="userMonitorTooltip" className="fixed z-50 w-max -translate-y-1/2 px-3 py-2 text-xs leading-snug wrap-anywhere bg-gray-800 rounded-md drop-shadow-lg pointer-events-none"
        style={{
            left: Math.min(rect.right + GAP_PX, window.innerWidth - MAX_WIDTH_PX - SCREEN_MARGIN_PX),
            top: rect.top + rect.height * 0.5,
            maxWidth: MAX_WIDTH_PX,
        }}>
        {/* Pointer: a rotated square half-hidden behind the box, showing a triangle. */}
        <div className="absolute top-1/2 -left-1 size-3 -mt-1.5 rotate-45 bg-gray-800"/>
        <div className="text-amber-300">{roomID || "In no room"}</div>
        <div className={roomDesc ? "text-white" : "text-gray-400"}>{roomDesc || "No description"}</div>
    </div>;
}

interface Props
{
    listElementId: string; // DOM element id of the list, whose rows say whose they are (see UserMonitorRow)
    entries: UserMonitorEntry[];
}
