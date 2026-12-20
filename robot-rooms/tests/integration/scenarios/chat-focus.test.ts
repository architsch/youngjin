/**
 * Scenario tests: the chat's field keeping the keyboard (see ChatFocusUtil) — taken back where the main pointer
 * is a mouse or trackpad, after a click on nothing or on a control, but never from a field, a frame or a control
 * Tab went to, nor on a touch screen; let go while a popup or panel is open and taken back once the last closes;
 * and the arrow keys passed through while it holds nothing. Focus is read through stand-ins for the DOM.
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

    // focusVisible: whether the keyboard brought focus here, as Tab does.
    constructor(public tagName: string = "DIV", private focusVisible: boolean = false) {}

    matches(selector: string): boolean
    {
        return selector == ":focus-visible" && this.focusVisible;
    }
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

function newEditor(): FakeElement
{
    const editor = new FakeElement();
    editor.isContentEditable = true;
    return editor;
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

    it("takes it back after a click on nothing, or on a control that a click focused", () => {
        attach(attached!);

        moveFocus(fakeDocument.body);
        expect(fakeDocument.activeElement).toBe(attached);

        moveFocus(null);
        expect(fakeDocument.activeElement).toBe(attached);

        moveFocus(new FakeElement("BUTTON"));
        expect(fakeDocument.activeElement).toBe(attached);
    });

    it("leaves it to a field, a frame, or a control the keyboard went to", () => {
        attach(attached!);
        const otherEditable = new FakeElement();
        otherEditable.isContentEditable = true;
        const keepers = [new FakeElement("INPUT"), new FakeElement("TEXTAREA"), new FakeElement("SELECT"),
            new FakeElement("IFRAME"), otherEditable, new FakeElement("BUTTON", true)];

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
