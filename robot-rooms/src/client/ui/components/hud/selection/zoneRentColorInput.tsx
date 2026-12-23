import Button from "../../input/button";
import PaletteColorInput from "../../input/paletteColorInput";
import Text from "../../basic/text";
import { LIGHT_COLOR_PALETTE_NAME } from "../../../../../shared/system/sharedConstants";

// One of the two colors a rent kiosk glows in, and the toggle that shows it on the kiosk (see ZoneRentEditOptions).
export default function ZoneRentColorInput({label, colorIndex, setColorIndex, previewed, setPreviewed,
    previewButtonId}: Props)
{
    return <div className="flex flex-row items-center gap-1 shrink-0">
        <Text content={label} size="sm"/>
        <PaletteColorInput
            paletteName={LIGHT_COLOR_PALETTE_NAME}
            currValue={colorIndex}
            setColorIndex={setColorIndex}
        />
        <Button id={previewButtonId} name="Preview" size="xs" highlight={previewed}
            onClick={() => setPreviewed(!previewed)}/>
    </div>;
}

interface Props
{
    label: string;
    colorIndex: number; // Position in the light palette
    setColorIndex: (colorIndex: number) => void;
    previewed: boolean;
    setPreviewed: (previewed: boolean) => void;
    previewButtonId: string;
}
