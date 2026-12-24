import { chatFocusLostObservable, chatVoiceObservable, numOpenPanelsObservable, numOpenPopupsObservable }
    from "../../system/clientObservables";
import ChatInputEditUtil from "./chatInputEditUtil";
import ChatVoiceUtil from "./chatVoiceUtil";

// The chat's field on screen (see ChatTextInput), if it is, and what empties it.
let editor: HTMLElement | undefined;
let clearEditor: () => void = () => {};
// Whether the field has the keyboard, by its focus and blur: it stays the document's active element in a window left for
// another.
let focused = false;
// Whether Escape let the field go, which it then takes back only by Escape, Tab, a click, voice mode, or the next popup
// or panel.
let released = false;

// Where the main pointer is a mouse or trackpad, the chat's field keeps the keyboard while it is on screen and no popup
// or panel is open, so line after line is typed without a click, and voice mode gives it the keyboard too. Without it,
// the field offers a button that gives it back (see chatFocusLostObservable). Tab never moves the keyboard from it, and
// Escape ends one thing a press: voice mode, else the line written, else the field's hold of the keyboard. On a touch
// screen, where a focused field holds the on-screen keyboard up, a tap focuses it and a line sent lets it go.
const ChatFocusUtil =
{
    keepsFocus: (): boolean =>
    {
        return !window.matchMedia("(pointer: coarse)").matches;
    },
    attach: (element: HTMLElement, clear: () => void): void =>
    {
        editor = element;
        clearEditor = clear;
        focused = false;
        released = false;
        scheduleRestore();
    },
    detach: (element: HTMLElement): void =>
    {
        if (editor !== element)
            return;
        editor = undefined;
        chatFocusLostObservable.set(false);
    },
    // Gives the field the keyboard, whatever has it.
    take: (): void =>
    {
        released = false;
        if (editor != undefined)
            focusEditor(editor);
    },
    // The same for voice mode, as it starts and with whatever it writes, but not on a touch screen, whose own keyboard that
    // would raise.
    takeForVoice: (): void =>
    {
        if (ChatFocusUtil.keepsFocus())
            ChatFocusUtil.take();
    },
    onFocus: (): void =>
    {
        focused = true;
        released = false;
        chatFocusLostObservable.set(false);
    },
    // The field let go of the keyboard. Where it went is known only once the browser has moved it.
    onBlur: (): void =>
    {
        focused = false;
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
        if (ev.ctrlKey || ev.metaKey || ev.altKey || !editor.isConnected)
            return;
        const holding = document.activeElement === editor;
        if (ev.key == "Tab")
        {
            if (roomIsCovered() || (!holding && keepsKeyboard(document.activeElement)))
                return;
            ev.preventDefault();
            if (!holding)
                ChatFocusUtil.take();
        }
        else if (ev.key == "Escape" && (holding || released || chatVoiceObservable.peek() == "on"))
        {
            // Taken here, Escape draws no close request (see useCloseGesture).
            ev.preventDefault();
            onEscape(editor, holding);
        }
    },
    // Whether the arrow keys walk though the field has the keyboard: it holds nothing for them to move through.
    passesArrowKeys: (): boolean =>
    {
        return editor != undefined && document.activeElement === editor && !editor.textContent;
    },
}

// One press of Escape: ends voice mode, else empties the field, else lets it go, which the next press takes back.
function onEscape(editor: HTMLElement, holding: boolean): void
{
    if (chatVoiceObservable.peek() == "on")
    {
        // In this order, so that a line being spoken goes on being typed (see ChatTypingUtil).
        ChatFocusUtil.take();
        ChatVoiceUtil.stop();
    }
    else if (!holding)
        ChatFocusUtil.take();
    else if (editor.textContent)
        clearEditor();
    else
    {
        // A popup or panel gives the keyboard back as it closes, whatever let the field go under it.
        released = !roomIsCovered();
        editor.blur();
    }
}

function scheduleRestore(): void
{
    setTimeout(restore);
}

function restore(): void
{
    if (editor == undefined || !ChatFocusUtil.keepsFocus())
        return;
    if (editor.isConnected && !released && !roomIsCovered() && !keepsKeyboard(document.activeElement))
        focusEditor(editor);
    chatFocusLostObservable.set(!focused);
}

// The line goes on from where the caret was left in it, or from its end where another field has had the caret since: the
// browser would begin it anew at its start.
function focusEditor(editor: HTMLElement): void
{
    const caretHeld = editor.contains(window.getSelection()?.anchorNode ?? null);
    editor.focus({preventScroll: true});
    if (!caretHeld)
        ChatInputEditUtil.placeCaretAtEnd(editor);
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
