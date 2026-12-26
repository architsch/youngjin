// A home a user has paid to rent, as their row keeps it (see DBUser.homeRents). Past its end, they rent it no longer.
type HomeRent = {
    roomID: string;
    // What the home's restricted zones are all named (see HomeUtil).
    zoneName: string;
    // As Date.now() counts.
    rentEndTime: number;
}

export default HomeRent;
