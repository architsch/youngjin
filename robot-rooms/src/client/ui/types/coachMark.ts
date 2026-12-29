import { FTUEElementCode } from "../../../shared/user/types/ftueElementCode";

export default interface CoachMark
{
    ftueElementCode?: FTUEElementCode; // the feature the mark advertises, if it does (also the mark's identity)
    showing?: number; // tells a mark from the last with the same text, so that it comes in afresh
    targetElementId: string; // DOM element id of the control the mark sits beside
    outlined?: boolean; // its target is outlined, and it has no pointer, which would lie over the outline
    text: string; // the guidance shown in the bubble, a line break where one is wanted, **words** to set in bold
    reward?: boolean; // tells of something given, not a feature: green, and bouncing as it comes
    green?: boolean; // green as a reward's is, without its bounce, for what follows one (see SignInPromptUtil)
    refusal?: boolean; // says why a click came to nothing: over what was clicked, even a grid, in a bounce of red light
    bouncing?: boolean; // bounces for as long as it is up
    pink?: boolean; // pink, and shining as it bounces, to stand out from the mark it comes after
    atLeftEnd?: boolean; // sits by the target's left end, not its middle
    button?: {label: string, onClick: () => void}; // a button ahead of the text, which it reads on from
    onDismiss?: () => void; // gives the mark an x in its corner, for one that stays until closed
}
