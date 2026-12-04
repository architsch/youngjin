import { PET_SALE_PRICE_DOLLARS } from "../../system/sharedConstants";

const PetSaleUtil =
{
    // What its owner is paid for a pet in such health (from 0 to 1) as they sell it: its sale price in full health, and
    // as much less as its health is, to the nearest dollar.
    getPrice: (health: number): number =>
    {
        return Math.round(PET_SALE_PRICE_DOLLARS * Math.min(1, Math.max(0, health)));
    },
}

export default PetSaleUtil;
