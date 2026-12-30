/** Sound (see docs/audio/audio.md), without a browser. */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import * as THREE from "three";

const graphics = vi.hoisted(() => ({camera: undefined as {matrixWorld: unknown} | undefined}));
vi.mock("../../../src/client/graphics/graphicsManager", () => ({default: {getCamera: () => graphics.camera}}));
// The walls between two points, as the voxel grid would count them (that count is checked in line-of-sight.test.ts).
const walls = vi.hoisted(() => ({count: 0, asked: [] as {from: {x: number, y: number, z: number},
    to: {x: number, y: number, z: number}}[]}));
vi.mock("../../../src/client/voxel/util/clientVoxelQueryUtil", () => ({default: {
    countDrawnVoxelBlocksBetween: (from: {x: number, y: number, z: number}, to: {x: number, y: number, z: number},
        max: number) => {
        walls.asked.push({from: {x: from.x, y: from.y, z: from.z}, to: {x: to.x, y: to.y, z: to.z}});
        return Math.min(walls.count, max);
    },
}}));

import AudioBundleBuilder, { AUDIO_BUNDLE_SAMPLE_RATE, AUDIO_CLIP_PADDING_SECONDS, AUDIO_MARKER_TIME,
    AUDIO_MAX_BUNDLED_SECONDS } from "../../../src/server/ssg/builder/audioBundleBuilder";
import WavFileUtil from "../../../src/server/ssg/util/wavFileUtil";
import ProceduralSoundUtil from "../../../src/server/ssg/util/proceduralSoundUtil";
import ProceduralSoundSpec from "../../../src/server/ssg/types/proceduralSoundSpec";
import { ProceduralSounds } from "../../../src/server/ssg/data/proceduralSounds";
import AudioBundleUtil from "../../../src/client/audio/util/audioBundleUtil";
import DecodedAudioBundle from "../../../src/client/audio/types/decodedAudioBundle";
import AudioVoice
    from "../../../src/client/audio/types/audioVoice";
import BundledClipPlayer from "../../../src/client/audio/types/bundledClipPlayer";
import SpatialAudioUtil, { SPATIAL_AUDIO_DEFAULT_RANGE, SPATIAL_AUDIO_MAX_PAN,
    SPATIAL_AUDIO_OPEN_CUTOFF_HZ, SPATIAL_AUDIO_WALL_CUTOFF_HZ, SPATIAL_AUDIO_WALL_GAIN }
    from "../../../src/client/audio/util/spatialAudioUtil";
import { SPATIAL_AUDIO_SMOOTHING_SECONDS } from "../../../src/client/audio/audioManager";
import AudioBundleInfo from "../../../src/client/audio/types/audioBundleInfo";
import { FakeAudioBuffer, FakeAudioContext, FakeMediaElement, FakePage, stubWebAudio }
    from "../helpers/fakeWebAudio";
import { noise, sine, wrapPcm16, writeWav } from "../helpers/wavFixture";

const RATE = AUDIO_BUNDLE_SAMPLE_RATE;
const PADDING = Math.round(AUDIO_CLIP_PADDING_SECONDS * RATE);
const MARKER = Math.round(AUDIO_MARKER_TIME * RATE);
// What a sample may lose by going through 16-bit WAV files twice.
const SAMPLE_TOLERANCE = 3 / 32768;

// A map as the builder might write one; the manager's suites play from it.
const TEST_MAP: AudioBundleInfo = {
    path: "audio/bundle-0123456789abcdef.mp3",
    version: "0123456789abcdef",
    markerTime: AUDIO_MARKER_TIME,
    clips: {
        "ui/blip": {start: 0.35, duration: 0.2},
        "amb/hum": {start: 0.65, duration: 1},
        "music/a": {start: 1.75, duration: 0.5},
        "music/b": {start: 2.35, duration: 0.5},
    },
    streams: {
        "music/calm": {path: "audio/music/calm.mp3", version: "fedcba9876543210"},
        "music/sea": {path: "audio/music/sea.mp3", version: "0011223344556677"},
    },
};
const NO_CLIPS_MAP: AudioBundleInfo = {path: "", version: "", markerTime: AUDIO_MARKER_TIME, clips: {}, streams: {}};

