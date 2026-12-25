/** Shortcut keys (see ShortcutKeyUtil, KeyPressUtil). Focus is read through stand-ins for the DOM's own classes. */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import ShortcutKeyUtil from "../../../src/client/ui/util/shortcutKeyUtil";
import KeyPressUtil from "../../../src/client/ui/util/keyPressUtil";
import { FakeElement, FakeInput, FakeTextArea, focus, stubFocus } from "../helpers/focusStub";

function keyDown(key: string, code: string = key, more: Partial<KeyboardEvent> = {}): KeyboardEvent
{
    return {key, code, repeat: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false,
        shiftKey: false, ...more} as KeyboardEvent;
}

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
});

