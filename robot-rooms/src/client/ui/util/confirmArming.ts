import { useRef } from "react";
import { CONFIRM_ARMING_DELAY_MS } from "../../system/clientConstants";

// Whether the calling popup's confirming button takes a click or key press yet. One that comes the moment the popup does
// is meant for what was there before, so none is taken until it has been up for a while. The button is drawn no
// differently meanwhile, on purpose.
export default function useConfirmArming(delayMs: number = CONFIRM_ARMING_DELAY_MS): () => boolean
{
    const shownAt = useRef(Date.now());
    return () => Date.now() - shownAt.current >= delayMs;
}
