import ConfirmProps from "./confirmProps";
import DoorDestinationProps from "./doorDestinationProps";
import DoorSettingsProps from "./doorSettingsProps";
import EditPetProps from "./editPetProps";
import GeneratePetProps from "./generatePetProps";
import ImageChooserProps from "./imageChooserProps";
import PetZodiacProps from "./petZodiacProps";
import RentHomeProps from "./rentHomeProps";
import RoomFilePreviewProps from "./roomFilePreviewProps";
import SignInNeededProps from "./signInNeededProps";
import TerminateRentProps from "./terminateRentProps";
import WebPageProps from "./webPageProps";

type PopupState =
    | { popupType: "none" }
    | { popupType: "authPrompt" }
    | { popupType: "confirm", params: ConfirmProps }
    | { popupType: "myRoomWelcome" }
    | { popupType: "imageChooser"; params: ImageChooserProps }
    | { popupType: "doorDestination"; params: DoorDestinationProps }
    | { popupType: "doorSettings"; params: DoorSettingsProps }
    | { popupType: "consoleLog" }
    | { popupType: "adminAssetSettings" }
    | { popupType: "roomFilePreview"; params: RoomFilePreviewProps }
    | { popupType: "webPage"; params: WebPageProps }
    | { popupType: "generatePet"; params: GeneratePetProps }
    | { popupType: "editPet"; params: EditPetProps }
    | { popupType: "petZodiac"; params: PetZodiacProps }
    | { popupType: "signInNeeded"; params: SignInNeededProps }
    | { popupType: "rentHome"; params: RentHomeProps }
    | { popupType: "terminateRent"; params: TerminateRentProps }

export default PopupState;
