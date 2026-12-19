import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import PriceTag from "../components/basic/priceTag";

// Each price drawn by React once, to be copied after, by what it is and whether it is a gain.
const drawn = new Map<string, Element>();

// A price as a button shows it (see PriceTag), for what React doesn't draw (see SpeechBubble). gain: what is paid to the
// user instead.
const PriceTagPictureUtil =
{
    create: (dollars: number, gain: boolean = false): Element =>
    {
        const key = `${gain ? "+" : ""}${dollars}`;
        let picture = drawn.get(key);
        if (picture == undefined)
        {
            const container = document.createElement("span");
            const root = createRoot(container);
            flushSync(() => root.render(createElement(PriceTag, {dollars, gain, inButton: true})));
            picture = container.firstElementChild!.cloneNode(true) as Element;
            root.unmount();
            drawn.set(key, picture);
        }
        return picture.cloneNode(true) as Element;
    },
}

export default PriceTagPictureUtil;
