import { HomeOffer } from "../../../shared/object/types/homeOffer";
import { HomeRentOutcome, HomeRentOutcomeEnumMap } from "../../../shared/object/types/homeRentOutcome";
import RentHomeResultSignal from "../../../shared/object/types/rentHomeResultSignal";
import RentHomeSignal from "../../../shared/object/types/rentHomeSignal";
import TerminateRentSignal from "../../../shared/object/types/terminateRentSignal";
import HomeUtil, { HOME_SIGN_WORDS } from "../../../shared/object/util/homeUtil";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import { MAX_HOMES_PER_USER } from "../../../shared/system/sharedConstants";
import { UserTypeEnumMap } from "../../../shared/user/types/userType";
import App from "../../app";
import SocketsClient from "../../networking/client/socketsClient";
import SpeechBubbleButton from "../../object/types/speechBubbleButton";
import { dollarsSpentObservable, notificationMessageObservable } from "../../system/clientObservables";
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

// What the user is told where the server refuses what they asked at a kiosk.
const REFUSAL_MESSAGES: {[asking in "rent" | "extend" | "terminate"]: {[outcome: HomeRentOutcome]: string}} = {
    rent: {
        [HomeRentOutcomeEnumMap.Unavailable]: "This home can't be rented now.",
        [HomeRentOutcomeEnumMap.TooManyHomes]: "You can rent only "
            + `${(MAX_HOMES_PER_USER == 1) ? "one home" : `${MAX_HOMES_PER_USER} homes`} at a time.`,
        [HomeRentOutcomeEnumMap.TooFewDollars]: "You don't have enough dollars.",
        [HomeRentOutcomeEnumMap.PriceChanged]: "The price has just changed. Try again.",
        [HomeRentOutcomeEnumMap.Failed]: "That didn't go through, and no dollars were spent. Try again.",
    },
    extend: {
        [HomeRentOutcomeEnumMap.Unavailable]: "This rent can't be extended now.",
        [HomeRentOutcomeEnumMap.Failed]: "That didn't go through. Try again.",
    },
    terminate: {
        [HomeRentOutcomeEnumMap.Unavailable]: TERMINATION_UNAVAILABLE_MESSAGE,
        [HomeRentOutcomeEnumMap.Failed]: "That didn't go through, and your rent goes on. Try again.",
    },
};

// The kiosk last asked at, and what, until the answer comes.
let asked: {objectId: string, asking: keyof typeof REFUSAL_MESSAGES, onDone: () => void} | undefined = undefined;

