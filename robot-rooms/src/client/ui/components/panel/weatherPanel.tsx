import RoomPrefsUtil, { MAX_ROOM_PREFS_STEP } from "../../../../shared/room/util/roomPrefsUtil";
import { PrecipitationTypeEnumMap } from "../../../../shared/room/types/precipitationType";
import { ATMOSPHERE_COLOR_PALETTE_NAME } from "../../../../shared/system/sharedConstants";
import useEditableRoomPrefs from "../../util/editableRoomPrefs";
import Text from "../basic/text";
import DropdownInput from "../input/dropdownInput";
import FormPaletteColorInput from "../input/formPaletteColorInput";
import FormRangeInput from "../input/formRangeInput";
import ScrollPanel from "./scrollPanel";

// A room's weather settings: its rain or snow, and its wind (see CustomizeRoomPanel, @docs/graphics/precipitation.md,
// useEditableRoomPrefs). While nothing falls, how it would fall is left out, since it would change nothing to be
// seen; the wind stays, since it is heard all the same.
export default function WeatherPanel({ anchorElementId, onClose }: Props)
{
    const [prefs, apply] = useEditableRoomPrefs();
    const falling = prefs.precipitationType != PrecipitationTypeEnumMap.None;

    return <ScrollPanel id="weatherOptions" anchorElementId={anchorElementId} onClose={onClose} size="lg">
        <div className={COLUMN_CLASS_NAMES}>
            <div className="flex flex-row items-center gap-1">
                <Text content="Rain/Snow" size="sm"/>
                <DropdownInput id="precipitationTypeInput" options={TYPE_OPTIONS}
                    currValue={String(prefs.precipitationType)}
                    setValue={(value) => apply(next => RoomPrefsUtil.choosePrecipitationType(next, Number(value)))}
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
        <div className={COLUMN_CLASS_NAMES}>
            {falling && <FormRangeInput
                label="Fall Speed"
                currValue={String(prefs.precipitationFallSpeedStep)}
                setValue={(value) => apply(next => next.precipitationFallSpeedStep = Number(value))}
                min="0" max={MAX_STEP_ATTRIBUTE} step="1"
            />}
            <FormRangeInput
                label="Wind Speed"
                currValue={String(prefs.windSpeedStep)}
                setValue={(value) => apply(next => next.windSpeedStep = Number(value))}
                min="0" max={MAX_STEP_ATTRIBUTE} step="1"
            />
            <FormRangeInput
                label="Wind Direction"
                currValue={String(prefs.windDirectionStep)}
                setValue={(value) => apply(next => next.windDirectionStep = Number(value))}
                min="0" max={MAX_STEP_ATTRIBUTE} step="1"
            />
            <FormRangeInput
                label="Turbulence"
                currValue={String(prefs.windTurbulenceStep)}
                setValue={(value) => apply(next => next.windTurbulenceStep = Number(value))}
                min="0" max={MAX_STEP_ATTRIBUTE} step="1"
            />
        </div>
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
