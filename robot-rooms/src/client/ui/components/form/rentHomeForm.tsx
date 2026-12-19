import { useEffect, useReducer, useRef } from "react";
import Spacer from "../basic/spacer";
import PriceTag from "../basic/priceTag";
import Button from "../input/button";
import Text from "../basic/text";
import Form from "./form";
import SpinnerIcon from "../../svg/icons/spinnerIcon";
import RentHomeProps from "../../types/rentHomeProps";
import PopupUtil from "../../util/popupUtil";
import HomeRentUtil from "../../../inventory/util/homeRentUtil";
import { dollarsInFlightObservable, inventoryObservable, notificationMessageObservable,
    pendingPurchaseElementObservable } from "../../../system/clientObservables";
import HomeUtil from "../../../../shared/object/util/homeUtil";
import { HOME_RENT_PERIOD_MS } from "../../../../shared/system/sharedConstants";

const LISTENER_KEY = "ui.rentHomeForm";
const RENT_BUTTON_ID = "rentHomeButton";
const NEW_RENT_WARNING = `Warning: Your rent will last for ${HomeUtil.describeDuration(HOME_RENT_PERIOD_MS)}. `
    + "Extend it before it expires, or someone else may take over your home.";
// How often the offer is read anew: its price and the time it adds run on, and someone else may take the home up.
const REFRESH_MS = 500;

// What pressing a rent kiosk's button asks (see HomeRentUtil): whether to rent the home, or extend the user's rent of it,
// for what that costs by now. Closes once that is paid for, or once the kiosk offers the user nothing any more.
export default function RentHomeForm({objectId}: RentHomeProps)
{
    const [, refresh] = useReducer((x: number) => x + 1, 0);
    useEffect(() => {
        const interval = setInterval(refresh, REFRESH_MS);
        inventoryObservable.addListener(LISTENER_KEY, refresh);
        dollarsInFlightObservable.addListener(LISTENER_KEY, refresh);
        pendingPurchaseElementObservable.addListener(LISTENER_KEY, refresh);
        return () => {
            clearInterval(interval);
            inventoryObservable.removeListener(LISTENER_KEY);
            dollarsInFlightObservable.removeListener(LISTENER_KEY);
            pendingPurchaseElementObservable.removeListener(LISTENER_KEY);
        };
    }, []);

    const waiting = pendingPurchaseElementObservable.peek() == RENT_BUTTON_ID;
    const {offer, price, timeAdded} = HomeRentUtil.getOffer(objectId);
    // What is asked stays as it was once the offer is gone, as it is for a moment before the answer that it was paid for.
    const shown = useRef({extending: false, price: 0, timeAdded: 0});
    if (offer != "none")
        shown.current = {extending: offer == "extend", price, timeAdded};
    const {extending} = shown.current;

    const closed = useRef(false);
    const close = () => {
        if (closed.current)
            return;
        closed.current = true;
        PopupUtil.closePopup();
    };
    const offerGone = offer == "none" && !waiting;
    useEffect(() => {
        if (!offerGone || closed.current)
            return;
        notificationMessageObservable.set(extending ? "This rent can't be extended now." : "This home can't be rented now.");
        close();
    }, [offerGone]);

    return <Form id="rentHomeForm">
        <Text size="lg" content={extending
            ? `Want to extend this rent by ${HomeUtil.describeDuration(shown.current.timeAdded)}?` : "Want to rent this home?"}/>
        {!extending && <Text size="sm" align="center" content={NEW_RENT_WARNING} additionalClassNames="max-w-xs self-center"/>}
        <Spacer size="sm"/>
        <Button id={RENT_BUTTON_ID} name={extending ? "Extend" : "Rent"} size="md" color="green"
            disabled={!waiting && !HomeRentUtil.canAfford(shown.current.price)}
            onClick={() => HomeRentUtil.rent(objectId, shown.current.price, RENT_BUTTON_ID, close)}>
            {waiting ? <div className="size-5 text-white"><SpinnerIcon/></div>
                : <PriceTag dollars={shown.current.price} inButton={true}/>}
        </Button>
    </Form>
}
