// How a user's asking at a rent kiosk ended: to rent its home, to extend their rent of it, or to end it (see
// HomeRentServerUtil). Only renting costs them anything, and nothing pays anything back.
export type HomeRentOutcome = number;

export const HomeRentOutcomeEnumMap: Record<string, number> =
{
    // The home is theirs until the time its kiosk now says.
    Rented: 0,
    // Someone else rents it, or the kiosk rents out no home (any more), or the user is a guest or an agent; or, to extend a
    // rent, it is too soon; or, to end one, it isn't theirs.
    Unavailable: 1,
    // They rent as many homes already as anyone may (see MAX_HOMES_PER_USER).
    TooManyHomes: 2,
    TooFewDollars: 3,
    // It costs more by now than they were shown, as an extension does once their rent has run out.
    PriceChanged: 4,
    // Their rent, or its end, couldn't be written.
    Failed: 5,
    // Their rent has ended.
    Terminated: 6,
}
