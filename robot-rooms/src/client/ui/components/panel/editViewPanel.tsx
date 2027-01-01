import { OpenAreaExposureEnumMap } from "../../../../shared/room/types/openAreaExposure";
import { RoomOutsideEnumMap } from "../../../../shared/room/types/roomOutside";
import RoomPrefsUtil from "../../../../shared/room/util/roomPrefsUtil";
import { ATMOSPHERE_COLOR_PALETTE_NAME } from "../../../../shared/system/sharedConstants";
import useEditableRoomPrefs from "../../util/editableRoomPrefs";
import Text from "../basic/text";
import DropdownInput from "../input/dropdownInput";
import FormPaletteColorInput from "../input/formPaletteColorInput";
import ScrollPanel from "./scrollPanel";

// How a room is seen while it is edited (see CustomizeRoomPanel, @docs/graphics/camera_control.md, useEditableRoomPrefs).
// The color is left out while nothing is drawn in it.
export default function EditViewPanel({ anchorElementId, onClose }: Props)
{
    const [prefs, apply] = useEditableRoomPrefs();

    return <ScrollPanel id="editViewOptions" anchorElementId={anchorElementId} onClose={onClose} size="lg">
        <div className={COLUMN_CLASS_NAMES}>
            <div className="flex flex-row items-center gap-1">
                <Text content="Open Areas" size="sm"/>
                <DropdownInput id="openAreaExposureInput" options={OPEN_AREA_OPTIONS}
                    currValue={String(prefs.openAreaExposure)}
                    setValue={(value) => apply(next => next.openAreaExposure = Number(value))}
                />
            </div>
            <div className="flex flex-row items-center gap-1">
                <Text content="Outside" size="sm"/>
                <DropdownInput id="roomOutsideInput" options={OUTSIDE_OPTIONS}
                    currValue={String(prefs.outside)}
                    setValue={(value) => apply(next => next.outside = Number(value))}
                />
            </div>
            {RoomPrefsUtil.outsideColorIsUsed(prefs) && <FormPaletteColorInput
                label="Outside Color"
                paletteName={ATMOSPHERE_COLOR_PALETTE_NAME}
                currValue={prefs.outsideColorIndex}
                setColorIndex={(index) => apply(next => next.outsideColorIndex = index)}
            />}
        </div>
    </ScrollPanel>;
}

const OPEN_AREA_OPTIONS = [
    {value: String(OpenAreaExposureEnumMap.All), label: "Show All",
        description: "In Edit mode, every open area is seen through the solid blocks."},
    {value: String(OpenAreaExposureEnumMap.Near), label: "Near Selection",
        description: "In Edit mode, solid blocks hide whatever isn't near the selection."},
];

const OUTSIDE_OPTIONS = [
    {value: String(RoomOutsideEnumMap.Sky), label: "Sky",
        description: "In Edit mode, the sky and its weather are all around the room."},
    {value: String(RoomOutsideEnumMap.Color), label: "Plain Color",
        description: "In Edit mode, the sky is only seen through the room's openings."},
];

// One setting per line, right-aligned so that the inputs line up.
const COLUMN_CLASS_NAMES = "flex flex-col items-end gap-1 shrink-0";

interface Props
{
    anchorElementId: string; // DOM element id of the toggle the panel hangs from (see ScrollPanel)
    onClose: () => void;
}
