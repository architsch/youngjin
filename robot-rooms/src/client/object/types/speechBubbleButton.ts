import { ScreenControl } from "../../../shared/object/types/screenControl";

// A button of the browser's own that a speech bubble shows under its speaker's words, which nobody else sees (a rent
// kiosk's, to whoever comes near it, see ZoneRentGameObject; a dead pet's, to its owner, see PetScrapGameObject), or
// among them (a failing pet's, see PetGameObject).
export default interface SpeechBubbleButton
{
    // The control it does the work of, if any: it then stands in place of that control's picture in the speaker's words
    // (see ScreenControlMap), and shows nowhere else.
    control?: ScreenControl;
    // Its element's id, which tools find it by, and which a purchase its press asks for is awaited under (see
    // PurchaseWaitUtil): meanwhile a spinner shows beside it.
    id: string;
    label: string;
    // Words on its line, before it and after it, if any: a sentence it is a word of.
    before?: string;
    after?: string;
    // What pressing it costs, shown beside its label, if anything.
    dollars?: number;
    // Shown, but taking no press.
    disabled: boolean;
    // Small print under it, if any.
    note?: string;
    onClick: () => void;
}
