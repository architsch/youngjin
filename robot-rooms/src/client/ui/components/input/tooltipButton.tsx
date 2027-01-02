import { useCallback, useState } from "react";
import CompactIconButton from "./compactIconButton";
import TooltipPanel from "../overlay/tooltipPanel";
import QuestionMarkIcon from "../../svg/icons/questionMarkIcon";

// A "?" that shows a TooltipPanel while a mouse is on it, or, for a finger or a pen, from a tap on it to the next one
// anywhere, so that only one is ever open. The panel is viewport-fixed, so row scrolling can't clip it.
export default function TooltipButton({ id, text, size = "md", additionalClassNames = "" }: Props)
{
    const [hovered, setHovered] = useState(false);
    const [tapped, setTapped] = useState(false);
    const dismiss = useCallback(() => setTapped(false), []);

    return <>
        <CompactIconButton id={id} icon={<QuestionMarkIcon/>} size={size}
            onHover={setHovered}
            // Nothing for a mouse's click, which finds it open.
            onClick={() => { if (!hovered) setTapped(prev => !prev); }}
            additionalClassNames={additionalClassNames}/>
        {(hovered || tapped) && <TooltipPanel targetElementId={id} text={text} onDismiss={dismiss}/>}
    </>;
}

interface Props
{
    id: string; // DOM element id of the button, which the explanation hangs off
    text: string; // what the explanation says
    size?: "xs" | "sm" | "md" | "lg";
    additionalClassNames?: string;
}
