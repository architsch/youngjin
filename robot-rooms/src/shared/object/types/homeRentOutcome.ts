// How a user's asking to rent a home, or to extend their rent of it, ended (see HomeRentServerUtil). Only the first
// costs them anything.
export type HomeRentOutcome = number;

export const HomeRentOutcomeEnumMap: Record<string, number> =
{
    // The home is theirs until the time its kiosk now says (for nothing, where it was theirs with nothing to extend yet).
    Rented: 0,
    // Someone else rents it, or the kiosk rents out no home (any more), or the user is a guest.
    Unavailable: 1,
    // They rent another home already.
    RentsAnother: 2,
    TooFewDollars: 3,
    // It costs more by now than they were shown.
    PriceChanged: 4,
    // Their payment couldn't be written.
    Failed: 5,
}
