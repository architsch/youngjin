import { chatVoiceObservable, notificationMessageObservable, numOpenPanelsObservable, numOpenPopupsObservable }
    from "../../system/clientObservables";
import { OBJECT_MESSAGE_MAX_LENGTH } from "../../../shared/system/sharedConstants";
import MessageLinkUtil from "../../../shared/object/util/messageLinkUtil";
import SpeechRecognizer from "../types/speechRecognizer";
import ChatVoiceTarget from "../types/chatVoiceTarget";
import ChatTypingUtil from "./chatTypingUtil";

// Voice mode ends this long after it last heard a word, so that a microphone forgotten on stops listening.
export const VOICE_IDLE_MS = 20_000;
// A session the browser ends this soon having heard nothing failed to start; after so many in a row voice mode gives up
// rather than start them over and over.
export const VOICE_QUICK_END_MS = 1_000;
export const VOICE_MAX_QUICK_ENDS = 3;

// The browser's failures that trying again at once would only repeat, and what the user is told of each. Any other
// ("no-speech", "aborted") just ends the session.
const FAILURE_MESSAGES: {[error: string]: string} = {
    "not-allowed": "Voice typing needs the microphone, which this browser blocks for this site.",
    "audio-capture": "Voice typing found no microphone.",
    "service-not-allowed": "Voice typing isn't available in this browser.",
    "network": "Voice typing couldn't reach this browser's speech service.",
    "language-not-supported": "Voice typing doesn't know this browser's language.",
};

const state = {
    target: undefined as ChatVoiceTarget | undefined,
    recognizer: undefined as SpeechRecognizer | undefined,
    // The session's words from result firstResult on go after base, what the field held as they began.
    base: "",
    firstResult: 0,
    // The session's results so far, and what voice mode last wrote: the field holding anything else has been changed
    // some other way since (typed in, sent, emptied).
    resultCount: 0,
    written: "",
    sessionStartedAt: 0,
    sessionHeard: false,
    // Words heard at all since the page loaded.
    everHeard: false,
    quickEnds: 0,
    idleTimer: undefined as ReturnType<typeof setTimeout> | undefined,
};

// Speaking into the chat by the browser's own speech recognition (see ChatVoiceButton): while voice mode is on, what is
// said goes into the field as it is recognized, after what it holds, for the user to send as if typed, and the field is
// given the keyboard with it, where no on-screen one would rise (see ChatFocusUtil). It goes on across lines sent and
// sessions the browser ends, until the microphone or Escape is pressed, the field is full, nothing is heard for a while,
// or the field goes or is covered; and it is never on without the field on screen, or under a popup.
const ChatVoiceUtil =
{
    attach: (target: ChatVoiceTarget): void =>
    {
        state.target = target;
    },
    detach: (target: ChatVoiceTarget): void =>
    {
        if (state.target !== target)
            return;
        stop();
        state.target = undefined;
    },
    toggle: (): void =>
    {
        if (chatVoiceObservable.peek() == "on")
            stop();
        else
            start();
    },
    stop: (): void =>
    {
        stop();
    },
}

function start(): void
{
    const Recognizer = getRecognizerClass();
    if (Recognizer == undefined || state.target == undefined || numOpenPopupsObservable.peek() > 0
        || chatVoiceObservable.peek() != "off")
        return;
    const recognizer = new Recognizer();
    recognizer.lang = navigator.language;
    recognizer.continuous = true;
    recognizer.interimResults = true;
    // A recognizer let go of (see stop) may still report: it is no longer heard.
    recognizer.onresult = (event) => {
        if (recognizer === state.recognizer)
            hear(event.results);
    };
    recognizer.onerror = (event) => {
        if (recognizer === state.recognizer)
            fail(event.error);
    };
    recognizer.onend = () => {
        if (recognizer === state.recognizer)
            endSession();
    };
    state.recognizer = recognizer;
    state.quickEnds = 0;
    chatVoiceObservable.set("on");
    state.target.focus();
    ChatTypingUtil.listen(true);
    restartIdleTimer();
    beginSession();
}

