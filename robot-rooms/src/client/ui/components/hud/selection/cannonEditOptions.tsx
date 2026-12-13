import IconButton from "../../input/iconButton";
import TrashIcon from "../../../svg/icons/trashIcon";
import RotateClockwiseIcon from "../../../svg/icons/rotateClockwiseIcon";
import SelectionToolRow from "./selectionToolRow";
import CannonStateUtil from "../../../../../shared/object/util/cannonStateUtil";
import ObjectEditUtil from "../../../util/objectEditUtil";
import EditOptionsProps from "../../../types/editOptionsProps";

// Cannon tools: turn one that is scrap a quarter clockwise or remove it (see CannonObjectTypeConfig). One that still
// works has none, as a click in play mode throws its switch (see CannonGameObject), but for whoever may remove it even
// then, an admin.
export default function CannonEditOptions(props: EditOptionsProps)
{
    // Read off the cannon each render, as its turning to scrap re-announces the selection (see ClientObjectManager).
    const scrap = CannonStateUtil.isScrap(props.selection.gameObject.params);
    const canRemove = ObjectEditUtil.canRemoveObject(props.selection);
    if (!scrap && !canRemove)
        return null;

    return <SelectionToolRow>
        <IconButton id="removeCannonButton" icon={<TrashIcon/>} size="md" color="red"
            shortcutKey="Delete" disabled={!canRemove}
            onClick={() => ObjectEditUtil.openRemoveConfirmPopup(props.selection, "Want to remove this?")}
        />
        {scrap && <IconButton id="rotateCannonScrapButton" icon={<RotateClockwiseIcon/>}
            size="md" disabled={!ObjectEditUtil.canQuarterTurn(props.selection)}
            onClick={() => ObjectEditUtil.tryQuarterTurn(props.selection)}
        />}
    </SelectionToolRow>;
}
