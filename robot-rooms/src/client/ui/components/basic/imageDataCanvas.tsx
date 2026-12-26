import { useLayoutEffect, useRef } from "react";

// A picture held as its pixels, such as one the game's renderer drew off screen (see RoomPreviewUtil).
export default function ImageDataCanvas({ image, additionalClassNames = "" }: Props)
{
    const canvasRef = useRef<HTMLCanvasElement>(null);

    // Before the browser paints, as a canvas whose size changes is wiped clean.
    useLayoutEffect(() => {
        canvasRef.current?.getContext("2d")?.putImageData(image, 0, 0);
    }, [image]);

    return <canvas ref={canvasRef} width={image.width} height={image.height} className={`block ${additionalClassNames}`}/>;
}

interface Props
{
    image: ImageData;
    additionalClassNames?: string;
}
