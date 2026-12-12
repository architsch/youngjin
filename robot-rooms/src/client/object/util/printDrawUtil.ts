// The game's own font (see --font-mono in input.css), from which the browser falls back for a script it lacks.
export const PRINT_FONT_FAMILY = "'Lucida Console', 'Lucida Sans Typewriter', Monaco, Consolas, monospace";

let sharedContext: CanvasRenderingContext2D | undefined;

// What is printed on a body (see PetPlateDrawUtil and HelperPrint), drawn as coverage alone, on one canvas: whoever
// shows it gives it its ink.
const PrintDrawUtil =
{
    // The canvas, cleared at that size. It is shared, so it is to be copied before the next draw.
    clear: (width: number, height: number): CanvasRenderingContext2D =>
    {
        if (sharedContext == undefined)
        {
            const ctx = document.createElement("canvas").getContext("2d");
            if (ctx == null)
                throw new Error("PrintDrawUtil :: Failed to acquire a 2D canvas context");
            sharedContext = ctx;
        }
        // Resizing clears the canvas, and resets the context's state too.
        sharedContext.canvas.width = width;
        sharedContext.canvas.height = height;
        return sharedContext;
    },
    // Bars and gaps as the seed has them, the thinnest of them barWidth texels wide.
    drawBarcode: (ctx: CanvasRenderingContext2D, seed: string, left: number, top: number, width: number,
        height: number, barWidth: number): void =>
    {
        let hash = 2166136261;
        for (let i = 0; i < seed.length; ++i)
            hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
        const next = () => {
            hash = Math.imul(hash ^ (hash >>> 15), 2246822519) + 0x9e3779b9 | 0;
            return (hash >>> 8) & 0xff;
        };
        let x = left;
        while (x < left + width)
        {
            const bar = Math.min(barWidth * (1 + next() % 3), left + width - x);
            ctx.fillRect(x, top, bar, height);
            x += bar + barWidth * (1 + next() % 2);
        }
    },
}

export default PrintDrawUtil;