/** The bundle as a decoder hands it back: silent but for the click, shifted by shiftSeconds. */
function decodedBundle(map: AudioBundleInfo, shiftSeconds: number = 0, sampleRate: number = 48000): FakeAudioBuffer
{
    const end = Math.max(...Object.values(map.clips).map(clip => clip.start + clip.duration)) + 1;
    const samples = new Float32Array(Math.ceil(end * sampleRate));
    samples[Math.round((map.markerTime + shiftSeconds) * sampleRate)] = 0.8;
    return new FakeAudioBuffer([samples, samples.slice()], sampleRate);
}

async function settle(): Promise<void>
{
    for (let i = 0; i < 10; ++i)
        await new Promise(resolve => setTimeout(resolve, 0));
}

const ORIGIN = {x: 0, y: 0, z: 0};

describe("the audio bundle builder", () => {
    const roots: string[] = [];
    afterEach(() => {
        for (const root of roots.splice(0))
            fs.rmSync(root, {recursive: true, force: true});
    });

    type SourceClip = {name: string, file?: string, loop?: boolean, data?: Buffer};

    /** A directory of sources, and a manifest listing them (with notes of each, which the bundle never reads). */
    function makeRoot(clips: SourceClip[], author: string = "test"): string
    {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "audio-bundle-"));
        roots.push(root);
        writeSources(root, clips, author);
        return root;
    }

    function writeSources(root: string, clips: SourceClip[], author: string): void
    {
        for (const clip of clips)
        {
            if (clip.data == undefined)
                continue;
            const filePath = path.join(root, clip.file ?? `${clip.name}.wav`);
            fs.mkdirSync(path.dirname(filePath), {recursive: true});
            fs.writeFileSync(filePath, clip.data);
        }
        fs.writeFileSync(path.join(root, "manifest.json"), JSON.stringify({clips: clips.map(clip =>
            ({name: clip.name, file: clip.file ?? `${clip.name}.wav`, author, title: clip.name,
                ...(clip.loop ? {loop: true} : {})}))}));
    }

    /** A builder writing into root, whose encoder writes the samples it is handed as a WAV file. */
    function makeBuilder(root: string, proceduralSounds: ProceduralSoundSpec[] = [])
    {
        const encode = vi.fn(async (pcm: Buffer, numChannels: number, sampleRate: number, filePath: string) => {
            fs.writeFileSync(filePath, wrapPcm16(pcm, numChannels, sampleRate));
        });
        const mapPath = path.join(root, "audioBundleMap.ts");
        const bundlePathOf = (version: string) => path.join(root, AudioBundleBuilder.getBundleFileName(version));
        return {
            builder: new AudioBundleBuilder({rootPath: root, mapFilePath: mapPath, encode, proceduralSounds}),
            encode, mapPath, bundlePathOf,
            readBundle: (version: string) => WavFileUtil.decode(fs.readFileSync(bundlePathOf(version))),
        };
    }

    it("puts the click alone in silence, then each clip between its paddings, where the map says", async () => {
        const blip = noise(Math.round(0.1 * RATE), 0.5, 1);
        const humLeft = sine(0.2, RATE, 100, 0.5);
        const humRight = sine(0.2, RATE, 100, 0.5, Math.PI / 2);
        const tone = sine(0.15, RATE, 440, 0.4);
        const root = makeRoot([
            {name: "ui/blip", data: writeWav([blip], RATE)},
            {name: "amb/hum", loop: true, data: writeWav([humLeft, humRight], RATE, {bits: 32, float: true})},
            {name: "music/a", data: writeWav([tone], RATE, {bits: 24})},
        ]);
        const {builder, readBundle} = makeBuilder(root);
        const plan = await builder.plan();
        await builder.build();
        const bundle = readBundle(plan.version);

        const sources = [[blip], [humLeft, humRight], [tone]];
        const loops = [false, true, false];
        let expectedStart = 3 * MARKER + PADDING;
        plan.clips.forEach(([name, clip], i) => {
            expect(name).toBe(["ui/blip", "amb/hum", "music/a"][i]);
            expect(clip.start).toBe(expectedStart / RATE);
            expect(clip.duration).toBe(sources[i][0].length / RATE);
            expectedStart += sources[i][0].length + 2 * PADDING;
        });
        expect(bundle.channels[0].length).toBe(expectedStart - PADDING);

        plan.clips.forEach(([, clip], i) => {
            const start = Math.round(clip.start * RATE);
            const length = sources[i][0].length;
            bundle.channels.forEach((channel, c) => {
                // A mono clip is in both channels alike.
                const source = sources[i][Math.min(c, sources[i].length - 1)];
                for (let k = 0; k < length; ++k)
                    expect(Math.abs(channel[start + k] - source[k])).toBeLessThanOrEqual(SAMPLE_TOLERANCE);
                for (let k = 0; k < PADDING; ++k)
                {
                    // A one-shot's paddings are silent; a loop's hold its own other end.
                    const before = loops[i] ? source[length - PADDING + k] : 0;
                    const after = loops[i] ? source[k] : 0;
                    expect(Math.abs(channel[start - PADDING + k] - before)).toBeLessThanOrEqual(SAMPLE_TOLERANCE);
                    expect(Math.abs(channel[start + length + k] - after)).toBeLessThanOrEqual(SAMPLE_TOLERANCE);
                }
            });
        });
    });

    it("left the committed map as it makes it of the game's own sounds and the committed manifest", async () => {
        const plan = await new AudioBundleBuilder().plan();
        expect(fs.readFileSync(path.join(process.cwd(), "src/client/audio/maps/audioBundleMap.ts"), "utf8"))
            .toBe(plan.mapText);
        expect(plan.pcm == undefined || fs.existsSync(path.join(process.cwd(), "../public/app/assets/audio",
            AudioBundleBuilder.getBundleFileName(plan.version)))).toBe(true);
    });

    it("finds every recording the committed manifest lists credited in the README beside it", () => {
        const root = path.join(process.cwd(), "../public/app/assets/audio");
        const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8")) as {clips: {file: string}[]};
        expect(manifest.clips.length).toBeGreaterThan(0);
        for (const {file} of manifest.clips)
        {
            const readme = fs.readFileSync(path.join(root, path.dirname(file), "README.md"), "utf8");
            expect(readme).toContain(`\`${path.basename(file)}\``);
        }
    });
});