function beginSession(): void
{
    state.base = state.target!.read();
    state.written = state.base;
    state.firstResult = 0;
    state.resultCount = 0;
    state.sessionStartedAt = Date.now();
    state.sessionHeard = false;
    try
    {
        state.recognizer!.start();
    }
    catch
    {
        stop();
    }
}

function hear(results: ArrayLike<ArrayLike<{transcript: string}>>): void
{
    const target = state.target!;
    const held = target.read();
    if (held !== state.written)
    {
        // What was said before the change went with it (sent, or typed over), even a result still being recognized.
        state.base = held;
        state.written = held;
        state.firstResult = state.resultCount;
    }
    state.resultCount = results.length;
    const words = Array.from(joinTranscripts(results, state.firstResult));
    if (words.length == 0)
        return;
    state.sessionHeard = true;
    state.everHeard = true;
    restartIdleTimer();
    const separator = (state.base.length > 0 && !/\s$/.test(state.base)) ? " " : "";
    const room = OBJECT_MESSAGE_MAX_LENGTH - MessageLinkUtil.getVisibleLength(state.base + separator);
    if (room > 0)
    {
        state.written = state.base + separator + words.slice(0, room).join("");
        target.write(state.written);
        target.focus();
    }
    if (words.length >= room)
        stop();
}

// Each result's words after those before it, though some browsers (Chrome on Android) repeat those in each.
function joinTranscripts(results: ArrayLike<ArrayLike<{transcript: string}>>, from: number): string
{
    let said = "";
    for (let i = from; i < results.length; ++i)
    {
        const transcript = (results[i][0]?.transcript ?? "").replace(/\s+/g, " ").trim();
        if (transcript.length == 0)
            continue;
        if (said.length > 0 && !transcript.toLowerCase().startsWith(said.toLowerCase()))
            said += " " + transcript;
        else
            said = transcript;
    }
    return said;
}

function fail(error: string): void
{
    const message = FAILURE_MESSAGES[error];
    if (message == undefined)
        return;
    stop();
    // Left out where it never once worked, but for the user's own refusal, which they may take back.
    if (!state.everHeard && error != "not-allowed")
        chatVoiceObservable.set("unavailable");
    notificationMessageObservable.set(message);
}

function endSession(): void
{
    const quick = !state.sessionHeard && Date.now() - state.sessionStartedAt < VOICE_QUICK_END_MS;
    state.quickEnds = quick ? state.quickEnds + 1 : 0;
    if (state.quickEnds >= VOICE_MAX_QUICK_ENDS)
        stop();
    else
        beginSession();
}

function stop(): void
{
    if (chatVoiceObservable.peek() != "on")
        return;
    const recognizer = state.recognizer;
    state.recognizer = undefined;
    clearTimeout(state.idleTimer);
    chatVoiceObservable.set("off");
    ChatTypingUtil.listen(false);
    recognizer?.abort();
}

function restartIdleTimer(): void
{
    clearTimeout(state.idleTimer);
    state.idleTimer = setTimeout(stop, VOICE_IDLE_MS);
}

// The browser's speech recognition, if it has one that works: Brave keeps the interface but not the service behind it.
function getRecognizerClass(): (new () => SpeechRecognizer) | undefined
{
    if (typeof window == "undefined" || (navigator as any).brave != undefined)
        return undefined;
    const scope = window as any;
    return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

chatVoiceObservable.set(getRecognizerClass() ? "off" : "unavailable");
numOpenPopupsObservable.addListener("chatVoiceUtil", (count: number) => {
    if (count > 0)
        stop();
});
numOpenPanelsObservable.addListener("chatVoiceUtil", (count: number) => {
    if (count > 0)
        stop();
});
if (typeof document != "undefined")
{
    document.addEventListener("visibilitychange", () => {
        if (document.hidden)
            stop();
    });
}

export default ChatVoiceUtil;
