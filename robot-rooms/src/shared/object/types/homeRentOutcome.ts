// How a user's asking at a rent kiosk ended: to rent its home, to extend their rent of it, or to end it (see
// HomeRentServerUtil). Only renting and extending cost them anything, and only ending pays anything back.
export type HomeRentOutcome = number;

export const HomeRentOutcomeEnumMap: Record<string, number> =
{
    // The home is theirs until the time its kiosk now says (for nothing, where it was theirs with nothing to extend yet).
    Rented: 0,
    // Someone else rents it, or the kiosk rents out no home (any more), or the user is a guest; or, to end a rent, it
    // isn't theirs.
    Unavailable: 1,
    // They rent another home already.
    RentsAnother: 2,
    TooFewDollars: 3,
    // It costs more by now than they were shown.
    PriceChanged: 4,
    // Their payment, or the end of their rent, couldn't be written.
    Failed: 5,
    // Their rent has ended, and what was left of it paid back.
    Terminated: 6,
}
