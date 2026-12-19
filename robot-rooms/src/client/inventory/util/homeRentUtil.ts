import { InventoryItemTypeEnumMap } from "../../../shared/inventory/types/inventoryItemType";
import { HomeOffer } from "../../../shared/object/types/homeOffer";
import { HomeRentOutcome, HomeRentOutcomeEnumMap } from "../../../shared/object/types/homeRentOutcome";
import RentHomeResultSignal from "../../../shared/object/types/rentHomeResultSignal";
import RentHomeSignal from "../../../shared/object/types/rentHomeSignal";
import TerminateRentSignal from "../../../shared/object/types/terminateRentSignal";
import HomeUtil, { HOME_SIGN_WORDS } from "../../../shared/object/util/homeUtil";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import { UserTypeEnumMap } from "../../../shared/user/types/userType";
import App from "../../app";
import SocketsClient from "../../networking/client/socketsClient";
import SpeechBubbleButton from "../../object/types/speechBubbleButton";
import { dollarsSpentObservable, inventoryGainObservable, notificationMessageObservable }
    from "../../system/clientObservables";
import ServerClockUtil from "../../system/util/serverClockUtil";
import PopupUtil from "../../ui/util/popupUtil";
import ClientInventoryManager from "../clientInventoryManager";
import PurchaseWaitUtil from "./purchaseWaitUtil";

// What names it among the purchases awaiting an answer.
const PURCHASE = "homeRent";
// A kiosk's buttons' ids, after which comes the kiosk's.
export const KIOSK_BUTTON_ID_PREFIX = "kioskButton.";
export const KIOSK_TERMINATE_BUTTON_ID_PREFIX = "kioskTerminateButton.";
export const EXTEND_RENT_NOTE = "Extend your rent at any time. Once it expires, someone else may take over your home!";
export const TERMINATION_UNAVAILABLE_MESSAGE = "This rent can't be terminated now.";

const REFUSAL_MESSAGES: {[outcome: HomeRentOutcome]: string} = {
    [HomeRentOutcomeEnumMap.Unavailable]: "This home can't be rented now.",
    [HomeRentOutcomeEnumMap.RentsAnother]: "You can rent only one home at a time.",
    [HomeRentOutcomeEnumMap.TooFewDollars]: "You don't have enough dollars.",
    [HomeRentOutcomeEnumMap.PriceChanged]: "The price has just changed. Try again.",
    [HomeRentOutcomeEnumMap.Failed]: "That didn't go through, and no dollars were spent. Try again.",
};
const TERMINATION_REFUSAL_MESSAGES: {[outcome: HomeRentOutcome]: string} = {
    [HomeRentOutcomeEnumMap.Unavailable]: TERMINATION_UNAVAILABLE_MESSAGE,
    [HomeRentOutcomeEnumMap.Failed]: "That didn't go through, and your rent goes on. Try again.",
};

// The kiosk last asked at, and whether to end the rent there, until the answer comes.
let asked: {objectId: string, terminating: boolean, onDone: () => void} | undefined = undefined;

