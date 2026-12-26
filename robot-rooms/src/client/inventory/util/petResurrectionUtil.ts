import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import ResurrectPetResultSignal from "../../../shared/object/types/resurrectPetResultSignal";
import ResurrectPetSignal from "../../../shared/object/types/resurrectPetSignal";
import PetRecordUtil, { MAX_PETS_PER_USER } from "../../../shared/object/util/petRecordUtil";
import PetScrapUtil from "../../../shared/object/util/petScrapUtil";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import { PET_PRICE_DOLLARS } from "../../../shared/system/sharedConstants";
import App from "../../app";
import SocketsClient from "../../networking/client/socketsClient";
import ClientObjectManager from "../../object/clientObjectManager";
import SpeechBubbleButton from "../../object/types/speechBubbleButton";
import { dollarsSpentObservable, notificationMessageObservable } from "../../system/clientObservables";
import PopupUtil from "../../ui/util/popupUtil";
import ClientInventoryManager from "../clientInventoryManager";
import PurchaseWaitUtil from "./purchaseWaitUtil";

// What names it among the purchases awaiting an answer.
const PURCHASE = "petResurrection";
// A dead pet's button's id, after which comes its scrap's.
export const RESURRECT_BUTTON_ID_PREFIX = "resurrectButton.";

// The scrap last asked at, until the answer comes.
let askedObjectId: string | undefined = undefined;

// Bringing a pet of the user's back from its scrap, by the button in what that says to them alone (see
// PetScrapGameObject). Only the server's answer spends anything or has the pet come back, so that nothing shows as spent
// that wasn't (see PurchaseWaitUtil).
const PetResurrectionUtil =
{
    // Nothing to anyone but the pet's owner, nor to them once it is back or on its way. To be pressed only by one who can
    // pay for it.
    getButtons: (scrap: AddObjectSignal): SpeechBubbleButton[] =>
    {
        const room = App.getCurrentRoom();
        if (room == undefined || room.roomType == RoomTypeEnumMap.SinglePlayer
            || !PetScrapUtil.isOfferedTo(room, scrap, App.getUser().id))
        {
            return [];
        }
        const id = `${RESURRECT_BUTTON_ID_PREFIX}${scrap.objectId}`;
        return [{
            id,
            before: "I'm dead.",
            label: "Resurrect",
            after: "me",
            dollars: PET_PRICE_DOLLARS,
            disabled: ClientInventoryManager.getDollarsShown() < PET_PRICE_DOLLARS,
            onClick: () => PetResurrectionUtil.resurrect(scrap.objectId, id),
        }];
    },
    // Asks for the pet back from its scrap, or says why it can't be had. elementId: what was clicked.
    resurrect: (objectId: string, elementId: string): void =>
    {
        const room = App.getCurrentRoom();
        const player = ClientObjectManager.getMyPlayer();
        if (room == undefined || player == undefined || PurchaseWaitUtil.isWaiting())
            return;
        if (PetRecordUtil.getPlayerRecords(player.params).length >= MAX_PETS_PER_USER)
        {
            PopupUtil.openPopup({popupType: "notice", params: {
                message: `You can have only ${MAX_PETS_PER_USER} pets at a time. Sell one to bring this one back.`}});
            return;
        }
        askedObjectId = objectId;
        PurchaseWaitUtil.start(PURCHASE, elementId);
        SocketsClient.emitResurrectPetSignal(new ResurrectPetSignal(room.id, objectId));
    },
    // After what the scrap shows and the user holds now (see PetServerUtil).
    onResurrectPetResultSignalReceived: (signal: ResurrectPetResultSignal): void =>
    {
        // (An agent's camera page is told what its agent is, who asked by no page.)
        if (askedObjectId == undefined || askedObjectId != signal.objectId)
            return;
        askedObjectId = undefined;
        PurchaseWaitUtil.stop(PURCHASE);
        if (signal.resurrected)
            dollarsSpentObservable.set(PET_PRICE_DOLLARS);
        else
            notificationMessageObservable.set("That didn't go through, and no dollars were spent. Try again.");
    },
}

export default PetResurrectionUtil;
