/**
 * A pet's voice (see PetVoiceUtil, PetVoice), with the audio itself stood in for: each line said aloud as a babble of
 * the voice's syllables, as many as the line is long and never one twice running, its tune by the face it is said with
 * (higher glad than plain, lower sad or cross, rising at a question, hurried when excited), running down as it asks for
 * a battery, now and then with one robot's sound among its syllables, never always; a pet's own pitch, the same every
 * time; the feelings a change in what a pet shows sounds as with no words, and none for what words voice; one sound at a
 * time from where the pet is, a line cutting short what was said, a feeling sounding a frame later unless a line comes
 * with it, a sudden one cutting in and any other let go, and the same one not again soon; and every clip the voice plays
 * made among the game's own sounds, and every one made for it played.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

type Voice = {stops: number, ended: boolean, positions: {x: number, y: number, z: number}[], isEnded: () => boolean,
    stop: () => void, setPosition: (position: {x: number, y: number, z: number}) => void};
const audio = vi.hoisted(() => ({calls: [] as {method: string, clips: string[], position: {x: number, y: number, z: number},
    options: any, voice: Voice}[]}));
vi.mock("../../../src/client/audio/audioManager", () => {
    const record = (method: string, clips: string[], position: {x: number, y: number, z: number}, options: any) => {
        const voice: Voice = {stops: 0, ended: false, positions: [], isEnded() { return this.ended || this.stops > 0; },
            stop() { ++this.stops; }, setPosition(at) { this.positions.push({...at}); }};
        audio.calls.push({method, clips, position: {...position}, options, voice});
        return voice;
    };
    return {default: {
        playAt: (clip: string, position: any, options: any) => record("playAt", [clip], position, options),
        playPhraseAt: (parts: {clip: string}[], position: any, options: any) =>
            record("playPhraseAt", parts.map(part => part.clip), position, options),
    }};
});

import PetVoiceUtil, { DYING_MOOD, EXCITED_PITCH, EXCITED_TEMPO, MOODS, PET_BABBLE_SYLLABLES, PET_CHARS_PER_SYLLABLE,
    LAST_SYLLABLE_VOLUME, PET_FEELING_VOLUME, PET_VOICE_PITCHES, PET_VOICE_RANGE, PET_VOICE_VOLUME,
    ROBOT_SOUND_PLACES, ROBOT_SOUND_VOLUME, SYLLABLE_VOLUMES } from "../../../src/client/audio/util/petVoiceUtil";
import PetVoice, { PET_FEELING_REPEAT_MS } from "../../../src/client/audio/types/petVoice";
import AudioPhrasePart from "../../../src/client/audio/types/audioPhrasePart";
import AudioBundleMap from "../../../src/client/audio/maps/audioBundleMap";
import { ProceduralSounds } from "../../../src/server/ssg/data/proceduralSounds";
import { PetActionEnumMap } from "../../../src/shared/object/types/petAction";
import { FaceExpressionEnumMap } from "../../../src/shared/object/types/faceExpression";
import PetShownState from "../../../src/shared/object/types/petShownState";
import { PetSpeechToneEnumMap } from "../../../src/shared/object/types/petSpeechTone";
import PetShownStateUtil from "../../../src/shared/object/util/petShownStateUtil";

const A = PetActionEnumMap;
const E = FaceExpressionEnumMap;
const AT = {x: 1, y: 2, z: 3};
const ELSEWHERE = {x: 4, y: 2, z: 6};
const CLIPS = PetVoiceUtil.getClips();
const TRIALS = 300;
const [LEAST_SYLLABLES, MOST_SYLLABLES] = PET_BABBLE_SYLLABLES;
const NEUTRAL = MOODS[E.Neutral];
const LINE = "x".repeat(40);

type Voicing = {pitch: number, tempo: number, drift: number};

// A babble's mean pitch (in octaves) and tempo under a mood: what its parts say before the random strays average out.
function tuneOf(mood: Voicing, excited = false): number
{
    return Math.log2(mood.pitch * (excited ? EXCITED_PITCH : 1)) + mood.drift * 0.5 / 12;
}

function tempoOf(mood: Voicing, excited = false): number
{
    return mood.tempo * (excited ? EXCITED_TEMPO : 1);
}

const PITCH_MARGIN = 0.05;

function higher(a: Voicing, b: Voicing, excitedA = false, excitedB = false): boolean
{
    return tuneOf(a, excitedA) > tuneOf(b, excitedB) + PITCH_MARGIN;
}

// Quicker syllable to syllable: both the pitch (a shorter syllable) and the tempo (shorter breaks) say so.
function quicker(a: Voicing, b: Voicing, excitedA = false, excitedB = false): boolean
{
    return tuneOf(a, excitedA) > tuneOf(b, excitedB) + PITCH_MARGIN && tempoOf(a, excitedA) > tempoOf(b, excitedB);
}

function shows(changes: Partial<PetShownState> = {}): PetShownState
{
    return {...PetShownStateUtil.decode(""), ...changes};
}

// Mulberry32, so that each trial is the same every run.
function seeded(seed: number): () => number
{
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6D2B79F5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function syllablesOf(parts: AudioPhrasePart[]): AudioPhrasePart[]
{
    return parts.filter(part => CLIPS.syllables.includes(part.clip));
}

// Over many babbles of a line said so: the mean of their syllables' pitches (in octaves), and of how long each syllable
// takes, onset to onset.
function measure(text: string, shown: PetShownState): {pitch: number, pace: number}
{
    let pitch = 0, pace = 0, count = 0;
    for (let seed = 0; seed < TRIALS; ++seed)
    {
        const syllables = syllablesOf(PetVoiceUtil.compose(text, shown, 1, seeded(seed)));
        pitch += syllables.reduce((sum, part) => sum + Math.log2(part.rate), 0);
        pace += (syllables[syllables.length - 1].at - syllables[0].at) / (syllables.length - 1);
        count += syllables.length;
    }
    return {pitch: pitch / count, pace: pace / TRIALS};
}

beforeEach(() => {
    audio.calls.length = 0;
});

describe("a pet's babble", () => {
    it.skipIf(MOST_SYLLABLES - LEAST_SYLLABLES < 6 || PET_CHARS_PER_SYLLABLE < 2)(
        "has a syllable of its voice for every few characters of its line, within bounds, never one twice running", () => {
        const meanCounts: number[] = [];
        const lengthFor = (syllables: number) => Math.round(PET_CHARS_PER_SYLLABLE * syllables);
        for (const length of [1, lengthFor(LEAST_SYLLABLES + 2), lengthFor((LEAST_SYLLABLES + MOST_SYLLABLES) / 2),
            lengthFor(MOST_SYLLABLES + 3)])
        {
            let total = 0;
            for (let seed = 0; seed < TRIALS; ++seed)
            {
                const parts = PetVoiceUtil.compose("x".repeat(length), shows(), 1, seeded(seed));
                const syllables = syllablesOf(parts);
                total += syllables.length;
                const within = (count: number) => Math.min(PET_BABBLE_SYLLABLES[1], Math.max(PET_BABBLE_SYLLABLES[0], count));
                const wanted = Math.round(length / PET_CHARS_PER_SYLLABLE);
                expect(syllables.length).toBeGreaterThanOrEqual(within(wanted - 1));
                expect(syllables.length).toBeLessThanOrEqual(within(wanted + 1));
                syllables.forEach((part, i) => expect(part.clip).not.toBe(syllables[i - 1]?.clip));
                // One after another, each a little louder or softer than full, and at most one robot's sound among them.
                parts.forEach((part, i) => expect(part.at).toBeGreaterThan(parts[i - 1]?.at ?? -1));
                const loudest = Math.max(NEUTRAL.volume * Math.max(1, SYLLABLE_VOLUMES[1], LAST_SYLLABLE_VOLUME),
                    ROBOT_SOUND_VOLUME);
                expect(parts.every(part => part.volume > 0 && part.volume <= loudest)).toBe(true);
                expect(parts.length - syllables.length).toBeLessThanOrEqual(1);
            }
            meanCounts.push(total / TRIALS);
        }
        meanCounts.forEach((count, i) => expect(count).toBeGreaterThan(meanCounts[i - 1] ?? 0));
    });

    it.skipIf(NEUTRAL.robotChance > 0.9 || MOST_SYLLABLES < 4 || NEUTRAL.robotChance * Math.min(ROBOT_SOUND_PLACES[0],
        ROBOT_SOUND_PLACES[1], 1 - ROBOT_SOUND_PLACES[0] - ROBOT_SOUND_PLACES[1]) < 0.05)(
        "now and then has a robot's sound among its syllables, at its start, at its end or between words, never always", () => {
        const places = {start: 0, end: 0, between: 0};
        const line = "x".repeat(Math.round(PET_CHARS_PER_SYLLABLE * MOST_SYLLABLES));
        for (let seed = 0; seed < TRIALS; ++seed)
        {
            const parts = PetVoiceUtil.compose(line, shows(), 1, seeded(seed));
            const at = parts.findIndex(part => CLIPS.robotSounds.includes(part.clip));
            if (at >= 0)
                ++places[(at == 0) ? "start" : (at == parts.length - 1) ? "end" : "between"];
        }
        const share = (places.start + places.end + places.between) / TRIALS;
        expect(Math.abs(share - NEUTRAL.robotChance)).toBeLessThan(0.1);
        expect(share).toBeLessThan(1);
        expect(Object.values(places).every(count => count > 0)).toBe(true);
    });

    // Each of these holds where the moods' own pitch and tempo say so: otherwise the faces' tunes are no longer apart.
    it.skipIf(!higher(MOODS[E.Happy], NEUTRAL))("is higher said glad than plain", () => {
        expect(measure(LINE, shows({expression: E.Happy})).pitch).toBeGreaterThan(measure(LINE, shows()).pitch);
    });

    it.skipIf(!higher(NEUTRAL, MOODS[E.Sad]))("is lower said sad than plain", () => {
        expect(measure(LINE, shows({expression: E.Sad})).pitch).toBeLessThan(measure(LINE, shows()).pitch);
    });

    it.skipIf(!higher(NEUTRAL, MOODS[E.Angry]))("is lower said cross than plain", () => {
        expect(measure(LINE, shows({expression: E.Angry})).pitch).toBeLessThan(measure(LINE, shows()).pitch);
    });

    it.skipIf(!higher(MOODS[E.Panicked], MOODS[E.Happy], true, false))("is higher said in a panic, excited, than glad", () => {
        expect(measure(LINE, shows({expression: E.Panicked, excited: true})).pitch)
            .toBeGreaterThan(measure(LINE, shows({expression: E.Happy})).pitch);
    });

    it.skipIf(!quicker(NEUTRAL, MOODS[E.Sad]))("is slower said sad than plain", () => {
        expect(measure(LINE, shows({expression: E.Sad})).pace).toBeGreaterThan(measure(LINE, shows()).pace);
    });

    it.skipIf(!quicker(MOODS[E.Panicked], NEUTRAL, true, false))("is quicker said in a panic, excited, than plain", () => {
        expect(measure(LINE, shows({expression: E.Panicked, excited: true})).pace).toBeLessThan(measure(LINE, shows()).pace);
    });

    it.skipIf(!quicker(MOODS[E.Happy], MOODS[E.Happy], true, false))("is quicker said glad and excited than glad alone", () => {
        expect(measure(LINE, shows({expression: E.Happy, excited: true})).pace)
            .toBeLessThan(measure(LINE, shows({expression: E.Happy})).pace);
    });

    it("rises at the end of a question, as at no other line's", () => {
        const lastRise = (text: string) => {
            let rise = 0;
            for (let seed = 0; seed < TRIALS; ++seed)
            {
                const syllables = syllablesOf(PetVoiceUtil.compose(text, shows(), 1, seeded(seed)));
                rise += Math.log2(syllables[syllables.length - 1].rate / syllables[0].rate);
            }
            return rise / TRIALS;
        };
        expect(lastRise(`${"x".repeat(30)}?`)).toBeGreaterThan(lastRise(`${"x".repeat(30)}.`) + 0.2);
        // Wherever its markup is: what a bubble shows ends in its question.
        expect(lastRise(`Give me <control name="battery"/>, please?`)).toBeGreaterThan(lastRise(`${"x".repeat(30)}.`) + 0.2);
    });

    it("asks for a battery after the notes of its battery running down, then runs down as it speaks", () => {
        for (let seed = 0; seed < TRIALS; ++seed)
        {
            const parts = PetVoiceUtil.compose("x".repeat(40), shows({expression: E.Sad,
                tone: PetSpeechToneEnumMap.Powerless}), 1, seeded(seed));
            expect(parts[0].clip).toBe(PetVoiceUtil.getFeelingClip("powerDown"));
            expect(parts.filter(part => part.clip == parts[0].clip)).toHaveLength(1);
            const syllables = syllablesOf(parts);
            expect(syllables.length).toBe(parts.length - 1);
            expect(syllables[0].at).toBeGreaterThan(parts[0].at);
            const [first, last] = [syllables[0], syllables[syllables.length - 1]];
            expect(last.rate).toBeLessThan(first.rate);
            expect(last.volume).toBeLessThan(first.volume);
        }
    });

    it.skipIf(!quicker(MOODS[E.Sad], DYING_MOOD))("falls lower and slower asking for a wrench than for a battery", () => {
        const sad = measure(LINE, shows({expression: E.Sad}));
        const dying = measure(LINE, shows({expression: E.Neutral, tone: PetSpeechToneEnumMap.Dying}));
        expect(dying.pitch).toBeLessThan(sad.pitch);
        expect(dying.pace).toBeGreaterThan(sad.pace);
    });

    it("is pitched by the pet's own voice, the same for it every time, and pets' voices apart", () => {
        const ids = Array.from({length: 200}, (_, i) => Math.floor(seeded(i)() * 2 ** 40).toString(36));
        const pitches = ids.map(PetVoiceUtil.getPitch);
        expect(ids.map(PetVoiceUtil.getPitch)).toEqual(pitches);
        expect(Math.min(...pitches)).toBeGreaterThanOrEqual(PET_VOICE_PITCHES[0]);
        expect(Math.max(...pitches)).toBeLessThanOrEqual(PET_VOICE_PITCHES[1]);
        expect(Math.max(...pitches) / Math.min(...pitches)).toBeGreaterThan(Math.sqrt(PET_VOICE_PITCHES[1] / PET_VOICE_PITCHES[0]));
        const at = (pitch: number) => syllablesOf(PetVoiceUtil.compose("x".repeat(30), shows(), pitch, seeded(7)))[0].rate;
        expect(at(1.1) / at(1)).toBeCloseTo(1.1, 6);
    });
});

describe("what a pet feels with no words", () => {
    it("is its battery running down, a start, a fright, a temper, tears or dropping off to sleep, the most sudden first", () => {
        expect(PetVoiceUtil.getFeeling(shows(), shows({powerless: true}))).toBe("powerDown");
        expect(PetVoiceUtil.getFeeling(shows(), shows({expression: E.Surprised}))).toBe("surprise");
        expect(PetVoiceUtil.getFeeling(shows(), shows({action: A.Flee}))).toBe("fright");
        expect(PetVoiceUtil.getFeeling(shows(), shows({action: A.Panic, expression: E.Panicked}))).toBe("fright");
        expect(PetVoiceUtil.getFeeling(shows(), shows({expression: E.Angry}))).toBe("anger");
        expect(PetVoiceUtil.getFeeling(shows(), shows({action: A.Cry, expression: E.Crying}))).toBe("cry");
        expect(PetVoiceUtil.getFeeling(shows(), shows({action: A.Sleep, expression: E.Asleep}))).toBe("sleep");
        expect(PetVoiceUtil.getFeeling(shows(), shows({powerless: true, expression: E.Surprised}))).toBe("powerDown");
        expect(PetVoiceUtil.getFeeling(shows(), shows({action: A.Flee, expression: E.Surprised}))).toBe("surprise");
    });

    it("is nothing new: no mood its words voice, no feeling it still shows, and nothing once it is dead", () => {
        expect(PetVoiceUtil.getFeeling(shows(), shows({expression: E.Happy}))).toBeUndefined();
        expect(PetVoiceUtil.getFeeling(shows(), shows({expression: E.Sad}))).toBeUndefined();
        expect(PetVoiceUtil.getFeeling(shows({expression: E.Angry}), shows({expression: E.Angry, action: A.Attack})))
            .toBeUndefined();
        expect(PetVoiceUtil.getFeeling(shows({action: A.Sleep}), shows({action: A.Sleep}))).toBeUndefined();
        expect(PetVoiceUtil.getFeeling(shows(), shows({expression: E.Crying}))).toBeUndefined();
        expect(PetVoiceUtil.getFeeling(shows({action: A.Cry}), shows({action: A.Cry, expression: E.Crying})))
            .toBeUndefined();
        expect(PetVoiceUtil.getFeeling(shows({powerless: true}), shows({powerless: true, expression: E.Sad})))
            .toBeUndefined();
        expect(PetVoiceUtil.getFeeling(shows(), shows({action: A.Dead, expression: E.Off, powerless: true})))
            .toBeUndefined();
    });
});

describe("a pet's voice", () => {
    it("says each line it begins aloud once, from where the pet is, and nothing as its words go", () => {
        const voice = new PetVoice("pet1", "What it came in saying");
        voice.onSaid("What it came in saying", shows(), AT);
        expect(audio.calls).toEqual([]);
        voice.onSaid("Hello!", shows(), AT);
        expect(audio.calls).toHaveLength(1);
        const [said] = audio.calls;
        expect(said.method).toBe("playPhraseAt");
        expect(said.clips.every(clip => CLIPS.syllables.includes(clip as never) || CLIPS.robotSounds.includes(clip as never)))
            .toBe(true);
        expect(said.position).toEqual(AT);
        expect(said.options).toEqual({volume: PET_VOICE_VOLUME, range: PET_VOICE_RANGE});
        voice.onSaid("Hello!", shows(), AT);
        voice.onSaid("", shows(), AT);
        expect(audio.calls).toHaveLength(1);
        voice.onSaid("Hello!", shows(), AT);
        expect(audio.calls).toHaveLength(2);
    });

    it("cuts short what it was saying for a new line, and follows the pet while it speaks", () => {
        const voice = new PetVoice("pet1", "");
        voice.onSaid("One thing.", shows(), AT);
        voice.update(ELSEWHERE, 0);
        expect(audio.calls[0].voice.positions).toEqual([ELSEWHERE]);
        voice.onSaid("Another!", shows(), AT);
        expect(audio.calls[0].voice.stops).toBe(1);
        expect(audio.calls[1].voice.stops).toBe(0);
        voice.stop();
        expect(audio.calls[1].voice.stops).toBe(1);
    });

    it("sounds a feeling a frame later, from where the pet then is, unless a line is said with it", () => {
        const voice = new PetVoice("pet1", "");
        voice.onShown(shows(), shows({expression: E.Surprised}));
        expect(audio.calls).toEqual([]);
        voice.update(ELSEWHERE, 0);
        expect(audio.calls).toHaveLength(1);
        expect(audio.calls[0]).toMatchObject({method: "playAt", clips: ["pet/surprise"], position: ELSEWHERE});
        expect(audio.calls[0].options).toMatchObject({volume: PET_FEELING_VOLUME, range: PET_VOICE_RANGE});

        // A line with it says it instead.
        audio.calls[0].voice.ended = true;
        voice.onShown(shows(), shows({action: A.Panic, expression: E.Panicked}));
        voice.onSaid("Aaah!", shows({action: A.Panic, expression: E.Panicked}), AT);
        voice.update(AT, 1);
        expect(audio.calls.map(call => call.method)).toEqual(["playAt", "playPhraseAt"]);
    });

    it("lets a sudden feeling cut in on its words, and any other go while they still sound", () => {
        const voice = new PetVoice("pet1", "");
        voice.onSaid("A long line it is still saying.", shows(), AT);
        voice.onShown(shows(), shows({expression: E.Angry}));
        voice.update(AT, 0);
        voice.onShown(shows(), shows({action: A.Sleep}));
        voice.update(AT, 1);
        expect(audio.calls).toHaveLength(1);
        voice.onShown(shows(), shows({powerless: true}));
        voice.update(AT, 2);
        expect(audio.calls[0].voice.stops).toBe(1);
        expect(audio.calls[1].clips).toEqual(["pet/powerDown"]);
    });

    it("sounds the same feeling again only after a while, and others meanwhile", () => {
        const voice = new PetVoice("pet1", "");
        const growl = (now: number) => {
            audio.calls.forEach(call => call.voice.ended = true);
            voice.onShown(shows(), shows({expression: E.Angry}));
            voice.update(AT, now);
        };
        growl(0);
        growl(PET_FEELING_REPEAT_MS - 1);
        voice.onShown(shows(), shows({expression: E.Surprised}));
        voice.update(AT, PET_FEELING_REPEAT_MS - 1);
        growl(PET_FEELING_REPEAT_MS);
        expect(audio.calls.map(call => call.clips[0])).toEqual(["pet/growl", "pet/surprise", "pet/growl"]);
    });
});

describe("the clips of a pet's voice", () => {
    it("are each among the game's own sounds, and each made for it is played", () => {
        const made = ProceduralSounds.map(spec => spec.name);
        for (const clip of [...CLIPS.syllables, ...CLIPS.robotSounds, ...CLIPS.feelings])
        {
            expect(made).toContain(clip);
            expect(Object.keys(AudioBundleMap.clips)).toContain(clip);
        }
        expect(new Set(made.filter(name => name.startsWith("pet/voice/"))))
            .toEqual(new Set([...CLIPS.syllables, ...CLIPS.robotSounds]));
    });
});