// Renting a home at its kiosk, and extending or ending the rent of it (see HomeUtil). Of the kiosk's buttons, in a bubble
// under it, those that rent and end open a popup each (see RentHomeForm, TerminateRentForm), whose own asks the server,
// and the one that extends, which costs nothing, asks it at once. Only the server's answer makes a home the user's, or
// extends or ends their rent, so that nothing shows as spent or rented that wasn't (see PurchaseWaitUtil).
const HomeRentUtil =
{
    // The buttons a kiosk shows the user near it (see ZoneRentGameObject), one under another. For a home of theirs, the one
    // that ends their rent, and, under when that ends (see getWords), the one that extends it: to be pressed only while the
    // rent can be extended, and then warning under it that a rent let run out may go to someone else; onExtended runs once
    // it has. For a home nobody rents, the one that rents it, at its fee, to be pressed only by one who can pay that, or by
    // a guest, who is then told to sign in first.
    getButtons: (objectId: string, onExtended: () => void): SpeechBubbleButton[] =>
    {
        const {offer, price} = HomeRentUtil.getOffer(objectId);
        const id = `${KIOSK_BUTTON_ID_PREFIX}${objectId}`;
        if (HomeRentUtil.isRenter(objectId))
        {
            const extendable = offer == "extend";
            return [{
                id: `${KIOSK_TERMINATE_BUTTON_ID_PREFIX}${objectId}`,
                label: HOME_SIGN_WORDS.terminateButton,
                disabled: false,
                onClick: () => PopupUtil.openPopup({popupType: "terminateRent", params: {objectId}}),
            }, {
                id,
                label: HOME_SIGN_WORDS.extendButton,
                disabled: !extendable,
                note: extendable ? EXTEND_RENT_NOTE : undefined,
                onClick: () => HomeRentUtil.extend(objectId, id, onExtended),
            }];
        }
        if (offer != "rent")
            return [];
        return [{
            id,
            label: HOME_SIGN_WORDS.rentButton,
            dollars: price,
            disabled: App.getUser().userType != UserTypeEnumMap.Guest && !HomeRentUtil.canAfford(price),
            onClick: () => HomeRentUtil.open(objectId),
        }];
    },
    // What a kiosk's bubble says under the first of its buttons: to its renter, when their rent ends, by now; nothing to
    // anyone else.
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
    // What a press on a kiosk's button that rents its home does.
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
    // What a kiosk of the room offers the user now, and what it costs: nothing, for one that is gone.
    getOffer: (objectId: string): {offer: HomeOffer, price: number} =>
    {
        const room = App.getCurrentRoom();
        const kiosk = room?.objectById[objectId];
        if (room == undefined || kiosk == undefined)
            return {offer: "none", price: 0};
        const status = HomeUtil.getStatus(room, kiosk);
        const offer = HomeUtil.getOffer(status, App.getUser(), ServerClockUtil.now());
        return {offer, price: HomeUtil.getPrice(status, offer)};
    },
    // Whether a kiosk of the room says the user rents its home.
    isRenter: (objectId: string): boolean =>
    {
        const room = App.getCurrentRoom();
        const kiosk = room?.objectById[objectId];
        if (room == undefined || kiosk == undefined)
            return false;
        const {renterUserName} = HomeUtil.getStatus(room, kiosk);
        return renterUserName.length > 0 && renterUserName == App.getUser().userName;
    },
    canAfford: (price: number): boolean =>
    {
        return ClientInventoryManager.getDollarsShown() >= price;
    },
    // Rents the home a kiosk names, at the price shown. elementId: what was clicked. onRented runs once it is paid for.
    rent: (objectId: string, price: number, elementId: string, onRented: () => void): void =>
    {
        const room = App.getCurrentRoom();
        if (room == undefined || PurchaseWaitUtil.isWaiting() || !HomeRentUtil.canAfford(price))
            return;
        asked = {objectId, asking: "rent", onDone: onRented};
        PurchaseWaitUtil.start(PURCHASE, elementId);
        SocketsClient.emitRentHomeSignal(new RentHomeSignal(room.id, objectId, price));
    },
    // Extends the user's rent of the home a kiosk names, for nothing, where it can be by now. elementId: what was clicked.
    // onExtended runs once it is extended.
    extend: (objectId: string, elementId: string, onExtended: () => void): void =>
    {
        const room = App.getCurrentRoom();
        if (room == undefined || PurchaseWaitUtil.isWaiting() || HomeRentUtil.getOffer(objectId).offer != "extend")
            return;
        asked = {objectId, asking: "extend", onDone: onExtended};
        PurchaseWaitUtil.start(PURCHASE, elementId);
        SocketsClient.emitRentHomeSignal(new RentHomeSignal(room.id, objectId, 0));
    },
    // Ends the user's rent of the home a kiosk names. elementId: what was clicked. onTerminated runs once it has ended.
    terminate: (objectId: string, elementId: string, onTerminated: () => void): void =>
    {
        const room = App.getCurrentRoom();
        if (room == undefined || PurchaseWaitUtil.isWaiting() || !HomeRentUtil.isRenter(objectId))
            return;
        asked = {objectId, asking: "terminate", onDone: onTerminated};
        PurchaseWaitUtil.start(PURCHASE, elementId);
        SocketsClient.emitTerminateRentSignal(new TerminateRentSignal(room.id, objectId));
    },
    // After what the kiosk says and the user holds now (see HomeRentServerUtil).
    onRentHomeResultSignalReceived: (signal: RentHomeResultSignal): void =>
    {
        // (An agent's camera page is told what its agent is, who asked by no page.)
        if (asked == undefined || asked.objectId != signal.objectId)
            return;
        const {asking, onDone} = asked;
        asked = undefined;
        PurchaseWaitUtil.stop(PURCHASE);
        const {Rented, Terminated, Unavailable} = HomeRentOutcomeEnumMap;
        if (signal.outcome != ((asking == "terminate") ? Terminated : Rented))
        {
            const refusals = REFUSAL_MESSAGES[asking];
            notificationMessageObservable.set(refusals[signal.outcome] ?? refusals[Unavailable]);
            return;
        }
        if (signal.dollars > 0)
            dollarsSpentObservable.set(signal.dollars);
        onDone();
    },
}

export default HomeRentUtil;
