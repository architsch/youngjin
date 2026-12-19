// All a rent kiosk keeps, stored as its ZoneRent metadata (see ZoneRentStateUtil): the home it rents out, which an admin
// sets, and who rents it, which the server does (see HomeRentServerUtil).
export default interface ZoneRentState
{
    // What the home's restricted zones are all named (see HomeUtil). "" until an admin says.
    zoneName: string;
    // In whole dollars.
    monthlyFee: number;
    // "" while nobody rents the home by this kiosk.
    renterUserName: string;
    // When the rent runs out, as Date.now() counts. 0 while there is none.
    rentEndTime: number;
    // The monthly fee the rent was paid at, which what is left of it is paid back at (see HomeUtil.getRefund), whatever
    // the kiosk asks since. 0 while there is none.
    paidFee: number;
}
