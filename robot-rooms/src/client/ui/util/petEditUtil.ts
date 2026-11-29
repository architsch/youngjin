import ObjectSelection from "../../graphics/types/gizmo/objectSelection";
import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import PetIdentityUtil from "../../../shared/object/util/petIdentityUtil";
import ObjectEditUtil from "./objectEditUtil";
import PetGenerationUtil from "./petGenerationUtil";
import PopupUtil from "./popupUtil";

const IDENTITY_KEY = ObjectMetadataKeyEnumMap.PetIdentity;

// Changing who the selected pet is (see PetEditOptions), from the form one is generated with (see GeneratePetForm):
// an admin's to do, to a pet the room keeps (see ServerPetObjectTypeConfig). All of it changes, its sign too, as one
// edit, which an undo takes back.
const PetEditUtil =
{
    // Whether the user may change who the pet is, as the server will check it.
    canEdit: (selection: ObjectSelection): boolean =>
    {
        return ObjectEditUtil.canSetObjectMetadata(selection, IDENTITY_KEY,
            selection.gameObject.params.metadata[IDENTITY_KEY]?.str ?? "");
    },
    open: (selection: ObjectSelection): void =>
    {
        PopupUtil.openPopup({popupType: "editPet", params: {pet: selection}});
    },
    // What the form holds, as PetGenerationUtil.makeIdentity takes it. Nothing, if the pet is gone meanwhile.
    save: (selection: ObjectSelection, name: string, traitLevels: number[], fixedHealthIndex: number,
        fixedEnergyIndex: number, colorIndex: number, zodiac: number): void =>
    {
        PopupUtil.closePopup();
        ObjectEditUtil.trySetObjectMetadata(selection, IDENTITY_KEY, PetIdentityUtil.encode(PetGenerationUtil.makeIdentity(
            name, traitLevels, fixedHealthIndex, fixedEnergyIndex, colorIndex, true, zodiac)));
    },
}

export default PetEditUtil;
