import AddToBlacklistProps from "./addToBlacklistProps";
import ConfirmProps from "./confirmProps";
import DebugCommandsProps from "./debugCommandsProps";
import DoorDestinationProps from "./doorDestinationProps";
import DoorSettingsProps from "./doorSettingsProps";
import EditPetProps from "./editPetProps";
import GeneratePetProps from "./generatePetProps";
import ImageChooserProps from "./imageChooserProps";
import KickOutProps from "./kickOutProps";
import NoticeProps from "./noticeProps";
import PetZodiacProps from "./petZodiacProps";
import RentHomeProps from "./rentHomeProps";
import RoomFilePreviewProps from "./roomFilePreviewProps";
import SignInNeededProps from "./signInNeededProps";
import TerminateRentProps from "./terminateRentProps";
import UserDetailsProps from "./userDetailsProps";
import WebPageProps from "./webPageProps";

type PopupState =
    | { popupType: "none" }
    | { popupType: "authPrompt" }
    | { popupType: "confirm", params: ConfirmProps }
    | { popupType: "notice"; params: NoticeProps }
    | { popupType: "myRoomWelcome" }
    | { popupType: "houseRules" }
    | { popupType: "imageChooser"; params: ImageChooserProps }
    | { popupType: "doorDestination"; params: DoorDestinationProps }
    | { popupType: "doorSettings"; params: DoorSettingsProps }
    | { popupType: "debugCommands"; params: DebugCommandsProps }
    | { popupType: "consoleLog" }
    | { popupType: "adminAssetSettings" }
    | { popupType: "roomFilePreview"; params: RoomFilePreviewProps }
    | { popupType: "roomTemplate" }
    | { popupType: "webPage"; params: WebPageProps }
    | { popupType: "generatePet"; params: GeneratePetProps }
    | { popupType: "editPet"; params: EditPetProps }
    | { popupType: "petZodiac"; params: PetZodiacProps }
    | { popupType: "signInNeeded"; params: SignInNeededProps }
    | { popupType: "rentHome"; params: RentHomeProps }
    | { popupType: "terminateRent"; params: TerminateRentProps }
    | { popupType: "userDetails"; params: UserDetailsProps }
    | { popupType: "kickOut"; params: KickOutProps }
    | { popupType: "blacklist" }
    | { popupType: "addToBlacklist"; params: AddToBlacklistProps }

export default PopupState;
