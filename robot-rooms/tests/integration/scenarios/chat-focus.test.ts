/**
 * Scenario tests: the chat's field keeping the keyboard (see ChatFocusUtil) — taken back where the main pointer
 * is a mouse or trackpad, from nothing or from a control, but never from a field or a frame, nor on a touch screen;
 * let go while a popup or panel is open and taken back once the last closes; Tab kept from moving it, Escape letting
 * it go until Escape or Tab takes it back; and the arrow keys passed through while it holds nothing. Focus is read
 * through stand-ins for the DOM.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import ChatFocusUtil from "../../../src/client/ui/util/chatFocusUtil";
import ClosablePanelUtil from "../../../src/client/ui/util/closablePanelUtil";
import { numOpenPopupsObservable } from "../../../src/client/system/clientObservables";

class FakeElement
{
    isConnected = true;
    isContentEditable = false;
    textContent = "";

    constructor(public tagName: string = "DIV") {}

    focus(): void
    {
        fakeDocument.activeElement = this;
    }
    blur(): void
    {
        if (fakeDocument.activeElement === this)
            fakeDocument.activeElement = fakeDocument.body;
    }
}

const fakeDocument = {body: new FakeElement("BODY"), activeElement: null as FakeElement | null};

function stubDevice(touch: boolean): void
{
    vi.stubGlobal("window", {matchMedia: (query: string) => ({matches: touch && query == "(pointer: coarse)"})});
}

// Its focus and blur reach ChatFocusUtil, as ChatTextInput's handlers pass them on.
function newEditor(): FakeElement
{
    const editor = new FakeElement();
    editor.isContentEditable = true;
    editor.focus = () => {
        fakeDocument.activeElement = editor;
        ChatFocusUtil.onFocus();
    };
    editor.blur = () => {
        if (fakeDocument.activeElement !== editor)
            return;
        fakeDocument.activeElement = fakeDocument.body;
        ChatFocusUtil.onBlur();
    };
    return editor;
}

// A keydown as the window hears it. Returns whether it was kept from doing what the browser does with it.
function press(key: string, more: Partial<KeyboardEvent> = {}): boolean
{
    let prevented = false;
    const ev = {key, isComposing: false, repeat: false, ctrlKey: false, metaKey: false, altKey: false,
        shiftKey: false, preventDefault: () => { prevented = true; }, ...more};
    ChatFocusUtil.onKeyDown(ev as unknown as KeyboardEvent);
    vi.runAllTimers();
    return prevented;
}

// The field as ChatTextInput hands it over, and the browser's moves of the keyboard after it.
function attach(editor: FakeElement): void
{
    ChatFocusUtil.attach(editor as unknown as HTMLElement);
    vi.runAllTimers();
}

function moveFocus(element: FakeElement | null): void
{
    fakeDocument.activeElement = element;
    ChatFocusUtil.onBlur();
    vi.runAllTimers();
}

let attached: FakeElement | undefined;

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("document", fakeDocument);
    fakeDocument.activeElement = fakeDocument.body;
    stubDevice(false);
    attached = newEditor();
});

afterEach(() => {
    if (attached)
        ChatFocusUtil.detach(attached as unknown as HTMLElement);
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe("the chat's field, where the main pointer is a mouse or trackpad", () => {
    it("takes the keyboard as it comes on screen", () => {
        attach(attached!);
        expect(fakeDocument.activeElement).toBe(attached);
    });

    it("takes it back from nothing, or from a control, however the control came to have it", () => {
        attach(attached!);

        moveFocus(fakeDocument.body);
        expect(fakeDocument.activeElement).toBe(attached);

        moveFocus(null);
        expect(fakeDocument.activeElement).toBe(attached);

        moveFocus(new FakeElement("BUTTON"));
        expect(fakeDocument.activeElement).toBe(attached);
    });

    it("leaves it to a field or a frame", () => {
        attach(attached!);
        const otherEditable = new FakeElement();
        otherEditable.isContentEditable = true;
        const keepers = [new FakeElement("INPUT"), new FakeElement("TEXTAREA"), new FakeElement("SELECT"),
            new FakeElement("IFRAME"), otherEditable];

        for (const keeper of keepers)
        {
            moveFocus(keeper);
            expect(fakeDocument.activeElement).toBe(keeper);
        }
    });

    it("lets it go while a popup or a panel is open, and takes it back only once the last of them closes", () => {
        attach(attached!);

        numOpenPopupsObservable.change(n => n + 1);
        expect(fakeDocument.activeElement).toBe(fakeDocument.body);
        const panel = ClosablePanelUtil.register(() => {});
        numOpenPopupsObservable.change(n => n - 1);
        vi.runAllTimers();
        expect(fakeDocument.activeElement).toBe(fakeDocument.body);

        // A click under the panel doesn't bring the field back either.
        moveFocus(fakeDocument.body);
        expect(fakeDocument.activeElement).toBe(fakeDocument.body);

        ClosablePanelUtil.unregister(panel);
        vi.runAllTimers();
        expect(fakeDocument.activeElement).toBe(attached);
    });

    it("takes nothing once it is off screen", () => {
        attach(attached!);
        ChatFocusUtil.detach(attached! as unknown as HTMLElement);
        moveFocus(fakeDocument.body);
        expect(fakeDocument.activeElement).toBe(fakeDocument.body);

        const removed = newEditor();
        removed.isConnected = false;
        attach(removed);
        expect(fakeDocument.activeElement).toBe(fakeDocument.body);
        ChatFocusUtil.detach(removed as unknown as HTMLElement);
    });
});

describe("the chat's field on a touch screen", () => {
    beforeEach(() => {
        stubDevice(true);
    });

    it("never takes the keyboard by itself", () => {
        attach(attached!);
        expect(fakeDocument.activeElement).toBe(fakeDocument.body);
        moveFocus(fakeDocument.body);
        expect(fakeDocument.activeElement).toBe(fakeDocument.body);
    });

    it("keeps the keyboard a tap gave it, a popup opening or not", () => {
        attach(attached!);
        attached!.focus();

        numOpenPopupsObservable.change(n => n + 1);
        expect(fakeDocument.activeElement).toBe(attached);
        numOpenPopupsObservable.change(n => n - 1);
        vi.runAllTimers();
        expect(fakeDocument.activeElement).toBe(attached);
    });
});

describe("the arrow keys, while the chat's field has the keyboard", () => {
    it("pass through to walking while it holds nothing, and not once it holds something", () => {
        attach(attached!);
        expect(ChatFocusUtil.passesArrowKeys()).toBe(true);

        attached!.textContent = "h";
        expect(ChatFocusUtil.passesArrowKeys()).toBe(false);
        // A single space is still something to move through.
        attached!.textContent = " ";
        expect(ChatFocusUtil.passesArrowKeys()).toBe(false);
    });

    it("are no business of the field while it hasn't the keyboard", () => {
        stubDevice(true);
        attach(attached!);
        expect(ChatFocusUtil.passesArrowKeys()).toBe(false);
    });
});

describe("Tab and Escape, where the main pointer is a mouse or trackpad", () => {
    it("Tab never moves the keyboard from the field, forward or back", () => {
        attach(attached!);
        expect(press("Tab")).toBe(true);
        expect(fakeDocument.activeElement).toBe(attached);
        expect(press("Tab", {shiftKey: true})).toBe(true);
        expect(fakeDocument.activeElement).toBe(attached);
    });

    it("Escape lets it go, and only Escape, Tab or a click on it takes it back", () => {
        attach(attached!);

        expect(press("Escape")).toBe(true);
        expect(fakeDocument.activeElement).toBe(fakeDocument.body);
        moveFocus(fakeDocument.body);
        expect(fakeDocument.activeElement).toBe(fakeDocument.body);
        const button = new FakeElement("BUTTON");
        moveFocus(button);
        expect(fakeDocument.activeElement).toBe(button);

        expect(press("Escape")).toBe(true);
        expect(fakeDocument.activeElement).toBe(attached);

        press("Escape");
        expect(press("Tab")).toBe(true);
        expect(fakeDocument.activeElement).toBe(attached);

        // Taken back by a click, it is held as before.
        press("Escape");
        attached!.focus();
        moveFocus(fakeDocument.body);
        expect(fakeDocument.activeElement).toBe(attached);
    });

    it("lets go only once for an Escape held down", () => {
        attach(attached!);
        press("Escape");
        expect(press("Escape", {repeat: true})).toBe(false);
        expect(fakeDocument.activeElement).toBe(fakeDocument.body);
    });

    it("Tab takes it back from a control, but leaves a field or a frame its keys", () => {
        attach(attached!);
        press("Escape");
        moveFocus(new FakeElement("BUTTON"));
        expect(press("Tab")).toBe(true);
        expect(fakeDocument.activeElement).toBe(attached);

        const otherEditable = new FakeElement();
        otherEditable.isContentEditable = true;
        for (const keeper of [new FakeElement("INPUT"), new FakeElement("IFRAME"), otherEditable])
        {
            moveFocus(keeper);
            expect(press("Tab")).toBe(false);
            expect(press("Escape")).toBe(false);
            expect(fakeDocument.activeElement).toBe(keeper);
        }
    });

    it("leaves to the browser keys being composed, chords, and keys under a popup or panel", () => {
        attach(attached!);
        expect(press("Tab", {isComposing: true})).toBe(false);
        expect(press("Escape", {isComposing: true})).toBe(false);
        expect(press("Tab", {ctrlKey: true})).toBe(false);
        expect(press("Escape", {altKey: true})).toBe(false);
        expect(fakeDocument.activeElement).toBe(attached);

        numOpenPopupsObservable.change(n => n + 1);
        expect(press("Tab")).toBe(false);
        expect(press("Escape")).toBe(false);
        expect(fakeDocument.activeElement).toBe(fakeDocument.body);
        numOpenPopupsObservable.change(n => n - 1);
        vi.runAllTimers();
    });

    it("is held again once the next popup or panel closes", () => {
        attach(attached!);
        press("Escape");

        numOpenPopupsObservable.change(n => n + 1);
        numOpenPopupsObservable.change(n => n - 1);
        vi.runAllTimers();
        expect(fakeDocument.activeElement).toBe(attached);
    });

    it("is held again as a field comes back on screen, the one before let go or not", () => {
        attach(attached!);
        press("Escape");
        ChatFocusUtil.detach(attached! as unknown as HTMLElement);

        attached = newEditor();
        attach(attached);
        expect(fakeDocument.activeElement).toBe(attached);
    });
});

describe("Tab and Escape on a touch screen", () => {
    beforeEach(() => {
        stubDevice(true);
    });

    it("leave Tab to the browser, and let Escape and Enter take the keyboard from the field", () => {
        attach(attached!);
        attached!.focus();
        expect(press("Tab")).toBe(false);
        expect(fakeDocument.activeElement).toBe(attached);

        expect(press("Escape")).toBe(false);
        expect(fakeDocument.activeElement).toBe(fakeDocument.body);

        attached!.focus();
        press("Enter");
        expect(fakeDocument.activeElement).toBe(fakeDocument.body);
    });
});
