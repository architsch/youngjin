// A button of the browser's own that a speech bubble shows under its speaker's words, which nobody else sees (a rent
// kiosk's, to whoever comes near it; see ZoneRentGameObject).
export default interface SpeechBubbleButton
{
    // Its element's id, which tools find it by.
    id: string;
    label: string;
    // What pressing it costs, or pays, shown beside its label, if anything.
    dollars?: number;
    // Whether those dollars are paid to the user, shown as a gain (see PriceTag).
    gain?: boolean;
    // Shown, but taking no press.
    disabled: boolean;
    // Small print under it, if any.
    note?: string;
    onClick: () => void;
}
