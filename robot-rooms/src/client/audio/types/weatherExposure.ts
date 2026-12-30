// How much of the weather is heard from where the camera is (see WeatherExposureUtil): how loud, of its loudness out
// in the open, with nothing above this pitch (in Hz), and from which side (-1 for the left of the camera, 1 for its
// right).
type WeatherExposure = {
    level: number,
    cutoffHz: number,
    pan: number,
};

export default WeatherExposure;
