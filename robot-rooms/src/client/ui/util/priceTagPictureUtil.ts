import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import PriceTag from "../components/basic/priceTag";

// Each price drawn by React once, to be copied after.
const drawn = new Map<number, Element>();

// A price as a button shows it (see PriceTag), for what React doesn't draw (see SpeechBubble).
const PriceTagPictureUtil =
{
    create: (dollars: number): Element =>
    {
        let picture = drawn.get(dollars);
        if (picture == undefined)
        {
            const container = document.createElement("span");
            const root = createRoot(container);
            flushSync(() => root.render(createElement(PriceTag, {dollars, inButton: true})));
            picture = container.firstElementChild!.cloneNode(true) as Element;
            root.unmount();
            drawn.set(dollars, picture);
        }
        return picture.cloneNode(true) as Element;
    },
}

export default PriceTagPictureUtil;
