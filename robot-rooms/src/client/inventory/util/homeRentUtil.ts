import { HomeOffer } from "../../../shared/object/types/homeOffer";
import { HomeRentOutcome, HomeRentOutcomeEnumMap } from "../../../shared/object/types/homeRentOutcome";
import RentHomeResultSignal from "../../../shared/object/types/rentHomeResultSignal";
import RentHomeSignal from "../../../shared/object/types/rentHomeSignal";
import HomeUtil, { HOME_SIGN_WORDS } from "../../../shared/object/util/homeUtil";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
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
// A kiosk's button's id, after which comes the kiosk's.
export const KIOSK_BUTTON_ID_PREFIX = "kioskButton.";
export const EXTEND_RENT_NOTE = "Extend your rent at any time. Once it expires, someone else may take over your home!";

const REFUSAL_MESSAGES: {[outcome: HomeRentOutcome]: string} = {
    [HomeRentOutcomeEnumMap.Unavailable]: "This home can't be rented now.",
    [HomeRentOutcomeEnumMap.RentsAnother]: "You can rent only one home at a time.",
    [HomeRentOutcomeEnumMap.TooFewDollars]: "You don't have enough dollars.",
    [HomeRentOutcomeEnumMap.PriceChanged]: "The price has just changed. Try again.",
    [HomeRentOutcomeEnumMap.Failed]: "That didn't go through, and no dollars were spent. Try again.",
};

// The kiosk last asked at, until the answer comes.
let asked: {objectId: string, onRented: () => void} | undefined = undefined;

// Renting a home at its kiosk, and extending the rent of it (see HomeUtil). The kiosk's button, in a bubble under it,
// opens a popup (see RentHomeForm), whose own asks the server. Only the server's answer makes a home the user's, so that
// nothing shows as spent or rented that wasn't (see PurchaseWaitUtil).
const HomeRentUtil =
{
    // The button a kiosk shows the user near it (see ZoneRentGameObject): for what it offers them, at what that costs by
    // now, and to be pressed only by one who can pay that, or by a guest, who is then told to sign in first. An extension
    // warns under it that a rent let run out may go to someone else. None, where it offers nothing.
    getButton: (objectId: string): SpeechBubbleButton | undefined =>
    {
        const {offer, price} = HomeRentUtil.getOffer(objectId);
        if (offer == "none")
            return undefined;
        return {
            id: `${KIOSK_BUTTON_ID_PREFIX}${objectId}`,
            label: (offer == "rent") ? HOME_SIGN_WORDS.rentButton : HOME_SIGN_WORDS.extendButton,
            dollars: price,
            disabled: App.getUser().userType != UserTypeEnumMap.Guest && !HomeRentUtil.canAfford(price),
            note: (offer == "extend") ? EXTEND_RENT_NOTE : undefined,
            onClick: () => HomeRentUtil.open(objectId),
        };
    },
    // What a press on a kiosk's button does.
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
        asked = {objectId, onRented};
        PurchaseWaitUtil.start(PURCHASE, elementId);
        SocketsClient.emitRentHomeSignal(new RentHomeSignal(room.id, objectId, price));
    },
    // After what the kiosk says and the user holds now (see HomeRentServerUtil).
    onRentHomeResultSignalReceived: (signal: RentHomeResultSignal): void =>
    {
        // (An agent's camera page is told what its agent is, who asked by no page.)
        if (asked == undefined || asked.objectId != signal.objectId)
            return;
        const {onRented} = asked;
        asked = undefined;
        PurchaseWaitUtil.stop(PURCHASE);
        if (signal.outcome != HomeRentOutcomeEnumMap.Rented)
        {
            notificationMessageObservable.set(REFUSAL_MESSAGES[signal.outcome]);
            return;
        }
        // (None, if it was the user's already, with nothing to extend yet.)
        if (signal.dollars > 0)
            dollarsSpentObservable.set(signal.dollars);
        onRented();
    },
}

export default HomeRentUtil;
