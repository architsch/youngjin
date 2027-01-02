import { ReactNode, useEffect, useRef } from "react";
import Text from "../basic/text";
import IconButton from "../input/iconButton";
import CloseIcon from "../../svg/icons/closeIcon";
import { MOUSE_DRAG_THRESHOLD_PX, TOUCH_DRAG_THRESHOLD_PX } from "../../../system/clientConstants";
import { numOpenPopupsObservable } from "../../../system/clientObservables";
import usePopupDrag from "../../util/popupDrag";
import PopupUtil from "../../util/popupUtil";

export default function Popup({ children, showCloseButton = false, closesOnBackdrop = true, title = "",
    align = "center" }: Props)
{
    const hasTopBar = showCloseButton || title.length > 0;
    const downOnBackdropRef = useRef(false);
    const downPosRef = useRef({ x: 0, y: 0 });
    const downIsMouseRef = useRef(false);
    const popupRef = useRef<HTMLDivElement>(null);
    const onPopupPointerDown = usePopupDrag(popupRef);

    useEffect(() => {
        numOpenPopupsObservable.change(n => n + 1);
        return () => {
            numOpenPopupsObservable.change(n => n - 1);
        };
    }, []);

    return <div
        className={`${className} ${alignClassNames[align]}`}
        onPointerDown={(e) => {
            downOnBackdropRef.current = e.target === e.currentTarget;
            downPosRef.current = { x: e.clientX, y: e.clientY };
            downIsMouseRef.current = (e.pointerType === "mouse");
        }}
        onClick={(e) => {
            // Close on click, not pointerup: on mobile the synthetic click would otherwise fall
            // through the removed backdrop to the canvas.
            const dx = e.clientX - downPosRef.current.x;
            const dy = e.clientY - downPosRef.current.y;
            // The pointer type is remembered from the press, since a click event does not carry one.
            const thresholdPx = downIsMouseRef.current
                ? MOUSE_DRAG_THRESHOLD_PX : TOUCH_DRAG_THRESHOLD_PX;
            const movedTooFar = dx * dx + dy * dy > thresholdPx * thresholdPx;
            const shouldClose = closesOnBackdrop && downOnBackdropRef.current && e.target === e.currentTarget
                && !movedTooFar;
            downOnBackdropRef.current = false;
            if (shouldClose)
                PopupUtil.closePopup();
        }}
    >
        <div ref={popupRef} onPointerDown={onPopupPointerDown}
            className="relative w-fit h-fit p-1 text-lg text-gray-200 bg-gray-600 rounded-lg yj-surface-convex">
            {hasTopBar && <div className="flex flex-col">
                <div className="flex flex-row">
                    {title.length > 0 && <Text size="sm" content={title}/>}
                    {showCloseButton && <IconButton
                        icon={<CloseIcon/>}
                        size="sm"
                        onClick={PopupUtil.closePopup}
                        additionalClassNames="ml-auto"
                    />}
                </div>
                {children}
            </div>}
            {!hasTopBar && children}
        </div>
    </div>
}

// Clipped, or a field of a popup dragged partway off the screen would scroll the whole UI layer as it takes focus.
const className = "absolute inset-0 z-40 overflow-clip pointer-events-auto flex items-center bg-black/50";

const alignClassNames = {
    center: "justify-center",
    right: "justify-end pointer-coarse:justify-center",
};

interface Props
{
    children: ReactNode;
    showCloseButton?: boolean;
    closesOnBackdrop?: boolean;
    title?: string;
    // Where it stands across the screen until it is moved. Always in the center on a touch device.
    align?: "center" | "right";
}