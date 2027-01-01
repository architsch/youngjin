// Which of a room's open areas are seen while it is edited. A room stores the number (see RoomPrefs), so none is ever given
// to another.
export type OpenAreaExposure = number;

export const OpenAreaExposureEnumMap: Record<string, number> =
{
    All: 0, // Solid blocks are not drawn, so every open area is seen through them.
    Near: 1, // Solid blocks stand in view, but for those in the way of what is selected.
}
