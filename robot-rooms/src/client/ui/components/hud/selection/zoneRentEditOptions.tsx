import { useEffect, useState } from "react";
import App from "../../../../app";
import ZoneRentGameObject from "../../../../object/types/gameObject/zoneRentGameObject";
import IconButton from "../../input/iconButton";
import TrashIcon from "../../../svg/icons/trashIcon";
import PictureFrameIcon from "../../../svg/icons/pictureFrameIcon";
import PaletteColorInput from "../../input/paletteColorInput";
import StoredTextInput from "../../input/storedTextInput";
import Text from "../../basic/text";
import ObjectEditUtil from "../../../util/objectEditUtil";
import CompositionThumbnailPanel from "../../panel/compositionThumbnailPanel";
import StringUtil from "../../../../../shared/math/util/stringUtil";
import { ObjectMetadataKeyEnumMap } from "../../../../../shared/object/types/objectMetadataKey";
import ZoneRentObjectTypeConfig from "../../../../../shared/object/types/objectTypeConfig/zoneRentObjectTypeConfig";
import HomeUtil from "../../../../../shared/object/util/homeUtil";
import LabelTextUtil from "../../../../../shared/object/util/labelTextUtil";
import ZoneRentStateUtil from "../../../../../shared/object/util/zoneRentStateUtil";
import { LABEL_COLOR_PALETTE_NAME, OBJECT_NAME_MAX_LENGTH } from "../../../../../shared/system/sharedConstants";
import { SUB_PANELS_BENEATH_SELECTION_TOOLS } from "../../../../system/clientConstants";
import SelectionToolRow from "./selectionToolRow";
import ZoneRentColorInput from "./zoneRentColorInput";
import EditOptionsProps from "../../../types/editOptionsProps";

