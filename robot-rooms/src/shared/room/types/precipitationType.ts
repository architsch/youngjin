// What falls from a room's sky. A room stores the number (see RoomPrefs), so none is ever given to another.
export type PrecipitationType = number;

export const PrecipitationTypeEnumMap: Record<string, number> =
{
    None: 0,
    Rain: 1,
    Snow: 2,
}
