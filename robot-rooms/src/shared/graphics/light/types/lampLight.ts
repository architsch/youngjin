// The light an object casts on the room, set as a lamp's is (see LampLightUtil): its color, a position in the light
// palette, how strong it is, and how far it reaches.
export default interface LampLight
{
    colorIndex: number;
    intensity: number;
    range: number;
}
