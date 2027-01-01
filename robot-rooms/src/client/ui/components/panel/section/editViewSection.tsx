import SubPanelSection from "./subPanelSection";

// The entry in a room's settings (see CustomizeRoomPanel) of how the room is seen while it is edited, which raises
// EditViewPanel.
export default function EditViewSection({ open, onToggle }: Props)
{
    return <SubPanelSection title="Edit View" buttonId={EDIT_VIEW_BUTTON_ID} open={open} onToggle={onToggle}/>;
}

// DOM element id of the entry's toggle — what the panel it raises hangs from.
export const EDIT_VIEW_BUTTON_ID = "editViewButton";

interface Props
{
    open: boolean; // whether the panel this raises is up
    onToggle: () => void;
}
