/**
 * Scenario tests: shortcut keys (see ShortcutKeyUtil, KeyPressUtil) — which keydown presses one, never a
 * letter's; the control a press goes to; the open panels that keep the
 * selection tools' key from them (see ClosablePanelUtil); the way a movement key points, and which walk; the chords that
 * undo and redo; Backspace standing in for Escape everywhere but in a text field; and a run of quick Escapes heard as one
 * (see EscapeKeyDebounceUtil). Focus is read through stand-ins for the DOM's own classes.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import ShortcutKeyUtil from "../../../src/client/ui/util/shortcutKeyUtil";
import KeyPressUtil from "../../../src/client/ui/util/keyPressUtil";
import ClosablePanelUtil from "../../../src/client/ui/util/closablePanelUtil";
import EscapeKeyDebounceUtil, { ESCAPE_KEY_DEBOUNCE_MS } from "../../../src/client/ui/util/escapeKeyDebounceUtil";
import { FakeElement, FakeInput, FakeTextArea, focus, stubFocus } from "../helpers/focusStub";

function keyDown(key: string, code: string = key, more: Partial<KeyboardEvent> = {}): KeyboardEvent
{
    return {key, code, repeat: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false,
        shiftKey: false, ...more} as KeyboardEvent;
}

// Each way a keydown is something other than one press of the key by itself.
const NOT_PLAIN: Partial<KeyboardEvent>[] = [{repeat: true}, {isComposing: true}, {ctrlKey: true},
    {metaKey: true}, {altKey: true}];

beforeEach(() => {
    stubFocus();
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("the shortcut key a keydown presses", () => {
    it("is Enter or Delete by the key's name, on the numpad too", () => {
        expect(ShortcutKeyUtil.fromKeyDown(keyDown("Enter"))).toBe("Enter");
        expect(ShortcutKeyUtil.fromKeyDown(keyDown("Enter", "NumpadEnter"))).toBe("Enter");
        expect(ShortcutKeyUtil.fromKeyDown(keyDown("Delete"))).toBe("Delete");
        expect(ShortcutKeyUtil.fromKeyDown(keyDown("Delete", "NumpadDecimal"))).toBe("Delete");
    });

    it("is none for any other key, a letter's above all, which the chat's field may be typing", () => {
        for (const key of ["a", "m", "n", " ", "Escape", "Backspace", "Tab", "Shift", "ArrowUp"])
            expect(ShortcutKeyUtil.fromKeyDown(keyDown(key))).toBeUndefined();
        for (const typed of ["m", "M", "ㅡ", "ь"])
            expect(ShortcutKeyUtil.fromKeyDown(keyDown(typed, "KeyM"))).toBeUndefined();
    });

    it("is none for a keydown that names no key, as a browser's autofill fires", () => {
        const unnamed = {} as KeyboardEvent;
        expect(ShortcutKeyUtil.fromKeyDown(unnamed)).toBeUndefined();
        expect(KeyPressUtil.isEscape(unnamed)).toBe(false);
    });

    it("is none for a held key repeating, a chord, or a key an IME is composing with", () => {
        for (const more of NOT_PLAIN)
        {
            for (const [key, code] of [["Enter", "Enter"], ["Delete", "Delete"]])
                expect(ShortcutKeyUtil.fromKeyDown(keyDown(key, code, more))).toBeUndefined();
        }
    });
});

describe("the control a shortcut key's press goes to", () => {
    it("is the newest one on screen for that key, then the one before it once that is gone", () => {
        const clicked: string[] = [];
        const older = ShortcutKeyUtil.register("Delete", () => clicked.push("older"));
        const newer = ShortcutKeyUtil.register("Delete", () => clicked.push("newer"));

        ShortcutKeyUtil.press("Delete");
        expect(clicked).toEqual(["newer"]);

        ShortcutKeyUtil.unregister(newer);
        ShortcutKeyUtil.press("Delete");
        expect(clicked).toEqual(["newer", "older"]);

        ShortcutKeyUtil.unregister(older);
        ShortcutKeyUtil.press("Delete");
        expect(clicked).toEqual(["newer", "older"]);
    });

    it("is never a control of another key", () => {
        const clicked: string[] = [];
        const remove = ShortcutKeyUtil.register("Delete", () => clicked.push("remove"));

        ShortcutKeyUtil.press("Enter");
        expect(clicked).toEqual([]);

        const answer = ShortcutKeyUtil.register("Enter", () => clicked.push("answer"));
        ShortcutKeyUtil.press("Delete");
        expect(clicked).toEqual(["remove"]);
        ShortcutKeyUtil.press("Enter");
        expect(clicked).toEqual(["remove", "answer"]);

        ShortcutKeyUtil.unregister(remove);
        ShortcutKeyUtil.unregister(answer);
    });
});

describe("the open panels that keep the selection tools' key from them", () => {
    it("are those open over the tools, which any panel is unless it says otherwise", () => {
        expect(ClosablePanelUtil.hasPanelOverTools()).toBe(false);

        const token = ClosablePanelUtil.register(() => {});
        expect(ClosablePanelUtil.hasPanelOverTools()).toBe(true);

        ClosablePanelUtil.unregister(token);
        expect(ClosablePanelUtil.hasPanelOverTools()).toBe(false);
    });

    it("are not one beneath the tools, though a back gesture still closes it", () => {
        const closed: string[] = [];
        const beneath = ClosablePanelUtil.register(() => closed.push("beneath"), false);

        expect(ClosablePanelUtil.hasPanelOverTools()).toBe(false);
        expect(ClosablePanelUtil.hasOpenPanel()).toBe(true);
        ClosablePanelUtil.closeTopmost();
        expect(closed).toEqual(["beneath"]);

        // A panel raised over the tools meanwhile (a color palette) does keep the key from them.
        const over = ClosablePanelUtil.register(() => closed.push("over"));
        expect(ClosablePanelUtil.hasPanelOverTools()).toBe(true);
        ClosablePanelUtil.unregister(over);
        expect(ClosablePanelUtil.hasPanelOverTools()).toBe(false);

        ClosablePanelUtil.unregister(beneath);
        expect(ClosablePanelUtil.hasOpenPanel()).toBe(false);
    });
});

describe("the way a movement key points", () => {
    it("is an arrow's own way, and W, A, S and D's as they lie around the hand", () => {
        expect(KeyPressUtil.getDirection(keyDown("ArrowUp"))).toBe("up");
        expect(KeyPressUtil.getDirection(keyDown("ArrowDown"))).toBe("down");
        expect(KeyPressUtil.getDirection(keyDown("ArrowLeft"))).toBe("left");
        expect(KeyPressUtil.getDirection(keyDown("ArrowRight"))).toBe("right");

        expect(KeyPressUtil.getDirection(keyDown("w", "KeyW"))).toBe("up");
        expect(KeyPressUtil.getDirection(keyDown("s", "KeyS"))).toBe("down");
        expect(KeyPressUtil.getDirection(keyDown("a", "KeyA"))).toBe("left");
        expect(KeyPressUtil.getDirection(keyDown("D", "KeyD", {shiftKey: true}))).toBe("right");
    });

    it("goes by the key's place, whatever letter the layout types there", () => {
        // AZERTY has Z and Q where QWERTY has W and A, and W where QWERTY has Z.
        expect(KeyPressUtil.getDirection(keyDown("z", "KeyW"))).toBe("up");
        expect(KeyPressUtil.getDirection(keyDown("q", "KeyA"))).toBe("left");
        expect(KeyPressUtil.getDirection(keyDown("w", "KeyZ"))).toBeUndefined();
        expect(KeyPressUtil.getDirection(keyDown("ㅈ", "KeyW"))).toBe("up");
    });

    it("is none for any other key, or for a keydown that names no key", () => {
        for (const [key, code] of [["m", "KeyM"], ["Enter", "Enter"], [" ", "Space"], ["Delete", "Delete"]])
            expect(KeyPressUtil.getDirection(keyDown(key, code))).toBeUndefined();
        expect(KeyPressUtil.getDirection({} as KeyboardEvent)).toBeUndefined();
    });

    it("walks only for an arrow, W, A, S and D being letters, which the chat's field types", () => {
        for (const code of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"])
            expect(KeyPressUtil.isArrow(keyDown(code))).toBe(true);
        for (const [key, code] of [["w", "KeyW"], ["a", "KeyA"], ["s", "KeyS"], ["d", "KeyD"], ["z", "KeyW"]])
            expect(KeyPressUtil.isArrow(keyDown(key, code))).toBe(false);
        expect(KeyPressUtil.isArrow({} as KeyboardEvent)).toBe(false);
    });
});

describe("the step through the room's edits a keydown asks for", () => {
    const CTRL = {ctrlKey: true}, COMMAND = {metaKey: true};

    it("is an undo for Ctrl+Z, with Command standing in for Ctrl", () => {
        expect(KeyPressUtil.getHistoryStep(keyDown("z", "KeyZ", CTRL))).toBe("undo");
        expect(KeyPressUtil.getHistoryStep(keyDown("z", "KeyZ", COMMAND))).toBe("undo");
        // (Caps Lock types the capital without Shift.)
        expect(KeyPressUtil.getHistoryStep(keyDown("Z", "KeyZ", CTRL))).toBe("undo");
    });

    it("is a redo for Ctrl+Y and for Ctrl+Shift+Z", () => {
        expect(KeyPressUtil.getHistoryStep(keyDown("y", "KeyY", CTRL))).toBe("redo");
        expect(KeyPressUtil.getHistoryStep(keyDown("y", "KeyY", COMMAND))).toBe("redo");
        expect(KeyPressUtil.getHistoryStep(keyDown("Z", "KeyZ", {...CTRL, shiftKey: true}))).toBe("redo");
        expect(KeyPressUtil.getHistoryStep(keyDown("z", "KeyZ", {...COMMAND, shiftKey: true}))).toBe("redo");
        expect(KeyPressUtil.getHistoryStep(keyDown("Y", "KeyY", {...CTRL, shiftKey: true}))).toBeUndefined();
    });

    it("goes by the letter typed, and by the key's place on a layout that types no Latin letters", () => {
        // QWERTZ and AZERTY keep their Z where QWERTY has Y and W.
        expect(KeyPressUtil.getHistoryStep(keyDown("z", "KeyY", CTRL))).toBe("undo");
        expect(KeyPressUtil.getHistoryStep(keyDown("y", "KeyZ", CTRL))).toBe("redo");
        expect(KeyPressUtil.getHistoryStep(keyDown("z", "KeyW", CTRL))).toBe("undo");
        expect(KeyPressUtil.getHistoryStep(keyDown("w", "KeyZ", CTRL))).toBeUndefined();

        for (const typed of ["ㅋ", "я", "ζ", "ז"])
            expect(KeyPressUtil.getHistoryStep(keyDown(typed, "KeyZ", CTRL))).toBe("undo");
        expect(KeyPressUtil.getHistoryStep(keyDown("ㅛ", "KeyY", CTRL))).toBe("redo");
        expect(KeyPressUtil.getHistoryStep(keyDown("ㅌ", "KeyX", CTRL))).toBeUndefined();
    });

    it("is none without Ctrl or Command, with Alt, or for any other key", () => {
        expect(KeyPressUtil.getHistoryStep(keyDown("z", "KeyZ"))).toBeUndefined();
        expect(KeyPressUtil.getHistoryStep(keyDown("y", "KeyY", {shiftKey: true}))).toBeUndefined();
        // (AltGr is Ctrl+Alt, and types a character of its own.)
        expect(KeyPressUtil.getHistoryStep(keyDown("z", "KeyZ", {...CTRL, altKey: true}))).toBeUndefined();
        for (const [key, code] of [["x", "KeyX"], ["Enter", "Enter"], ["Control", "ControlLeft"], ["Backspace", "Backspace"]])
            expect(KeyPressUtil.getHistoryStep(keyDown(key, code, CTRL))).toBeUndefined();
        expect(KeyPressUtil.getHistoryStep({ctrlKey: true} as KeyboardEvent)).toBeUndefined();
    });

    it("is none for a held chord repeating, or for a key an IME is composing with", () => {
        for (const more of [{repeat: true}, {isComposing: true}])
        {
            expect(KeyPressUtil.getHistoryStep(keyDown("z", "KeyZ", {...CTRL, ...more}))).toBeUndefined();
            expect(KeyPressUtil.getHistoryStep(keyDown("y", "KeyY", {...CTRL, ...more}))).toBeUndefined();
        }
    });
});

describe("Backspace standing in for Escape", () => {
    it("does so with nothing focused, or with a control that takes no typing", () => {
        expect(KeyPressUtil.isEscape(keyDown("Backspace"))).toBe(true);

        for (const type of ["range", "color", "checkbox", "button"])
        {
            focus(new FakeInput(type));
            expect(KeyPressUtil.isEscape(keyDown("Backspace"))).toBe(true);
        }
        focus(new FakeElement());
        expect(KeyPressUtil.isEscape(keyDown("Backspace"))).toBe(true);
    });

    it("is left to a text field that has the keyboard", () => {
        const editable = new FakeElement();
        editable.isContentEditable = true;
        const textFields = [...["text", "search", "email", "password", "number"].map(type => new FakeInput(type)),
            new FakeTextArea(), editable];

        for (const textField of textFields)
        {
            focus(textField);
            expect(KeyPressUtil.isTyping()).toBe(true);
            expect(KeyPressUtil.isEscape(keyDown("Backspace"))).toBe(false);
        }
    });

    it("takes one press of the key by itself", () => {
        for (const more of NOT_PLAIN)
            expect(KeyPressUtil.isEscape(keyDown("Backspace", "Backspace", more))).toBe(false);
    });

    it("leaves Escape itself what it was, held or in a text field", () => {
        expect(KeyPressUtil.isEscape(keyDown("Escape"))).toBe(true);
        expect(KeyPressUtil.isEscape(keyDown("Escape", "Escape", {repeat: true}))).toBe(true);
        focus(new FakeInput("text"));
        expect(KeyPressUtil.isEscape(keyDown("Escape"))).toBe(true);
    });
});

describe("a run of quick Escapes", () => {
    // When each test begins, long after the last press of the one before.
    let start = 0;

    beforeEach(() => {
        start += 1000 * ESCAPE_KEY_DEBOUNCE_MS;
    });

    // A page that ignores what comes too quickly, with the times of the presses heard past that.
    function openPage(touch: boolean = false)
    {
        const page = Object.assign(new EventTarget(), {matchMedia: () => ({matches: touch})});
        vi.stubGlobal("window", page);
        EscapeKeyDebounceUtil.install();
        const heard: number[] = [];
        page.addEventListener("keydown", ev => heard.push(ev.timeStamp));
        // Returns whether the browser was kept from making a close request of it.
        const press = (at: number, more: Partial<KeyboardEvent> = {}): boolean => {
            const ev = new Event("keydown", {cancelable: true});
            for (const [name, value] of Object.entries({key: "Escape", timeStamp: at, ...more}))
                Object.defineProperty(ev, name, {value});
            page.dispatchEvent(ev);
            return ev.defaultPrevented;
        };
        return {heard, press};
    }

    // A run needs a wait for its presses to be quicker than.
    it.skipIf(ESCAPE_KEY_DEBOUNCE_MS < 1)("is heard as its first, however long it goes on, until Escape has been left alone for the whole wait", () => {
        const {heard, press} = openPage();
        const run = Array.from({length: 100}, (_, i) => start + i * (ESCAPE_KEY_DEBOUNCE_MS - 1));
        expect(run.map(at => press(at))).toEqual(run.map((_, i) => i > 0));
        expect(heard).toEqual([start]);

        const next = run[run.length - 1] + ESCAPE_KEY_DEBOUNCE_MS;
        expect(press(next)).toBe(false);
        expect(heard).toEqual([start, next]);
    });

    it("counts one held down as one press, however late it begins to repeat, and the wait from its last repeat", () => {
        const {heard, press} = openPage();
        press(start);
        const lastRepeat = start + 3 * ESCAPE_KEY_DEBOUNCE_MS;
        expect(press(start + 2 * ESCAPE_KEY_DEBOUNCE_MS, {repeat: true})).toBe(true);
        expect(press(lastRepeat, {repeat: true})).toBe(true);
        expect(press(lastRepeat + ESCAPE_KEY_DEBOUNCE_MS - 1)).toBe(true);
        expect(heard).toEqual([start]);
    });

    it("holds back no other key, nor an IME's Escape, nor counts one, nor any on a touch screen", () => {
        const {heard, press} = openPage();
        press(start);
        press(start, {key: "a"});
        press(start, {isComposing: true});
        expect(heard).toEqual([start, start, start]);

        // The press an IME ended a composition with, told again as the page's own.
        const later = start + ESCAPE_KEY_DEBOUNCE_MS;
        press(later, {isComposing: true});
        press(later);
        expect(heard.slice(3)).toEqual([later, later]);

        const touch = openPage(true);
        touch.press(later + 1);
        touch.press(later + 2);
        expect(touch.heard).toEqual([later + 1, later + 2]);
    });
});