describe("the game's own sounds", () => {
    const knock: ProceduralSoundSpec = {name: "test/knock", duration: 0.2, peak: 0.7, layers: [
        {attack: 0.001, decay: 0.04, gain: 1, tone: {frequency: [400, 400], partials: [{ratio: 1, gain: 1},
            {ratio: 2.5, gain: 0.4, decay: 0.02}]}},
        {attack: 0.0005, decay: 0.005, gain: 0.5, noise: {filter: "bandpass", frequency: [2000, 2000], q: 1}},
    ]};
    const whir: ProceduralSoundSpec = {name: "test/whir", duration: 1, peak: 0.5, loop: true, layers: [
        {attack: 0, decay: Infinity, gain: 1, noise: {filter: "lowpass", frequency: [700, 700]}, wobble: {rate: 6, depth: 0.4}},
        {attack: 0, decay: Infinity, gain: 0.2, tone: {frequency: [120, 120]}},
    ]};

    it("are made the same every time, peaking where they say, as long as they say", () => {
        for (const spec of [knock, whir])
        {
            const made = ProceduralSoundUtil.render(spec, RATE);
            expect(ProceduralSoundUtil.render(spec, RATE)).toEqual(made);
            expect(made.length).toBe(Math.round(spec.duration * RATE));
            expect(Math.max(...made.map(Math.abs))).toBeCloseTo(spec.peak, 6);
        }
    });

    it("are each named once, short enough for the bundle, and, if a loop, go round a whole number of times in it", () => {
        const names = ProceduralSounds.map(spec => spec.name);
        expect(new Set(names).size).toBe(names.length);
        for (const spec of ProceduralSounds)
        {
            expect(spec.duration).toBeLessThanOrEqual(AUDIO_MAX_BUNDLED_SECONDS);
            expect(spec.peak).toBeGreaterThan(0);
            expect(spec.peak).toBeLessThanOrEqual(1);
            if (!spec.loop)
                continue;
            for (const layer of spec.layers)
            {
                expect([layer.attack, layer.decay, layer.delay ?? 0]).toEqual([0, Infinity, 0]);
                if (layer.wobble)
                    expect(Number.isInteger(Math.round(layer.wobble.rate * spec.duration * 1e6) / 1e6)).toBe(true);
                if (layer.tone)
                {
                    expect(layer.tone.frequency[0]).toBe(layer.tone.frequency[1]);
                    for (const partial of layer.tone.partials ?? [{ratio: 1}])
                    {
                        const cycles = layer.tone.frequency[0] * partial.ratio * spec.duration;
                        expect(Math.abs(cycles - Math.round(cycles))).toBeLessThan(1e-6);
                    }
                }
            }
        }
    });
});

