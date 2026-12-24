import ChatFocusUtil from "./chatFocusUtil";

// An Escape pressed sooner than this after the last one is ignored.
export const ESCAPE_KEY_DEBOUNCE_MS = 500;

let lastPressedAt = -Infinity;

// Keeps quick presses of Escape from ending one thing after another: only the first of a run does anything, however long
// the run, and only the first keydown of an Escape held down. Installed before anything that acts on a key listens, so
// that an ignored press is stopped at the window as it sets out. Not on a touch screen.
const EscapeKeyDebounceUtil =
{
    install: (): void =>
    {
        window.addEventListener("keydown", onKeyDown, true);
    },
}

function onKeyDown(ev: KeyboardEvent): void
{
    // One an IME is composing with is the IME's, and may be followed at once by the same press's own (Hangul on a Mac).
    if (ev.key != "Escape" || ev.isComposing || !ChatFocusUtil.keepsFocus())
        return;
    const ignored = ev.repeat || ev.timeStamp - lastPressedAt < ESCAPE_KEY_DEBOUNCE_MS;
    lastPressedAt = ev.timeStamp;
    if (!ignored)
        return;
    ev.stopImmediatePropagation();
    // The browser would draw a close request from it all the same (see useCloseGesture).
    ev.preventDefault();
}

export default EscapeKeyDebounceUtil;
