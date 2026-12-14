import SubPanelSection from "./subPanelSection";

// The room's description's entry in an admin's room settings (see CustomizeRoomPanel), which raises RoomDescPanel.
export default function RoomDescSection({ open, onToggle }: Props)
{
    return <SubPanelSection title="Description" buttonId={ROOM_DESC_BUTTON_ID}
        open={open} onToggle={onToggle}/>;
}

// DOM element id of the entry's toggle — what the panel it raises hangs from.
export const ROOM_DESC_BUTTON_ID = "roomDescButton";

interface Props
{
    open: boolean; // whether the panel this raises is up
    onToggle: () => void;
}
