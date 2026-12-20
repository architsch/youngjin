// How many times the range of sizes a fit is sought in is halved.
const SEARCH_STEPS = 7;
// Slack in pixels for a height that rounding puts a hair over its space.
const SLACK_PX = 0.5;

// Text fitted into the height of so many of its lines at full size (see ChatSentMessage): shrunk only as far as it
// must, and never past a least share of that size, where what is left over is cut with an ellipsis. Its size is set in
// em, so its line height has to follow its size.
const TextFitUtil =
{
    fit: (element: HTMLElement, lines: number, minScale: number): void =>
    {
        const style = element.style;
        // Unclamped while measured, so that every line counts.
        style.display = "block";
        style.fontSize = "";
        const space = lines * parseFloat(getComputedStyle(element).lineHeight);
        const fits = (scale: number): boolean =>
        {
            style.fontSize = `${scale}em`;
            return element.getBoundingClientRect().height <= space + SLACK_PX;
        };
        let scale = 1;
        if (Number.isFinite(space) && !fits(1))
        {
            let low = minScale;
            let high = 1;
            if (fits(minScale))
            {
                for (let step = 0; step < SEARCH_STEPS; step++)
                {
                    const middle = (low + high) / 2;
                    if (fits(middle))
                        low = middle;
                    else
                        high = middle;
                }
            }
            scale = low;
        }
        style.fontSize = `${scale}em`;
        const shownLines = Math.floor((space + SLACK_PX) / parseFloat(getComputedStyle(element).lineHeight));
        style.display = "-webkit-box";
        style.setProperty("-webkit-box-orient", "vertical");
        style.overflow = "hidden";
        style.setProperty("-webkit-line-clamp", String(Number.isFinite(shownLines) ? Math.max(lines, shownLines) : lines));
    },
};

export default TextFitUtil;
