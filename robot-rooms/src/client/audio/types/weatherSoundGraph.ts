import WeatherExposure from "./weatherExposure";
import WeatherSoundMix from "./weatherSoundMix";
import WeatherSoundMixUtil from "../util/weatherSoundMixUtil";
import WeatherSoundSynthUtil, { WEATHER_SOUND_SAMPLE_RATE } from "../util/weatherSoundSynthUtil";

// The samples it plays over and over: how long each is (in seconds), and of the two that hold drops, how many land in
// a second and how few of them land loud (see WeatherSoundSynthUtil.makeDrops).
const NOISE_SECONDS = 4;
const DROPS_SECONDS = 5;
const DROPS_PER_SECOND = 4;
const DROPS_LOUDNESS_SKEW = 2.2;
const PATTER_SECONDS = 4;
const PATTER_DROPS_PER_SECOND = 90;
const PATTER_LOUDNESS_SKEW = 1.6;
// Each plays from two places in it at once, one heard to each side: how far apart in it (as a share of its length),
// how fast each plays (never in step, so that nothing is heard coming round again), and how far to its side.
const SIDE_OFFSET_SHARE = 0.41;
const SIDE_RATES = [1, 0.89];
const NOISE_SPREAD = 0.8;
const DROPS_SPREAD = 0.6;
// The wind's gusts are three slow waves that never fall into step: how many times as often as the first each comes,
// and its share of the swell.
const GUST_RATES = [1, 1.618, 2.718];
const GUST_SHARES = [0.5, 0.3, 0.2];
// How far a gust at its height raises the wind's pitch, in cents, in a wind whose loudness all comes and goes.
const GUST_CENTS = 500;
// How quickly the wind follows its gusts, in seconds: they are worked out once a frame.
const GUST_SMOOTHING_SECONDS = 0.05;
// How broadly the hiss lies about its pitch.
const HISS_SHARPNESS = 0.4;
const TAU = 2 * Math.PI;

// What a room's weather sounds like, as nodes of the page's audio: wind (a rush that comes and goes with its gusts)
// and rain (drops heard one by one, their patter, and their hiss), mixed as the room's settings have it (see
// WeatherSoundMix), then muffled, turned to a side and made as loud as where the camera is has it (see
// WeatherExposure). It is made with the parts its first mix has, and silent until told how exposed the camera is.
export default class WeatherSoundGraph
{
    private readonly context: BaseAudioContext;
    private readonly nodes: AudioNode[] = [];
    private readonly sources: AudioBufferSourceNode[] = [];
    private readonly muffler: BiquadFilterNode;
    private readonly panner: StereoPannerNode;
    private readonly master: GainNode;
    // The wind's parts, in a graph that has wind.
    private readonly rush: BiquadFilterNode | undefined;
    private readonly windGain: GainNode | undefined;
    // The rain's parts, in a graph that has rain.
    private readonly dropSources: AudioBufferSourceNode[] = [];
    private readonly dropsGain: GainNode | undefined;
    private readonly patterGain: GainNode | undefined;
    private readonly hiss: BiquadFilterNode | undefined;
    private readonly hissGain: GainNode | undefined;
    private mix: WeatherSoundMix;
    private readonly gustAngles = GUST_RATES.map(() => 0);
    private exposed = false;
    private stopped = false;

    constructor(context: BaseAudioContext, destination: AudioNode, mix: WeatherSoundMix)
    {
        this.context = context;
        this.mix = mix;
        this.master = this.addGain();
        this.panner = this.add(context.createStereoPanner());
        this.muffler = this.addFilter("lowpass", Math.SQRT1_2);
        this.muffler.connect(this.panner);
        this.panner.connect(this.master);
        this.master.connect(destination);

        const noise = this.playFromBothSides(WeatherSoundSynthUtil.makeNoise(NOISE_SECONDS, 1), NOISE_SPREAD);
        if (WeatherSoundMixUtil.hasWind(mix))
        {
            this.rush = this.addFilter("bandpass", mix.windSharpness);
            this.windGain = this.addGain();
            for (const side of noise)
                side.connect(this.rush);
            this.rush.connect(this.windGain);
            this.windGain.connect(this.muffler);
        }
        if (WeatherSoundMixUtil.hasRain(mix))
        {
            this.hiss = this.addFilter("bandpass", HISS_SHARPNESS);
            this.hissGain = this.addGain();
            for (const side of noise)
                side.connect(this.hiss);
            this.hiss.connect(this.hissGain);
            this.hissGain.connect(this.muffler);

            this.dropsGain = this.addGain();
            this.patterGain = this.addGain();
            const drops = this.playFromBothSides(WeatherSoundSynthUtil.makeDrops(DROPS_SECONDS, DROPS_PER_SECOND,
                DROPS_LOUDNESS_SKEW, 2), DROPS_SPREAD);
            const patter = this.playFromBothSides(WeatherSoundSynthUtil.makeDrops(PATTER_SECONDS,
                PATTER_DROPS_PER_SECOND, PATTER_LOUDNESS_SKEW, 3), DROPS_SPREAD);
            this.dropSources = this.sources.slice(-2 * SIDE_RATES.length);
            for (const side of drops)
                side.connect(this.dropsGain);
            for (const side of patter)
                side.connect(this.patterGain);
            this.dropsGain.connect(this.muffler);
            this.patterGain.connect(this.muffler);
        }
        this.setMix(mix, 0);
    }

