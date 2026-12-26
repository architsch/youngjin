// The scale a room's rain or snow settings are read on (see RoomPrefsUtil): a drop's width or a flake's diameter
// (world units), how fast it falls and how fast the wind carries it across the ground (world units per second), and
// how far that speed strays as the wind wavers.
export type PrecipitationScale = {
    minSize: number,
    maxSize: number,
    minFallSpeed: number,
    maxFallSpeed: number,
    maxWindSpeed: number,
    maxTurbulence: number,
};