// Admin tools for a selected rent kiosk: remove, frame (one of its looks, the first frameless), ink, the colors it glows
// in while nobody rents its home and while somebody does, and its terms: the name of the restricted zones it rents out as
// one home (see HomeUtil), and what a month there costs. The frame list, their one panel, always shows beneath this row,
// or else a button raises it in the row's place until closed (see SUB_PANELS_BENEATH_SELECTION_TOOLS).
export default function ZoneRentEditOptions(props: EditOptionsProps)
{
    // Read off the kiosk as they are asked, as every edit of it re-announces the selection (see ClientObjectManager).
    const getState = () => ZoneRentStateUtil.getObjectState(props.selection.gameObject.params);
    const saveTerms = (zoneName: string, monthlyFee: number) => ObjectEditUtil.trySetObjectMetadata(props.selection,
        ObjectMetadataKeyEnumMap.ZoneRent, ZoneRentStateUtil.encodeTerms(zoneName, monthlyFee));
    const getColorIndex = (rented: boolean) =>
        ZoneRentObjectTypeConfig.util.getColorIndex(props.selection.gameObject.params, rented);
    const saveColors = (vacantColorIndex: number, rentedColorIndex: number) => ObjectEditUtil.trySetObjectMetadata(
        props.selection, ObjectMetadataKeyEnumMap.ZoneRentColors,
        ZoneRentObjectTypeConfig.util.encodeColors(vacantColorIndex, rentedColorIndex));

    // Which of its colors the kiosk shows this user, if not the one that applies, for as long as these tools are up.
    const [previewedRented, setPreviewedRented] = useState<boolean | undefined>(undefined);
    const kiosk = props.selection.gameObject as ZoneRentGameObject;
    useEffect(() => {
        kiosk.previewGlow(previewedRented);
        return () => kiosk.previewGlow(undefined);
    }, [kiosk, previewedRented]);

    const customizingFrame = props.openPanel == "compositionThumbnail";
    const toolsShown = SUB_PANELS_BENEATH_SELECTION_TOOLS || !customizingFrame;
    const closePanel = SUB_PANELS_BENEATH_SELECTION_TOOLS ? undefined : () => props.setOpenPanel(null);

    // Full width, so the rows can scroll horizontally instead of growing.
    return <div className="flex flex-col gap-1 w-full">
        {toolsShown && <SelectionToolRow>
            <IconButton id="removeZoneRentButton" icon={<TrashIcon/>} size="sm" color="red" shortcutKey="Delete"
                disabled={!ObjectEditUtil.canRemoveObject(props.selection)}
                onClick={() => ObjectEditUtil.openRemoveConfirmPopup(props.selection, "Want to remove this rent kiosk?",
                    getRemovalWarning(props))}
            />
            {!SUB_PANELS_BENEATH_SELECTION_TOOLS && <IconButton id="changeZoneRentFrameButton" icon={<PictureFrameIcon/>} size="sm"
                onClick={() => props.setOpenPanel("compositionThumbnail")}
            />}
            <div className="flex flex-row items-center gap-1 shrink-0">
                <Text content="Text" size="sm"/>
                <PaletteColorInput
                    paletteName={LABEL_COLOR_PALETTE_NAME}
                    currValue={LabelTextUtil.getColorIndex(props.selection.gameObject.params)}
                    setColorIndex={index => ObjectEditUtil.trySetObjectMetadata(props.selection,
                        ObjectMetadataKeyEnumMap.LabelColor, `${index}`)}
                />
            </div>
            <ZoneRentColorInput
                label="Vacant"
                colorIndex={getColorIndex(false)}
                setColorIndex={index => saveColors(index, getColorIndex(true))}
                previewed={previewedRented === false}
                setPreviewed={previewed => setPreviewedRented(previewed ? false : undefined)}
                previewButtonId="previewZoneRentVacantColorButton"
            />
            <ZoneRentColorInput
                label="Rented"
                colorIndex={getColorIndex(true)}
                setColorIndex={index => saveColors(getColorIndex(false), index)}
                previewed={previewedRented === true}
                setPreviewed={previewed => setPreviewedRented(previewed ? true : undefined)}
                previewButtonId="previewZoneRentRentedColorButton"
            />
            {/* Both saved once left: half typed, a name may be another home's, and a fee another price. */}
            <div className="flex flex-row items-center gap-1 shrink-0">
                <Text content="Zone" size="sm"/>
                <StoredTextInput
                    id="zoneRentZoneNameInput"
                    placeholder="Zone name"
                    getStoredText={() => getState().zoneName}
                    saveText={zoneName => saveTerms(zoneName, getState().monthlyFee)}
                    savesOnLeaving={true}
                    filterTextInput={rawText => StringUtil.truncateByCodePoints(rawText, OBJECT_NAME_MAX_LENGTH)}
                    additionalClassNames="w-44"
                />
            </div>
            <div className="flex flex-row items-center gap-1 shrink-0">
                <Text content="Monthly Fee ($)" size="sm"/>
                <StoredTextInput
                    id="zoneRentMonthlyFeeInput"
                    inputMode="numeric"
                    getStoredText={() => `${getState().monthlyFee}`}
                    saveText={text => {
                        const monthlyFee = parseFloat(text);
                        if (!Number.isNaN(monthlyFee))
                            saveTerms(getState().zoneName, monthlyFee);
                    }}
                    savesOnLeaving={true}
                    filterTextInput={rawText => rawText.replace(/[^0-9.-]/g, "")}
                    additionalClassNames="w-20"
                />
            </div>
        </SelectionToolRow>}
        {customizingFrame && <CompositionThumbnailPanel
            id="customizeZoneRentOptions"
            objectType={ZoneRentObjectTypeConfig.objectType}
            currentCompositionIndex={ObjectEditUtil.getCompositionIndex(props.selection)}
            resumed={props.resumed}
            onChoose={compositionIndex => ObjectEditUtil.trySetCompositionIndex(props.selection, compositionIndex)}
            onClose={closePanel}
        />}
    </div>;
}

// Told of a home's last kiosk, with which the rent of it ends (see HomeRentServerUtil.onObjectRemoved).
function getRemovalWarning({selection}: EditOptionsProps): string | undefined
{
    const room = App.getCurrentRoom();
    const kiosk = selection.gameObject.params;
    const {renterUserName} = ZoneRentStateUtil.getObjectState(kiosk);
    return (room != undefined && renterUserName.length > 0 && HomeUtil.getKiosksOfHome(room, kiosk).length == 1)
        ? `${renterUserName} rents this home, and will lose it without getting any dollars back.` : undefined;
}
