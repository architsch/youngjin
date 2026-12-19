// How a home stands, as one of its kiosks shows it (see HomeUtil).
export default interface HomeStatus
{
    zoneName: string;
    // Whether the room has any restricted zone of that name: without one, there is no home to rent.
    exists: boolean;
    // What this kiosk asks, in dollars.
    monthlyFee: number;
    // "" while nobody rents it.
    renterUserName: string;
    // 0 while nobody rents it.
    rentEndTime: number;
    // The monthly fee its rent was paid at (see ZoneRentState). 0 while nobody rents it.
    paidFee: number;
}
