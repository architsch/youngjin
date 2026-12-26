import { MAX_ROOM_PREFS_STEP } from "../../../../shared/room/util/roomPrefsUtil";
import { PrecipitationTypeEnumMap } from "../../../../shared/room/types/precipitationType";
import { ATMOSPHERE_COLOR_PALETTE_NAME } from "../../../../shared/system/sharedConstants";
import useEditableRoomPrefs from "../../util/editableRoomPrefs";
import Text from "../basic/text";
import DropdownInput from "../input/dropdownInput";
import FormPaletteColorInput from "../input/formPaletteColorInput";
import FormRangeInput from "../input/formRangeInput";
import ScrollPanel from "./scrollPanel";

// Rain and snow settings (see CustomizeRoomPanel, @docs/graphics/precipitation.md, useEditableRoomPrefs). All but
// the type are left out while nothing falls, when they would change nothing to be seen.
export default function PrecipitationPanel({ anchorElementId, onClose }: Props)
{
    const [prefs, apply] = useEditableRoomPrefs();
    const falling = prefs.precipitationType != PrecipitationTypeEnumMap.None;

    return <ScrollPanel id="precipitationOptions" anchorElementId={anchorElementId} onClose={onClose} size="lg">
        <div className={COLUMN_CLASS_NAMES}>
            <div className="flex flex-row items-center gap-1">
                <Text content="Type" size="sm"/>
                <DropdownInput id="precipitationTypeInput" options={TYPE_OPTIONS}
                    currValue={String(prefs.precipitationType)}
                    setValue={(value) => apply(next => next.precipitationType = Number(value))}
                />
            </div>
            {falling && <>
                <FormPaletteColorInput
                    label="Color"
                    paletteName={ATMOSPHERE_COLOR_PALETTE_NAME}
                    currValue={prefs.precipitationColorIndex}
                    setColorIndex={(index) => apply(next => next.precipitationColorIndex = index)}
                />
                <FormRangeInput
                    label="Size"
                    currValue={String(prefs.precipitationSizeStep)}
                    setValue={(value) => apply(next => next.precipitationSizeStep = Number(value))}
                    min="0" max={MAX_STEP_ATTRIBUTE} step="1"
                />
                <FormRangeInput
                    label="Density"
                    currValue={String(prefs.precipitationDensityStep)}
                    setValue={(value) => apply(next => next.precipitationDensityStep = Number(value))}
                    min="0" max={MAX_STEP_ATTRIBUTE} step="1"
                />
            </>}
        </div>
        {falling && <div className={COLUMN_CLASS_NAMES}>
            <FormRangeInput
                label="Fall Speed"
                currValue={String(prefs.precipitationFallSpeedStep)}
                setValue={(value) => apply(next => next.precipitationFallSpeedStep = Number(value))}
                min="0" max={MAX_STEP_ATTRIBUTE} step="1"
            />
            <FormRangeInput
                label="Wind Speed"
                currValue={String(prefs.precipitationWindSpeedStep)}
                setValue={(value) => apply(next => next.precipitationWindSpeedStep = Number(value))}
                min="0" max={MAX_STEP_ATTRIBUTE} step="1"
            />
            <FormRangeInput
                label="Wind Direction"
                currValue={String(prefs.precipitationWindDirectionStep)}
                setValue={(value) => apply(next => next.precipitationWindDirectionStep = Number(value))}
                min="0" max={MAX_STEP_ATTRIBUTE} step="1"
            />
            <FormRangeInput
                label="Turbulence"
                currValue={String(prefs.precipitationTurbulenceStep)}
                setValue={(value) => apply(next => next.precipitationTurbulenceStep = Number(value))}
                min="0" max={MAX_STEP_ATTRIBUTE} step="1"
            />
        </div>}
    </ScrollPanel>;
}

// Each named as its key in the map.
const TYPE_OPTIONS = Object.entries(PrecipitationTypeEnumMap).map(([label, value]) => ({value: String(value), label}));

// All room prefs share one step range (one stored character each; see RoomPrefsUtil).
const MAX_STEP_ATTRIBUTE = String(MAX_ROOM_PREFS_STEP);

// One setting per line, right-aligned so tracks line up.
const COLUMN_CLASS_NAMES = "flex flex-col items-end gap-1 shrink-0";

interface Props
{
    anchorElementId: string; // DOM element id of the toggle the panel hangs from (see ScrollPanel)
    onClose: () => void;
}