// Renting a home at its kiosk, and extending or ending the rent of it (see HomeUtil). The kiosk's buttons, in a bubble
// under it, open a popup each (see RentHomeForm, TerminateRentForm), whose own asks the server. Only the server's answer
// makes a home the user's or ends their rent, so that nothing shows as spent, paid back or rented that wasn't (see
// PurchaseWaitUtil).
const HomeRentUtil =
{
    // The buttons a kiosk shows the user near it (see ZoneRentGameObject), one under another, over its words (see
    // getWords). For a home of theirs, the one that ends their rent, with what that pays back by now. Then the one for
    // what it offers them, if anything, at what that costs by now, and to be pressed only by one who can pay that, or by
    // a guest, who is then told to sign in first. An extension warns under it that a rent let run out may go to someone
    // else.
    getButtons: (objectId: string): SpeechBubbleButton[] =>
    {
        const buttons: SpeechBubbleButton[] = [];
        const refund = HomeRentUtil.getRefund(objectId);
        if (refund != undefined)
        {
            buttons.push({
                id: `${KIOSK_TERMINATE_BUTTON_ID_PREFIX}${objectId}`,
                label: HOME_SIGN_WORDS.terminateButton,
                dollars: refund,
                gain: true,
                disabled: false,
                onClick: () => PopupUtil.openPopup({popupType: "terminateRent", params: {objectId}}),
            });
        }
        const {offer, price} = HomeRentUtil.getOffer(objectId);
        if (offer != "none")
        {
            buttons.push({
                id: `${KIOSK_BUTTON_ID_PREFIX}${objectId}`,
                label: (offer == "rent") ? HOME_SIGN_WORDS.rentButton : HOME_SIGN_WORDS.extendButton,
                dollars: price,
                disabled: App.getUser().userType != UserTypeEnumMap.Guest && !HomeRentUtil.canAfford(price),
                note: (offer == "extend") ? EXTEND_RENT_NOTE : undefined,
                onClick: () => HomeRentUtil.open(objectId),
            });
        }
        return buttons;
    },
    // What a kiosk's bubble says under its buttons: to its renter, when their rent ends, by now; nothing to anyone else.
    getWords: (objectId: string): string =>
    {
        const room = App.getCurrentRoom();
        const kiosk = room?.objectById[objectId];
        if (room == undefined || kiosk == undefined)
            return "";
        const {renterUserName, rentEndTime} = HomeUtil.getStatus(room, kiosk);
        return (renterUserName.length > 0 && renterUserName == App.getUser().userName)
            ? `Rent ends in ${HomeUtil.describeDuration(rentEndTime - ServerClockUtil.now())}` : "";
    },
    // What a press on a kiosk's button for what it offers does.
    open: (objectId: string): void =>
    {
        // (As in the room editor, whose room no server holds.)
        if (App.getCurrentRoom()?.roomType == RoomTypeEnumMap.SinglePlayer)
            notificationMessageObservable.set("Homes can be rented only in multiplayer rooms.");
        else if (App.getUser().userType == UserTypeEnumMap.Guest)
            PopupUtil.openPopup({popupType: "signInNeeded", params: {message: "You must sign-in to rent a home"}});
        else
            PopupUtil.openPopup({popupType: "rentHome", params: {objectId}});
    },
    // What a kiosk of the room offers the user now, what it costs, and how much later the rent would end: nothing, for one
    // that is gone.
    getOffer: (objectId: string): {offer: HomeOffer, price: number, timeAdded: number} =>
    {
        const room = App.getCurrentRoom();
        const kiosk = room?.objectById[objectId];
        if (room == undefined || kiosk == undefined)
            return {offer: "none", price: 0, timeAdded: 0};
        const status = HomeUtil.getStatus(room, kiosk);
        const now = ServerClockUtil.now();
        return {
            offer: HomeUtil.getOffer(status, App.getUser(), now),
            price: HomeUtil.getPrice(status.monthlyFee, status.rentEndTime, now),
            timeAdded: HomeUtil.getTimeAdded(status.rentEndTime, now),
        };
    },
    // What ending the user's rent of the home a kiosk of the room names would pay back now (see HomeUtil.getRefund), if
    // the kiosk says they rent it.
    getRefund: (objectId: string): number | undefined =>
    {
        const room = App.getCurrentRoom();
        const kiosk = room?.objectById[objectId];
        if (room == undefined || kiosk == undefined)
            return undefined;
        const {renterUserName, rentEndTime, paidFee} = HomeUtil.getStatus(room, kiosk);
        return (renterUserName.length > 0 && renterUserName == App.getUser().userName)
            ? HomeUtil.getRefund(paidFee, rentEndTime, ServerClockUtil.now()) : undefined;
    },
    canAfford: (price: number): boolean =>
    {
        return ClientInventoryManager.getDollarsShown() >= price;
    },
    // Takes up what a kiosk offers, at the price shown. elementId: what was clicked. onRented runs once it is paid for.
    rent: (objectId: string, price: number, elementId: string, onRented: () => void): void =>
    {
        const room = App.getCurrentRoom();
        if (room == undefined || PurchaseWaitUtil.isWaiting() || !HomeRentUtil.canAfford(price))
            return;
        asked = {objectId, terminating: false, onDone: onRented};
        PurchaseWaitUtil.start(PURCHASE, elementId);
        SocketsClient.emitRentHomeSignal(new RentHomeSignal(room.id, objectId, price));
    },
    // Ends the user's rent of the home a kiosk names, for what the server pays back by then. elementId: what was clicked.
    // onTerminated runs once it has ended.
    terminate: (objectId: string, elementId: string, onTerminated: () => void): void =>
    {
        const room = App.getCurrentRoom();
        if (room == undefined || PurchaseWaitUtil.isWaiting() || HomeRentUtil.getRefund(objectId) == undefined)
            return;
        asked = {objectId, terminating: true, onDone: onTerminated};
        PurchaseWaitUtil.start(PURCHASE, elementId);
        SocketsClient.emitTerminateRentSignal(new TerminateRentSignal(room.id, objectId));
    },
    // After what the kiosk says and the user holds now (see HomeRentServerUtil).
    onRentHomeResultSignalReceived: (signal: RentHomeResultSignal): void =>
    {
        // (An agent's camera page is told what its agent is, who asked by no page.)
        if (asked == undefined || asked.objectId != signal.objectId)
            return;
        const {terminating, onDone} = asked;
        asked = undefined;
        PurchaseWaitUtil.stop(PURCHASE);
        const {Rented, Terminated, Unavailable} = HomeRentOutcomeEnumMap;
        if (signal.outcome != (terminating ? Terminated : Rented))
        {
            const refusals = terminating ? TERMINATION_REFUSAL_MESSAGES : REFUSAL_MESSAGES;
            notificationMessageObservable.set(refusals[signal.outcome] ?? refusals[Unavailable]);
            return;
        }
        // (None, if it was the user's already, with nothing to extend yet, or nothing was left of it to pay back.)
        if (signal.dollars > 0)
        {
            if (terminating)
                inventoryGainObservable.set(InventoryItemTypeEnumMap.Dollar);
            else
                dollarsSpentObservable.set(signal.dollars);
        }
        onDone();
    },
}

export default HomeRentUtil;
