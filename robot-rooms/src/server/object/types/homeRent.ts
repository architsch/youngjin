// The home a user has paid to rent, as their row keeps it (see DBUser.homeRent). Past its end, they rent none.
type HomeRent = {
    roomID: string;
    // What the home's restricted zones are all named (see HomeUtil).
    zoneName: string;
    // As Date.now() counts. 0 for a user who has never rented one.
    rentEndTime: number;
}

export default HomeRent;
