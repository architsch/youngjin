import PopupUtil from "../../../util/popupUtil";
import SubPanelSection from "./subPanelSection";

// The blacklist's entry in an admin's room settings (see CustomizeRoomPanel). No setting of the room, it opens its popup
// (see BlacklistForm) rather than a panel.
export default function BlacklistSection()
{
    return <SubPanelSection title="Blacklist" buttonId="roomBlacklistButton" open={false}
        onToggle={() => PopupUtil.openPopup({popupType: "blacklist"})}/>;
}
