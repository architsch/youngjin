import SubPanelSection from "./subPanelSection";

// The rain's or snow's entry in a room's settings (see CustomizeRoomPanel), which raises PrecipitationPanel.
export default function PrecipitationSection({ open, onToggle }: Props)
{
    return <SubPanelSection title="Rain/Snow" buttonId={PRECIPITATION_BUTTON_ID} open={open} onToggle={onToggle}/>;
}

// DOM element id of the entry's toggle — what the panel it raises hangs from.
export const PRECIPITATION_BUTTON_ID = "precipitationButton";

interface Props
{
    open: boolean; // whether the panel this raises is up
    onToggle: () => void;
}
