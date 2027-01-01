// What is seen outside a room while it is edited, but for what shows through the openings in its walls and ceiling, which is
// always the sky. A room stores the number (see RoomPrefs), so none is ever given to another.
export type RoomOutside = number;

export const RoomOutsideEnumMap: Record<string, number> =
{
    Sky: 0,
    Color: 1, // One color, with no weather to be seen or heard.
}
