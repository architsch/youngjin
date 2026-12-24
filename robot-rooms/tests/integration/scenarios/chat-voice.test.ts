/**
 * Scenario tests: voice mode in the chat (see ChatVoiceUtil) — left out where the browser can't recognize speech; what
 * is said written into the field after what it holds, as it is recognized and corrected, the field given the keyboard
 * with it, a line begun anew once the field is sent or typed into, and cut where a message would show too much; on
 * across the sessions a browser ends, until pressed again, silent a while, ended at once too often, refused, or covered
 * by a popup, a panel or another tab, and never on under a popup or without its field; and the field scrolled to the end
 * of what is said, whatever its width comes to (see ChatInputEditUtil).
 * The browser's recognizer and page are stand-ins, and the module is loaded afresh on each.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { OBJECT_MESSAGE_MAX_LENGTH } from "../../../src/shared/system/sharedConstants";
import MessageLinkUtil from "../../../src/shared/object/util/messageLinkUtil";
import ChatInputEditUtil from "../../../src/client/ui/util/chatInputEditUtil";
import { VOICE_IDLE_MS, VOICE_MAX_QUICK_ENDS, VOICE_QUICK_END_MS } from "../../../src/client/ui/util/chatVoiceUtil";

const LANGUAGE = "fr-FR";

class FakeRecognizer
{
    static made: FakeRecognizer[] = [];
    static failToStart = false;

    lang = "";
    continuous = false;
    interimResults = false;
    onresult: ((event: {results: {transcript: string}[][]}) => void) | null = null;
    onerror: ((event: {error: string}) => void) | null = null;
    onend: (() => void) | null = null;
    starts = 0;
    aborted = false;

    constructor()
    {
        FakeRecognizer.made.push(this);
    }
    start(): void
    {
        if (FakeRecognizer.failToStart)
            throw new Error("InvalidStateError");
        ++this.starts;
    }
    abort(): void
    {
        this.aborted = true;
    }
    // All the browser has recognized of the session so far, each result its best guess.
    hear(...transcripts: string[]): void
    {
        this.onresult?.({results: transcripts.map(transcript => [{transcript}])});
    }
    end(): void
    {
        this.onend?.();
    }
    fail(error: string): void
    {
        this.onerror?.({error});
    }
}

const page = {
    hidden: false,
    listeners: [] as (() => void)[],
    addEventListener(type: string, listener: () => void): void
    {
        if (type == "visibilitychange")
            page.listeners.push(listener);
    },
};

type Browser = "standard" | "prefixed" | "none" | "brave";

// The module as a page loads it in such a browser, with the chat's field attached: the field changed by voice is
// reported as ChatTextInput reports it, once drawn.
async function load(browser: Browser = "standard")
{
    vi.resetModules();
    FakeRecognizer.made = [];
    FakeRecognizer.failToStart = false;
    page.hidden = false;
    page.listeners = [];
    vi.stubGlobal("document", page);
    vi.stubGlobal("navigator", (browser == "brave") ? {language: LANGUAGE, brave: {}} : {language: LANGUAGE});
    vi.stubGlobal("window", (browser == "none") ? {}
        : (browser == "prefixed") ? {webkitSpeechRecognition: FakeRecognizer} : {SpeechRecognition: FakeRecognizer});
    const ChatVoiceUtil = (await import("../../../src/client/ui/util/chatVoiceUtil")).default;
    const ChatTypingUtil = (await import("../../../src/client/ui/util/chatTypingUtil")).default;
    const observables = await import("../../../src/client/system/clientObservables");
    let field = "";
    const target = {
        read: () => field,
        write: (message: string) => {
            field = message;
            ChatTypingUtil.change(message);
        },
        focus: vi.fn(),
    };
    ChatVoiceUtil.attach(target);
    return {
        ChatVoiceUtil,
        observables,
        target,
        field: () => field,
        // The field changed some other way: typed into, or sent and emptied.
        type: (text: string) => { field = text; },
        voice: () => observables.chatVoiceObservable.peek(),
        recognizer: () => FakeRecognizer.made.at(-1)!,
    };
}

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe("voice mode in the chat", () => {
    it("is left out where the browser can't recognize speech, as in Brave, which has the interface alone", async () => {
        for (const browser of ["none", "brave"] as const)
        {
            const chat = await load(browser);
            expect(chat.voice(), browser).toBe("unavailable");
            chat.ChatVoiceUtil.toggle();
            expect(chat.voice(), browser).toBe("unavailable");
            expect(FakeRecognizer.made, browser).toEqual([]);
        }
        for (const browser of ["standard", "prefixed"] as const)
            expect((await load(browser)).voice(), browser).toBe("off");
    });

    it("listens once pressed, in the browser's language, for words as they come, until pressed again", async () => {
        const chat = await load();
        chat.ChatVoiceUtil.toggle();
        expect(chat.voice()).toBe("on");
        const recognizer = chat.recognizer();
        expect({lang: recognizer.lang, continuous: recognizer.continuous, interimResults: recognizer.interimResults,
            starts: recognizer.starts}).toEqual({lang: LANGUAGE, continuous: true, interimResults: true, starts: 1});
        chat.ChatVoiceUtil.toggle();
        expect(chat.voice()).toBe("off");
        expect(recognizer.aborted).toBe(true);
        chat.ChatVoiceUtil.toggle();
        expect(chat.voice()).toBe("on");
        expect(FakeRecognizer.made).toHaveLength(2);
    });

    it("writes what is said after what the field holds, as it is recognized and corrected", async () => {
        const chat = await load();
        chat.type("Hi");
        chat.ChatVoiceUtil.toggle();
        const recognizer = chat.recognizer();
        recognizer.hear("  ");
        expect(chat.field()).toBe("Hi");
        recognizer.hear("hello");
        expect(chat.field()).toBe("Hi hello");
        recognizer.hear("hello there");
        expect(chat.field()).toBe("Hi hello there");
        recognizer.hear("hello there", " how  are you ");
        expect(chat.field()).toBe("Hi hello there how are you");
        // Spaced from what the field holds only where it ends in none.
        for (const [held, written] of [["", "hello"], ["Hi ", "Hi hello"]])
        {
            const fresh = await load();
            fresh.type(held);
            fresh.ChatVoiceUtil.toggle();
            fresh.recognizer().hear("hello");
            expect(fresh.field(), held).toBe(written);
        }
    });

    it("gives the field the keyboard as it starts and with whatever it writes there, and at no other time", async () => {
        const chat = await load();
        chat.ChatVoiceUtil.toggle();
        expect(chat.target.focus).toHaveBeenCalledTimes(1);
        const recognizer = chat.recognizer();
        recognizer.hear("  ");
        expect(chat.target.focus).toHaveBeenCalledTimes(1);
        recognizer.hear("hello");
        expect(chat.target.focus).toHaveBeenCalledTimes(2);
        recognizer.hear("hello there");
        expect(chat.target.focus).toHaveBeenCalledTimes(3);
        chat.ChatVoiceUtil.toggle();
        expect(chat.target.focus).toHaveBeenCalledTimes(3);
    });

    it("begins anew once the field is sent or typed into, what was being said then going with it", async () => {
        const chat = await load();
        chat.ChatVoiceUtil.toggle();
        const recognizer = chat.recognizer();
        recognizer.hear("hello");
        chat.type("");
        recognizer.hear("hello there");
        expect(chat.field()).toBe("");
        recognizer.hear("hello there", "how are you");
        expect(chat.field()).toBe("how are you");
        chat.type("how are you!");
        recognizer.hear("hello there", "how are you doing");
        expect(chat.field()).toBe("how are you!");
        recognizer.hear("hello there", "how are you doing", "fine");
        expect(chat.field()).toBe("how are you! fine");
        expect(chat.voice()).toBe("on");
    });

    it("says nothing twice where a browser repeats in each result the words before it, as Chrome on Android does",
        async () => {
        const chat = await load();
        chat.ChatVoiceUtil.toggle();
        chat.recognizer().hear("one", "one two", "One two three");
        expect(chat.field()).toBe("One two three");
    });

    it.skipIf(OBJECT_MESSAGE_MAX_LENGTH < 7)("stops once the field holds all a message may show, a link counting as its "
        + "label, and cuts the words past it", async () => {
        const link = `<link href="https://thingspool.net/${"a".repeat(OBJECT_MESSAGE_MAX_LENGTH)}">x</link>`;
        for (const held of ["x".repeat(OBJECT_MESSAGE_MAX_LENGTH - 5), `${link} ${"x".repeat(OBJECT_MESSAGE_MAX_LENGTH - 7)}`])
        {
            expect(MessageLinkUtil.getVisibleLength(held)).toBe(OBJECT_MESSAGE_MAX_LENGTH - 5);
            const chat = await load();
            chat.type(held);
            chat.ChatVoiceUtil.toggle();
            chat.recognizer().hear("hello world");
            expect(chat.field()).toBe(`${held} hell`);
            expect(MessageLinkUtil.getVisibleLength(chat.field())).toBe(OBJECT_MESSAGE_MAX_LENGTH);
            expect(chat.voice()).toBe("off");
            expect(chat.recognizer().aborted).toBe(true);
        }
    });

    it("goes on through the sessions the browser ends, each after what the field holds by then", async () => {
        const chat = await load();
        chat.ChatVoiceUtil.toggle();
        const recognizer = chat.recognizer();
        recognizer.hear("hello");
        recognizer.end();
        expect(chat.voice()).toBe("on");
        expect(recognizer.starts).toBe(2);
        recognizer.hear("again");
        expect(chat.field()).toBe("hello again");
    });

    it("gives up once the browser ends so many sessions in a row at once, having heard nothing", async () => {
        const chat = await load();
        chat.ChatVoiceUtil.toggle();
        const recognizer = chat.recognizer();
        for (let i = 1; i < VOICE_MAX_QUICK_ENDS; ++i)
            recognizer.end();
        expect(chat.voice()).toBe("on");
        // One that heard something breaks the row.
        recognizer.hear("hi");
        recognizer.end();
        for (let i = 1; i < VOICE_MAX_QUICK_ENDS; ++i)
            recognizer.end();
        expect(chat.voice()).toBe("on");
        recognizer.end();
        expect(chat.voice()).toBe("off");
        expect(recognizer.aborted).toBe(true);
        expect(recognizer.starts).toBe(2 * VOICE_MAX_QUICK_ENDS);
    });

    it.skipIf(VOICE_MAX_QUICK_ENDS * VOICE_QUICK_END_MS >= VOICE_IDLE_MS)("counts no silent session that went on a while "
        + "as ended at once", async () => {
        const chat = await load();
        chat.ChatVoiceUtil.toggle();
        const recognizer = chat.recognizer();
        for (let i = 0; i < VOICE_MAX_QUICK_ENDS; ++i)
        {
            vi.advanceTimersByTime(VOICE_QUICK_END_MS);
            recognizer.end();
        }
        expect(chat.voice()).toBe("on");
        expect(recognizer.starts).toBe(VOICE_MAX_QUICK_ENDS + 1);
    });

    it("stops once it has heard nothing for a while, the while begun anew by every word", async () => {
        const chat = await load();
        chat.ChatVoiceUtil.toggle();
        const recognizer = chat.recognizer();
        vi.advanceTimersByTime(VOICE_IDLE_MS - 1);
        recognizer.hear("hello");
        vi.advanceTimersByTime(VOICE_IDLE_MS - 1);
        expect(chat.voice()).toBe("on");
        vi.advanceTimersByTime(1);
        expect(chat.voice()).toBe("off");
        expect(recognizer.aborted).toBe(true);
        expect(chat.field()).toBe("hello");
    });

    it("says why the browser refused, and is left out where it never once worked, but for the user's own refusal",
        async () => {
        for (const error of ["audio-capture", "service-not-allowed", "network", "language-not-supported"])
        {
            const chat = await load();
            chat.ChatVoiceUtil.toggle();
            chat.recognizer().fail(error);
            expect(chat.voice(), error).toBe("unavailable");
            expect(chat.recognizer().aborted, error).toBe(true);
            expect(chat.observables.notificationMessageObservable.peek(), error).toEqual(expect.any(String));
        }
        // Refused by the user, who may allow it and press again.
        const refused = await load();
        refused.ChatVoiceUtil.toggle();
        refused.recognizer().fail("not-allowed");
        expect(refused.voice()).toBe("off");
        expect(refused.observables.notificationMessageObservable.peek()).toEqual(expect.any(String));
        // Having worked once, it may again.
        const worked = await load();
        worked.ChatVoiceUtil.toggle();
        worked.recognizer().hear("hello");
        worked.recognizer().fail("network");
        expect(worked.voice()).toBe("off");
        expect(worked.observables.notificationMessageObservable.peek()).toEqual(expect.any(String));
        worked.ChatVoiceUtil.toggle();
        expect(worked.voice()).toBe("on");
        // What only ends a session is no failure.
        const ended = await load();
        ended.ChatVoiceUtil.toggle();
        ended.recognizer().fail("no-speech");
        ended.recognizer().fail("aborted");
        expect(ended.voice()).toBe("on");
        expect(ended.observables.notificationMessageObservable.peek()).toBeNull();
    });

    it("shows the user typing while it listens and has written something, and no longer once it stops", async () => {
        const chat = await load();
        chat.ChatVoiceUtil.toggle();
        expect(chat.observables.chatTypingObservable.peek()).toBe(false);
        chat.recognizer().hear("hello");
        expect(chat.observables.chatTypingObservable.peek()).toBe(true);
        chat.ChatVoiceUtil.toggle();
        expect(chat.observables.chatTypingObservable.peek()).toBe(false);
    });

    it("stops as a popup or a panel opens, or the page is hidden", async () => {
        for (const cover of ["popup", "panel", "hidden page"] as const)
        {
            const chat = await load();
            chat.ChatVoiceUtil.toggle();
            if (cover == "popup")
                chat.observables.numOpenPopupsObservable.set(1);
            else if (cover == "panel")
                chat.observables.numOpenPanelsObservable.set(1);
            else
            {
                page.hidden = true;
                page.listeners.forEach(listener => listener());
            }
            expect(chat.voice(), cover).toBe("off");
            expect(chat.recognizer().aborted, cover).toBe(true);
        }
    });

    it("hears nothing more from a recognizer it let go of", async () => {
        const chat = await load();
        chat.ChatVoiceUtil.toggle();
        const recognizer = chat.recognizer();
        chat.ChatVoiceUtil.toggle();
        recognizer.hear("hello");
        recognizer.end();
        recognizer.fail("network");
        expect(chat.field()).toBe("");
        expect(recognizer.starts).toBe(1);
        expect(chat.voice()).toBe("off");
        expect(chat.observables.notificationMessageObservable.peek()).toBeNull();
    });

    it("stops with its field gone, but for another field's going", async () => {
        const chat = await load();
        chat.ChatVoiceUtil.toggle();
        chat.ChatVoiceUtil.detach({read: () => "", write: () => {}, focus: () => {}});
        expect(chat.voice()).toBe("on");
        chat.ChatVoiceUtil.detach(chat.target);
        expect(chat.voice()).toBe("off");
        expect(chat.recognizer().aborted).toBe(true);
    });

    it("stays off while a popup is open or its field is gone, and after that too, until pressed again", async () => {
        for (const cause of ["popup", "field gone"] as const)
        {
            const chat = await load();
            const {ChatVoiceUtil, target} = chat;
            const popups = chat.observables.numOpenPopupsObservable;
            const [begin, end] = (cause == "popup")
                ? [() => popups.set(1), () => popups.set(0)]
                : [() => ChatVoiceUtil.detach(target), () => ChatVoiceUtil.attach(target)];
            ChatVoiceUtil.toggle();
            begin();
            ChatVoiceUtil.toggle();
            expect(chat.voice(), cause).toBe("off");
            end();
            expect(chat.voice(), cause).toBe("off");
            expect(FakeRecognizer.made, cause).toHaveLength(1);
            ChatVoiceUtil.toggle();
            expect(chat.voice(), cause).toBe("on");
        }
    });

    it("turns off again where the browser won't start listening", async () => {
        const chat = await load();
        FakeRecognizer.failToStart = true;
        chat.ChatVoiceUtil.toggle();
        expect(chat.voice()).toBe("off");
    });
});

describe("the end of the line in the chat's field", () => {
    const CHARACTER_WIDTH = 10;
    const WIDE = 100 * CHARACTER_WIDTH;
    const NARROW = 50 * CHARACTER_WIDTH;

    // The field as a browser lays it out: one line, scrolled no farther than its end.
    class FakeEditor
    {
        clientWidth = WIDE;
        private lineWidth = 0;
        private scrolledTo = 0;

        get scrollWidth(): number
        {
            return Math.max(this.lineWidth, this.clientWidth);
        }
        get scrollLeft(): number
        {
            return Math.min(this.scrolledTo, this.scrollWidth - this.clientWidth);
        }
        set scrollLeft(value: number)
        {
            this.scrolledTo = value;
            this.scrolledTo = this.scrollLeft;
        }
        replaceChildren(...nodes: {data: string}[]): void
        {
            this.lineWidth = CHARACTER_WIDTH * nodes.reduce((length, node) => length + node.data.length, 0);
        }
    }

    let editor: FakeEditor;
    let onResize: (() => void) | undefined;

    const show = (length: number) => ChatInputEditUtil.show(editor as unknown as HTMLElement, "a".repeat(length));
    const resize = (width: number) => {
        editor.clientWidth = width;
        onResize?.();
    };
    const endInView = () => editor.scrollLeft + editor.clientWidth == editor.scrollWidth;

    beforeEach(() => {
        editor = new FakeEditor();
        vi.stubGlobal("document", {createTextNode: (data: string) => ({data})});
        vi.stubGlobal("ResizeObserver", class {
            constructor(callback: () => void) { onResize = callback; }
            observe(): void {}
            disconnect(): void { onResize = undefined; }
        });
    });

    it("comes into view with all that is written into it, once that is longer than the field is wide", () => {
        show(90);
        expect(editor.scrollLeft).toBe(0);
        for (const length of [110, 160, 130])
        {
            show(length);
            expect(editor.scrollLeft).toBeGreaterThan(0);
            expect(endInView()).toBe(true);
        }
        show(0);
        expect(editor.scrollLeft).toBe(0);
    });

    it("stays in view as the field narrows and widens, even where the line fitted it before", () => {
        ChatInputEditUtil.keepEndInView(editor as unknown as HTMLElement);
        for (const length of [160, 80])
        {
            show(length);
            for (const width of [NARROW, WIDE, NARROW])
            {
                resize(width);
                expect(endInView()).toBe(true);
            }
            resize(WIDE);
        }
    });

    it("isn't brought into view by that where another part of the line is, nor once the field is gone", () => {
        const stop = ChatInputEditUtil.keepEndInView(editor as unknown as HTMLElement);
        show(160);
        editor.scrollLeft = 0;
        resize(NARROW);
        expect(editor.scrollLeft).toBe(0);
        resize(WIDE);
        expect(editor.scrollLeft).toBe(0);

        show(160);
        stop();
        resize(NARROW);
        expect(endInView()).toBe(false);
    });
});
