import { numOpenPanelsObservable, numOpenPopupsObservable } from "../../system/clientObservables";

// The chat's field on screen (see ChatTextInput), if it is.
let editor: HTMLElement | undefined;
// Whether Escape let the field go, which it then takes back only by Escape, Tab, a click, or the next popup or panel.
let released = false;

// Where the main pointer is a mouse or trackpad, the chat's field keeps the keyboard while it is on screen and no popup
// or panel is open, so line after line is typed without a click; Tab never moves the keyboard from it, and Escape lets
// it go (to walk with a line half written, say). On a touch screen, where a focused field holds the on-screen keyboard
// up, a tap focuses it and a line sent lets it go.
const ChatFocusUtil =
{
    keepsFocus: (): boolean =>
    {
        return !window.matchMedia("(pointer: coarse)").matches;
    },
    attach: (element: HTMLElement): void =>
    {
        editor = element;
        released = false;
        scheduleRestore();
    },
    detach: (element: HTMLElement): void =>
    {
        if (editor === element)
            editor = undefined;
    },
    onFocus: (): void =>
    {
        released = false;
    },
    // The field let go of the keyboard. Where it went is known only once the browser has moved it.
    onBlur: (): void =>
    {
        scheduleRestore();
    },
    onKeyDown: (ev: KeyboardEvent): void =>
    {
        if (editor == undefined || ev.isComposing)
            return;
        if (!ChatFocusUtil.keepsFocus())
        {
            if (ev.key == "Enter" || ev.key == "Escape")
                editor.blur();
            return;
        }
        if (ev.ctrlKey || ev.metaKey || ev.altKey || !editor.isConnected || roomIsCovered())
            return;
        const focused = document.activeElement;
        const holding = focused === editor;
        if (ev.key == "Tab")
        {
            if (!holding && keepsKeyboard(focused))
                return;
            ev.preventDefault();
            if (!holding)
                take();
        }
        else if (ev.key == "Escape" && !ev.repeat && (holding || released))
        {
            // Taken here, Escape draws no close request (see useCloseGesture): nothing is open for one to close.
            ev.preventDefault();
            if (holding)
            {
                released = true;
                editor.blur();
            }
            else
                take();
        }
    },
    // Whether the arrow keys walk though the field has the keyboard: it holds nothing for them to move through.
    passesArrowKeys: (): boolean =>
    {
        return editor != undefined && document.activeElement === editor && !editor.textContent;
    },
}

function scheduleRestore(): void
{
    setTimeout(restore);
}

function restore(): void
{
    if (editor == undefined || !editor.isConnected || released || !ChatFocusUtil.keepsFocus() || roomIsCovered()
        || keepsKeyboard(document.activeElement))
    {
        return;
    }
    editor.focus({preventScroll: true});
}

function take(): void
{
    released = false;
    editor?.focus({preventScroll: true});
}

function roomIsCovered(): boolean
{
    return numOpenPopupsObservable.peek() > 0 || numOpenPanelsObservable.peek() > 0;
}

// Whether what has the keyboard keeps it: a field or a frame. Nothing at all, or a control, gives it back, even one a key
// marks as reached by the keyboard (in Chrome, a button clicked open before an Escape).
function keepsKeyboard(element: Element | null): boolean
{
    return element != null
        && (KEYBOARD_TAKING_TAGS.includes(element.tagName) || (element as HTMLElement).isContentEditable);
}

const KEYBOARD_TAKING_TAGS = ["INPUT", "SELECT", "TEXTAREA", "IFRAME"];

function onRoomCoverChanged(): void
{
    if (editor == undefined || !ChatFocusUtil.keepsFocus())
        return;
    if (!roomIsCovered())
        scheduleRestore();
    else
    {
        released = false;
        if (document.activeElement === editor)
            editor.blur();
    }
}

numOpenPopupsObservable.addListener("chatFocusUtil", onRoomCoverChanged);
numOpenPanelsObservable.addListener("chatFocusUtil", onRoomCoverChanged);

export default ChatFocusUtil;
