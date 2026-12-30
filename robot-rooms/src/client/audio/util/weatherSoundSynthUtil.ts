// What the weather's samples are made at: less than a bundle's clips, since little of rain or wind lies higher.
export const WEATHER_SOUND_SAMPLE_RATE = 32000;

// A drop's landing is a burst of noise that rings briefly at a pitch of its own: where that pitch may lie (in Hz), how
// long the burst takes to die away (in seconds), and how narrowly it rings (nearer 1 rings longer, and purer).
const DROP_HZ = [700, 4200];
const DROP_DECAY_SECONDS = [0.0008, 0.005];
const DROP_RING = [0.9, 0.985];
// How many times as long as it takes to die away a drop is written out for, after which it is too faint to matter.
const DECAYS_WRITTEN = 7;
// What turns noise of every pitch alike into pink noise (Paul Kellet's three-pole filter): each pole's feedback and how
// much of the noise it takes, and how much of the noise goes straight through.
const PINK_FILTER = [[0.99765, 0.099046], [0.963, 0.2965164], [0.57, 1.0526913]];
const PINK_DIRECT = 0.1848;
const TAU = 2 * Math.PI;

const dropTemp = new Float32Array(Math.ceil(DECAYS_WRITTEN * WEATHER_SOUND_SAMPLE_RATE
    * (DROP_DECAY_SECONDS[1] - 1 / (WEATHER_SOUND_SAMPLE_RATE * Math.log(DROP_RING[1])))));

// The weather's samples (see WeatherSoundGraph): made in the browser when a room has weather to hear, the same every
// time, and played over and over, so each begins where it ends.
const WeatherSoundSynthUtil =
{
    // Noise as loud in each octave as in the next (pink), between -1 and 1, which the filters it plays through color
    // as wind or as rain.
    makeNoise: (seconds: number, seed: number): Float32Array =>
    {
        const random = makeRandom(seed);
        const samples = new Float32Array(Math.round(seconds * WEATHER_SOUND_SAMPLE_RATE));
        for (let i = 0; i < samples.length; ++i)
            samples[i] = 2 * random() - 1;
        // Twice over, the first time only to take the filter to where the samples' end leaves it, for the seam's sake.
        const sums = PINK_FILTER.map(() => 0);
        let loudest = 0;
        for (let pass = 0; pass < 2; ++pass)
        {
            for (let i = 0; i < samples.length; ++i)
            {
                const white = samples[i];
                let pink = PINK_DIRECT * white;
                for (let k = 0; k < PINK_FILTER.length; ++k)
                {
                    sums[k] = PINK_FILTER[k][0] * sums[k] + PINK_FILTER[k][1] * white;
                    pink += sums[k];
                }
                if (pass == 0)
                    continue;
                samples[i] = pink;
                loudest = Math.max(loudest, Math.abs(pink));
            }
        }
        for (let i = 0; i < samples.length; ++i)
            samples[i] /= loudest;
        return samples;
    },
    // Drops landing one by one, so many a second, each when it happens to, the loudest of them reaching 1. One still
    // sounding at the end goes on at the beginning. loudnessSkew: most land soft and a few loud, the more so the
    // higher it is (1 for as many of each).
    makeDrops: (seconds: number, dropsPerSecond: number, loudnessSkew: number, seed: number): Float32Array =>
    {
        const random = makeRandom(seed);
        const samples = new Float32Array(Math.round(seconds * WEATHER_SOUND_SAMPLE_RATE));
        const numDrops = Math.round(seconds * dropsPerSecond);
        for (let drop = 0; drop < numDrops; ++drop)
        {
            const start = Math.floor(random() * samples.length);
            const loudness = Math.pow(random(), loudnessSkew);
            // Pitches are judged in ratios.
            const hz = DROP_HZ[0] * Math.pow(DROP_HZ[1] / DROP_HZ[0], random());
            addDrop(samples, start, loudness, hz, between(DROP_DECAY_SECONDS, random()), between(DROP_RING, random()),
                random);
        }
        return samples;
    },
}

// Noise dying away, each sample less the one before it (which takes its thud), through a resonator of two poles.
function addDrop(samples: Float32Array, start: number, loudness: number, hz: number, decaySeconds: number, ring: number,
    random: () => number): void
{
    const decay = Math.exp(-1 / (decaySeconds * WEATHER_SOUND_SAMPLE_RATE));
    const ringSeconds = -1 / (WEATHER_SOUND_SAMPLE_RATE * Math.log(ring));
    const length = Math.min(dropTemp.length,
        Math.ceil(DECAYS_WRITTEN * (decaySeconds + ringSeconds) * WEATHER_SOUND_SAMPLE_RATE));
    const feedback1 = 2 * ring * Math.cos(TAU * hz / WEATHER_SOUND_SAMPLE_RATE);
    const feedback2 = -ring * ring;
    let level = 1;
    let lastNoise = 0;
    let last1 = 0;
    let last2 = 0;
    let loudest = 0;
    for (let i = 0; i < length; ++i)
    {
        const noise = 2 * random() - 1;
        const sample = level * (noise - lastNoise) + feedback1 * last1 + feedback2 * last2;
        lastNoise = noise;
        level *= decay;
        last2 = last1;
        last1 = sample;
        dropTemp[i] = sample;
        loudest = Math.max(loudest, Math.abs(sample));
    }
    if (loudest == 0)
        return;
    const gain = loudness / loudest;
    for (let i = 0; i < length; ++i)
        samples[(start + i) % samples.length] += gain * dropTemp[i];
}

function between([least, most]: number[], share: number): number
{
    return least + (most - least) * share;
}

// Numbers from 0 up to 1 that come the same from a seed every time (mulberry32).
function makeRandom(seed: number): () => number
{
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export default WeatherSoundSynthUtil;
