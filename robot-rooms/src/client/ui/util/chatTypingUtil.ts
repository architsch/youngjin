import { chatTypingObservable } from "../../system/clientObservables";

// Typing stops this long after the field last changed, so that a line left half written isn't being typed for good.
const TYPING_IDLE_MS = 5_000;

const state = {focused: false, listening: false, aboutToSpeak: false, written: false, changedAt: -Infinity,
    timer: undefined as ReturnType<typeof setTimeout> | undefined};

// Whether the user is typing a line in the chat (chatTypingObservable): its field focused or its microphone listening,
// something written in it, and changed lately. Turning the microphone on counts as such a change, with nothing written
// yet. Their player shows it meanwhile (see PlayerActivityUtil), and so does the field (see ChatTextInput), and the
// helper or pet the line would be for stands waiting on them (see HelperBehaviorUtil.waitFor, PetBehaviorUtil.waitFor).
const ChatTypingUtil =
{
    // The field taken, or left.
    focus: (focused: boolean): void =>
    {
        state.focused = focused;
        refresh();
    },
    // The microphone on or off (see ChatVoiceUtil), which writes into the field without taking it on a touch screen.
    listen: (listening: boolean): void =>
    {
        state.listening = listening;
        state.aboutToSpeak = listening;
        if (listening)
            state.changedAt = Date.now();
        refresh();
    },
    // What the field holds as it changes, as typed (an IME composition included) or cleared once sent. The microphone
    // still on after a line is sent holds nobody, so that whoever it was for is free to do what it asked.
    change: (text: string): void =>
    {
        state.aboutToSpeak = false;
        state.written = text.trim().length > 0;
        state.changedAt = Date.now();
        refresh();
    },
}

function refresh(): void
{
    clearTimeout(state.timer);
    const idle = Date.now() - state.changedAt;
    const typing = (state.focused || state.listening) && (state.written || state.aboutToSpeak) && idle < TYPING_IDLE_MS;
    if (typing)
        state.timer = setTimeout(refresh, TYPING_IDLE_MS - idle);
    if (typing != chatTypingObservable.peek())
        chatTypingObservable.set(typing);
}

export default ChatTypingUtil;