describe("where a decoder put the clips", () => {
    const sampleRate = 48000;
    function withClick(shiftSeconds: number, peak: number): FakeAudioBuffer
    {
        const samples = new Float32Array(Math.round(4 * AUDIO_MARKER_TIME * sampleRate));
        samples[Math.round((AUDIO_MARKER_TIME + shiftSeconds) * sampleRate)] = peak;
        return new FakeAudioBuffer([samples], sampleRate);
    }

    it("is shown by the click, shifted either way by nearly as long as the bundle has before it", () => {
        for (const shift of [-0.9 * AUDIO_MARKER_TIME, -0.01, 0, 0.026, 0.9 * AUDIO_MARKER_TIME])
        {
            const found = AudioBundleUtil.findMarkerOffset(withClick(shift, 0.8) as unknown as AudioBuffer, AUDIO_MARKER_TIME);
            expect(Math.abs(found! - shift)).toBeLessThanOrEqual(1 / sampleRate);
        }
    });
});

describe("a voice", () => {
    let context: FakeAudioContext;
    let bundle: DecodedAudioBundle;
    beforeEach(() => {
        stubWebAudio();
        context = new FakeAudioContext();
        bundle = new DecodedAudioBundle(decodedBundle(TEST_MAP) as unknown as AudioBuffer, TEST_MAP.clips, 0.01);
    });
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    const start = (voice: AudioVoice) =>
        voice.start(context as unknown as BaseAudioContext, context.destination as unknown as AudioNode,
            (output, onFinished, onReleased) => new BundledClipPlayer(context as unknown as BaseAudioContext, output,
                bundle, voice.clips, voice.looping, voice.rate, onFinished, onReleased));

    // What starts streamed voices through a fresh stream util, whose listeners are on this suite's page.
    async function streamStarter(): Promise<(voice: AudioVoice) => void>
    {
        vi.resetModules();
        const {default: StreamedClipPlayer} = await import("../../../src/client/audio/types/streamedClipPlayer");
        return voice => voice.start(context as unknown as BaseAudioContext, context.destination as unknown as AudioNode,
            (output, onFinished, onReleased) => new StreamedClipPlayer(context as unknown as AudioContext, output,
                clip => `https://assets.test/${clip}.mp3`, voice.clips, voice.looping, voice.rate, onFinished, onReleased));
    }

    it("plays a clip once, from where it lies for as long as it lasts at its rate, then lets go of its nodes", () => {
        context.currentTime = 2;
        const voice = new AudioVoice(["ui/blip"], false, 0.5, 1.25);
        start(voice);
        const [source] = context.sources;
        const [output] = context.gains;
        const clip = bundle.getClip("ui/blip")!;
        expect(source.started).toEqual({when: 2, offset: clip.start, duration: clip.duration, at: 2});
        expect(source.playbackRate.value).toBe(1.25);
        expect(source.loop).toBe(false);
        expect(source.outputs).toEqual([output]);
        expect(output.outputs).toEqual([context.destination]);
        expect(output.gain.value).toBe(0.5);

        context.advance(0.9 * clip.duration / 1.25);
        expect(voice.isEnded()).toBe(false);
        context.advance(0.2 * clip.duration / 1.25);
        expect(voice.isEnded()).toBe(true);
        expect(source.outputs).toEqual([]);
        expect(output.outputs).toEqual([]);
    });

    it("streams a clip through an element into its output, and lets go of the element once it has played", async () => {
        const startStream = await streamStarter();
        const voice = new AudioVoice(["music/calm"], false, 1, 1.1);
        startStream(voice);
        await settle();
        const [element] = FakeMediaElement.instances;
        const [node] = context.mediaSources;
        expect(element.crossOrigin).toBe("anonymous");
        expect(element.src).toBe("https://assets.test/music/calm.mp3");
        expect([element.loop, element.playbackRate, element.preservesPitch, element.paused]).toEqual([false, 1.1, false, false]);
        expect(node.element).toBe(element);
        expect(node.outputs).toEqual([context.gains[0]]);

        element.end();
        expect(voice.isEnded()).toBe(true);
        expect(element.src).toBe("");
        expect(element.calls.slice(-2)).toEqual(["pause", "load"]);
        expect(node.outputs).toEqual([]);
        expect(context.gains[0].outputs).toEqual([]);

        // The next stream plays through the same element, which can feed the context through its one node alone.
        const next = new AudioVoice(["music/sea"], false, 1);
        startStream(next);
        expect(FakeMediaElement.instances).toEqual([element]);
        expect(context.mediaSources).toEqual([node]);
        expect(element.src).toBe("https://assets.test/music/sea.mp3");
        expect(node.outputs).toEqual([context.gains[1]]);
    });
});

