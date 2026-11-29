import { useEffect, useRef } from "react";
import PetPreviewUtil from "../../util/petPreviewUtil";

// A small picture of a pet as it will look (see PetPreviewUtil), drawn again whenever what it shows changes.
export default function PetPreview({ name, colorIndex, rust, batteryLevel, additionalClassNames = "" }: Props)
{
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        if (canvasRef.current != null)
            PetPreviewUtil.draw(canvasRef.current, name, colorIndex, rust, batteryLevel);
    }, [name, colorIndex, rust, batteryLevel]);

    // Sunken: it shows a value, it isn't pressable.
    return <canvas ref={canvasRef} id="petPreview"
        className={`rounded-md bg-gray-800 yj-surface-concave ${additionalClassNames}`}/>;
}

interface Props
{
    // What is printed on its label.
    name: string;
    // Its body's color, in PET_COLOR_PALETTE_NAME's palette.
    colorIndex: number;
    // Its steps of rust and its battery indicator's lit cells, as PetShownState has them.
    rust: number;
    batteryLevel: number;
    additionalClassNames?: string;
}
