import { useEffect, useReducer, useRef } from "react";
import Spacer from "../basic/spacer";
import Button from "../input/button";
import Text from "../basic/text";
import Form from "./form";
import SpinnerIcon from "../../svg/icons/spinnerIcon";
import TerminateRentProps from "../../types/terminateRentProps";
import PopupUtil from "../../util/popupUtil";
import useConfirmArming from "../../util/confirmArming";
import HomeRentUtil, { TERMINATION_UNAVAILABLE_MESSAGE } from "../../../inventory/util/homeRentUtil";
import { notificationMessageObservable, pendingPurchaseElementObservable } from "../../../system/clientObservables";
import { TERMINATE_RENT_ARMING_DELAY_MS } from "../../../system/clientConstants";

const LISTENER_KEY = "ui.terminateRentForm";
const TERMINATE_BUTTON_ID = "terminateRentButton";
// How often it is asked anew whether the rent is still theirs: it may run out, or an admin take its kiosk down.
const REFRESH_MS = 500;

// What pressing a kiosk's Terminate Rent asks (see HomeRentUtil): whether to end the user's rent of the home now. Closes
// once it has ended, or once the kiosk no longer says it is theirs.
export default function TerminateRentForm({objectId}: TerminateRentProps)
{
    const [, refresh] = useReducer((x: number) => x + 1, 0);
    useEffect(() => {
        const interval = setInterval(refresh, REFRESH_MS);
        pendingPurchaseElementObservable.addListener(LISTENER_KEY, refresh);
        return () => {
            clearInterval(interval);
            pendingPurchaseElementObservable.removeListener(LISTENER_KEY);
        };
    }, []);
    const armed = useConfirmArming(TERMINATE_RENT_ARMING_DELAY_MS);

    const waiting = pendingPurchaseElementObservable.peek() == TERMINATE_BUTTON_ID;
    const closed = useRef(false);
    const close = () => {
        if (closed.current)
            return;
        closed.current = true;
        PopupUtil.closePopup();
    };
    // (It is gone for a moment before the answer that it has ended, too.)
    const rentGone = !HomeRentUtil.isRenter(objectId) && !waiting;
    useEffect(() => {
        if (!rentGone || closed.current)
            return;
        notificationMessageObservable.set(TERMINATION_UNAVAILABLE_MESSAGE);
        close();
    }, [rentGone]);

    return <Form id="terminateRentForm">
        <Text size="lg" content="Do you really want to terminate your rent?"/>
        <Text size="sm" align="center" content="You will no longer be able to edit your home!"/>
        <Spacer size="sm"/>
        <Button id={TERMINATE_BUTTON_ID} name="Terminate" size="md" color="red" onClick={() => {
            if (armed())
                HomeRentUtil.terminate(objectId, TERMINATE_BUTTON_ID, close);
        }}>
            {waiting && <div className="size-5 text-white"><SpinnerIcon/></div>}
        </Button>
    </Form>
}
