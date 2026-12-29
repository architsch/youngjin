import useTrackedElementRect from "../../util/trackedElementRect";
import CoachMark from "../../types/coachMark";
import CloseIcon from "../../svg/icons/closeIcon";

const COACH_MARK_WIDTH_PX = 176; // fixed, so the bubble can be kept on screen without being measured first
const CLOSABLE_COACH_MARK_WIDTH_PX = 200; // with room for its x beside the text
const LEFT_END_INSET_PX = 32; // how far in from the target's left edge a mark for its left end points
const COACH_MARK_GAP_PX = 10; // gap between the bubble and the target's edge, which its pointer or the outline lies in
const SCREEN_MARGIN_PX = 8; // how close to the viewport's edge the bubble may sit

// A coach mark bubble beside a DOM element (see FTUEUtil, FTUEHintUtil), pointing at it unless it is outlined. Tracks its
// target and draws nothing while the target is off screen (it stays up until removed). Placed on whichever side has room
// and clamped to the viewport. Takes the presses and touches that land on it, so that one meant for its target does
// nothing in the room behind it. Sits below popups, but for a refusal's, which is always above what was clicked, and
// whatever that lies in.
export default function ScreenCoachMark({coachMark}: {coachMark: CoachMark})
{
    const {targetElementId, text, outlined, reward, green, refusal, bouncing, pink, atLeftEnd, button, onDismiss} = coachMark;

    const rect = useTrackedElementRect(targetElementId);
    if (!rect)
        return null;

    const width = onDismiss ? CLOSABLE_COACH_MARK_WIDTH_PX : COACH_MARK_WIDTH_PX;
    const targetX = rect.left + (atLeftEnd ? Math.min(LEFT_END_INSET_PX, rect.width * 0.5) : rect.width * 0.5);
    const left = Math.min(
        Math.max(targetX - width * 0.5, SCREEN_MARGIN_PX),
        Math.max(window.innerWidth - width - SCREEN_MARGIN_PX, SCREEN_MARGIN_PX));
    const pointerLeft = targetX - left;
    const showBelowTarget = !refusal && rect.top + rect.height * 0.5 < window.innerHeight * 0.5;
    const color = (reward || green) ? "bg-green-300" : (pink ? "bg-pink-400" : "bg-amber-400");
    const animation = reward ? "animate-coach-mark-reward" : refusal ? "animate-coach-mark-refusal"
        : bouncing ? (pink ? "animate-coach-mark-shine" : "animate-coach-mark-bounce") : "";
    // These tell of dollars, and the UI's monospace has a slashed zero.
    const font = (reward || refusal) ? "font-sans" : "";

    return <div data-coach-mark className={`absolute ${refusal ? "z-60" : "z-30"} pl-3 ${onDismiss ? "pr-7" : "pr-3"} py-2 text-sm font-semibold ${font} text-center ${button ? "leading-normal" : "leading-tight"} whitespace-pre-line wrap-break-word text-gray-900 ${color} rounded-md drop-shadow-lg pointer-events-auto touch-none cursor-default ${showBelowTarget ? "" : "-translate-y-full"} ${animation}`}
        style={{
            left: left,
            top: showBelowTarget ? rect.bottom + COACH_MARK_GAP_PX : rect.top - COACH_MARK_GAP_PX,
            width: width,
            transformOrigin: `${pointerLeft}px ${showBelowTarget ? "0" : "100%"}`,
        }}>
        {/* Pointer: a rotated square half-hidden in the bubble, showing a triangle, and beneath the text and button it reaches. */}
        {!outlined && <div className={`absolute -z-10 size-3 -ml-1.5 rotate-45 ${color}`}
            style={showBelowTarget ? { left: pointerLeft, top: -4 } : { left: pointerLeft, bottom: -4 }}/>}
        {button && <><span className="yj-link-button" onClick={button.onClick}>{button.label}</span>{" "}</>}
        {/* Every other part is bold: outlined, as the UI's monospace has no weight above the rest's semibold. */}
        {text.split("**").map((part, i) => (i % 2 == 1)
            ? <b key={i} className="[-webkit-text-stroke:0.5px]">{part}</b>
            : part)}
        {/* The icon's cross is half its width, in a corner, with room around it for a finger. */}
        {onDismiss && <span className="absolute -top-2 -right-2 size-10 p-2 cursor-pointer" onClick={onDismiss}>
            <CloseIcon/>
        </span>}
    </div>;
}
