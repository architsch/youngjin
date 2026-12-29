/**
 * Voice mode in the chat (see ChatVoiceUtil). The browser's recognizer and page are stand-ins, and the module is
 * loaded afresh on each.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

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

    it("counts as typing from the start, for whoever the line is for to wait on it, until the line is sent", async () => {
        const chat = await load();
        const typing = () => chat.observables.chatTypingObservable.peek();
        chat.ChatVoiceUtil.toggle();
        expect(typing()).toBe(true);
        chat.recognizer().hear("follow me");
        expect(typing()).toBe(true);
        chat.target.write("");
        expect(chat.voice()).toBe("on");
        expect(typing()).toBe(false);
        chat.ChatVoiceUtil.toggle();
        chat.ChatVoiceUtil.toggle();
        expect(typing()).toBe(true);
        chat.ChatVoiceUtil.toggle();
        expect(typing()).toBe(false);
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
});

