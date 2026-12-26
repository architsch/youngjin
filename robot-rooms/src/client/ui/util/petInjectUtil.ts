import App from "../../app";
import ClientInventoryManager from "../../inventory/clientInventoryManager";
import SocketsClient from "../../networking/client/socketsClient";
import SpeechBubbleButton from "../../object/types/speechBubbleButton";
import { dollarsSpentObservable } from "../../system/clientObservables";
import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import InjectPetSignal from "../../../shared/object/types/injectPetSignal";
import { PetInjection, PetInjectionEnumMap } from "../../../shared/object/types/petInjection";
import { ScreenControl } from "../../../shared/object/types/screenControl";
import PetInjectionUtil from "../../../shared/object/util/petInjectionUtil";

// A second press this soon after one is taken for the same press, in milliseconds.
const REPEAT_GUARD_MS = 400;
let injectedAt = -Infinity;
// A plea's button's id, after which come the control it stands for and its pet's id.
export const PLEA_BUTTON_ID_PREFIX = "petPleaButton.";

// Putting a battery or a wrench into a pet, by the tools of the one the user has selected (see PetEditOptions) or the
// button in a failing one's plea: the server does it, for what it costs, and tells the room (see PetServerUtil).
const PetInjectUtil =
{
    // The buttons that stand in a pet's plea for the controls it pictures (see PetLineMap), each doing what the one among
    // the pet's tools does.
    getPleaButtons: (pet: AddObjectSignal): SpeechBubbleButton[] =>
    {
        const createButton = (control: ScreenControl, label: string, injection: PetInjection): SpeechBubbleButton => ({
            id: `${PLEA_BUTTON_ID_PREFIX}${control}.${pet.objectId}`,
            control,
            label,
            dollars: PetInjectionUtil.getPrice(injection),
            disabled: !PetInjectUtil.canInject(pet, injection),
            onClick: () => PetInjectUtil.inject(pet, injection),
        });
        return [
            ...(PetInjectionUtil.takesBattery(pet) ? [createButton("battery", "Charge", PetInjectionEnumMap.Battery)] : []),
            ...(PetInjectionUtil.takesWrench(pet) ? [createButton("wrench", "Repair", PetInjectionEnumMap.Wrench)] : []),
        ];
    },
    // Whether the user can put one into the pet now: it would be the better for it, and they have the dollars.
    canInject: (pet: AddObjectSignal, injection: PetInjection): boolean =>
    {
        return PetInjectionUtil.canInject(pet, injection)
            && ClientInventoryManager.getDollarsShown() >= PetInjectionUtil.getPrice(injection);
    },
    inject: (pet: AddObjectSignal, injection: PetInjection): void =>
    {
        const room = App.getCurrentRoom();
        const now = performance.now();
        if (room == undefined || now - injectedAt < REPEAT_GUARD_MS || !PetInjectUtil.canInject(pet, injection))
            return;
        injectedAt = now;
        SocketsClient.emitInjectPetSignal(new InjectPetSignal(room.id, pet.objectId, injection));
        // What it costs the server takes as it does it; the count shows it spent.
        dollarsSpentObservable.set(PetInjectionUtil.getPrice(injection));
    },
}

export default PetInjectUtil;