describe("the audio manager", () => {
    const MAP_PATH = "../../../src/client/audio/maps/audioBundleMap";
    const ASSETS_URL = "https://assets.test/app/assets";
    let page: FakePage;

    async function importAudioManager(map: AudioBundleInfo)
    {
        vi.resetModules();
        vi.doMock(MAP_PATH, () => ({default: map}));
        return {
            AudioManager: (await import("../../../src/client/audio/audioManager")).default,
            AudioContextUtil: (await import("../../../src/client/audio/util/audioContextUtil")).default,
        };
    }

    /** Loaded, with the user's first input made and the bundle decoded. */
    async function readyAudioManager(map: AudioBundleInfo = TEST_MAP)
    {
        const audio = await importAudioManager(map);
        audio.AudioManager.load(ASSETS_URL);
        page.input("pointerdown");
        await settle();
        return {...audio, context: FakeAudioContext.instances[0]};
    }

    beforeEach(() => {
        page = stubWebAudio();
        FakeAudioContext.decode = () => decodedBundle(TEST_MAP);
        graphics.camera = {matrixWorld: new THREE.Matrix4()};
        walls.count = 0;
        walls.asked.length = 0;
        vi.spyOn(console, "warn").mockImplementation(() => {});
    });
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        vi.doUnmock(MAP_PATH);
    });

    it("downloads the bundle once, at an address that changes with it, and none for streams alone", async () => {
        const {AudioManager} = await importAudioManager(TEST_MAP);
        AudioManager.load(ASSETS_URL);
        AudioManager.load(ASSETS_URL);
        await settle();
        expect(page.fetched).toEqual([`${ASSETS_URL}/${TEST_MAP.path}`]);

        page = stubWebAudio();
        const streamsAlone = await importAudioManager({...NO_CLIPS_MAP, streams: TEST_MAP.streams});
        streamsAlone.AudioManager.load(ASSETS_URL);
        page.input("pointerdown");
        await settle();
        expect(page.fetched).toEqual([]);
        expect(FakeAudioContext.instances.length).toBe(1);
    });

    it("makes no sound before the user's first input, dropping one-shots and keeping loops for it", async () => {
        const {AudioManager, AudioContextUtil} = await importAudioManager(TEST_MAP);
        AudioManager.load(ASSETS_URL);
        await settle();
        expect(FakeAudioContext.instances).toEqual([]);
        expect(AudioContextUtil.isAudible()).toBe(false);
        expect(AudioManager.play("ui/blip" as never).isEnded()).toBe(true);
        const loop = AudioManager.playLoop("amb/hum" as never);
        expect(loop.isEnded()).toBe(false);

        page.input("keydown");
        await settle();
        const [context] = FakeAudioContext.instances;
        expect(context.state).toBe("running");
        expect(AudioContextUtil.isAudible()).toBe(true);
        // The loop that waited has started; the one-shot that couldn't wait never does.
        expect(context.sources.length).toBe(1);
        expect(context.sources[0].loop).toBe(true);
        const once = AudioManager.play("ui/blip" as never, {rate: 1.1});
        expect(once.isEnded()).toBe(false);
        expect(context.sources.length).toBe(2);
        expect(context.sources[1].playbackRate.value).toBe(1.1);
    });

    it("plays an alarm while the page is hidden, where nothing else sounds", async () => {
        const {AudioManager} = await importAudioManager(TEST_MAP);
        AudioManager.load(ASSETS_URL, true);
        page.input("pointerdown");
        await settle();
        page.setVisibility("hidden");
        AudioManager.play("ui/blip" as never);
        AudioManager.playAlarm("ui/blip" as never);
        expect(FakeAudioContext.instances.map(({state, sources}) => [state, sources.length]))
            .toEqual([["suspended", 0], ["running", 1]]);
    });

    it("hears a positioned sound from where the camera is, as it starts and on every frame, walls and all", async () => {
        const {AudioManager, context} = await readyAudioManager();
        const cameraAt = new THREE.Vector3(10, 2, 10);
        const camera = graphics.camera!.matrixWorld as THREE.Matrix4;
        camera.makeTranslation(cameraAt.x, cameraAt.y, cameraAt.z);

        // Straight away, with no easing in: 4 units to the camera's right, with nothing between.
        AudioManager.playLoopAt("amb/hum" as never, {x: 14, y: 2, z: 10});
        const [, attenuation] = context.gains;
        const [muffler] = context.filters;
        const [panner] = context.panners;
        expect(walls.asked).toEqual([{from: {x: 10, y: 2, z: 10}, to: {x: 14, y: 2, z: 10}}]);
        expect(attenuation.gain.value).toBeCloseTo(SpatialAudioUtil.getDistanceGain(4, SPATIAL_AUDIO_DEFAULT_RANGE), 12);
        expect(muffler.frequency.value).toBe(SPATIAL_AUDIO_OPEN_CUTOFF_HZ);
        expect(panner.pan.value).toBeCloseTo(SPATIAL_AUDIO_MAX_PAN, 12);

        // The camera turns half round, so it is on the left, now behind a wall.
        walls.count = 1;
        camera.compose(cameraAt, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI),
            new THREE.Vector3(1, 1, 1));
        AudioManager.update();
        expect(panner.pan.events.slice(-1)[0]).toMatchObject({type: "target", timeConstant: SPATIAL_AUDIO_SMOOTHING_SECONDS});
        expect(panner.pan.target).toBeCloseTo(-SPATIAL_AUDIO_MAX_PAN, 12);
        expect(attenuation.gain.target).toBeCloseTo(
            SpatialAudioUtil.getDistanceGain(4, SPATIAL_AUDIO_DEFAULT_RANGE) * SPATIAL_AUDIO_WALL_GAIN, 12);
        expect(muffler.frequency.target).toBe(SPATIAL_AUDIO_WALL_CUTOFF_HZ);
    });

    it("stops what was positioned in the room it leaves, and lets everything else play on", async () => {
        const {AudioManager} = await readyAudioManager();
        const music = AudioManager.playLoop(["music/a", "music/b"] as never[]);
        const hum = AudioManager.playLoopAt("amb/hum" as never, ORIGIN);
        const blip = AudioManager.playAt("ui/blip" as never, ORIGIN);
        AudioManager.unload();
        expect(hum.isEnded()).toBe(true);
        expect(blip.isEnded()).toBe(true);
        expect(music.isEnded()).toBe(false);
        expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("Stopped 1 positioned loops"));
    });
});