    // Whether it has the parts a mix is heard through. A mix with a part it lacks needs a graph of its own.
    canPlay(mix: WeatherSoundMix): boolean
    {
        return (this.rush != undefined || !WeatherSoundMixUtil.hasWind(mix))
            && (this.hiss != undefined || !WeatherSoundMixUtil.hasRain(mix));
    }

    // smoothingSeconds: how quickly it follows, or 0 for at once.
    setMix(mix: WeatherSoundMix, smoothingSeconds: number): void
    {
        this.mix = mix;
        if (this.rush != undefined)
        {
            this.set(this.rush.frequency, mix.windHz, smoothingSeconds);
            this.set(this.rush.Q, mix.windSharpness, smoothingSeconds);
            this.setGust(smoothingSeconds);
        }
        if (this.hiss != undefined)
        {
            this.set(this.dropsGain!.gain, mix.dropsLevel, smoothingSeconds);
            this.set(this.patterGain!.gain, mix.patterLevel, smoothingSeconds);
            this.set(this.hissGain!.gain, mix.hissLevel, smoothingSeconds);
            this.set(this.hiss.frequency, mix.hissHz, smoothingSeconds);
            this.dropSources.forEach((source, i) =>
                this.set(source.playbackRate, mix.dropsRate * SIDE_RATES[i % SIDE_RATES.length], smoothingSeconds));
        }
    }

    // Once a frame: takes the wind's gusts on by so many seconds.
    advance(seconds: number): void
    {
        if (this.rush == undefined || this.stopped)
            return;
        for (let i = 0; i < GUST_RATES.length; ++i)
            this.gustAngles[i] = (this.gustAngles[i] + TAU * this.mix.gustHz * GUST_RATES[i] * seconds) % TAU;
        this.setGust(GUST_SMOOTHING_SECONDS);
    }

    // The first time, it comes in from silence already muffled and turned as it should be.
    setExposure(exposure: WeatherExposure, smoothingSeconds: number): void
    {
        if (this.stopped)
            return;
        this.set(this.master.gain, exposure.level, smoothingSeconds);
        this.set(this.muffler.frequency, exposure.cutoffHz, this.exposed ? smoothingSeconds : 0);
        this.set(this.panner.pan, exposure.pan, this.exposed ? smoothingSeconds : 0);
        this.exposed = true;
    }

    // Fades out, then lets go of everything.
    stop(fadeSeconds: number): void
    {
        if (this.stopped)
            return;
        this.stopped = true;
        // (A suspended context's clock stands still, so nothing would ever end in it.)
        if (this.context.state != "running")
        {
            this.release();
            return;
        }
        const end = this.context.currentTime + fadeSeconds;
        const gain = this.master.gain;
        gain.cancelScheduledValues(this.context.currentTime);
        gain.setValueAtTime(gain.value, this.context.currentTime);
        gain.linearRampToValueAtTime(0, end);
        this.sources[0].onended = () => this.release();
        for (const source of this.sources)
            source.stop(end);
    }

    private release(): void
    {
        for (const source of this.sources)
        {
            source.onended = null;
            source.stop();
        }
        for (const node of this.nodes)
            node.disconnect();
    }

    // A gust swells the wind up to its full loudness and raises its pitch, and between two it sinks by as much as
    // comes and goes.
    private setGust(smoothingSeconds: number): void
    {
        let swell = 0;
        for (let i = 0; i < GUST_SHARES.length; ++i)
            swell += GUST_SHARES[i] * Math.sin(this.gustAngles[i]);
        this.set(this.windGain!.gain, this.mix.windLevel * (1 - 0.5 * this.mix.gustDepth * (1 - swell)), smoothingSeconds);
        this.set(this.rush!.detune, GUST_CENTS * this.mix.gustDepth * swell, smoothingSeconds);
    }

    private set(param: AudioParam, value: number, smoothingSeconds: number): void
    {
        if (smoothingSeconds > 0)
            param.setTargetAtTime(value, this.context.currentTime, smoothingSeconds);
        else
            param.value = value;
    }

    private add<Node extends AudioNode>(node: Node): Node
    {
        this.nodes.push(node);
        return node;
    }

    // Silent until it is told how loud.
    private addGain(): GainNode
    {
        const node = this.add(this.context.createGain());
        node.gain.value = 0;
        return node;
    }

    private addFilter(type: BiquadFilterType, sharpness: number): BiquadFilterNode
    {
        const node = this.add(this.context.createBiquadFilter());
        node.type = type;
        node.Q.value = sharpness;
        // Its pitch changes slowly, so it is worked out once a block of samples, which is far cheaper than at each one.
        for (const param of [node.frequency, node.detune, node.Q])
            param.automationRate = "k-rate";
        return node;
    }

    // Plays samples over and over from two places in them at once, one heard toward each side, so that they are heard
    // all round and never as one point. Returns what each side comes out of.
    private playFromBothSides(samples: Float32Array, spread: number): AudioNode[]
    {
        const buffer = this.context.createBuffer(1, samples.length, WEATHER_SOUND_SAMPLE_RATE);
        buffer.getChannelData(0).set(samples);
        return SIDE_RATES.map((rate, side) => {
            const source = this.add(this.context.createBufferSource());
            const panner = this.add(this.context.createStereoPanner());
            source.buffer = buffer;
            source.loop = true;
            source.playbackRate.value = rate;
            panner.pan.value = (side == 0) ? -spread : spread;
            source.connect(panner);
            source.start(0, side * SIDE_OFFSET_SHARE * buffer.duration);
            this.sources.push(source);
            return panner;
        });
    }
}
