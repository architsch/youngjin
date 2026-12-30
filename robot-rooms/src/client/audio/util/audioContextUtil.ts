// The inputs that let a page make sound: the HTML standard's activation-triggering events, and touchend for older Safari.
export const AUDIO_UNLOCKING_EVENT_TYPES = ["pointerdown", "pointerup", "keydown", "touchend", "click"];
// Far too quiet to hear, but no silence (see refreshWaker).
const WAKER_LEVEL = 0.00001;

let context: AudioContext | undefined;
// On a page with alarms, the context they play in, and what keeps the sound device awake for them.
let alarmContext: AudioContext | undefined;
let waker: ConstantSourceNode | undefined;
let hasAlarms = false;
let onCreated: ((context: AudioContext) => void) | undefined;
// Whether the user has let the page make sound, by an input or by having used the page before it was made.
let unlocked = false;

// The page's one AudioContext, made at once on a page the user has already used and else at their first input: a browser
// keeps a page silent until then, and warns of a context made sooner. It is suspended while the page is hidden, where no
// frame runs to keep what is heard in step with the room. Alarms, heard there all the same, have another of their own,
// which goes on.
const AudioContextUtil =
{
    install: (withAlarms: boolean, onContextCreated: (context: AudioContext) => void): void =>
    {
        if (onCreated != undefined)
            return;
        hasAlarms = withAlarms;
        onCreated = onContextCreated;
        for (const type of AUDIO_UNLOCKING_EVENT_TYPES)
            window.addEventListener(type, onInput, {capture: true, passive: true});
        document.addEventListener("visibilitychange", onVisibilityChange);
        if (navigator.userActivation?.hasBeenActive)
            createContext();
    },
    get: (): AudioContext | undefined =>
    {
        return context;
    },
    // Whether a sound started now is heard now, rather than saved up for later: not before the user's first input, nor
    // while the page is hidden.
    isAudible: (): boolean =>
    {
        return context != undefined && unlocked && document.visibilityState == "visible";
    },
    // The context alarms play in, while one started now is heard now.
    getAlarmContext: (): AudioContext | undefined =>
    {
        return (alarmContext?.state == "running") ? alarmContext : undefined;
    },
}

function createContext(): void
{
    try
    {
        context = new AudioContext();
    }
    catch (err)
    {
        console.warn("AudioContextUtil :: This browser can't make sound", err);
        for (const type of AUDIO_UNLOCKING_EVENT_TYPES)
            window.removeEventListener(type, onInput, true);
        return;
    }
    context.addEventListener("statechange", () => {
        if (context!.state != "running")
            return;
        unlocked = true;
        // (One made while the page was hidden already.)
        if (document.visibilityState == "hidden")
            context!.suspend().catch(() => {});
    });
    onCreated!(context);
    if (hasAlarms)
        createAlarmContext();
}

function createAlarmContext(): void
{
    alarmContext = new AudioContext();
    waker = alarmContext.createConstantSource();
    waker.offset.value = WAKER_LEVEL;
    waker.start();
    refreshWaker();
}

// A browser lets the sound device sleep after half a minute of silence, and the next sound waits a tenth of a second for
// it to wake. While the page is shown it is kept awake, so that an alarm never waits; not while the page is hidden, since
// a device in use keeps the computer itself from sleeping.
function refreshWaker(): void
{
    if (document.visibilityState == "visible")
        waker?.connect(alarmContext!.destination);
    else
        waker?.disconnect();
}

function onInput(): void
{
    if (context == undefined)
        createContext();
    if (context == undefined)
        return;
    unlocked = true;
    tryResume();
}

function onVisibilityChange(): void
{
    if (context == undefined)
        return;
    refreshWaker();
    if (document.visibilityState == "hidden")
        context.suspend().catch(() => {});
    else if (unlocked)
        tryResume();
}

// Also after an interruption, such as a call taking the sound on a phone.
function tryResume(): void
{
    if (document.visibilityState != "visible")
        return;
    for (const each of [context, alarmContext])
    {
        if (each != undefined && each.state != "running")
            each.resume().catch(() => {});
    }
}

export default AudioContextUtil;
