import { numOpenPanelsObservable, numOpenPopupsObservable } from "../../system/clientObservables";

// The chat's field on screen (see ChatTextInput), if it is.
let editor: HTMLElement | undefined;

// Where the main pointer is a mouse or trackpad, the chat's field keeps the keyboard while it is on screen and no popup
// or panel is open, so line after line is typed without a click. On a touch screen, where a focused field holds the
// on-screen keyboard up, a tap focuses it and a line sent lets it go.
const ChatFocusUtil =
{
    keepsFocus: (): boolean =>
    {
        return !window.matchMedia("(pointer: coarse)").matches;
    },
    attach: (element: HTMLElement): void =>
    {
        editor = element;
        scheduleRestore();
    },
    detach: (element: HTMLElement): void =>
    {
        if (editor === element)
            editor = undefined;
    },
    // The field let go of the keyboard. Where it went is known only once the browser has moved it.
    onBlur: (): void =>
    {
        scheduleRestore();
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
    if (editor == undefined || !editor.isConnected || !ChatFocusUtil.keepsFocus() || roomIsCovered()
        || keepsKeyboard(document.activeElement))
    {
        return;
    }
    editor.focus({preventScroll: true});
}

function roomIsCovered(): boolean
{
    return numOpenPopupsObservable.peek() > 0 || numOpenPanelsObservable.peek() > 0;
}

// Whether what has the keyboard keeps it: a field, a frame, or a control the keyboard itself went to (Tab). Nothing at
// all, or a control a click focused, gives it back.
function keepsKeyboard(element: Element | null): boolean
{
    if (element == null || element === document.body)
        return false;
    return KEYBOARD_TAKING_TAGS.includes(element.tagName) || (element as HTMLElement).isContentEditable
        || element.matches(":focus-visible");
}

const KEYBOARD_TAKING_TAGS = ["INPUT", "SELECT", "TEXTAREA", "IFRAME"];

function onRoomCoverChanged(): void
{
    if (editor == undefined || !ChatFocusUtil.keepsFocus())
        return;
    if (!roomIsCovered())
        scheduleRestore();
    else if (document.activeElement === editor)
        editor.blur();
}

numOpenPopupsObservable.addListener("chatFocusUtil", onRoomCoverChanged);
numOpenPanelsObservable.addListener("chatFocusUtil", onRoomCoverChanged);

export default ChatFocusUtil;
