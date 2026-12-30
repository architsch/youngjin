// How a room's weather sounds where it is heard in full (see WeatherSoundMixUtil, WeatherSoundGraph). A level is how
// loud a part is, and a pitch is in Hz.
type WeatherSoundMix = {
    // The wind: the pitch its rush lies at, and how narrowly (the narrower, the more it howls). gustDepth is the share
    // of its loudness that comes and goes with its gusts, of which there are gustHz a second.
    windLevel: number,
    windHz: number,
    windSharpness: number,
    gustDepth: number,
    gustHz: number,
    // The rain: its drops heard one by one, their patter, and their hiss at its pitch. dropsRate is how fast the first
    // two play, deeper when slower.
    dropsLevel: number,
    patterLevel: number,
    hissLevel: number,
    dropsRate: number,
    hissHz: number,
};

export default WeatherSoundMix;
