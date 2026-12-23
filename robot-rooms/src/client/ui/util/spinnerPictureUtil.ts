import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import SpinnerIcon from "../svg/icons/spinnerIcon";

// Drawn by React once, to be copied after.
let drawn: Element | undefined = undefined;

// A spinner (see SpinnerIcon) for what React doesn't draw (see SpeechBubble), as large as what holds it.
const SpinnerPictureUtil =
{
    create: (): Element =>
    {
        if (drawn == undefined)
        {
            const container = document.createElement("span");
            const root = createRoot(container);
            flushSync(() => root.render(createElement(SpinnerIcon)));
            drawn = container.firstElementChild!.cloneNode(true) as Element;
            root.unmount();
        }
        return drawn.cloneNode(true) as Element;
    },
}

export default SpinnerPictureUtil;
