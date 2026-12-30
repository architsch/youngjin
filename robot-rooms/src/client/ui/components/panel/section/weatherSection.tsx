import SubPanelSection from "./subPanelSection";

// The weather's entry in a room's settings (see CustomizeRoomPanel), which raises WeatherPanel.
export default function WeatherSection({ open, onToggle }: Props)
{
    return <SubPanelSection title="Weather" buttonId={WEATHER_BUTTON_ID} open={open} onToggle={onToggle}/>;
}

// DOM element id of the entry's toggle — what the panel it raises hangs from.
export const WEATHER_BUTTON_ID = "weatherButton";

interface Props
{
    open: boolean; // whether the panel this raises is up
    onToggle: () => void;
}
